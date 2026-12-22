import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { loadRepairPolicy } from "../src/repository-policy.mjs";

function fixture(t) {
  const directory = realpathSync(mkdtempSync(join(tmpdir(), "night-doctor-policy-")));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const repoRoot = join(directory, "repo");
  const manifest = join(directory, "policy.json");
  mkdirSync(join(repoRoot, "src"), { recursive: true });
  mkdirSync(join(repoRoot, "tests"));
  writeFileSync(join(repoRoot, "src/app.mjs"), "export const ready = false;\n");
  writeFileSync(join(repoRoot, "tests/app.test.mjs"), "// test fixture\n");
  writeFileSync(join(repoRoot, "package.json"), '{"scripts":{"test":"node --test"}}\n');
  writeFileSync(join(repoRoot, "package-lock.json"), '{"lockfileVersion":3,"packages":{}}\n');
  const git = (...args) => execFileSync("git", ["-C", repoRoot, ...args], { encoding: "utf8" }).trim();
  git("init", "--quiet");
  git("add", ".");
  git("-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", "commit", "--quiet", "-m", "Create policy fixture");
  const policy = {
    repoRoot,
    revision: git("rev-parse", "HEAD"),
    sourcePath: "src/app.mjs",
    protectedPaths: ["tests/app.test.mjs", "package.json"],
    testArgs: ["run", "test", "--", "--test-name-pattern", "expected result"],
    failureNeedle: "expected true",
    successNeedle: "1 passed",
    observation: "The ready flag must be true.",
    maxChangedLines: 12,
  };
  const load = (changes = {}) => {
    writeFileSync(manifest, JSON.stringify({ ...policy, ...changes }));
    return loadRepairPolicy(manifest);
  };
  return { directory, repoRoot, manifest, git, policy, load };
}

test("a maintainer policy pins an exact clean repository and tracked files", async (t) => {
  const { policy, load } = fixture(t);
  assert.deepEqual(await load(), policy);
  assert.deepEqual(await load({ revision: policy.revision.toUpperCase() }), policy);
  const { testArgs } = await load({ testArgs: ["test", "--", "--test-name-pattern", "expected result"] });
  assert.deepEqual(testArgs, ["test", "--", "--test-name-pattern", "expected result"]);
});

test("the policy rejects changes to its pinned revision, tracked files and index", async (t) => {
  const { repoRoot, git, load } = fixture(t);
  await assert.rejects(load({ revision: "0".repeat(40) }), /HEAD does not match/);
  writeFileSync(join(repoRoot, "tests/app.test.mjs"), "// modified\n");
  await assert.rejects(load(), /clean worktree and index/);
  git("add", "tests/app.test.mjs");
  await assert.rejects(load(), /clean worktree and index/);
  git("reset", "--quiet", "HEAD", "--", "tests/app.test.mjs");
  git("checkout", "--", "tests/app.test.mjs");
  git("update-index", "--assume-unchanged", "tests/app.test.mjs");
  await assert.rejects(load(), /index hides tracked changes/);
  git("update-index", "--no-assume-unchanged", "tests/app.test.mjs");
  git("update-index", "--skip-worktree", "src/app.mjs");
  await assert.rejects(load(), /index hides tracked changes/);
});

test("paths are contained, regular and tracked; test files and runner configuration stay protected", async (t) => {
  const { directory, repoRoot, git, load } = fixture(t);
  for (const path of ["../something", "/src/app.mjs", "src/../app.mjs", "src\\app.mjs", "src/.git/config", "./src/app.mjs"]) {
    await assert.rejects(load({ sourcePath: path }), /safe relative POSIX/);
  }
  await assert.rejects(load({ protectedPaths: ["src/app.mjs"] }), /separate from protected tests/);
  await assert.rejects(load({ protectedPaths: ["tests/app.test.mjs", "tests/app.test.mjs"] }), /must be distinct/);
  await assert.rejects(load({ sourcePath: "tests/app.test.mjs", protectedPaths: ["package.json"] }), /protected tests/);
  await assert.rejects(load({ sourcePath: "package.json", protectedPaths: ["tests/app.test.mjs"] }), /runner configuration/);

  writeFileSync(join(repoRoot, "src/untracked.mjs"), "// untracked\n");
  await assert.rejects(load({ sourcePath: "src/untracked.mjs" }), /clean worktree/);
  rmSync(join(repoRoot, "src/untracked.mjs"));
  await assert.rejects(load({ sourcePath: "src" }), /regular file inside/);
  const external = join(directory, "outside");
  mkdirSync(external);
  writeFileSync(join(external, "external.mjs"), "// outside\n");
  symlinkSync(join(external, "external.mjs"), join(repoRoot, "src/link.mjs"));
  symlinkSync(external, join(repoRoot, "linked"), "dir");
  git("add", "src/link.mjs", "linked");
  git("-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", "commit", "--quiet", "-m", "Track symlinks");
  const revision = git("rev-parse", "HEAD");
  for (const path of ["src/link.mjs", "linked/external.mjs"]) {
    await assert.rejects(load({ revision, sourcePath: path }), /no symbolic links/);
  }
  symlinkSync(repoRoot, join(directory, "alias"), "dir");
  await assert.rejects(load({ revision, repoRoot: join(directory, "alias") }), /real directory/);
  await assert.rejects(load({ revision, repoRoot: join(repoRoot, "src") }), /root of the selected Git worktree/);
});

test("the manifest explicitly bounds npm arguments, evidence and the edit", async (t) => {
  const { load, manifest } = fixture(t);
  for (const args of [[], ["exec", "command"], ["run"], ["run", "test", "--prefix", "other"], ["test", "--", "\0"]]) {
    await assert.rejects(load({ testArgs: args }), /testArgs/);
  }
  await assert.rejects(load({ failureNeedle: "" }), /failureNeedle/);
  await assert.rejects(load({ successNeedle: "expected true" }), /distinct literals/);
  await assert.rejects(load({ observation: "x".repeat(4001) }), /observation/);
  await assert.rejects(load({ maxChangedLines: 0 }), /maxChangedLines/);
  await assert.rejects(load({ maxChangedLines: 201 }), /maxChangedLines/);
  await assert.rejects(load({ revision: "HEAD" }), /complete 40-character/);
  writeFileSync(manifest, "{}");
  await assert.rejects(loadRepairPolicy(manifest), /exactly these fields/);
});
