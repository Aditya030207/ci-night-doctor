import assert from "node:assert/strict";

export function assertApprovedRepairEvent(policy, row, run) {
  assert.equal(row.status, "queued");
  assert.equal(row.repository, policy.repository);
  assert.equal(row.workflow, policy.workflow);
  assert.equal(row.branch, policy.branch);
  assert.match(row.revision, /^[a-f0-9]{40}$/);
  if (run) {
    assert.equal(run.event, "push");
    assert.equal(run.head_sha, row.revision);
    assert.equal(run.head_branch, policy.branch);
    assert.equal(run.head_repository?.full_name, policy.repository);
    assert.equal(run.conclusion, "failure");
  }
}
