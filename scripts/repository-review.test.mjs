import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { reviewRepositoryDraft } from "../src/repository-review.mjs";

const source = Buffer.from("export const verified = true;\n");
const policy = {
  repository: "maintainer/target",
  pullRequest: 2,
  baseline: "a".repeat(40),
  head: "b".repeat(40),
  sourcePath: "src/app.mjs",
  candidateSha256: createHash("sha256").update(source).digest("hex"),
  workflow: "ci.yml",
  sonarProject: "maintainer_target",
};

function setEvidence(t, alter = () => {}) {
  const base = { sha: "c".repeat(40), repo: { full_name: policy.repository } };
  const initial = {
    state: "open", draft: true,
    head: { sha: policy.head, repo: { full_name: policy.repository } },
    base,
  };
  const sonar = { pullRequests: [{
    key: "2", url: "https://github.com/maintainer/target/pull/2",
    commit: { sha: policy.head }, status: { qualityGateStatus: "OK" }, analysisDate: "2026-12-22T17:16:58Z",
  }] };
  const evidence = {
    pull: [initial, structuredClone(initial)],
    commit: { sha: policy.head, parents: [{ sha: policy.baseline }], files: [{ filename: policy.sourcePath, status: "modified" }] },
    source: { encoding: "base64", size: source.length, content: source.toString("base64") },
    ci: { workflow_runs: [{
      head_sha: policy.head, event: "pull_request", status: "completed", conclusion: "success", id: 7,
      pull_requests: [{ number: policy.pullRequest, head: { sha: policy.head }, base: { sha: base.sha } }],
    }] },
    sonar: [sonar, structuredClone(sonar)],
    gate: { projectStatus: { status: "OK" } },
  };
  alter(evidence);
  const root = "/repos/maintainer/target";
  const routes = new Map([
    [`${root}/commits/${policy.head}`, evidence.commit],
    [`${root}/contents/${policy.sourcePath}`, evidence.source],
    [`${root}/actions/workflows/ci.yml/runs`, evidence.ci],
    ["/api/qualitygates/project_status", evidence.gate],
  ]);
  t.mock.method(globalThis, "fetch", async (input) => {
    const path = new URL(input).pathname;
    if (path === `${root}/pulls/2`) return Response.json(evidence.pull.shift());
    if (path === "/api/project_pull_requests/list") return Response.json(evidence.sonar.shift());
    return Response.json(routes.get(path));
  });
}

test("binds a passing pull request CI run and SonarQube analysis to the verified draft", async (t) => {
  setEvidence(t);
  const result = await reviewRepositoryDraft(policy);
  assert.equal(result.status, "ready_for_review");
  assert.equal(result.head, policy.head);
  assert.equal(result.ciUrl, "https://github.com/maintainer/target/actions/runs/7");
});

const rejectionCases = [
  ["a changed protected file", (e) => e.commit.files.push({ filename: "tests/protected.test.mjs" }), /only the approved source/],
  ["a modified candidate", (e) => { e.source.content = Buffer.from("different").toString("base64"); }, /differs from the verified candidate/],
  ["stale pull request CI", (e) => { e.ci.workflow_runs[0].head_sha = policy.baseline; }, /Full pull request CI/],
  ["CI from another PR with the same head", (e) => { e.ci.workflow_runs[0].pull_requests[0].number = 3; }, /Full pull request CI/],
  ["CI for an older target revision", (e) => { e.ci.workflow_runs[0].pull_requests[0].base.sha = policy.baseline; }, /Full pull request CI/],
  ["SonarQube from another PR", (e) => { e.sonar[0].pullRequests[0].url += "0"; }, /SonarQube/],
  ["a stale SonarQube scan", (e) => { e.sonar[0].pullRequests[0].commit.sha = policy.baseline; }, /SonarQube/],
  ["a failing SonarQube gate", (e) => { e.gate.projectStatus.status = "ERROR"; }, /SonarQube/],
  ["a new SonarQube scan during review", (e) => { e.sonar[1].pullRequests[0].analysisDate = "2026-12-22T17:20:00Z"; }, /SonarQube analysis changed/],
  ["a draft that closes mid-review", (e) => { e.pull[1].state = "closed"; }, /changed while its evidence/],
];

for (const [name, alter, reason] of rejectionCases) {
  test(`holds ${name}`, async (t) => {
    setEvidence(t, alter);
    const result = await reviewRepositoryDraft(policy);
    assert.equal(result.status, "held");
    assert.match(result.reason, reason);
  });
}
