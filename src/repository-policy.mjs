import { execFile } from "node:child_process";
import { lstat, readFile, realpath } from "node:fs/promises";
import { isAbsolute, join, resolve } from "node:path";
import { promisify } from "node:util";

const execute = promisify(execFile);
const controls = /[\u0000-\u001f\u007f]/;
const policyFields = ["repoRoot", "revision", "sourcePath", "protectedPaths", "testArgs",
  "failureNeedle", "successNeedle", "observation", "maxChangedLines"];

function boundedText(value, name, maxBytes) {
  if (typeof value !== "string" || !value.trim() || value.includes("\0") || Buffer.byteLength(value) > maxBytes) {
    throw new Error(`${name} must be nonempty text of at most ${maxBytes} bytes.`);
  }
  return value;
}

function relativeFile(value, name) {
  const path = boundedText(value, name, 512);
  if (path.includes("\\") || path.includes(":") || controls.test(path) || path.split("/").some((part) =>
    !part || part === "." || part === ".." || part.toLowerCase() === ".git")) {
    throw new Error(`${name} must be a safe relative POSIX file path.`);
  }
  return path;
}

function testArguments(value) {
  if (!Array.isArray(value) || !value.length || value.length > 64) {
    throw new Error("testArgs must contain between 1 and 64 npm arguments.");
  }
  const args = value.map((arg) => boundedText(arg, "testArgs entry", 1024));
  const isRun = args[0] === "run" && /^[a-zA-Z0-9_][a-zA-Z0-9_.:-]*$/.test(args[1] ?? "");
  const commandLength = isRun ? 2 : 1;
  if ((!isRun && args[0] !== "test") || (args.length > commandLength && args[commandLength] !== "--") ||
    args.some((arg) => controls.test(arg)) || Buffer.byteLength(JSON.stringify(args)) > 8192) {
    throw new Error("testArgs must name an npm test or run script, with script arguments following --.");
  }
  return args;
}

function isProtectedSource(path) {
  const parts = path.toLowerCase().split("/");
  const filename = parts.at(-1);
  return parts.some((part) => ["test", "tests", "__tests__"].includes(part)) ||
    /(?:^|[.-])(?:test|spec)\.[a-z0-9]+$/.test(filename) ||
    ["package.json", "package-lock.json", "npm-shrinkwrap.json", ".npmrc"].includes(filename) ||
    /^(?:playwright|vitest|jest)\.config\./.test(filename);
}

async function git(root, args) {
  try {
    const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_")));
    const { stdout } = await execute("git", ["--no-optional-locks", "--literal-pathspecs", "-c", "core.fsmonitor=false", "-C", root, ...args], {
      env, timeout: 15000, maxBuffer: 4 * 1024 * 1024,
    });
    return stdout;
  } catch {
    throw new Error("Could not verify the selected local Git repository.");
  }
}

async function trackedFile(root, path) {
  try {
    let current = root;
    const parts = path.split("/");
    for (const [index, part] of parts.entries()) {
      current = join(current, part);
      const entry = await lstat(current);
      if (index === parts.length - 1 ? !entry.isFile() : !entry.isDirectory()) {
        throw new Error("Invalid path component.");
      }
    }
    if (await realpath(current) !== current) throw new Error("Path escaped its repository.");
  } catch {
    throw new Error(`${path} must be a regular file inside repoRoot with no symbolic links.`);
  }
  const tracked = await git(root, ["ls-files", "--stage", "-z", "--", path]);
  const entry = /^(100644|100755) [0-9a-f]{40} 0\t([^\0]+)\0$/.exec(tracked);
  if (entry?.[2] !== path) throw new Error(`${path} must be tracked as a regular file.`);
}

export async function loadRepairPolicy(manifestPath) {
  let input;
  try {
    const entry = await lstat(manifestPath);
    if (!entry.isFile() || entry.size > 64 * 1024) throw new Error("Invalid manifest file.");
    input = JSON.parse(await readFile(manifestPath, "utf8"));
  } catch {
    throw new Error("Repair policy must be a regular JSON file of at most 64 KiB.");
  }
  if (!input || typeof input !== "object" || Array.isArray(input) ||
    Object.keys(input).length !== policyFields.length || policyFields.some((field) => !Object.hasOwn(input, field))) {
    throw new Error(`Repair policy must contain exactly these fields: ${policyFields.join(", ")}.`);
  }

  let repoRoot;
  try {
    if (typeof input.repoRoot !== "string" || !isAbsolute(input.repoRoot) || controls.test(input.repoRoot)) {
      throw new Error("Invalid root.");
    }
    repoRoot = await realpath(input.repoRoot);
    if (repoRoot !== resolve(input.repoRoot) || !(await lstat(repoRoot)).isDirectory()) {
      throw new Error("Invalid root.");
    }
  } catch {
    throw new Error("repoRoot must be an absolute path to an existing real directory with no symbolic links.");
  }
  if (typeof input.revision !== "string" || !/^[0-9a-f]{40}$/i.test(input.revision)) {
    throw new Error("revision must be a complete 40-character Git commit SHA.");
  }
  const revision = input.revision.toLowerCase();
  const sourcePath = relativeFile(input.sourcePath, "sourcePath");
  if (!Array.isArray(input.protectedPaths) || input.protectedPaths.length === 0 || input.protectedPaths.length > 100) {
    throw new Error("protectedPaths must list between 1 and 100 tracked files.");
  }
  const protectedPaths = input.protectedPaths.map((path) => relativeFile(path, "protectedPaths entry"));
  const distinct = new Set(protectedPaths.map((path) => path.toLowerCase()));
  if (distinct.size !== protectedPaths.length || distinct.has(sourcePath.toLowerCase()) || isProtectedSource(sourcePath)) {
    throw new Error("sourcePath must be separate from protected tests and test runner configuration; protectedPaths must be distinct.");
  }
  const testArgs = testArguments(input.testArgs);
  const failureNeedle = boundedText(input.failureNeedle, "failureNeedle", 1024);
  const successNeedle = boundedText(input.successNeedle, "successNeedle", 1024);
  if (failureNeedle === successNeedle) throw new Error("The failure and success evidence must be distinct literals.");
  const observation = boundedText(input.observation, "observation", 4000);
  const { maxChangedLines } = input;
  if (!Number.isSafeInteger(maxChangedLines) || maxChangedLines < 1 || maxChangedLines > 200) {
    throw new Error("maxChangedLines must be an integer between 1 and 200.");
  }

  const gitRoot = (await git(repoRoot, ["rev-parse", "--show-toplevel"])).trimEnd();
  if (await realpath(gitRoot) !== repoRoot) throw new Error("repoRoot must be the root of the selected Git worktree.");
  if ((await git(repoRoot, ["rev-parse", "HEAD"])).trim() !== revision) {
    throw new Error("The selected repository HEAD does not match revision. Approve the current revision before repairing.");
  }
  const index = await git(repoRoot, ["ls-files", "-v", "-z"]);
  if (index.split("\0").some((entry) => /^[a-zS] /.test(entry))) {
    throw new Error("The selected Git index hides tracked changes. Clear skip-worktree or assume-unchanged flags before repair.");
  }
  const status = await git(repoRoot, ["status", "--porcelain=v1", "-z", "--untracked-files=all", "--ignore-submodules=none"]);
  if (status) throw new Error("The selected repository must have a clean worktree and index before repair.");
  await Promise.all([...new Set([sourcePath, "package.json", "package-lock.json", ...protectedPaths])].map((path) => trackedFile(repoRoot, path)));

  return { repoRoot, revision, sourcePath, protectedPaths, testArgs, failureNeedle, successNeedle, observation, maxChangedLines };
}
