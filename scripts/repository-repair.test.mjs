import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, mkdir, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { loadRepairPolicy } from "../src/repository-policy.mjs";
import { prepareRepositoryRepair } from "../src/repository-repair.mjs";

async function fixture(t, { largeSource = false } = {}) {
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
  const original = "export const fee = () => 99;\n" + (largeSource ? `// ${"source context ".repeat(1300)}\n` : "");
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

test("discards an oversized edit in the approved file and retries from the original", async (t) => {
  const f = await fixture(t);
  const policy = await f.load();
  let edits = 0;
  const worker = await prepareRepositoryRepair(policy, {
    async edit(config, workspace, _home, session, feedback) {
      assert.equal(session, undefined);
      assert.equal(await readFile(join(workspace, config.sourcePath), "utf8"), f.original);
      if (edits++ === 0) return editor(f.original + "// excessive edit\n".repeat(20))(config, workspace);
      assert.match(feedback, /above the approved limit of 10, and was discarded/);
      return editor("export const fee = () => 0;\n")(config, workspace);
    },
  });
  const result = await worker.run();
  assert.equal(result.status, "verified", result.reason);
  assert.deepEqual(result.attempts, [
    { attempt: 1, receipt: "completed", result: "scope_rejected", changedLines: 20 },
    { attempt: 2, receipt: "completed", result: "passed" },
  ]);
});

test("the Tirion command enables scoped search and records a stopped turn before retrying", async (t) => {
  const f = await fixture(t);
  const policy = await f.load();
  const binary = join(f.repoRoot, "..", "tirion-fixture.mjs");
  await writeFile(binary, `#!/usr/bin/env node
import assert from "node:assert/strict";
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
const args = process.argv.slice(2);
const flag = (name) => args[args.indexOf(name) + 1];
assert.deepEqual(args.flatMap((arg, i) => arg === "--allow-tool" ? [args[i + 1]] : []), ["glob", "grep", "symbol_outline", "read_slice", "resolve_edit_failure", "apply_patch"]);
assert.equal(flag("--deny-tool"), "shell");
assert.equal(flag("--shell-sandbox"), "required");
assert.equal(flag("--prompt-permission-mode"), "fail-on-ask");
assert.equal(flag("--max-model-requests"), "16");
assert.equal(process.env.TIRION_BUILD_BASE_MODEL, "qwen3.5:9b-q4_K_M");
assert.ok(flag("--prompt").includes("The protected fee test expects a free quote."));
assert.ok(!args.includes("--resume"));
const marker = join(process.env.TIRION_HOME, "attempt");
const second = existsSync(marker);
if (second) writeFileSync("src/quote.js", "export const fee = () => 0;\\n");
else writeFileSync(marker, "first");
console.log(JSON.stringify({
  provider: "ollama", configured_model: process.env.TIRION_BUILD_BASE_MODEL, effective_model: process.env.TIRION_BUILD_BASE_MODEL,
  sandbox_degraded: false, approval_bypass: false, session_id: "sess_abc",
  outcome: second ? { status: "completed" } : { status: "incomplete", reason: "recovery_exhausted" },
  model_steps: second ? 3 : 8, tools: { denials: second ? 0 : 2 },
}));
`, { mode: 0o700 });
  const previous = process.env.TIRION_BIN;
  t.after(() => {
    if (previous === undefined) delete process.env.TIRION_BIN;
    else process.env.TIRION_BIN = previous;
  });
  process.env.TIRION_BIN = binary;
  const worker = await prepareRepositoryRepair(policy, { model: "qwen3.5:9b-q4_K_M" });
  assert.notEqual(worker.key, (await prepareRepositoryRepair(policy, { model: "qwen3.5:4b" })).key);
  await assert.rejects(prepareRepositoryRepair(policy, { model: "unapproved-model" }), /supported local/);
  const result = await worker.run();
  assert.equal(result.status, "verified", result.reason);
  assert.equal(result.model, "qwen3.5:9b-q4_K_M");
  assert.deepEqual(result.attempts, [
    { attempt: 1, receipt: "incomplete", stopReason: "recovery_exhausted", modelSteps: 8, deniedTools: 2, result: "unchanged" },
    { attempt: 2, receipt: "completed", modelSteps: 3, deniedTools: 0, result: "passed" },
  ]);
});

test("moderately large approved files give Tirion full source context in fresh bounded turns", async (t) => {
  const f = await fixture(t, { largeSource: true });
  const policy = await f.load();
  const binary = join(f.repoRoot, "..", "tirion-inline-fixture.mjs");
  await writeFile(binary, `#!/usr/bin/env node
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
const args = process.argv.slice(2);
const flag = (name) => args[args.indexOf(name) + 1];
const source = readFileSync("src/quote.js", "utf8");
const prompt = flag("--prompt");
assert.ok(prompt.includes("Maintainer's bug description: The protected fee test expects a free quote."));
assert.ok(prompt.includes(source));
assert.ok(prompt.includes(createHash("sha256").update(source).digest("hex")));
assert.ok(!prompt.includes("Unapproved fixture log text"));
assert.ok(!args.includes("--resume"));
assert.deepEqual(args.flatMap((arg, i) => arg === "--allow-tool" ? [args[i + 1]] : []), ["read_slice", "apply_patch", "resolve_edit_failure"]);
assert.equal(flag("--deny-tool"), "shell");
assert.equal(flag("--shell-sandbox"), "required");
assert.equal(flag("--max-output-tokens"), "2200");
assert.equal(process.env.OLLAMA_NUM_CTX, "65536");
const marker = join(process.env.TIRION_HOME, "attempt");
if (existsSync(marker)) writeFileSync("src/quote.js", source.replace("99", "0"));
else writeFileSync(marker, "first");
console.log(JSON.stringify({
  provider: "ollama", configured_model: "qwen3.5:4b", effective_model: "qwen3.5:4b",
  outcome: { status: "completed" }, session_id: "sess_abc",
  sandbox_degraded: false, approval_bypass: false,
}));
`, { mode: 0o700 });
  const previous = process.env.TIRION_BIN;
  t.after(() => {
    if (previous === undefined) delete process.env.TIRION_BIN;
    else process.env.TIRION_BIN = previous;
  });
  process.env.TIRION_BIN = binary;
  const worker = await prepareRepositoryRepair(policy);
  const result = await worker.run();
  assert.equal(result.status, "verified", result.reason);
  assert.deepEqual(result.attempts.map((attempt) => attempt.result), ["unchanged", "passed"]);
  assert.equal(await readFile(join(f.repoRoot, policy.sourcePath), "utf8"), f.original);
});
