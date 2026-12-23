import assert from "node:assert/strict";
import test from "node:test";
import { assertApprovedRepairEvent } from "../src/repair-intake.mjs";

test("intake rejects a fork, stale commit, unapproved branch, or non-push failure", () => {
  const policy = { repository: "owner/repo", branch: "approved", workflow: "ci.yml" };
  const row = { ...policy, revision: "a".repeat(40), status: "queued" };
  const run = { event: "push", head_sha: row.revision, head_branch: policy.branch,
    head_repository: { full_name: policy.repository }, conclusion: "failure" };
  assert.doesNotThrow(() => assertApprovedRepairEvent(policy, row, run));
  for (const changes of [
    { event: "pull_request" }, { head_sha: "b".repeat(40) }, { head_branch: "main" },
    { head_repository: { full_name: "fork/repo" } }, { conclusion: "success" },
  ]) assert.throws(() => assertApprovedRepairEvent(policy, row, { ...run, ...changes }));
  assert.throws(() => assertApprovedRepairEvent(policy, { ...row, status: "pending" }, run));
  assert.throws(() => assertApprovedRepairEvent(policy, { ...row, branch: "main" }, run));
});
