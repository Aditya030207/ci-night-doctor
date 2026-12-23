import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { cp, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

const exec = promisify(execFile);

// Run broader checks in a disposable trusted checkout after Tirion exits.
export async function qualifyHostedCandidate({ repoRoot, revision, sourcePath, candidateSha256, patchPath, commands }) {
  const temporary = await mkdtemp(join(tmpdir(), "night-doctor-qualification-"));
  const checks = [];
  const env = { PATH: process.env.PATH, HOME: temporary, CI: "true", FORCE_COLOR: "0",
    npm_config_offline: "true", GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: "/dev/null" };
  const options = { cwd: temporary, env, timeout: 240_000, maxBuffer: 2 * 1024 * 1024 };
  try {
    assert.ok(Array.isArray(commands) && commands.length > 0);
    await exec("git", ["clone", "--local", "--no-hardlinks", "--no-checkout", "--template=", "--", repoRoot, "candidate"], options);
    options.cwd = join(temporary, "candidate");
    await exec("git", ["checkout", "--detach", revision], options);
    await cp(join(repoRoot, "node_modules"), join(options.cwd, "node_modules"), { recursive: true, verbatimSymlinks: true });
    await exec("git", ["apply", "--check", patchPath], options);
    await exec("git", ["apply", patchPath], options);
    const intact = async () => {
      const { stdout } = await exec("git", ["diff", "--name-only", "HEAD"], options);
      assert.equal(stdout.trim(), sourcePath);
      assert.equal(createHash("sha256").update(await readFile(join(options.cwd, sourcePath))).digest("hex"), candidateSha256);
    };
    await intact();
    for (const args of commands) {
      assert.ok(args.length === 1 && args[0] === "test" || args.length === 2 && args[0] === "run" && args[1] === "build");
      try {
        await exec("npm", args, options);
        await intact();
        checks.push({ command: ["npm", ...args], status: "passed" });
      } catch (error) {
        checks.push({ command: ["npm", ...args], status: "failed", output: String(error.stdout ?? "") + String(error.stderr ?? "") });
        return { status: "failed", checks };
      }
    }
    return { status: "passed", checks };
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
}
