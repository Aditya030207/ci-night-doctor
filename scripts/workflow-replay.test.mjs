import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { appendFileSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { renderMorningReport } from "../src/morning-report.mjs";
import { reviewShippingDraft } from "../src/review-evidence.mjs";
import { restoreShift } from "../src/shift-handoff.mjs";
import { runLocalCase, runScheduledReview } from "../src/workflow.mjs";

const observation = "Shipping check expected a free quote at 5000 cents and received a fee.";
const attempts = "calls.log";
const caseId = "shipping-test";

function mockDraftEvidence(t, { baseRevisions, states = ["open"] }) {
  const repo = "Aditya030207/ci-night-doctor";
  const revision = "7d8a1c58ebf594c5aa001e0d30b4950bda35a234";
  const main = "a".repeat(40);
  const source = Buffer.from("verified shipping source");
  let reads = 0;
  t.mock.method(globalThis, "fetch", async (url) => {
    const { pathname } = new URL(url);
    const responses = {
      [`/repos/${repo}/git/ref/heads/main`]: { object: { sha: main } },
      [`/repos/${repo}/commits/${revision}/check-runs`]: { check_runs: [
        { name: "verify-shipping", app: { slug: "github-actions" }, head_sha: revision, conclusion: "success" },
        { name: "SonarCloud Code Analysis", app: { slug: "sonarqubecloud" }, head_sha: revision, conclusion: "success" },
      ] },
      [`/repos/${repo}/contents/sample/src/quote.mjs`]: {
        encoding: "base64", size: source.length, content: source.toString("base64"),
      },
      "/api/project_analyses/search": { analyses: [{ key: "main-analysis", revision: main }] },
      "/api/qualitygates/project_status": { projectStatus: { status: "OK" } },
    };
    if (pathname === `/repos/${repo}/pulls/1`) {
      const sha = baseRevisions[Math.min(reads, baseRevisions.length - 1)];
      const state = states[Math.min(reads, states.length - 1)];
      reads++;
      return Response.json({
        state, draft: true,
        base: { ref: "nightshift-case/free-shipping-threshold", repo: { full_name: repo }, sha },
        head: { repo: { full_name: repo }, sha: revision },
      });
    }
    return Response.json(responses[pathname]);
  });
  return createHash("sha256").update(source).digest("hex");
}

function fixtureProvider(dir, { handoverTimeouts = 0 } = {}) {
  return {
    id: "proof-scripted",
    supports: ["text"],
    async generate(request) {
      const text = request.messages.map((message) => message.content).join(" ");
      const role = text.includes("next action") && text.includes("Original observation:") ? "handover" : "triage";
      appendFileSync(join(dir, attempts), role + "\n");
      if (role === "handover" && handoverTimeouts > 0) {
        handoverTimeouts--;
        throw new Error("The model call ran for 90000 ms (totalTimeoutMs).");
      }
      return {
        content: role === "triage" ? "The free shipping threshold assertion failed." : "Reproduce the threshold mismatch.",
      };
    },
  };
}

function repairReplay(dir, { interrupt = false, repository = false } = {}) {
  const repairTool = repository ? "repairRepository" : "repairShipping";
  return {
    observation,
    caseId,
    stateRoot: dir,
    provider: fixtureProvider(dir),
    [repairTool]: {
      key: "interrupted-repair-fixture",
      async run() {
        appendFileSync(join(dir, attempts), "repair started\n");
        if (interrupt) process.kill(process.pid, "SIGKILL");
        appendFileSync(join(dir, attempts), "repair verified\n");
        return { status: "verified", evidence: { candidatePassed: 5 } };
      },
    },
    ...(!repository && {
      reviewShipping() {
        appendFileSync(join(dir, attempts), "review\n");
        return { status: "ready_for_review" };
      },
    }),
  };
}

if (["--interrupt-repair", "--interrupt-repository-repair"].includes(process.argv[2])) {
  const repository = process.argv[2] === "--interrupt-repository-repair";
  await runLocalCase(repairReplay(process.cwd(), { interrupt: true, repository }));
} else if (process.argv[2] === "--interrupt") {
  const stateDir = process.cwd();
  await runLocalCase({
    observation,
    caseId,
    stateRoot: stateDir,
    provider: fixtureProvider(stateDir),
    onCheckpoint(checkpoint) {
      if (checkpoint.phase === "after_superstep" && checkpoint.nextNodeIds.includes("handover")) {
        process.kill(process.pid, "SIGKILL");
      }
    },
  });
} else {
  const approvedBase = "00936b8b792c8d8e48d35b64a6f5974c6c734fd3";
  const changedBase = "b".repeat(40);

  test("accepts passing draft evidence for the approved repair and base", async (t) => {
    const digest = mockDraftEvidence(t, { baseRevisions: [approvedBase] });
    assert.equal((await reviewShippingDraft(digest)).status, "ready_for_review");
  });

  test("holds the previously passing repair after the demo branch advances", async (t) => {
    const digest = mockDraftEvidence(t, { baseRevisions: [changedBase] });
    const review = await reviewShippingDraft(digest);
    assert.equal(review.status, "held");
    assert.match(review.reason, /base revision changed/);
  });

  test("holds the draft when its base advances while checks are collected", async (t) => {
    const digest = mockDraftEvidence(t, { baseRevisions: [approvedBase, changedBase] });
    const review = await reviewShippingDraft(digest);
    assert.equal(review.status, "held");
    assert.match(review.reason, /base revision changed/);
  });

  test("holds the draft when it closes while checks are collected", async (t) => {
    const digest = mockDraftEvidence(t, { baseRevisions: [approvedBase], states: ["open", "closed"] });
    const review = await reviewShippingDraft(digest);
    assert.equal(review.status, "held");
    assert.match(review.reason, /closed/);
  });

  test("restarts after a real interruption and never repeats completed triage", { timeout: 15000 }, async (t) => {
    const stateDir = mkdtempSync(join(tmpdir(), "night-doctor-checkpoint-"));
    t.after(() => rmSync(stateDir, { recursive: true, force: true }));
    const child = spawn(process.execPath, [fileURLToPath(import.meta.url), "--interrupt"], {
      cwd: stateDir,
      stdio: "inherit",
    });
    t.after(() => child.kill());
    const [code, signal] = await once(child, "exit");
    assert.equal(code, null);
    assert.equal(signal, "SIGKILL");
    assert.equal(readFileSync(join(stateDir, attempts), "utf8"), "triage\n");

    const options = { observation, caseId, stateRoot: stateDir, provider: fixtureProvider(stateDir) };
    const run = await runLocalCase(options);
    assert.equal(run.status, "succeeded");
    assert.match(JSON.stringify(run.output), /Reproduce the threshold mismatch/);
    assert.equal(readFileSync(join(stateDir, attempts), "utf8"), "triage\nhandover\n");

    const reused = await runLocalCase(options);
    assert.equal(reused.reused, true);
    assert.deepEqual(reused.output, run.output);
    assert.equal(readFileSync(join(stateDir, attempts), "utf8"), "triage\nhandover\n");
    await assert.rejects(runLocalCase({ ...options, observation: "Different evidence" }), /different observation/);
  });

  test("retries the interrupted repair without repeating completed triage", { timeout: 15000 }, async (t) => {
    const stateDir = mkdtempSync(join(tmpdir(), "night-doctor-interrupted-repair-"));
    t.after(() => rmSync(stateDir, { recursive: true, force: true }));
    const child = spawn(process.execPath, [fileURLToPath(import.meta.url), "--interrupt-repair"], {
      cwd: stateDir,
      stdio: "inherit",
    });
    t.after(() => child.kill());
    const [code, signal] = await once(child, "exit");
    assert.equal(code, null);
    assert.equal(signal, "SIGKILL");
    assert.equal(readFileSync(join(stateDir, attempts), "utf8"), "triage\nrepair started\n");

    const run = await runLocalCase(repairReplay(stateDir));
    assert.equal(run.status, "succeeded");
    assert.equal(run.repair.status, "verified");
    assert.equal(run.review.status, "ready_for_review");
    assert.equal(readFileSync(join(stateDir, attempts), "utf8"),
      "triage\nrepair started\nrepair started\nrepair verified\nreview\nhandover\n");
  });

  test("holds an interrupted repository script with unknown side effects", { timeout: 15000 }, async (t) => {
    const stateDir = mkdtempSync(join(tmpdir(), "night-doctor-interrupted-repository-"));
    t.after(() => rmSync(stateDir, { recursive: true, force: true }));
    const child = spawn(process.execPath, [fileURLToPath(import.meta.url), "--interrupt-repository-repair"], {
      cwd: stateDir,
      stdio: "inherit",
    });
    t.after(() => child.kill());
    const [code, signal] = await once(child, "exit");
    assert.equal(code, null);
    assert.equal(signal, "SIGKILL");

    await assert.rejects(runLocalCase(repairReplay(stateDir, { repository: true })), /external effect is indeterminate/);
    assert.equal(readFileSync(join(stateDir, attempts), "utf8"), "triage\nrepair started\n");
  });

  test("checkpoint storage requires a case name and a real directory", async (t) => {
    const stateRoot = mkdtempSync(join(tmpdir(), "night-doctor-checkpoint-"));
    t.after(() => rmSync(stateRoot, { recursive: true, force: true }));
    const options = { observation, stateRoot, provider: fixtureProvider(stateRoot) };
    await assert.rejects(runLocalCase({ ...options, caseId: "invalid case" }), /Expected a case name/);
    symlinkSync(stateRoot, join(stateRoot, caseId), "dir");
    await assert.rejects(runLocalCase({ ...options, caseId }), /owner-controlled directory/);
  });

  test("restores only a completed runner segment and rejects a stale or mismatched handoff", async (t) => {
    const stateRoot = mkdtempSync(join(tmpdir(), "night-doctor-segment-test-"));
    t.after(() => rmSync(stateRoot, { recursive: true, force: true }));
    const now = Date.now();
    const events = [
      { event: "shift_started", smoke: true },
      { event: "initial_case_finished", repair: { status: "verified", sourceSha256: "candidate-digest" } },
      { event: "evidence_checked", check: 1, review: { status: "ready_for_review" } },
      { event: "agents_finished_review", check: 1 },
      { event: "shift_segment_finished", checks: 1, continuous: true, activeMs: 60_000 },
    ].map((event, index) => ({ at: new Date(now - (4 - index) * 15_000).toISOString(), ...event }));
    const persist = () => writeFileSync(join(stateRoot, "events.jsonl"), events.map((event) => JSON.stringify(event)).join("\n"));
    persist();
    const restored = await restoreShift(stateRoot, "candidate-digest", true);
    assert.equal(restored.checks, 1);
    assert.equal(restored.activeMs, 60_000);
    await assert.rejects(restoreShift(stateRoot, "wrong-digest", true), /mismatched evidence/);
    events.at(-1).at = new Date(now - 16 * 60_000).toISOString();
    persist();
    await assert.rejects(restoreShift(stateRoot, "candidate-digest", true), /exceeded 15 minutes/);
    events.at(-1).at = new Date(now).toISOString();
    events[3].check = 2;
    persist();
    await assert.rejects(restoreShift(stateRoot, "candidate-digest", true), /incomplete or mismatched/);
  });

  for (const handoverTimeouts of [1, 2]) {
    test(`resumes the scheduled review after ${handoverTimeouts} model timeout attempts`, async (t) => {
      const stateRoot = mkdtempSync(join(tmpdir(), "night-doctor-review-retry-"));
      t.after(() => rmSync(stateRoot, { recursive: true, force: true }));
      let retries = 0;
      const review = runScheduledReview({
        observation,
        caseId,
        stateRoot,
        provider: fixtureProvider(stateRoot, { handoverTimeouts }),
        onRetry: () => { retries++; },
      });
      if (handoverTimeouts === 1) {
        assert.equal((await review).status, "succeeded");
      } else {
        await assert.rejects(review, /totalTimeoutMs/);
      }
      assert.equal(retries, 1);
      assert.equal(readFileSync(join(stateRoot, attempts), "utf8"), "triage\nhandover\nhandover\n");
    });
  }

  test("runs repair between the agents and reuses its verified receipt", async (t) => {
    const stateRoot = mkdtempSync(join(tmpdir(), "night-doctor-repair-proof-"));
    t.after(() => rmSync(stateRoot, { recursive: true, force: true }));
    const receipt = { status: "verified", evidence: { candidatePassed: 5 } };
    const repairShipping = {
      key: "fixture-revision",
      async run() {
        appendFileSync(join(stateRoot, attempts), "repair\n");
        return receipt;
      },
    };
    const options = { observation, caseId, stateRoot, provider: fixtureProvider(stateRoot), repairShipping };
    const first = await runLocalCase(options);
    const second = await runLocalCase(options);
    assert.deepEqual(first.repair, receipt);
    assert.deepEqual(second.repair, receipt);
    assert.equal(second.reused, true);
    assert.equal(readFileSync(join(stateRoot, attempts), "utf8"), "triage\nrepair\nhandover\n");
    await assert.rejects(runLocalCase({ ...options, repairShipping: { ...repairShipping, key: "different-fixture" } }),
      /different observation, model, workflow or source fixture/);
  });

  test("refreshes the draft review when loading a saved repair", async (t) => {
    const stateRoot = mkdtempSync(join(tmpdir(), "night-doctor-review-refresh-"));
    t.after(() => rmSync(stateRoot, { recursive: true, force: true }));
    let repairs = 0;
    let reviews = 0;
    const options = {
      observation, caseId, stateRoot, provider: fixtureProvider(stateRoot),
      repairShipping: { key: "approved-repair", run: () => { repairs++; return { status: "verified" }; } },
      reviewShipping: () => ({ status: reviews++ === 0 ? "ready_for_review" : "held" }),
    };
    const first = await runLocalCase(options);
    const reused = await runLocalCase(options);
    assert.equal(first.review.status, "ready_for_review");
    assert.equal(reused.review.status, "held");
    assert.equal(reused.reused, true);
    assert.equal(repairs, 1);
    assert.equal(reviews, 2);
    assert.equal(readFileSync(join(stateRoot, attempts), "utf8"), "triage\nhandover\n");
  });

  test("the morning report only asks for draft review after repair and checks pass", () => {
    const run = { startedAt: "2026-12-18T00:00:00Z", endedAt: "2026-12-18T00:10:00Z", checks: 1 };
    const review = { status: "ready_for_review", shipping: true, sonar: true, sourceMatches: true, mainGate: "OK" };
    assert.match(renderMorningReport({ ...run, review }), /Inspect the local repair results/);

    const repair = {
      status: "verified",
      evidence: { candidatePassed: 5, failingFailed: 1, subtotalCents: 5000, expectedFeeCents: 0, observedFeeCents: 499 },
    };
    const report = renderMorningReport({ ...run, repair, review });
    assert.match(report, /^# Good morning from CI Night Doctor/);
    assert.match(report, /\$50\.00.*\$4\.99.*\$0\.00/);
    assert.match(report, /Review the draft/);
    assert.ok(report.endsWith("\n"));

    const oldReason = "The candidate source or a required check did not match the reviewed revision.";
    const pilot = renderMorningReport({
      ...run,
      repair,
      smoke: true,
      review: { ...review, status: "held", mainGate: "ERROR", reason: oldReason },
      notes: [oldReason],
    });
    assert.match(pilot, /\*\*Pilot run\*\*/);
    assert.match(pilot, /GitHub Actions passed on the draft revision/);
    assert.match(pilot, /SonarQube passed on the draft revision/);
    assert.match(pilot, /SonarQube gate on `main` failed/);
    assert.match(pilot, /\*\*Needs you\*\* Open SonarQube/);
    assert.ok(!pilot.includes(oldReason));
  });

  test("the morning report leads with the repair and links only verified check evidence", () => {
    const repository = "https://github.com/Aditya030207/ci-night-doctor";
    const revision = "a".repeat(40);
    const commit = `${repository}/commit/${revision}`;
    const shippingCheckUrl = `${repository}/actions/runs/10/job/20`;
    const sonarCheckUrl = `${repository}/runs/30`;
    const run = {
      startedAt: "2026-12-19T17:00:00Z",
      endedAt: "2026-12-19T23:11:00Z",
      checks: 26,
      completedReviews: 25,
      repair: {
        status: "verified",
        evidence: { candidatePassed: 5, failingFailed: 1, subtotalCents: 5000, expectedFeeCents: 0, observedFeeCents: 499 },
      },
    };
    const review = {
      status: "ready_for_review", revision, shipping: true, sonar: true,
      sourceMatches: true, mainGate: "OK", shippingCheckUrl, sonarCheckUrl,
    };
    const report = renderMorningReport({ ...run, review });
    assert.match(report, /## One shipping regression repaired[\s\S]*Ready for human review[\s\S]*## Overnight activity/);
    assert.ok(report.includes(`(${commit})`));
    assert.ok(report.includes(`(${shippingCheckUrl})`));
    assert.ok(report.includes(`(${sonarCheckUrl})`));
    assert.match(report, /Scheduled reviews.*26/);
    assert.match(report, /(?:Omega reviews.*25|25.*Omega reviews)/);

    const legacy = renderMorningReport({ ...run, review: { ...review, sonarCheckUrl: undefined, shippingCheckUrl: undefined } });
    assert.ok(legacy.includes(`(${commit}/checks)`));

    const unsafe = renderMorningReport({ ...run, review: { ...review, sonarCheckUrl: "https://example.com/runs/30" } });
    assert.ok(!unsafe.includes("https://example.com"));
    assert.ok(unsafe.includes(`(${commit}/checks)`));

    const held = renderMorningReport({
      ...run, review: { ...review, status: "held", sourceMatches: false },
    });
    for (const link of [commit, shippingCheckUrl, sonarCheckUrl]) assert.ok(!held.includes(link));
    assert.match(held, /On hold/);
  });
}
