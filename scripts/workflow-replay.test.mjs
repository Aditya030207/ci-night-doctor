import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { appendFileSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { runLocalCase } from "../src/workflow.mjs";

const observation = "Shipping check expected a free quote at 5000 cents and received a fee.";
const attempts = "calls.log";

function fixtureProvider(dir) {
  return {
    id: "proof-scripted",
    supports: ["text"],
    async generate(request) {
      const text = request.messages.map((message) => message.content).join(" ");
      const role = text.includes("next action") && text.includes("Original observation:") ? "handover" : "triage";
      appendFileSync(join(dir, attempts), role + "\n");
      return {
        content: role === "triage" ? "The free shipping threshold assertion failed." : "Reproduce the threshold mismatch.",
      };
    },
  };
}

if (process.argv[2] === "--interrupt") {
  const stateDir = process.argv[3];
  await runLocalCase({
    observation,
    stateDir,
    provider: fixtureProvider(stateDir),
    onCheckpoint(checkpoint) {
      if (checkpoint.phase === "after_superstep" && checkpoint.nextNodeIds.includes("handover")) {
        process.kill(process.pid, "SIGKILL");
      }
    },
  });
} else {
  test("restarts after a real interruption and never repeats completed triage", { timeout: 15000 }, async (t) => {
    const stateDir = mkdtempSync(join(tmpdir(), "night-doctor-checkpoint-"));
    t.after(() => rmSync(stateDir, { recursive: true, force: true }));
    const child = spawn(process.execPath, [fileURLToPath(import.meta.url), "--interrupt", stateDir], {
      stdio: "inherit",
    });
    t.after(() => child.kill());
    const [code, signal] = await once(child, "exit");
    assert.equal(code, null);
    assert.equal(signal, "SIGKILL");
    assert.equal(readFileSync(join(stateDir, attempts), "utf8"), "triage\n");

    const options = { observation, stateDir, provider: fixtureProvider(stateDir) };
    const run = await runLocalCase(options);
    assert.equal(run.status, "succeeded");
    assert.match(JSON.stringify(run.output), /Reproduce the threshold mismatch/);
    assert.equal(readFileSync(join(stateDir, attempts), "utf8"), "triage\nhandover\n");

    const reused = await runLocalCase(options);
    assert.equal(reused.reused, true);
    assert.deepEqual(reused.output, run.output);
    assert.equal(readFileSync(join(stateDir, attempts), "utf8"), "triage\nhandover\n");
    await assert.rejects(runLocalCase({ ...options, observation: "Different evidence" }), /different observation/);
  });
}
