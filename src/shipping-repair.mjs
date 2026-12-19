import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { lstat, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);
const sourcePath = "sample/src/quote.mjs";
const testPath = "sample/test/quote.test.mjs";
const correctComparison = "subtotalCents >= 5000";
const boundaryTest = "standard domestic shipping is free at exactly 5000 cents";
const localEnv = { PATH: process.env.PATH, TMPDIR: tmpdir() };
const tirionTimeoutMinutes = process.env.GITHUB_ACTIONS === "true" ? 18 : 3;

export const shippingObservation = "Controlled shipping fixture: a one-item domestic standard order at 5000 cents returned a 499-cent fee instead of a free quote. The four other shipping tests passed. Monetary values are integer cents.";

async function checkShipping(workspace, expectedFailure) {
  const options = { cwd: workspace, env: localEnv, timeout: 10000, maxBuffer: 64 * 1024 };
  try {
    const { stdout } = await run(process.execPath, ["--test", "--test-reporter=tap", testPath], options);
    return !expectedFailure && /^# pass 5$/m.test(stdout);
  } catch (error) {
    return expectedFailure && !error.killed && error.code === 1 &&
      /^# pass 4$/m.test(error.stdout) && /^# fail 1$/m.test(error.stdout) &&
      error.stdout.includes(`not ok 1 - ${boundaryTest}`);
  }
}

async function runTirion(command, workspace, home, followUp = false) {
  const prompt = followUp
    ? `Use the edit tool on the literal relative path ${sourcePath}. Change only the subtotal comparison so exactly 5000 cents qualifies. Finish after the tool writes the file.`
    : `Read the literal relative file ${sourcePath}, then use apply_patch or write_file on that same path. ${shippingObservation} Change only the subtotal predicate from exclusive to inclusive. Preserve every other byte. Finish after the tool writes the file.`;
  const args = [
    "--mode", "build", "--reasoning-effort", "off", "--access", "workspace",
    "--shell-sandbox", "required", "--prompt-permission-mode", "fail-on-ask",
    "--no-subagents", "--no-memory-auto-save", "--allow-tool", "read_slice",
    "--allow-tool", "apply_patch", "--allow-tool", "write_file", "--deny-tool", "shell",
    "--max-model-requests", "8", "--max-output-tokens", "1000", "--format", "result-json",
    ...(followUp ? ["--continue"] : []), "--prompt", prompt,
  ];
  let stdout;
  try {
    ({ stdout } = await run(command, args, {
      cwd: workspace,
      env: {
        ...localEnv,
        TIRION_HOME: home,
        TIRION_OFFLINE: "1",
        TIRION_BUILD_PROVIDER_PROFILE: "ollama",
        TIRION_BUILD_BASE_MODEL: "qwen3.5:4b",
        OLLAMA_HOST: "http://127.0.0.1:11434",
        OLLAMA_NUM_CTX: "32768",
      },
      timeout: tirionTimeoutMinutes * 60_000,
      maxBuffer: 256 * 1024,
    }));
  } catch (error) {
    if (error.killed) throw new Error(`Tirion timed out after ${tirionTimeoutMinutes} minutes.`);
    if (!error.stdout) throw new Error("Tirion closed before returning a usable local session receipt.");
    stdout = error.stdout;
  }
  const result = JSON.parse(stdout);
  if (result.provider !== "ollama" || result.effective_model !== "qwen3.5:4b") {
    throw new Error("The Tirion receipt did not confirm the expected local model.");
  }
  return result.effective_model;
}

async function readCandidate(workspace) {
  const expected = [[workspace, "sample"], [join(workspace, "sample"), "src"], [join(workspace, "sample/src"), "quote.mjs"]];
  for (const [directory, entryName] of expected) {
    const entries = await readdir(directory, { withFileTypes: true });
    const [entry] = entries;
    if (entries.length !== 1 || entry.name !== entryName || entry.isSymbolicLink()) {
      throw new Error("Tirion changed a path outside the shipping file.");
    }
  }
  const source = join(workspace, sourcePath);
  const entry = await lstat(source);
  if (!entry.isFile() || entry.size > 20000) throw new Error("Invalid shipping candidate.");
  return readFile(source, "utf8");
}

export async function prepareShippingRepair() {
  const [baseline, protectedTests] = await Promise.all([
    readFile(new URL(`../${sourcePath}`, import.meta.url), "utf8"),
    readFile(new URL(`../${testPath}`, import.meta.url), "utf8"),
  ]);
  return {
    key: createHash("sha256").update(JSON.stringify([baseline, protectedTests])).digest("hex"),
    expectedDigest: createHash("sha256").update(baseline).digest("hex"),
    run: () => repairShippingFixture(baseline, protectedTests),
  };
}

async function repairShippingFixture(baseline, protectedTests) {
  if (baseline.split(correctComparison).length !== 2) {
    return { status: "held", reason: "The trusted fixture no longer matches the demo boundary." };
  }
  const failing = baseline.replace(correctComparison, "subtotalCents > 5000");
  const scratch = await mkdtemp(join(tmpdir(), "ci-night-doctor-repair-"));
  const verifier = join(scratch, "verifier");
  const workspace = join(scratch, "candidate");
  const command = process.env.TIRION_BIN || "tirion";
  try {
    await mkdir(join(verifier, "sample/src"), { recursive: true, mode: 0o700 });
    await mkdir(join(verifier, "sample/test"), { recursive: true, mode: 0o700 });
    await writeFile(join(verifier, testPath), protectedTests);
    await writeFile(join(verifier, sourcePath), baseline);
    const baselinePassed = await checkShipping(verifier, false);
    await writeFile(join(verifier, sourcePath), failing);
    if (!baselinePassed || !await checkShipping(verifier, true)) {
      return { status: "held", reason: "Protected checks did not reproduce only the expected threshold failure." };
    }

    await mkdir(join(workspace, "sample/src"), { recursive: true, mode: 0o700 });
    await writeFile(join(workspace, sourcePath), failing, { mode: 0o600 });
    const home = join(scratch, "tirion-home");
    let model = await runTirion(command, workspace, home);
    let candidate = await readCandidate(workspace);
    if (candidate === failing) {
      model = await runTirion(command, workspace, home, true);
      candidate = await readCandidate(workspace);
    }
    if (candidate !== baseline) {
      return { status: "held", reason: "The candidate differed from the single approved boundary edit." };
    }
    await writeFile(join(verifier, sourcePath), candidate);
    if (!await checkShipping(verifier, false)) {
      return { status: "held", reason: "The candidate failed protected shipping checks." };
    }
    return {
      status: "verified",
      evidence: {
        baselinePassed: 5,
        failingPassed: 4,
        failingFailed: 1,
        candidatePassed: 5,
        subtotalCents: 5000,
        expectedFeeCents: 0,
        observedFeeCents: 499,
      },
      change: { file: sourcePath, before: "subtotalCents > 5000", after: correctComparison },
      model,
      sourceSha256: createHash("sha256").update(candidate).digest("hex"),
    };
  } catch (error) {
    const diagnostic = typeof error.stderr === "string"
      ? error.stderr.split("\n").find((line) => /^(error:|warning: the work stopped)/.test(line))
      : error.message;
    if (diagnostic) console.error(`Shipping repair: ${diagnostic.slice(0, 300)}`);
    return { status: "held", reason: "The offline repair or workspace validation failed." };
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}
