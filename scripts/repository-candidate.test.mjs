import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { promisify } from "node:util";
import { applyLineProposal, createCandidateWorkspace, readCandidate } from "../src/repository-candidate.mjs";

const run = promisify(execFile);
const original = "export const first = 1;\nexport const second = 2;\n";
const fixed = original.replace("first = 1", "first = 3");

const proposalBlock = (range, after) => `EDIT ${range}\n${after}\nEND`;

test("applies disjoint line edits against the original source with literal bytes", () => {
  const last = proposalBlock("2-2", 'export const second = "$&";');
  const first = proposalBlock("1-1", "export const first = 3;");
  assert.deepEqual(applyLineProposal(original, `${last}\n\n${first}`), {
    candidate: 'export const first = 3;\nexport const second = "$&";\n',
  });
  assert.deepEqual(applyLineProposal("a\r\nb\r\n", proposalBlock("1-1", "c")), { candidate: "c\r\nb\r\n" });
  const fenced = ["Proposed change", "EDIT 2-2", "```js", "export const second = 4;", "```", "End of proposal"].join("\n");
  assert.deepEqual(applyLineProposal(original, fenced), { candidate: "export const first = 1;\nexport const second = 4;\n" });
  assert.deepEqual(applyLineProposal(original, "INSERT AFTER 1\n// Added\nEND"), {
    candidate: "export const first = 1;\n// Added\nexport const second = 2;\n",
  });
});

test("rejects malformed, out-of-bounds and overlapping proposals", () => {
  assert.deepEqual(applyLineProposal(original, "arbitrary proposal"), { invalid: "format" });
  assert.deepEqual(applyLineProposal(original, "EDIT 1-1\nunterminated"), { invalid: "format" });
  assert.deepEqual(applyLineProposal(original, proposalBlock("3-3", "bad")), { invalid: "range" });
  const wide = proposalBlock("1-2", "one");
  const narrow = proposalBlock("2-2", "two");
  assert.deepEqual(applyLineProposal(original, `${wide}\n${narrow}`), { invalid: "overlap" });
  assert.deepEqual(applyLineProposal(original, `${wide}\nINSERT AFTER 1\nthree\nEND`), { invalid: "overlap" });
});

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), "night-shift-candidate-test-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const repoRoot = join(root, "repository");
  const temporaryRoot = join(root, "workspace");
  const sourcePath = "src/core/feature.mjs";
  await mkdir(join(repoRoot, "src/core"), { recursive: true });
  await mkdir(temporaryRoot);
  await writeFile(join(repoRoot, sourcePath), original);
  await writeFile(join(repoRoot, "README.md"), "Unrelated tracked content.\n");
  const git = (...args) => run("git", args, { cwd: repoRoot });
  await git("init", "--quiet", "--template=");
  await git("add", "--", sourcePath, "README.md");
  await git("-c", "user.name=Test Fixture", "-c", "user.email=fixture@example.invalid",
    "-c", "commit.gpgsign=false", "-c", "core.hooksPath=/dev/null",
    "commit", "--quiet", "-m", "Synthetic test fixture");
  const { stdout: revision } = await git("rev-parse", "HEAD");
  const policy = { repoRoot, sourcePath, revision: revision.trim(), maxChangedLines: 2 };
  return { policy, temporaryRoot };
}

async function prepare(t) {
  const { policy, temporaryRoot } = await fixture(t);
  const workspace = await createCandidateWorkspace(policy, temporaryRoot);
  return { policy, ...workspace, file: join(workspace.candidateRoot, policy.sourcePath) };
}

test("candidate contains only the approved source and starts with an empty Git history", async (t) => {
  const workspace = await prepare(t);
  const { candidateRoot, policy, file } = workspace;
  assert.deepEqual((await readdir(candidateRoot)).sort(), [".git", "src"]);
  assert.deepEqual(await readdir(join(candidateRoot, "src")), ["core"]);
  assert.deepEqual(await readdir(join(candidateRoot, "src/core")), ["feature.mjs"]);
  assert.equal(await readFile(file, "utf8"), original);
  assert.equal(workspace.original, original);
  await assert.rejects(run("git", ["rev-parse", "--verify", "HEAD"], { cwd: candidateRoot }));
  await writeFile(file, fixed);
  assert.deepEqual(await readCandidate(policy, candidateRoot, original), { candidate: fixed, changedLines: 2 });
  assert.equal(await readFile(join(policy.repoRoot, policy.sourcePath), "utf8"), original);
});

test("rejects an extra path outside the approved file", async (t) => {
  const { policy, candidateRoot, file } = await prepare(t);
  await writeFile(file, fixed);
  await writeFile(join(candidateRoot, "src", "unexpected.mjs"), "export const other = 42;\n");
  await assert.rejects(readCandidate(policy, candidateRoot, original), /outside the approved source/);
});

test("rejects symlinks in place of the source", async (t) => {
  const { policy, candidateRoot, file } = await prepare(t);
  await rm(file);
  await symlink(join(policy.repoRoot, policy.sourcePath), file);
  await assert.rejects(readCandidate(policy, candidateRoot, original), /outside the approved source/);
});

test("rejects symbolic links in candidate directories", async (t) => {
  const { policy, candidateRoot } = await prepare(t);
  const directory = join(candidateRoot, "src");
  await rm(directory, { recursive: true });
  await symlink(join(policy.repoRoot, "src"), directory);
  await assert.rejects(readCandidate(policy, candidateRoot, original), /outside the approved source/);
});

test("rejects a candidate larger than the source limit", async (t) => {
  const { policy, candidateRoot, file } = await prepare(t);
  await writeFile(file, Buffer.alloc(256 * 1024 + 1, "x"));
  await assert.rejects(readCandidate(policy, candidateRoot, original), /at most 256 KiB/);
});

test("rejects a candidate with no edit", async (t) => {
  const { policy, candidateRoot } = await prepare(t);
  await assert.rejects(readCandidate(policy, candidateRoot, original), /did not change/);
});

test("rejects a candidate beyond the changed-line cap", async (t) => {
  const { policy, candidateRoot, file } = await prepare(t);
  await writeFile(file, fixed.replace("second = 2", "second = 4"));
  await assert.rejects(readCandidate(policy, candidateRoot, original), /changed-line limit/);
});

test("rejects a dirty or mismatched input repository", async (t) => {
  const { policy, temporaryRoot } = await fixture(t);
  await assert.rejects(createCandidateWorkspace({ ...policy, revision: "a".repeat(40) }, temporaryRoot), /clean at the approved revision/);
  await writeFile(join(policy.repoRoot, policy.sourcePath), fixed);
  await assert.rejects(createCandidateWorkspace(policy, temporaryRoot), /clean at the approved revision/);
});

test("rejects unsafe source paths", async (t) => {
  const { policy, temporaryRoot } = await fixture(t);
  for (const sourcePath of ["../secret", "/absolute", "src/..", ".git/config", "src\\outside"]) {
    await assert.rejects(createCandidateWorkspace({ ...policy, sourcePath }, temporaryRoot), /safe relative source path/);
  }
});
