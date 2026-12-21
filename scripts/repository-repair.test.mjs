import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, mkdir, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { loadRepairPolicy } from "../src/repository-policy.mjs";
import { prepareRepositoryRepair } from "../src/repository-repair.mjs";

async function fixture(t) {
  const root = await realpath(await mkdtemp(join(tmpdir(), "repository-repair-test-")));
  t.after(() => rm(root, { recursive: true, force: true }));
  const repoRoot = join(root, "repo");
  await mkdir(join(repoRoot, "src"), { recursive: true });
  await mkdir(join(repoRoot, "tests"));
  await mkdir(join(repoRoot, "node_modules"));
  await writeFile(join(repoRoot, ".gitignore"), "node_modules/\n");
  await writeFile(join(repoRoot, "package.json"), JSON.stringify({
    name: "repair-fixture", private: true, type: "module",
    scripts: { test: "node --test --test-reporter=tap tests/quote.test.js" },
  }));
  await writeFile(join(repoRoot, "package-lock.json"), '{"name":"repair-fixture","lockfileVersion":3,"packages":{}}');
  const sourcePath = "src/quote.js";
  const original = "export const fee = () => 99;\n";
  await writeFile(join(repoRoot, sourcePath), original);
  const protectedPath = "tests/quote.test.js";
  const protectedTest = 'import test from "node:test";\nimport assert from "node:assert/strict";\nimport { fee } from "../src/quote.js";\nconsole.log("Unapproved fixture log text");\ntest("fee", () => assert.equal(fee(), 0));\n';
  await writeFile(join(repoRoot, protectedPath), protectedTest);
  const git = (...args) => execFileSync("git", args, { cwd: repoRoot, encoding: "utf8" });
  git("init", "--quiet", "--template=");
  git("add", ".");
  git("-c", "user.name=Test Fixture", "-c", "user.email=fixture@example.invalid", "commit", "-qm", "Fixture");
  const manifest = {
    repoRoot, revision: git("rev-parse", "HEAD").trim(), sourcePath, protectedPaths: [protectedPath],
    testArgs: ["test"], failureNeedle: "99 !== 0", successNeedle: "# pass 1",
    observation: "The protected fee test expects a free quote.", maxChangedLines: 10,
  };
  const manifestPath = join(root, "policy.json");
  const load = async () => {
    await writeFile(manifestPath, JSON.stringify(manifest));
    return loadRepairPolicy(manifestPath);
  };
  return { repoRoot, original, protectedTest, manifest, load };
}

function editor(source) {
  return async (policy, candidateRoot) => {
    await writeFile(join(candidateRoot, policy.sourcePath), source);
    return {
      provider: "ollama", configured_model: "qwen3.5:4b", effective_model: "qwen3.5:4b",
      outcome: { status: "completed" }, session_id: "sess_abc", sandbox_degraded: false, approval_bypass: false,
    };
  };
}

test("a confirmed failure becomes a verified patch without editing the checkout", async (t) => {
  const f = await fixture(t);
  const policy = await f.load();
  const worker = await prepareRepositoryRepair(policy, { edit: editor("export const fee = () => 0;\n") });
  const result = await worker.run();
  assert.equal(result.status, "verified", result.reason);
  assert.equal(result.revision, policy.revision);
  assert.match(result.patch, /\+export const fee = \(\) => 0;/);
  assert.equal(await readFile(join(f.repoRoot, policy.sourcePath), "utf8"), f.original);
  assert.equal(await readFile(join(f.repoRoot, policy.protectedPaths[0]), "utf8"), f.protectedTest);
});

test("a failure without its expected evidence stops before the editor", async (t) => {
  const f = await fixture(t);
  f.manifest.failureNeedle = "different assertion";
  const policy = await f.load();
  const worker = await prepareRepositoryRepair(policy, { edit: () => assert.fail("Unexpected editor call") });
  const result = await worker.run();
  assert.equal(result.status, "held");
  assert.match(result.reason, /did not reproduce/);
});

test("a new failure resets the candidate and records both attempts", async (t) => {
  const f = await fixture(t);
  const policy = await f.load();
  let edits = 0;
  const worker = await prepareRepositoryRepair(policy, {
    async edit(config, workspace, _home, session, feedback) {
      assert.equal(session, undefined);
      assert.equal(await readFile(join(workspace, config.sourcePath), "utf8"), f.original);
      assert.ok(feedback.includes(JSON.stringify(config.failureNeedle)));
      assert.doesNotMatch(feedback, /Unapproved fixture log text/);
      if (edits++ === 0) return editor('export const fee = () => { throw new Error("replacement failure"); };\n')(config, workspace);
      assert.match(feedback, /different test failure and was discarded/);
      return editor("export const fee = () => 0;\n")(config, workspace);
    },
  });
  const result = await worker.run();
  assert.equal(result.status, "verified", result.reason);
  assert.deepEqual(result.attempts, [
    { attempt: 1, receipt: "completed", result: "different_failure" },
    { attempt: 2, receipt: "completed", result: "passed" },
  ]);
});

test("the confirmed assertion is supplied on the first attempt and after an unchanged failure", async (t) => {
  const f = await fixture(t);
  const policy = await f.load();
  const feedbacks = [];
  const worker = await prepareRepositoryRepair(policy, {
    async edit(config, workspace, _home, _session, feedback) {
      feedbacks.push(feedback);
      const source = feedbacks.length === 1
        ? f.original + "// attempt\n"
        : "export const fee = () => 0;\n";
      return editor(source)(config, workspace);
    },
  });
  const result = await worker.run();
  assert.equal(result.status, "verified", result.reason);
  assert.equal(feedbacks.length, 2);
  for (const feedback of feedbacks) {
    assert.ok(feedback.includes(JSON.stringify(policy.failureNeedle)));
    assert.doesNotMatch(feedback, /Unapproved fixture log text/);
  }
  assert.match(feedbacks[1], /same protected assertion is still failing/);
});
