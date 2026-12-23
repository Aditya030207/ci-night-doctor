import assert from "node:assert/strict";
import { execFile, execFileSync } from "node:child_process";
import { cp, mkdtemp, mkdir, readFile, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { loadRepairPolicy } from "../src/repository-policy.mjs";
import { prepareRepositoryRepair } from "../src/repository-repair.mjs";

async function fixture(t, { largeSource = false, testSource, buildSource } = {}) {
  const root = await realpath(await mkdtemp(join(tmpdir(), "repository-repair-test-")));
  t.after(() => rm(root, { recursive: true, force: true }));
  const repoRoot = join(root, "repo");
  await mkdir(join(repoRoot, "src"), { recursive: true });
  await mkdir(join(repoRoot, "tests"));
  await mkdir(join(repoRoot, "node_modules"));
  await writeFile(join(repoRoot, ".gitignore"), "node_modules/\n");
  await writeFile(join(repoRoot, "package.json"), JSON.stringify({
    name: "repair-fixture", private: true, type: "module",
    scripts: { test: "node --test --test-reporter=tap tests/quote.test.js", ...(buildSource ? { build: "node build.mjs" } : {}) },
  }));
  await writeFile(join(repoRoot, "package-lock.json"), '{"name":"repair-fixture","lockfileVersion":3,"packages":{}}');
  const sourcePath = "src/quote.js";
  const original = "export const fee = () => 99;\n" + (largeSource ? `// ${"source context ".repeat(1300)}\n` : "");
  await writeFile(join(repoRoot, sourcePath), original);
  const protectedPath = "tests/quote.test.js";
  const protectedTest = testSource ?? 'import test from "node:test";\nimport assert from "node:assert/strict";\nimport { fee } from "../src/quote.js";\nconsole.log("Unapproved fixture log text");\ntest("fee", () => assert.equal(fee(), 0));\n';
  await writeFile(join(repoRoot, protectedPath), protectedTest);
  if (buildSource) await writeFile(join(repoRoot, "build.mjs"), buildSource);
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

function changingResultTest(unstableFee, firstResult, laterResult) {
  return `import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fee } from "../src/quote.js";

test("fee", () => {
  let actual = fee();
  if (actual === ${unstableFee}) {
    const marker = join(process.env.TMPDIR, "protected-trial");
    actual = existsSync(marker) ? ${laterResult} : ${firstResult};
    writeFileSync(marker, "tested");
  }
  assert.equal(actual, 0);
});
`;
}

test("a confirmed failure becomes a verified patch without editing the checkout", async (t) => {
  const f = await fixture(t);
  const policy = await f.load();
  const stdout = t.mock.method(console, "log", () => {});
  const diagnostics = t.mock.method(console, "error", () => {});
  const worker = await prepareRepositoryRepair(policy, { edit: editor("export const fee = () => 0;\n") });
  const result = await worker.run();
  assert.equal(stdout.mock.callCount(), 0);
  assert.deepEqual(diagnostics.mock.calls.map(({ arguments: args }) => args), [["Tirion attempt 1: completed."]]);
  assert.equal(result.status, "verified", result.reason);
  assert.equal(result.revision, policy.revision);
  assert.deepEqual(result.verification, {
    baseline: Array(3).fill("expected_failure"),
    candidate: Array(3).fill("passed"),
  });
  assert.match(result.patch, /\+export const fee = \(\) => 0;/);
  assert.equal(await readFile(join(f.repoRoot, policy.sourcePath), "utf8"), f.original);
  assert.equal(await readFile(join(f.repoRoot, policy.protectedPaths[0]), "utf8"), f.protectedTest);
});

test("the watch command hands an approved failure to Omega and reuses the verified repair", async (t) => {
  const f = await fixture(t);
  const policy = await f.load();
  const root = join(f.repoRoot, "..");
  const app = join(root, "app");
  const watchlist = join(root, "watchlist.json");
  const setup = join(root, "mock-services.mjs");
  const tirion = join(root, "tirion-fixture.mjs");
  await mkdir(join(app, "scripts"), { recursive: true });
  await cp(fileURLToPath(new URL("../src", import.meta.url)), join(app, "src"), { recursive: true });
  await cp(fileURLToPath(new URL("./watch-ci.mjs", import.meta.url)), join(app, "scripts/watch-ci.mjs"));
  await symlink(fileURLToPath(new URL("../node_modules", import.meta.url)), join(app, "node_modules"), "dir");
  await writeFile(watchlist, JSON.stringify([
    { repository: "fixture/shipping", workflow: "ci.yml", branch: "main", repairManifest: "policy.json" },
    { repository: "fixture/dashboard", workflow: "ci.yml", branch: "main" },
  ]));
  await writeFile(setup, `
globalThis.fetch = async (url) => {
  const { hostname, pathname } = new URL(url);
  if (hostname === "127.0.0.1" && pathname === "/api/chat") {
    return Response.json({ message: { role: "assistant", content: "Review the protected shipping test." }, done: true });
  }
  if (hostname !== "api.github.com") throw new Error("Unexpected test request.");
  const repository = pathname.split("/").slice(2, 4).join("/");
  const revision = "${policy.revision}";
  if (pathname.endsWith("/git/ref/heads/main")) {
    return Response.json({ ref: "refs/heads/main", object: { sha: revision, type: "commit" } });
  }
  if (!pathname.endsWith("/actions/workflows/ci.yml/runs")) throw new Error("Unexpected test request.");
  const identity = { full_name: repository };
  return Response.json({ workflow_runs: [{
    head_sha: revision, head_branch: "main", event: "push", id: 42,
    path: ".github/workflows/ci.yml", status: "completed",
    conclusion: repository === "fixture/shipping" ? "failure" : "success",
    repository: identity, head_repository: identity,
  }] });
};
`);
  await writeFile(tirion, `#!/usr/bin/env node
import { writeFileSync } from "node:fs";
writeFileSync("src/quote.js", "export const fee = () => 0;\\n");
console.log(JSON.stringify({
  provider: "ollama", configured_model: "qwen3.5:4b", effective_model: "qwen3.5:4b",
  sandbox_degraded: false, approval_bypass: false, session_id: "sess_abc", outcome: { status: "completed" },
}));
`, { mode: 0o700 });
  const watch = () => promisify(execFile)(process.execPath, [
    "--import", setup, "scripts/watch-ci.mjs", watchlist, "--repair",
  ], { cwd: app, env: { PATH: process.env.PATH, TIRION_BIN: tirion }, timeout: 15_000 });
  const first = await watch();
  const { targets, repairs: [repair] } = JSON.parse(first.stdout);
  assert.deepEqual(targets.map(({ status }) => status), ["queued", "passed"]);
  const verification = { baseline: Array(3).fill("expected_failure"), candidate: Array(3).fill("passed") };
  assert.deepEqual(repair, { caseId: targets[0].caseId, status: "verified", reused: false, verification });
  const casePath = join(app, "runs", repair.caseId);
  const { checkpoint } = JSON.parse(await readFile(join(casePath, "checkpoint.json"), "utf8"));
  assert.deepEqual(checkpoint.state.nodes.repair.content.verification, verification);
  assert.match(await readFile(join(casePath, "repair.patch"), "utf8"), /\+export const fee = \(\) => 0;/);
  const second = await watch();
  assert.deepEqual(JSON.parse(second.stdout).repairs, [{ ...repair, reused: true }]);
  assert.doesNotMatch(second.stderr, /Tirion attempt/);
  assert.equal(await readFile(join(f.repoRoot, policy.sourcePath), "utf8"), f.original);
  assert.equal(await readFile(join(f.repoRoot, policy.protectedPaths[0]), "utf8"), f.protectedTest);
});

test("mixed baseline results hold the case before Tirion starts", async (t) => {
  const f = await fixture(t, { testSource: changingResultTest(99, 99, 0) });
  const policy = await f.load();
  let edits = 0;
  const worker = await prepareRepositoryRepair(policy, { edit: () => { edits++; } });
  const result = await worker.run();
  assert.equal(result.status, "held");
  assert.match(result.reason, /inconsistent protected test results/);
  assert.equal(edits, 0);
  assert.deepEqual(result.verification, { baseline: ["expected_failure", "passed"], candidate: [] });
  assert.equal(result.patch, undefined);
});

test("a candidate that passes once and fails on replay yields no patch", async (t) => {
  const f = await fixture(t, { testSource: changingResultTest(0, 0, 99) });
  const policy = await f.load();
  const worker = await prepareRepositoryRepair(policy, { edit: editor("export const fee = () => 0;\n") });
  const result = await worker.run();
  assert.equal(result.status, "held");
  assert.match(result.reason, /inconsistent protected test results/);
  assert.deepEqual(result.verification.candidate, ["passed", "expected_failure"]);
  assert.equal(result.patch, undefined);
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
  assert.equal(result.diagnostics.length, 1);
  assert.match(result.diagnostics[0].output, /replacement failure/);
  assert.ok(result.diagnostics[0].output.length <= 6000);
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

test("an invalid line range retries the read-only Tirion proposal on an opted-in small source", async (t) => {
  const previousProposals = process.env.NIGHT_DOCTOR_LINE_PROPOSALS;
  process.env.NIGHT_DOCTOR_LINE_PROPOSALS = "1";
  t.after(() => {
    if (previousProposals === undefined) delete process.env.NIGHT_DOCTOR_LINE_PROPOSALS;
    else process.env.NIGHT_DOCTOR_LINE_PROPOSALS = previousProposals;
  });
  const f = await fixture(t);
  const policy = await f.load();
  const proposalKey = (await prepareRepositoryRepair(policy)).key;
  delete process.env.NIGHT_DOCTOR_LINE_PROPOSALS;
  assert.notEqual((await prepareRepositoryRepair(policy)).key, proposalKey);
  process.env.NIGHT_DOCTOR_LINE_PROPOSALS = "1";
  const binary = join(f.repoRoot, "..", "tirion-inline-fixture.mjs");
  await writeFile(binary, `#!/usr/bin/env node
import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
const args = process.argv.slice(2);
const flag = (name) => args[args.indexOf(name) + 1];
const source = readFileSync("src/quote.js", "utf8");
const prompt = flag("--prompt");
assert.ok(prompt.includes("Maintainer observation: The protected fee test expects a free quote."));
assert.ok(prompt.includes("1| export const fee = () => 99;"));
assert.ok(source.startsWith("export const fee = () => 99;"));
assert.ok(!prompt.includes("Unapproved fixture log text"));
assert.ok(!args.includes("--resume"));
assert.ok(!args.includes("--allow-tool"));
assert.equal(flag("--mode"), "ask");
assert.equal(flag("--deny-tool"), "*");
assert.equal(flag("--shell-sandbox"), "required");
assert.equal(flag("--max-model-requests"), "4");
assert.equal(process.env.OLLAMA_NUM_CTX, "32768");
assert.equal(process.env.TIRION_TOOL_CHOICE, "none");
const marker = join(process.env.TIRION_HOME, "attempt");
const second = existsSync(marker);
if (!second) writeFileSync(marker, "first");
if (second) assert.ok(prompt.includes("previous proposal had an invalid edit format"));
const range = second ? "1-1" : "99-99";
console.log(JSON.stringify({
  provider: "ollama", configured_model: "qwen3.5:4b", effective_model: "qwen3.5:4b",
  outcome: { status: "completed" }, session_id: "sess_abc",
  sandbox_degraded: false, approval_bypass: false,
  final_text: ["EDIT " + range, "export const fee = () => 0;", "END"].join("\\n"),
  tools: { calls: 0 },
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
  assert.deepEqual(result.attempts.map(({ result, validation }) => ({ result, validation })), [
    { result: "invalid_proposal", validation: "range" },
    { result: "passed", validation: undefined },
  ]);
  assert.equal(await readFile(join(f.repoRoot, policy.sourcePath), "utf8"), f.original);
});


test("build preflight retries with source compiler locations while withholding raw logs", async (t) => {
  const f = await fixture(t, { buildSource: `import { readFileSync } from "node:fs";
if (readFileSync("src/quote.js", "utf8").includes("broken")) {
  console.error("Unapproved build log text");
  console.error("src/quote.js(2,16): error TS1109: Expression expected.");
  process.exit(2);
}
` });
  const policy = await f.load();
  let calls = 0;
  const edit = async (config, workspace, _home, _session, feedback) => {
    assert.doesNotMatch(feedback, /Unapproved (?:fixture|build) log text/);
    assert.equal(await readFile(join(workspace, config.sourcePath), "utf8"), f.original);
    if (calls++ === 0) return editor("export const fee = () => 0;\nconst broken = ;\n")(config, workspace);
    assert.match(feedback, /TS1109/);
    assert.match(feedback, /"line":2/);
    assert.match(feedback, /const broken =/);
    return editor("export const fee = () => 0;\n")(config, workspace);
  };
  const worker = await prepareRepositoryRepair(policy, { edit, buildPreflight: true });
  assert.notEqual(worker.key, (await prepareRepositoryRepair(policy, { edit })).key);
  const result = await worker.run();
  assert.equal(result.status, "verified", result.reason);
  assert.deepEqual(result.attempts.map(attempt => attempt.result), ["build_failed", "passed"]);
  assert.match(result.diagnostics[0].output, /Unapproved build log text/);
});
