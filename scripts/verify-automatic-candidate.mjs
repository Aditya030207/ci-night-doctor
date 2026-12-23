import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { appendFile, readFile, writeFile } from "node:fs/promises";
import { setTimeout } from "node:timers/promises";
import { execFileSync } from "node:child_process";
const event = JSON.parse(await readFile(process.env.GITHUB_EVENT_PATH, "utf8"));
const { draft, revision, digest } = event.inputs;
assert.equal(execFileSync("/usr/bin/git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim(), revision);
assert.match(revision, /^[a-f0-9]{40}$/);
assert.match(digest, /^[a-f0-9]{64}$/);
assert.match(draft, /^[1-9][0-9]*$/);
const response = await fetch(`https://api.github.com/repos/Aditya030207/ci-night-doctor/pulls/${draft}`, {
  headers: { Authorization: `Bearer ${process.env.GITHUB_TOKEN}`, "User-Agent": "CI-Night-Doctor" },
});
assert.equal(response.ok, true);
const pr = await response.json();
assert.equal(pr.head.sha, revision);
assert.equal(pr.base.ref, "nightshift-case/automatic-repair");
assert.equal(pr.draft, true);
assert.equal(execFileSync("/usr/bin/git", ["rev-parse", "HEAD^"], { encoding: "utf8" }).trim(), pr.base.sha);
assert.equal(execFileSync("/usr/bin/git", ["diff", "--name-only", "HEAD^", "HEAD"], { encoding: "utf8" }).trim(), "sample/src/quote.mjs");
const source = await readFile("sample/src/quote.mjs");
assert.equal(createHash("sha256").update(source).digest("hex"), digest);
let gate = { status: "held", reason: "SonarQube has not produced a matching result." };
for (let check = 0; check < 30; check++) {
  const sonar = await fetch(`https://sonarcloud.io/api/project_pull_requests/list?project=Aditya030207_ci-night-doctor`);
  if (sonar.ok) {
    const data = await sonar.json();
    const analysis = data.pullRequests?.find(row => row.key === draft && row.commit?.sha === revision);
    if (analysis) {
      gate = { status: analysis.status.qualityGateStatus === "OK" ? "ready_for_review" : "held", gate: analysis.status.qualityGateStatus };
      break;
    }
  }
  await setTimeout(10000);
}
const report = `# Good morning from CI Night Doctor\n\n**${gate.status}**\n\nGitHub tests ran on candidate \`${revision}\`. The protected source digest matches the repair receipt. SonarQube gate: ${gate.gate ?? "unavailable"}.\n\n[Draft](${pr.html_url}) · [SonarQube](https://sonarcloud.io/dashboard?id=Aditya030207_ci-night-doctor&pullRequest=${draft})\n\n${gate.status === "ready_for_review" ? "Needs you: review the draft." : "Hold the draft until the exact candidate has passing CI and SonarQube."}\n`;
await writeFile("automatic-morning-report.md", report);
await appendFile(process.env.GITHUB_STEP_SUMMARY, report);
if (gate.status !== "ready_for_review") process.exitCode = 1;
