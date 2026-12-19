import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout } from "node:timers/promises";
import { renderMorningReport } from "../src/morning-report.mjs";
import { reviewShippingDraft } from "../src/review-evidence.mjs";
import { prepareShippingRepair, shippingObservation } from "../src/shipping-repair.mjs";
import { openCaseDirectory, recordProgress, runLocalCase, runScheduledReview } from "../src/workflow.mjs";

const [shiftName, ...args] = process.argv.slice(2);
const smoke = args.length === 1 && args[0] === "--smoke";
const minute = 60_000;

async function runShift() {
  const stateRoot = openCaseDirectory(shiftName);
  const interval = smoke ? 20_000 : 15 * minute;
  const duration = smoke ? 2 * minute : 370 * minute;
  const startedAt = new Date().toISOString();
  const start = performance.now();
  await writeFile(join(stateRoot, "shift-start.json"), JSON.stringify({ startedAt, duration, interval, smoke }), {
    flag: "wx",
    mode: 0o600,
  });

  const emit = (event) => {
    recordProgress(stateRoot, event);
    console.log(`${new Date().toISOString()} ${event.event}`);
  };
  emit({ event: "shift_started", smoke, duration, interval });
  const repairShipping = await prepareShippingRepair();
  const reviewShipping = () => reviewShippingDraft(repairShipping.expectedDigest);
  const notes = [];
  let initial;
  try {
    initial = await runLocalCase({ observation: shippingObservation, caseId: "shipping", stateRoot, repairShipping, reviewShipping });
    emit({ event: "initial_case_finished", repair: initial.repair, review: initial.review });
  } catch {
    notes.push("The initial repair workflow failed. Inspect the shipping case checkpoint and local logs.");
    emit({ event: "initial_case_failed" });
  }

  let checks = 0;
  let completedReviews = 0;
  let review = initial?.review;
  let lastCheck = performance.now();
  const deadline = (smoke ? lastCheck : start) + duration;
  let continuous = true;
  while (lastCheck < deadline) {
    await setTimeout(Math.max(0, Math.min(lastCheck + interval, deadline) - performance.now()));
    const now = performance.now();
    if (now - lastCheck > interval * 2) {
      continuous = false;
      notes.push("The shift missed a scheduled check. Review the continuity of this run.");
      emit({ event: "check_interval_missed" });
    }
    lastCheck = now;
    checks++;
    review = await reviewShipping();
    if (review.status !== "ready_for_review" && review.reason && !notes.includes(review.reason)) {
      notes.push(review.reason);
    }
    emit({ event: "evidence_checked", check: checks, review });
    const observation = `Scheduled check ${checks}. Draft status: ${review.status}. Main SonarQube gate: ${review.mainGate ?? "unverified"}. ${review.reason ?? "The checked revision still matches the verified shipping candidate."}`;
    try {
      await runScheduledReview({
        observation,
        caseId: `check-${checks}`,
        stateRoot,
        onRetry() {
          notes.push(`Omega resumed scheduled review ${checks} after a local model timeout.`);
          emit({ event: "agents_retried_review", check: checks });
        },
      });
      completedReviews++;
      emit({ event: "agents_finished_review", check: checks });
    } catch {
      notes.push(`The agents could not summarize scheduled check ${checks}. The evidence check is recorded.`);
      emit({ event: "agents_failed_review", check: checks });
    }
  }

  const endedAt = new Date().toISOString();
  if (initial?.repair?.status !== "verified" && review?.status === "ready_for_review") {
    review = { ...review, status: "held", reason: "This run did not verify its local repair." };
  }
  const report = renderMorningReport({ startedAt, endedAt, checks, repair: initial?.repair, review, notes, smoke });
  await writeFile(join(stateRoot, "morning-report.md"), report, { flag: "wx", mode: 0o600 });
  emit({ event: "shift_finished", smoke, elapsedMs: Math.floor(performance.now() - start), checks, completedReviews, continuous });
  if (!continuous || completedReviews !== checks || initial?.repair?.status !== "verified" || review?.status !== "ready_for_review") {
    process.exitCode = 1;
  }
}

if (!shiftName || (args.length !== 0 && !smoke)) {
  console.error("Usage: npm run shift -- <shift-name> [--smoke]");
  process.exitCode = 2;
} else {
  try {
    await runShift();
  } catch (error) {
    console.error(error.code === "EEXIST" ? "Choose a fresh shift name so its log starts a new run." : error.message);
    process.exitCode = 1;
  }
}
