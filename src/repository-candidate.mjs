import { execFile } from "node:child_process";
import { constants } from "node:fs";
import { lstat, mkdir, mkdtemp, open, readdir, rm, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join } from "node:path";
import { TextDecoder, promisify } from "node:util";

const run = promisify(execFile);
const maximumSourceBytes = 256 * 1024;
const gitEnv = {
  PATH: process.env.PATH,
  GIT_CONFIG_NOSYSTEM: "1",
  GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_OPTIONAL_LOCKS: "0",
  GIT_TERMINAL_PROMPT: "0",
  GIT_LITERAL_PATHSPECS: "1",
  LC_ALL: "C",
};

function git(directory, args, options = {}) {
  return run("git", [
    "-c", "core.fsmonitor=false", "-c", "core.hooksPath=/dev/null",
    "--no-pager", ...args,
  ], {
    cwd: directory,
    env: gitEnv,
    timeout: 15000,
    maxBuffer: maximumSourceBytes + 8192,
    ...options,
  });
}

function sourceParts(policy) {
  if (typeof policy.sourcePath !== "string" || /[\\\u0000-\u001f\u007f]/.test(policy.sourcePath)) {
    throw new Error("Expected a safe relative source path.");
  }
  const parts = policy.sourcePath.split("/");
  if (parts.some((part) => !part || part === "." || part === ".." || part.toLowerCase() === ".git")) {
    throw new Error("Expected a safe relative source path.");
  }
  return parts;
}

async function requireDirectory(path) {
  if (!(await lstat(path)).isDirectory()) throw new Error("Expected a real workspace directory.");
}

function decodeSource(buffer) {
  if (buffer.includes(0)) throw new Error("Expected a UTF-8 source file.");
  return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(buffer);
}

async function readSource(path) {
  const entry = await lstat(path);
  if (!entry.isFile() || entry.nlink !== 1 || entry.size > maximumSourceBytes) {
    throw new Error("Expected a regular source file of at most 256 KiB.");
  }
  const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const info = await file.stat();
    if (!info.isFile() || info.nlink !== 1 || info.size > maximumSourceBytes ||
        info.ino !== entry.ino || info.dev !== entry.dev) {
      throw new Error("Invalid source file.");
    }
    const bytes = Buffer.alloc(info.size + 1);
    let offset = 0;
    while (offset < bytes.length) {
      const { bytesRead } = await file.read(bytes, offset, bytes.length - offset, offset);
      if (!bytesRead) break;
      offset += bytesRead;
    }
    if (offset !== info.size) throw new Error("Source file changed during verification.");
    return decodeSource(bytes.subarray(0, offset));
  } finally {
    await file.close();
  }
}

export async function createCandidateWorkspace(policy, temporaryRoot) {
  const parts = sourceParts(policy);
  if (!isAbsolute(policy.repoRoot) ||
      typeof policy.revision !== "string" || !/^[0-9a-f]{40}(?:[0-9a-f]{24})?$/.test(policy.revision)) {
    throw new Error("Expected an absolute repository path and exact Git revision.");
  }
  await requireDirectory(policy.repoRoot);
  await requireDirectory(temporaryRoot);
  const { stdout: head } = await git(policy.repoRoot, ["rev-parse", "--verify", "HEAD"]);
  const { stdout: status } = await git(policy.repoRoot, ["status", "--porcelain=v1", "--untracked-files=all"]);
  if (head.trim() !== policy.revision || status !== "") {
    throw new Error("Repository must be clean at the approved revision.");
  }

  let path = policy.repoRoot;
  for (const part of parts.slice(0, -1)) {
    path = join(path, part);
    await requireDirectory(path);
  }
  const original = await readSource(join(path, parts.at(-1)));
  const { stdout: tree } = await git(policy.repoRoot, [
    "ls-tree", "-z", "--full-tree", policy.revision, "--", policy.sourcePath,
  ]);
  const records = tree.split("\0");
  const match = /^(100644|100755) blob ([0-9a-f]{40}(?:[0-9a-f]{24})?)\t(.+)$/.exec(records[0]);
  if (records.length !== 2 || records[1] !== "" || !match || match[3] !== policy.sourcePath) {
    throw new Error("Source file is not tracked at the approved revision.");
  }
  const { stdout: blob } = await git(policy.repoRoot, ["cat-file", "blob", match[2]], { encoding: "buffer" });
  if (!blob.equals(Buffer.from(original))) throw new Error("Source does not match the approved revision.");

  const candidateRoot = join(temporaryRoot, "candidate");
  await mkdir(candidateRoot, { mode: 0o700 });
  const destination = join(candidateRoot, ...parts);
  await mkdir(dirname(destination), { recursive: true, mode: 0o700 });
  await writeFile(destination, original, { flag: "wx", mode: 0o600 });
  await git(candidateRoot, ["init", "--quiet", "--template="]);
  return { candidateRoot, original };
}

export function applyLineProposal(source, answer) {
  if (typeof answer !== "string" || Buffer.byteLength(answer) > 16 * 1024 || answer.includes("\0")) {
    return { invalid: "format" };
  }
  const trailingNewline = source.endsWith("\n");
  const lines = source.split("\n");
  if (trailingNewline) lines.pop();
  const output = answer.replaceAll("\r\n", "\n").trim().split("\n");
  const edits = [];
  for (let index = 0; index < output.length; index++) {
    const header = output[index].trim();
    const match = /^(?:EDIT (\d{1,6})-(\d{1,6})|INSERT AFTER (\d{1,6}))$/.exec(header);
    if (!match) {
      if (/^(?:EDIT|INSERT AFTER) /.test(header)) return { invalid: "format" };
      continue;
    }
    if (edits.length === 8) return { invalid: "format" };
    const insertion = match[3] !== undefined;
    const start = insertion ? Number(match[3]) : Number(match[1]) - 1;
    const end = insertion ? start : Number(match[2]);
    if (start < 0 || end > lines.length || (insertion ? start === 0 : end <= start)) return { invalid: "range" };
    const fenced = /^```[a-zA-Z0-9_-]*$/.test(output[index + 1]?.trim());
    const first = index + (fenced ? 2 : 1);
    index = first;
    const terminator = fenced ? "```" : "END";
    while (index < output.length && output[index].trim() !== terminator) {
      if (!fenced && /^(?:EDIT|INSERT AFTER) /.test(output[index].trim())) return { invalid: "format" };
      index++;
    }
    if (index === output.length) return { invalid: "format" };
    const replacement = output.slice(first, index);
    if (insertion && !replacement.length) return { invalid: "format" };
    const nearby = lines[insertion ? start - 1 : start];
    const newLines = nearby.endsWith("\r") ? replacement.map((line) => line + "\r") : replacement;
    edits.push({ start, end, newLines });
  }
  if (!edits.length) return { invalid: "format" };
  edits.sort((a, b) => b.start - a.start);
  let next = lines.length;
  let prior;
  for (const edit of edits) {
    if (edit.end > next || edit.start === prior) return { invalid: "overlap" };
    lines.splice(edit.start, edit.end - edit.start, ...edit.newLines);
    next = edit.start;
    prior = edit.start;
  }
  return { candidate: lines.join("\n") + (trailingNewline ? "\n" : "") };
}

async function changedLineCount(original, candidate, temporaryRoot) {
  const scratch = await mkdtemp(join(temporaryRoot, "candidate-diff-"));
  try {
    await writeFile(join(scratch, "original"), original, { mode: 0o600 });
    await writeFile(join(scratch, "candidate"), candidate, { mode: 0o600 });
    let stdout;
    try {
      ({ stdout } = await git(scratch, [
        "diff", "--no-index", "--numstat", "--no-ext-diff", "--no-textconv", "--no-color",
        "--text", "--", "original", "candidate",
      ], { env: { ...gitEnv, GIT_CEILING_DIRECTORIES: temporaryRoot } }));
    } catch (error) {
      if (error.code !== 1 || error.killed) throw error;
      stdout = error.stdout;
    }
    const match = /^(\d+)\t(\d+)\t[^\n]+\n$/.exec(stdout);
    if (!match) throw new Error("Unable to verify the number of changed lines.");
    return Number(match[1]) + Number(match[2]);
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}

export async function readCandidate(policy, candidateRoot, original) {
  if (!Number.isSafeInteger(policy.maxChangedLines) || policy.maxChangedLines < 1) {
    throw new Error("Expected a positive changed-line limit.");
  }
  const parts = sourceParts(policy);
  await requireDirectory(candidateRoot);
  let directory = candidateRoot;
  for (const [index, part] of parts.entries()) {
    const entries = await readdir(directory, { withFileTypes: true });
    if (index === 0 && !entries.find((entry) => entry.name === ".git")?.isDirectory()) {
      throw new Error("Invalid candidate Git directory.");
    }
    const sourceEntries = index === 0 ? entries.filter((entry) => entry.name !== ".git") : entries;
    const [entry] = sourceEntries;
    if (sourceEntries.length !== 1 || entry.name !== part || entry.isSymbolicLink() ||
        (index < parts.length - 1 && !entry.isDirectory())) {
      throw new Error("Tirion changed a path outside the approved source file.");
    }
    directory = join(directory, part);
  }
  const candidate = await readSource(directory);
  if (candidate === original) throw new Error("Tirion did not change the approved source file.");
  const changedLines = await changedLineCount(original, candidate, dirname(candidateRoot));
  if (changedLines > policy.maxChangedLines) {
    const error = new Error("Candidate exceeded the approved changed-line limit.");
    error.code = "CHANGE_LIMIT";
    error.changedLines = changedLines;
    throw error;
  }
  return { candidate, changedLines };
}
