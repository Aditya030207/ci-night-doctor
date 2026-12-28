import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { qualifyHostedCandidate } from "../src/hosted-candidate.mjs";

async function fixture(t, buildable) {
  const root = await mkdtemp(join(tmpdir(), "hosted-qualification-test-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const repoRoot = join(root, "repository");
  await mkdir(join(repoRoot, "src"), { recursive: true });
  await mkdir(join(repoRoot, "node_modules"));
  await writeFile(join(repoRoot, ".gitignore"), "node_modules/\n");
  await writeFile(join(repoRoot, "package.json"), JSON.stringify({ type: "module", scripts: {
    test: "node protected.mjs", build: "node build.mjs",
  } }));
  await writeFile(join(repoRoot, "protected.mjs"), "import assert from 'node:assert/strict'; import { answer } from './src/source.mjs'; assert.equal(answer, 42); console.log('unit passed');\n");
  await writeFile(join(repoRoot, "build.mjs"), "import assert from 'node:assert/strict'; import { output } from './src/source.mjs'; assert.equal(typeof output, 'string');\n");
  const original = "export const answer = 0;\nexport const output = 'valid';\n";
  await writeFile(join(repoRoot, "src/source.mjs"), original);
  const git = (...args) => execFileSync("git", ["-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", ...args], { cwd: repoRoot, encoding: "utf8" });
  git("init", "-q"); git("add", "."); git("commit", "-qm", "Protected baseline");
  const revision = git("rev-parse", "HEAD").trim();
  const candidate = `export const answer = 42;\nexport const output = ${buildable ? "'valid'" : "null"};\n`;
  await writeFile(join(repoRoot, "src/source.mjs"), candidate);
  const patchPath = join(root, "candidate.patch");
  await writeFile(patchPath, git("diff"));
  git("restore", "src/source.mjs");
  return { original, repoRoot, revision, sourcePath: "src/source.mjs", patchPath,
    candidateSha256: createHash("sha256").update(candidate).digest("hex"), commands: [["test"], ["run", "build"]] };
}

test("a unit-green candidate is held when the full build fails", async (t) => {
  const policy = await fixture(t, false);
  const result = await qualifyHostedCandidate(policy);
  assert.equal(result.status, "failed");
  assert.deepEqual(result.checks.map(check => check.status), ["passed", "failed"]);
  assert.equal(await readFile(join(policy.repoRoot, policy.sourcePath), "utf8"), policy.original);
});

test("full qualification requires the tested source digest and preserves the baseline", async (t) => {
  const policy = await fixture(t, true);
  assert.equal((await qualifyHostedCandidate(policy)).status, "passed");
  await assert.rejects(qualifyHostedCandidate({ ...policy, candidateSha256: "0".repeat(64) }), /strictly equal/);
  assert.equal(await readFile(join(policy.repoRoot, policy.sourcePath), "utf8"), policy.original);
});


test("restored candidates replay three baseline failures and three candidate passes", async (t) => {
  const policy = await fixture(t, true);
  const result = await qualifyHostedCandidate({ ...policy, testArgs: ["test"],
    failureNeedle: "Expected values to be strictly equal", successNeedle: "unit passed" });
  assert.equal(result.status, "passed");
  assert.deepEqual(result.verification, {
    baseline: Array(3).fill("expected_failure"), candidate: Array(3).fill("passed"),
  });
});

test("qualification rejects a build replacing the source with an identical symlink", async (t) => {
  const policy = await fixture(t, true);
  await writeFile(join(policy.repoRoot, "build.mjs"), `import { readFileSync, writeFileSync, unlinkSync, symlinkSync } from 'node:fs';
const source = 'src/source.mjs';
writeFileSync('source-copy.mjs', readFileSync(source));
unlinkSync(source);
symlinkSync('../source-copy.mjs', source);
`);
  execFileSync("git", ["add", "build.mjs"], { cwd: policy.repoRoot });
  execFileSync("git", ["-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", "commit", "-qm", "Build replacement fixture"], { cwd: policy.repoRoot });
  policy.revision = execFileSync("git", ["rev-parse", "HEAD"], { cwd: policy.repoRoot, encoding: "utf8" }).trim();
  const result = await qualifyHostedCandidate(policy);
  assert.equal(result.status, "failed");
  assert.deepEqual(result.checks.map(check => check.status), ["passed", "failed"]);
  assert.equal(await readFile(join(policy.repoRoot, policy.sourcePath), "utf8"), policy.original);
});
