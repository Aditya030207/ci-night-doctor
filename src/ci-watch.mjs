import { createHash } from "node:crypto";

const repositoryPattern = /^[a-z0-9][a-z0-9_.-]{0,99}\/[a-z0-9][a-z0-9_.-]{0,99}$/i;
const workflowPattern = /^[a-z0-9][a-z0-9_.-]{0,99}\.ya?ml$/i;
const branchPattern = /^[a-z0-9][a-z0-9_./-]{0,119}$/i;
const revisionPattern = /^[a-f0-9]{40}(?![\s\S])/;
const lineBreak = /[\r\n\u2028\u2029]/;
const rateLimitMessage = "GitHub API rate limit reached";

export function validateWatchTargets(targets) {
  if (!Array.isArray(targets) || targets.length < 1 || targets.length > 8) {
    throw new Error("The watchlist must contain between one and eight targets.");
  }
  const seen = new Set();
  for (const target of targets) {
    const { repository, workflow, branch, repairManifest } = target ?? {};
    if (typeof repository !== "string" || !repositoryPattern.test(repository) ||
        typeof workflow !== "string" || !workflowPattern.test(workflow) ||
        typeof branch !== "string" || !branchPattern.test(branch) || branch.includes("..") ||
        [repository, workflow, branch].some(value => lineBreak.test(value)) ||
        branch.split("/").some(part => !part || part.startsWith(".")) ||
        (repairManifest !== undefined && (typeof repairManifest !== "string" || !repairManifest.trim()))) {
      throw new Error("Each watch target needs a GitHub repository, workflow filename and branch.");
    }
    const key = JSON.stringify([repository.toLowerCase(), workflow, branch]);
    if (seen.has(key)) throw new Error("Watch targets must be distinct.");
    seen.add(key);
  }
  return targets;
}

async function readGitHub(path) {
  const headers = { Accept: "application/vnd.github+json", "User-Agent": "CI-Night-Doctor" };
  const { GITHUB_REPOSITORY, GITHUB_TOKEN, NIGHT_SHIFT_GITHUB_TOKEN } = process.env;
  const currentRepo = GITHUB_REPOSITORY && path.toLowerCase().startsWith(`/repos/${GITHUB_REPOSITORY.toLowerCase()}/`);
  const token = NIGHT_SHIFT_GITHUB_TOKEN || (currentRepo && GITHUB_TOKEN);
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(`https://api.github.com${path}`, {
    headers, redirect: "error", signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) {
    const limited = response.status === 429 || (response.status === 403 &&
      (response.headers.get("x-ratelimit-remaining") === "0" || response.headers.has("retry-after")));
    throw new Error(limited ? rateLimitMessage : "GitHub CI evidence was unavailable.");
  }
  return response.json();
}

async function inspectTarget({ repository, workflow, branch }, read) {
  const target = { repository, workflow, branch };
  const endpoint = `/repos/${repository}`;
  const refPath = branch.split("/").map(encodeURIComponent).join("/");
  const query = new URLSearchParams({ branch, event: "push", per_page: "1" });
  try {
    const [ref, runs] = await Promise.all([
      read(`${endpoint}/git/ref/heads/${refPath}`),
      read(`${endpoint}/actions/workflows/${workflow}/runs?${query}`),
    ]);
    const revision = ref?.object?.sha;
    const run = runs?.workflow_runs?.[0];
    if (ref?.ref !== `refs/heads/${branch}` || ref.object.type !== "commit" ||
        typeof revision !== "string" || !revisionPattern.test(revision)) {
      return { ...target, status: "unavailable" };
    }
    if (run?.head_sha !== revision || run.event !== "push" || run.head_branch !== branch ||
        run.head_repository?.full_name?.toLowerCase() !== repository.toLowerCase() ||
        run.repository?.full_name?.toLowerCase() !== repository.toLowerCase() ||
        run.path !== `.github/workflows/${workflow}` || !Number.isSafeInteger(run.id) || run.id < 1) {
      return { ...target, revision, status: "no_matching_run" };
    }
    const evidence = { ...target, revision, runUrl: `https://github.com/${repository}/actions/runs/${run.id}` };
    if (run.status !== "completed") return { ...evidence, status: "pending" };
    if (run.conclusion === "success") return { ...evidence, status: "passed" };
    if (run.conclusion !== "failure") return { ...evidence, status: "inconclusive" };
    const digest = createHash("sha256").update(JSON.stringify([repository.toLowerCase(), workflow, branch, revision])).digest("hex");
    return { ...evidence, status: "queued", caseId: `watch-${digest.slice(0, 48)}` };
  } catch (error) {
    const limited = error?.message === rateLimitMessage;
    return { ...target, status: "unavailable", ...(limited && { reason: rateLimitMessage }) };
  }
}

export async function scanWatchTargets(targets, read = readGitHub) {
  return Promise.all(validateWatchTargets(targets).map(target => inspectTarget(target, read)));
}

export async function repairWatchTargets(targets, rows, runCase, scan = scanWatchTargets) {
  const repairs = [];
  for (const [index, row] of rows.entries()) {
    if (row.status !== "queued") continue;
    const target = targets[index];
    const { caseId, revision } = row;
    if (!target.repairManifest) {
      repairs.push({ caseId, status: "needs_approval", reason: "Approve a repair policy for this commit." });
      continue;
    }
    try {
      const [current] = await scan([target]);
      if (current.caseId !== caseId) {
        repairs.push({ caseId, status: "held", reason: "The failing commit or CI result changed before repair." });
        continue;
      }
      const { repair, reused } = await runCase({ manifestPath: target.repairManifest, caseId, revision });
      if (repair.status === "verified") {
        const [after] = await scan([target]);
        if (after.caseId !== caseId) {
          repairs.push({ caseId, status: "held", reason: "Recheck the failing commit before using the saved patch." });
          continue;
        }
      }
      const { status, reason, verification } = repair;
      repairs.push({ caseId, status, reused, reason, verification });
    } catch {
      repairs.push({ caseId, status: "held", reason: "Check the approved policy and local repair setup." });
    }
  }
  return repairs;
}

const labels = {
  queued: "Queued for review",
  passed: "Passed",
  pending: "CI still running",
  no_matching_run: "No CI for this revision",
  unavailable: "Could not verify",
  inconclusive: "Completed without a repairable failure",
};

export function renderWatchSummary(rows, repairs) {
  const header = ["# CI watch handover", "", "| Repository | Branch | Workflow | Result |", "| --- | --- | --- | --- |"];
  const results = rows.map(({ repository, branch, workflow, revision, runUrl, status, reason }) => {
    const result = `${reason ?? labels[status]}${revision ? ` · \`${revision.slice(0, 7)}\`` : ""}`;
    return `| ${repository} | \`${branch}\` | \`${workflow}\` | ${runUrl ? `[${result}](${runUrl})` : result} |`;
  });
  const byCase = new Map(repairs?.map(repair => [repair.caseId, repair]));
  const actions = rows.filter(row => row.status === "queued").map(row => {
    const repair = byCase.get(row.caseId);
    const next = repair?.status === "verified"
      ? "Review the verified local patch and run full CI on the draft."
      : repair?.reason ?? "Approve a repair policy for this commit.";
    return `- ${row.repository} · \`${row.branch}\` · ${next}`;
  });
  const followUp = rows.some(row => row.status === "unavailable")
    ? ["Recheck targets whose CI evidence was unavailable."] : [];
  return [...header, ...results, "", "## Next actions", "",
    ...(actions.length ? actions : ["No failures were queued in this scan."]), ...followUp, ""].join("\n");
}
