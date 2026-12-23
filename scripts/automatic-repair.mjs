import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile, appendFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { promisify } from "node:util";
import { runRepositoryRepairCase } from "../src/run-repository-case.mjs";
import { scanWatchTargets } from "../src/ci-watch.mjs";

const exec = promisify(execFile);
const policy = JSON.parse(await readFile(new URL("../.github/automatic-repair.json", import.meta.url), "utf8"));
const output = resolve("automatic-result");
await mkdir(output, { recursive: true });
const git = async (args, cwd = process.cwd()) => (await exec("git", ["-c", "core.hooksPath=/dev/null", ...args], { cwd, timeout: 60000 })).stdout.trim();
const [row] = await scanWatchTargets([policy]);
let result = { status: "held", reason: "The approved branch has no current failed CI.", observed: row };
try {
  if (row.status === "queued") {
    const event = JSON.parse(await readFile(process.env.GITHUB_EVENT_PATH, "utf8"));
    const run = event.workflow_run;
    if (run) {
      assert.equal(run.event, "push");
      assert.equal(run.head_sha, row.revision);
      assert.equal(run.head_branch, policy.branch);
      assert.equal(run.head_repository.full_name, policy.repository);
      assert.equal(run.conclusion, "failure");
    }
    const checkout = resolve("trusted-candidate");
    await git(["clone", "--no-hardlinks", "--no-checkout", "--", process.cwd(), checkout]);
    await git(["checkout", "--detach", row.revision], checkout);
    const changed = await git(["diff", "--name-only", policy.trustedRevision, row.revision], checkout);
    assert.equal(changed, policy.sourcePath, "The failure changed files outside the approved source.");
    await exec("npm", ["ci", "--ignore-scripts"], { cwd: checkout, timeout: 120000 });
    const { repository, workflow, branch, trustedRevision, ...contract } = policy;
    const manifestPath = join(output, "policy.json");
    await writeFile(manifestPath, JSON.stringify({ ...contract, revision: row.revision, repoRoot: checkout }));
    const { repair } = await runRepositoryRepairCase({ manifestPath, revision: row.revision, caseId: row.caseId });
    result = { ...result, repair, observed: row };
    if (repair.status === "verified") {
      const patch = resolve("runs", row.caseId, "repair.patch");
      await git(["apply", "--check", patch], checkout);
      await git(["apply", patch], checkout);
      const source = await readFile(join(checkout, policy.sourcePath));
      assert.equal(createHash("sha256").update(source).digest("hex"), repair.candidateSha256);
      const [current] = await scanWatchTargets([policy]);
      assert.equal(current.caseId, row.caseId, "The failed branch changed during repair.");
      await writeFile(join(output, "source.txt"), source);
      result = { status: "verified", observed: row, repair, sourcePath: policy.sourcePath };
    } else result = { ...result, reason: repair.reason };
  }
} catch (error) {
  result = { ...result, status: "held", reason: error.message.slice(0, 240) };
}
await writeFile(join(output, "receipt.json"), JSON.stringify(result, null, 2) + "\n");
const report = `# CI Night Doctor intake\n\nOutcome: **${result.status}**.\n\n${result.reason ?? "A protected repair candidate is ready for draft verification."}\n\n`;
await writeFile(join(output, "morning-report.md"), report);
if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, report);
console.log(result.status);
