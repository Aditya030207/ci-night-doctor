import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout } from "node:timers/promises";
import { renderMorningReport } from "../src/morning-report.mjs";
import { reviewShippingDraft } from "../src/review-evidence.mjs";
import { prepareShippingRepair, shippingObservation } from "../src/shipping-repair.mjs";
import { restoreShift } from "../src/shift-handoff.mjs";
import { openCaseDirectory, recordProgress, runLocalCase, runScheduledReview } from "../src/workflow.mjs";

const [shiftName, ...args] = process.argv.slice(2);
const smoke = args.includes("--smoke");
const segment = args.includes("--first-segment") ? "first" : args.includes("--last-segment") ? "last" : null;
const minute = 60_000;

async function runShift() {
  const stateRoot = openCaseDirectory(shiftName);
  const interval = smoke ? 20_000 : 15 * minute;
  const duration = smoke ? 2 * minute : 370 * minute;
  const segmentDuration = segment ? duration / 2 : duration;
  let startedAt = new Date().toISOString();
  const start = performance.now();

  const emit = (event) => {
    recordProgress(stateRoot, event);
    console.log(`${new Date().toISOString()} ${event.event}`);
  };
  const repairShipping = await prepareShippingRepair();
  const reviewShipping = () => reviewShippingDraft(repairShipping.expectedDigest);
  const notes = [];
  let initial;
  let checks = 0;
  let completedReviews = 0;
  let review;
  let priorActiveMs = 0;
  if (segment === "last") {
    const previous = await restoreShift(stateRoot, repairShipping.expectedDigest, smoke);
    ({ startedAt, initial, checks, review } = previous);
    completedReviews = checks;
    priorActiveMs = previous.activeMs;
    notes.push(...previous.notes, `Omega's shift transferred automatically to another GitHub runner after ${Math.round(previous.gapMs / 1000)} seconds.`);
    emit({ event: "shift_segment_resumed", gapMs: previous.gapMs, checks });
  } else {
    await writeFile(join(stateRoot, "shift-start.json"), JSON.stringify({ startedAt, duration, interval, smoke }), {
      flag: "wx",
      mode: 0o600,
    });
    emit({ event: "shift_started", smoke, duration, interval });
    try {
      initial = await runLocalCase({ observation: shippingObservation, caseId: "shipping", stateRoot, repairShipping, reviewShipping });
      emit({ event: "initial_case_finished", repair: initial.repair, review: initial.review });
    } catch {
      notes.push("The initial repair workflow failed. Inspect the shipping case checkpoint and local logs.");
      emit({ event: "initial_case_failed" });
    }
    review = initial?.review;
    if (segment && initial?.repair?.status !== "verified") {
      throw new Error("The protected repair did not verify. The segmented shift stopped.");
    }
  }

  let lastCheck = performance.now();
  const deadline = (smoke ? lastCheck : start) + segmentDuration;
  let continuous = true;
  // Review immediately on a new runner to account for the handoff gap.
  let reviewImmediately = segment === "last";
  while (lastCheck < deadline) {
    if (!reviewImmediately) await setTimeout(Math.max(0, Math.min(lastCheck + interval, deadline) - performance.now()));
    reviewImmediately = false;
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

  const activeMs = Math.floor(performance.now() - start);
  if (segment === "first") {
    emit({ event: "shift_segment_finished", smoke, activeMs, checks, completedReviews, continuous });
    if (!continuous || !checks || completedReviews !== checks || review?.status !== "ready_for_review") process.exitCode = 1;
    return;
  }

  const endedAt = new Date().toISOString();
  if (initial?.repair?.status !== "verified" && review?.status === "ready_for_review") {
    review = { ...review, status: "held", reason: "This run did not verify its local repair." };
  }
  const report = renderMorningReport({ startedAt, endedAt, checks, completedReviews, repair: initial?.repair, review, notes, smoke });
  await writeFile(join(stateRoot, "morning-report.md"), report, { flag: "wx", mode: 0o600 });
  emit({ event: "shift_finished", smoke, elapsedMs: priorActiveMs + activeMs, checks, completedReviews, continuous });
  if (!continuous || completedReviews !== checks || initial?.repair?.status !== "verified" || review?.status !== "ready_for_review") {
    process.exitCode = 1;
  }
}

if (!shiftName || args.some((arg) => !["--smoke", "--first-segment", "--last-segment"].includes(arg)) ||
    new Set(args).size !== args.length || (args.includes("--first-segment") && args.includes("--last-segment"))) {
  console.error("Usage: npm run shift -- <shift-name> [--smoke] [--first-segment | --last-segment]");
  process.exitCode = 2;
} else {
  try {
    await runShift();
  } catch (error) {
    console.error(error.code === "EEXIST" ? "Choose a fresh shift name so its log starts a new run." : error.message);
    process.exitCode = 1;
  }
}
