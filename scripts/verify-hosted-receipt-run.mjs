import assert from "node:assert/strict";

const { RECEIPT_RUN, GITHUB_REPOSITORY, GITHUB_RUN_ID, GITHUB_TOKEN } = process.env;
assert.match(RECEIPT_RUN, /^[1-9][0-9]*$/);
assert.notEqual(RECEIPT_RUN, GITHUB_RUN_ID);
const readRun = async (id) => {
  const response = await fetch(`https://api.github.com/repos/${GITHUB_REPOSITORY}/actions/runs/${id}`, {
    headers: { Authorization: `Bearer ${GITHUB_TOKEN}`, "User-Agent": "CI-Night-Doctor" },
    redirect: "error", signal: AbortSignal.timeout(15000),
  });
  assert.equal(response.ok, true);
  return response.json();
};
const [previous, current] = await Promise.all([readRun(RECEIPT_RUN), readRun(GITHUB_RUN_ID)]);
assert.equal(previous.workflow_id, current.workflow_id);
assert.equal(previous.path, ".github/workflows/hosted-repair-shift.yml");
assert.equal(previous.head_repository?.full_name, GITHUB_REPOSITORY);
assert.equal(previous.event, "workflow_dispatch");
assert.equal(previous.status, "completed");
assert.equal(previous.conclusion, "success");
console.log(`Reviewing immutable repair artifacts from successful run ${RECEIPT_RUN} at ${previous.head_sha}.`);
