import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { cp, lstat, mkdtemp, readFile, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

const exec = promisify(execFile);

// Run broader checks in a disposable trusted checkout after Tirion exits.
export async function qualifyHostedCandidate({ repoRoot, revision, sourcePath, candidateSha256, patchPath, commands,
  testArgs, failureNeedle, successNeedle }) {
  const temporary = await mkdtemp(join(tmpdir(), "night-doctor-qualification-"));
  const checks = [];
  const verification = { baseline: [], candidate: [] };
  const env = { PATH: process.env.PATH, HOME: temporary, CI: "true", FORCE_COLOR: "0",
    npm_config_offline: "true", GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: "/dev/null" };
  const options = { cwd: temporary, env, timeout: 240_000, maxBuffer: 2 * 1024 * 1024 };
  try {
    assert.ok(Array.isArray(commands) && commands.length > 0);
    await exec("git", ["clone", "--local", "--no-hardlinks", "--no-checkout", "--template=", "--", repoRoot, "candidate"], options);
    options.cwd = join(temporary, "candidate");
    await exec("git", ["checkout", "--detach", revision], options);
    await cp(join(repoRoot, "node_modules"), join(options.cwd, "node_modules"), { recursive: true, verbatimSymlinks: true });
    const originalDigest = createHash("sha256").update(await readFile(join(options.cwd, sourcePath))).digest("hex");
    const originalMode = (await lstat(join(options.cwd, sourcePath))).mode;
    const intact = async (baseline = false) => {
      const { stdout } = await exec("git", ["diff", "--name-only", "HEAD"], options);
      assert.equal(stdout.trim(), baseline ? "" : sourcePath);
      const source = join(options.cwd, sourcePath);
      const entry = await lstat(source);
      assert.ok(entry.isFile() && entry.nlink === 1, "The approved source must remain a regular, unlinked file.");
      assert.equal(await realpath(source), join(await realpath(options.cwd), sourcePath),
        "The approved source must not traverse symbolic links.");
      assert.equal(entry.mode, originalMode, "The approved source mode changed during qualification.");
      assert.equal(createHash("sha256").update(await readFile(join(options.cwd, sourcePath))).digest("hex"), baseline ? originalDigest : candidateSha256);
    };
    const replay = async (baseline) => {
      if (!testArgs) return true;
      const expected = baseline ? "expected_failure" : "passed";
      for (let run = 0; run < 3; run++) {
        let status;
        try {
          const { stdout, stderr } = await exec("npm", testArgs, options);
          status = (stdout + stderr).includes(successNeedle) && !(stdout + stderr).includes(failureNeedle) ? "passed" : "unverified";
        } catch (error) {
          status = error.code === 1 && !error.killed && (String(error.stdout ?? "") + String(error.stderr ?? "")).includes(failureNeedle) ? "expected_failure" : "unverified";
        }
        verification[baseline ? "baseline" : "candidate"].push(status);
        await intact(baseline);
        if (status !== expected) return false;
      }
      return true;
    };
    if (!await replay(true)) return { status: "failed", checks, verification };
    await exec("git", ["apply", "--check", patchPath], options);
    await exec("git", ["apply", patchPath], options);
    await intact();
    if (!await replay(false)) return { status: "failed", checks, verification };
    for (const args of commands) {
      assert.ok(args.length === 1 && args[0] === "test" || args.length === 2 && args[0] === "run" && args[1] === "build");
      try {
        await exec("npm", args, options);
        await intact();
        checks.push({ command: ["npm", ...args], status: "passed" });
      } catch (error) {
        checks.push({ command: ["npm", ...args], status: "failed", output: String(error.stdout ?? "") + String(error.stderr ?? "") });
        return { status: "failed", checks, verification };
      }
    }
    return { status: "passed", checks, verification };
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
}
