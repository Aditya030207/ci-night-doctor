import assert from "node:assert/strict";
import { appendFile, copyFile, readFile, realpath, rename, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { setTimeout } from "node:timers/promises";
import { repairWatchTargets, scanWatchTargets } from "../src/ci-watch.mjs";
import { qualifyHostedCandidate } from "../src/hosted-candidate.mjs";
import { reviewRepositoryDraft } from "../src/repository-review.mjs";
import { reviewShippingDraft } from "../src/review-evidence.mjs";
import { runRepositoryRepairCase } from "../src/run-repository-case.mjs";
import { openCaseDirectory, recordProgress, runScheduledReview } from "../src/workflow.mjs";

const cases = JSON.parse(await readFile(new URL("../.github/hosted-repair-cases.json", import.meta.url), "utf8"));
const state = openCaseDirectory("hosted-repair-batch");
const repairFile = join(state, "repairs.json");
const handoffFile = join(state, "window.json");
const [stage, mode = "full"] = process.argv.slice(2);
assert.ok(["repair", "first", "last"].includes(stage) && ["repair", "pilot", "full"].includes(mode));
const minute = 60_000;
const duration = mode === "pilot" ? minute : 185 * minute;
const interval = mode === "pilot" ? minute : 15 * minute;
const emit = (event, details = {}) => {
  recordProgress(state, { event, ...details });
  console.log(event, details.check ?? "");
};

async function repairBatch() {
  const targets = await Promise.all(cases.map(async ({ repository, branch, workflow, checkout, policy }, index) => {
    const repairManifest = join(process.env.RUNNER_TEMP, `repair-policy-${index}.json`);
    await writeFile(repairManifest, JSON.stringify({ ...policy, repoRoot: await realpath(resolve(checkout)) }), { mode: 0o600, flag: "wx" });
    return { repository, branch, workflow, repairManifest };
  }));
  const startedAt = new Date().toISOString();
  const rows = await scanWatchTargets(targets);
  emit("failures_observed", { rows });
  const candidates = new Map();
  const generations = new Map();
  const reused = new Map();
  if (process.env.REPAIR_RECEIPT_RUN) {
    const previous = JSON.parse(await readFile(repairFile, "utf8"));
    assert.equal(previous.results.length, cases.length);
    for (const [index, row] of previous.results.entries()) {
      for (const key of ["repository", "workflow", "branch", "revision", "caseId"]) assert.equal(row[key], rows[index][key]);
      if (row.repair?.status === "verified" && row.repair.qualification?.status === "passed") {
        assert.match(row.candidateSha256, /^[a-f0-9]{64}$/);
        assert.deepEqual(row.repair.verification, {
          baseline: Array(3).fill("expected_failure"), candidate: Array(3).fill("passed"),
        });
        reused.set(row.caseId, row.repair);
        candidates.set(row.caseId, row.candidateSha256);
        generations.set(row.caseId, row.generation);
      } else {
        await rm(join(state, `candidate-${index + 1}.patch`), { force: true });
      }
    }
    await rename(repairFile, join(state, "prior-repairs.json"));
    emit("verified_candidates_restored", { count: reused.size });
  }
  const pending = rows.map(row => reused.has(row.caseId) ? { ...row, status: "passed" } : row);
  const repairs = await repairWatchTargets(targets, pending, async (approval) => {
    const config = cases[rows.findIndex(row => row.caseId === approval.caseId)];
    const buildPreflight = config.qualificationCommands.some(args => args[0] === "run" && args[1] === "build");
    const result = await runRepositoryRepairCase({ ...approval, buildPreflight });
    generations.set(approval.caseId, result.repair);
    if (result.repair.status === "verified") candidates.set(approval.caseId, result.repair.candidateSha256);
    return result;
  });
  const results = await Promise.all(rows.map(async (row, index) => {
    let repair = reused.has(row.caseId) ? { ...reused.get(row.caseId), reused: true }
      : repairs.find(result => result.caseId === row.caseId);
    const candidateSha256 = candidates.get(row.caseId);
    if (repair?.status === "verified") {
      assert.match(candidateSha256, /^[a-f0-9]{64}$/);
      const patchPath = join(state, `candidate-${index + 1}.patch`);
      if (!reused.has(row.caseId)) await copyFile(join(openCaseDirectory(row.caseId), "repair.patch"), patchPath);
      const config = cases[index];
      const qualification = await qualifyHostedCandidate({
        repoRoot: await realpath(resolve(config.checkout)), ...config.policy,
        candidateSha256, patchPath, commands: config.qualificationCommands,
      });
      repair = { ...repair, qualification, ...(qualification.status === "passed" ? {} : {
        status: "held", reason: "The generated candidate failed full repository qualification.",
      }) };
    }
    return { ...row, repair, candidateSha256, generation: generations.get(row.caseId) };
  }));
  const receipt = { startedAt, resumedFrom: process.env.REPAIR_RECEIPT_RUN, results };
  await writeFile(repairFile, JSON.stringify(receipt, null, 2) + "\n", { flag: "wx" });
  emit("repair_batch_saved", { results });
  if (results.some(result => result.repair?.status !== "verified")) process.exitCode = 1;
}

async function reviewCase(result, config) {
  const { repair, candidateSha256 } = result;
  if (repair?.status !== "verified" || repair.qualification?.status !== "passed") return { status: "held", reason: repair?.reason ?? "No approved failure was verified." };
  const [current] = await scanWatchTargets([{ repository: result.repository, branch: result.branch, workflow: result.workflow }]);
  if (current.caseId !== result.caseId) return { status: "held", reason: "The original failed CI revision could not be confirmed." };
  if (config.draft === 1 && config.repository === process.env.GITHUB_REPOSITORY) {
    return reviewShippingDraft(candidateSha256);
  }
  return reviewRepositoryDraft({
    repository: config.repository, pullRequest: config.draft, baseline: config.policy.revision,
    head: config.draftHead, sourcePath: config.policy.sourcePath, candidateSha256,
    workflow: config.workflow, sonarProject: config.sonarProject,
  });
}

async function monitor() {
  const receipt = JSON.parse(await readFile(repairFile, "utf8"));
  assert.equal(receipt.results.length, cases.length);
  for (const [index, result] of receipt.results.entries()) {
    assert.equal(result.repository, cases[index].repository);
    assert.equal(result.revision, cases[index].policy.revision);
    if (result.repair?.status === "verified") {
      assert.deepEqual(result.repair.verification, {
        baseline: Array(3).fill("expected_failure"), candidate: Array(3).fill("passed"),
      });
      assert.equal(result.repair.qualification?.status, "passed");
      assert.deepEqual(result.repair.qualification.checks.map(({ command, status }) => ({ command, status })),
        cases[index].qualificationCommands.map(args => ({ command: ["npm", ...args], status: "passed" })));
    }
  }
  const earlier = stage === "last" ? JSON.parse(await readFile(handoffFile, "utf8")) : null;
  const gapMs = earlier ? Date.now() - Date.parse(earlier.endedAt) : 0;
  if (earlier) {
    assert.ok(earlier.mode === mode && earlier.activeMs >= duration && gapMs >= 0 && gapMs <= 15 * minute,
      "The first window or runner handoff did not qualify.");
    emit("runner_resumed", { check: earlier.checks, gapMs });
  }

  let checks = earlier?.checks ?? 0;
  let summaries = earlier?.summaries ?? 0;
  let continuous = earlier?.continuous ?? true;
  let previous = 0;
  const start = performance.now();
  let reviews;
  for (let due = 0; ; due = Math.min(due + interval, duration)) {
    await setTimeout(Math.max(0, start + due - performance.now()));
    const elapsed = performance.now() - start;
    if (elapsed - previous > interval * 2) continuous = false;
    previous = elapsed;
    checks++;
    reviews = await Promise.all(receipt.results.map((result, index) => reviewCase(result, cases[index])));
    emit("evidence_checked", { check: checks, reviews });
    const observation = reviews.map((review, index) =>
      `${cases[index].repository}: ${review.status}. ${review.reason ?? "The checked draft matches the verified repair."}`).join("\n");
    try {
      await runScheduledReview({ observation, caseId: `batch-check-${checks}`, stateRoot: state });
      summaries++;
      emit("omega_review_finished", { check: checks });
    } catch {
      emit("omega_review_failed", { check: checks });
    }
    if (due === duration) break;
  }

  const activeMs = Math.floor(performance.now() - start);
  const endedAt = new Date().toISOString();
  emit("monitoring_window_finished", { activeMs, continuous, checks, summaries });
  if (stage === "first") {
    await writeFile(handoffFile, JSON.stringify({ mode, endedAt, activeMs, checks, summaries, continuous }), { flag: "wx" });
    return;
  }

  const activeMinutes = Math.floor((earlier.activeMs + activeMs) / minute);
  const qualified = continuous && checks === summaries && activeMs >= duration;
  const allReady = reviews.every(review => review.status === "ready_for_review");
  const report = [
    "# Good morning from CI Night Doctor", "",
    `GitHub runners recorded **${activeMinutes} active minutes** of review. Omega completed **${summaries}/${checks}** scheduled handovers. Runner transfer took **${Math.round(gapMs / 1000)} seconds**.`,
    "",
    `Run verdict: **${qualified && allReady ? "Verified" : "Needs review"}**.`, "",
    ...receipt.results.flatMap((result, index) => {
      const review = reviews[index];
      const verification = result.repair?.verification;
      const runs = verification ? `${verification.baseline.filter(s => s === "expected_failure").length} expected failures before repair and ${verification.candidate.filter(s => s === "passed").length} passing runs after repair.` : "No protected repair result.";
      const links = [
        result.runUrl && `[Original CI](${result.runUrl})`,
        (review.shippingCheckUrl ?? review.ciUrl) && `[Passing CI](${review.shippingCheckUrl ?? review.ciUrl})`,
        (review.sonarCheckUrl ?? review.sonarUrl) && `[SonarQube evidence](${review.sonarCheckUrl ?? review.sonarUrl})`,
        review.draftUrl && `[Draft under review](${review.draftUrl})`,
      ].filter(Boolean).join(" · ");
      return [`## ${result.repository}`, "", runs, "",
        review.status === "ready_for_review" ? "CI and SonarQube passed for the verified draft. Maintainer review is next."
          : `Held. ${review.reason}`, "", links, ""];
    }),
    "Repairs were generated from the approved functional test contracts. A maintainer decides whether to publish or merge changes.", "",
  ].join("\n");
  await writeFile(join(state, "morning-report.md"), report, { flag: "wx" });
  if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, report);
  emit("shift_finished", { activeMinutes, checks, summaries, qualified, allReady });
  if (!qualified || !allReady) process.exitCode = 1;
}

if (stage === "repair") await repairBatch();
else await monitor();
