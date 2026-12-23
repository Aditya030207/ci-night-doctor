import assert from "node:assert/strict";
import test from "node:test";
import { renderWatchSummary, repairWatchTargets, scanWatchTargets, validateWatchTargets } from "../src/ci-watch.mjs";

const a = { repository: "owner/first", workflow: "sample.yml", branch: "main" };
const b = { repository: "owner/second", workflow: "test.yml", branch: "release/next" };
const revision = "a".repeat(40);
const otherRevision = "b".repeat(40);

function readFor(target, { head = revision, run = {} } = {}) {
  return path => {
    const prefix = `/repos/${target.repository}`;
    if (path === `${prefix}/git/ref/heads/${target.branch}`) {
      return { ref: `refs/heads/${target.branch}`, object: { type: "commit", sha: head } };
    }
    assert.ok(path.startsWith(`${prefix}/actions/workflows/${target.workflow}/runs?`));
    const query = new URLSearchParams(path.split("?")[1]);
    assert.equal(query.get("branch"), target.branch);
    assert.equal(query.get("event"), "push");
    return { workflow_runs: [{
      head_sha: head, head_branch: target.branch, event: "push", id: 123,
      path: `.github/workflows/${target.workflow}`, status: "completed", conclusion: "failure",
      repository: { full_name: target.repository }, head_repository: { full_name: target.repository }, ...run,
    }] };
  };
}

test("watches separate repositories and reuses the case ID across retries on one commit", async () => {
  const read = path => path.includes("/first/") ? readFor(a)(path) : readFor(b)(path);
  const [first, second] = await scanWatchTargets([a, b], read);
  assert.equal(first.status, "queued");
  assert.equal(second.status, "queued");
  assert.notEqual(first.caseId, second.caseId);
  const [retry] = await scanWatchTargets([a], readFor(a, { run: { id: 234 } }));
  assert.equal(retry.caseId, first.caseId);
  const [nextCommit] = await scanWatchTargets([a], readFor(a, { head: otherRevision }));
  assert.notEqual(nextCommit.caseId, first.caseId);
  assert.match(renderWatchSummary([first, second]), /https:\/\/github\.com\/owner\/second\/actions\/runs\/123/);
});

test("only queues a completed failure on the monitored branch head and exact workflow", async () => {
  for (const [run, expected] of [
    [{ head_sha: otherRevision }, "no_matching_run"],
    [{ path: ".github/workflows/other.yml" }, "no_matching_run"],
    [{ head_repository: { full_name: "other/first" } }, "no_matching_run"],
    [{ event: "pull_request" }, "no_matching_run"],
    [{ status: "in_progress", conclusion: null }, "pending"],
    [{ conclusion: "cancelled" }, "inconclusive"],
    [{ conclusion: "success" }, "passed"],
  ]) {
    const [row] = await scanWatchTargets([a], readFor(a, { run }));
    assert.equal(row.status, expected);
    assert.equal(row.caseId, undefined);
  }
});

test("reports service errors separately from a working repository's result", async () => {
  const rows = await scanWatchTargets([a, b], path => {
    if (path.includes("/first/")) throw new Error("not available");
    return readFor(b)(path);
  });
  assert.deepEqual(rows.map(row => row.status), ["unavailable", "queued"]);
});

test("a changed CI failure is held while the next approved repair is verified", async () => {
  const targets = [
    { ...a, repairManifest: "first.json" },
    { ...b, repairManifest: "second.json" },
    { ...a, branch: "other" },
  ];
  const rows = targets.map(({ repairManifest, ...target }, index) => ({
    ...target, status: "queued", caseId: `case-${index}`, revision,
  }));
  const verification = { baseline: ["expected_failure"], candidate: ["passed"] };
  const calls = [];
  let firstChecks = 0;
  const scan = async ([target]) => target === targets[0]
    ? (++firstChecks === 1 ? [rows[0]] : [{ status: "passed" }])
    : [rows[1]];
  const repairs = await repairWatchTargets(targets, rows, async (parameters) => {
    calls.push(parameters);
    return { repair: { status: "verified", verification }, reused: false };
  }, scan);
  assert.deepEqual(calls.map(({ caseId, manifestPath }) => [caseId, manifestPath]), [
    ["case-0", "first.json"], ["case-1", "second.json"],
  ]);
  assert.deepEqual(repairs.map(({ status }) => status), ["held", "verified", "needs_approval"]);
  assert.deepEqual(repairs[1].verification, verification);
  const summary = renderWatchSummary(rows, repairs);
  assert.match(summary, /Recheck the failing commit before using the saved patch/);
  assert.match(summary, /Review the verified local patch/);
  assert.match(summary, /Approve a repair policy for this commit/);
});

test("limits the Actions credential to its own repository and reports rate limits", async (t) => {
  const previous = {
    GITHUB_REPOSITORY: process.env.GITHUB_REPOSITORY,
    GITHUB_TOKEN: process.env.GITHUB_TOKEN,
    NIGHT_SHIFT_GITHUB_TOKEN: process.env.NIGHT_SHIFT_GITHUB_TOKEN,
  };
  t.after(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  process.env.GITHUB_REPOSITORY = a.repository;
  process.env.GITHUB_TOKEN = "fixture-token";
  delete process.env.NIGHT_SHIFT_GITHUB_TOKEN;
  const requests = t.mock.method(globalThis, "fetch", async (url, { headers }) => {
    const { pathname, search } = new URL(url);
    if (pathname.startsWith(`/repos/${a.repository}/`)) {
      assert.equal(headers.Authorization, "Bearer fixture-token");
      return Response.json(readFor(a)(pathname + search));
    }
    assert.equal(headers.Authorization, undefined);
    return new Response(null, { status: 403, headers: { "X-RateLimit-Remaining": "0" } });
  });
  const rows = await scanWatchTargets([a, b]);
  assert.equal(requests.mock.callCount(), 4);
  assert.deepEqual(rows.map(row => row.status), ["queued", "unavailable"]);
  assert.equal(rows[1].reason, "GitHub API rate limit reached");
  assert.match(renderWatchSummary(rows), /GitHub API rate limit reached/);
});

test("rejects out-of-scope target names and duplicate targets", () => {
  for (const entry of [
    { ...a, repository: "https://example.com/owner/first" },
    { ...a, workflow: "../sample.yml" },
    { ...a, branch: "main\n" },
    { ...a, branch: "main/../next" },
    { ...a, repository: "Owner/First" },
  ]) {
    assert.throws(() => validateWatchTargets([a, entry]));
  }
});
