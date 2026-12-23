import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { readFile, writeFile, appendFile } from "node:fs/promises";
import { promisify } from "node:util";
const exec = promisify(execFile);
const api = async (path, body) => {
  const args = ["api", path];
  if (body) args.push("--method", "POST", "--input", "-");
  const child = await new Promise((resolve, reject) => {
    import("node:child_process").then(({ spawn }) => {
      const proc = spawn("gh", args, { stdio: ["pipe", "pipe", "pipe"] });
      let stdout = "", stderr = "";
      proc.stdout.on("data", data => stdout += data);
      proc.stderr.on("data", data => stderr += data);
      proc.on("error", reject);
      proc.on("close", code => code === 0 ? resolve(stdout) : reject(new Error(stderr.slice(0, 240))));
      proc.stdin.end(body ? JSON.stringify(body) : undefined);
    });
  });
  return JSON.parse(child);
};
const receipt = JSON.parse(await readFile("automatic-result/receipt.json", "utf8"));
const config = JSON.parse(await readFile(".github/automatic-repair.json", "utf8"));
let report = { status: "held", reason: receipt.reason ?? "The repair did not verify." };
try {
  if (receipt.status === "verified") {
    const { observed, repair } = receipt;
    assert.equal(observed.repository, config.repository);
    assert.equal(observed.branch, config.branch);
    assert.match(observed.revision, /^[a-f0-9]{40}$/);
    const source = await readFile("automatic-result/source.txt");
    assert.ok(source.length < 64000);
    assert.equal(createHash("sha256").update(source).digest("hex"), repair.candidateSha256);
    const root = `repos/${config.repository}`;
    const ref = await api(`${root}/git/ref/heads/${config.branch}`);
    assert.equal(ref.object.sha, observed.revision);
    const branch = `nightshift-repair/${observed.revision.slice(0, 16)}`;
    const existing = await api(`${root}/pulls?state=all&head=Aditya030207:${branch}`);
    assert.equal(existing.length, 0, "This failure already has a reviewed or closed repair.");
    const parent = await api(`${root}/git/commits/${observed.revision}`);
    const blob = await api(`${root}/git/blobs`, { content: source.toString("base64"), encoding: "base64" });
    const tree = await api(`${root}/git/trees`, { base_tree: parent.tree.sha, tree: [
      { path: config.sourcePath, mode: "100644", type: "blob", sha: blob.sha },
    ] });
    const identity = { name: "Aditya Arora", email: "230317630+Aditya030207@users.noreply.github.com" };
    const commit = await api(`${root}/git/commits`, { message: "Repair the protected shipping regression", tree: tree.sha, parents: [observed.revision], author: identity, committer: identity });
    await api(`${root}/git/refs`, { ref: `refs/heads/${branch}`, sha: commit.sha });
    const draft = await api(`${root}/pulls`, {
      title: "Repair a newly detected shipping regression",
      head: branch, base: config.branch, draft: true,
      body: `Tirion generated this patch after the current failed CI was discovered automatically. The unchanged protected test failed three times before the edit and passed three times after it.\n\nCandidate ${commit.sha}. CI and SonarQube verification are pending.\n\nOriginal failure: ${observed.runUrl}`,
    });
    await exec("gh", ["workflow", "run", "automatic-candidate.yml", "--repo", config.repository, "--ref", branch,
      "-f", `draft=${draft.number}`, "-f", `revision=${commit.sha}`, "-f", `digest=${repair.candidateSha256}`]);
    report = { status: "pending_verification", head: commit.sha, draft: draft.html_url, pullRequest: draft.number, candidateSha256: repair.candidateSha256 };
  }
} catch (error) { report = { status: "held", reason: error.message }; }
await writeFile("automatic-result/publication.json", JSON.stringify(report, null, 2) + "\n");
if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY,
  `\n## Publication\n\n**${report.status}**\n\n${report.reason ?? `[Review draft](${report.draft})`}\n`);
console.log(report.status);
