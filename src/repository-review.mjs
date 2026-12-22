import { createHash } from "node:crypto";

const github = "https://api.github.com";
const sonar = "https://sonarcloud.io";
const revisionPattern = /^[a-f0-9]{40}$/;
const namePattern = /^[a-z0-9][a-z0-9_.-]*$/i;

function publicPath(value) {
  return typeof value === "string" && value.length <= 240 && value.split("/").every((part) => namePattern.test(part));
}

async function readEvidence(url) {
  const headers = { Accept: "application/json", "User-Agent": "CI-Night-Doctor" };
  if (url.startsWith(`${github}/repos/`) && process.env.NIGHT_SHIFT_GITHUB_TOKEN) {
    headers.Authorization = `Bearer ${process.env.NIGHT_SHIFT_GITHUB_TOKEN}`;
  }
  const response = await fetch(url, { headers, redirect: "error", signal: AbortSignal.timeout(15_000) });
  if (!response.ok) throw new Error(`Evidence service returned ${response.status}.`);
  return response.json();
}

function matchesDraft(draft, { repository, head }) {
  return draft.state === "open" && draft.draft === true &&
    draft.head?.sha === head && draft.head.repo?.full_name === repository &&
    draft.base?.repo?.full_name === repository;
}

function matchingCiRun(ci, { head, pullRequest }, targetRevision) {
  return ci?.head_sha === head && ci.event === "pull_request" && ci.status === "completed" &&
    ci.conclusion === "success" && Number.isSafeInteger(ci.id) && ci.id > 0 &&
    ci.pull_requests?.some((pull) =>
      pull.number === pullRequest && pull.head?.sha === head && pull.base?.sha === targetRevision);
}

function matchingSonarAnalysis(response, { head, pullRequest }, draftUrl) {
  return response.pullRequests?.find((analysis) =>
    analysis.key === String(pullRequest) && analysis.url === draftUrl &&
    analysis.commit?.sha === head && analysis.status?.qualityGateStatus === "OK" &&
    Number.isFinite(Date.parse(analysis.analysisDate)));
}

export async function reviewRepositoryDraft(policy) {
  const { repository, pullRequest, baseline, head, sourcePath, candidateSha256, workflow, sonarProject } = policy;
  if (!publicPath(repository) || repository.split("/").length !== 2 ||
      !Number.isSafeInteger(pullRequest) || pullRequest < 1 ||
      !revisionPattern.test(baseline) || !revisionPattern.test(head) ||
      !publicPath(sourcePath) || !/^[a-f0-9]{64}$/.test(candidateSha256) ||
      !/^[a-z0-9][a-z0-9_.-]*\.ya?ml$/i.test(workflow) ||
      typeof sonarProject !== "string" || !/^[a-z0-9][a-z0-9_.:-]{0,199}$/i.test(sonarProject)) {
    throw new Error("Expected an approved repository, draft, original and candidate revisions, source digest, workflow, and SonarQube project.");
  }
  const api = `${github}/repos/${repository}`;
  const draftApi = `${api}/pulls/${pullRequest}`;
  const draftUrl = `https://github.com/${repository}/pull/${pullRequest}`;
  const sonarParams = new URLSearchParams({ projectKey: sonarProject, pullRequest: String(pullRequest) });
  const reportParams = new URLSearchParams({ id: sonarProject, pullRequest: String(pullRequest) });
  const sonarUrl = `${sonar}/dashboard?${reportParams}`;
  const sonarListUrl = `${sonar}/api/project_pull_requests/list?${new URLSearchParams({ project: sonarProject })}`;
  const hold = (reason) => ({ status: "held", head, reason, draftUrl, sonarUrl });

  try {
    const draft = await readEvidence(draftApi);
    if (!matchesDraft(draft, policy)) return hold("The approved revision is no longer the head of this open draft.");
    const [commit, source, workflowRuns, sonarAnalyses, gate] = await Promise.all([
      readEvidence(`${api}/commits/${head}`),
      readEvidence(`${api}/contents/${sourcePath}?ref=${head}`),
      readEvidence(`${api}/actions/workflows/${workflow}/runs?event=pull_request&head_sha=${head}&per_page=1`),
      readEvidence(sonarListUrl),
      readEvidence(`${sonar}/api/qualitygates/project_status?${sonarParams}`),
    ]);
    if (commit.sha !== head || commit.parents?.length !== 1 || commit.parents[0].sha !== baseline ||
        commit.files?.length !== 1 || commit.files[0].filename !== sourcePath || commit.files[0].status !== "modified") {
      return hold("The draft must change only the approved source file on the verified baseline.");
    }
    if (source.encoding !== "base64" || !Number.isSafeInteger(source.size) || source.size > 64 * 1024 ||
        createHash("sha256").update(Buffer.from(source.content, "base64")).digest("hex") !== candidateSha256) {
      return hold("The source at the draft head differs from the verified candidate.");
    }
    const ci = workflowRuns.workflow_runs?.[0];
    if (!matchingCiRun(ci, policy, draft.base?.sha)) {
      return hold("Full pull request CI has not passed on the approved revision.");
    }
    const analysis = matchingSonarAnalysis(sonarAnalyses, policy, draftUrl);
    if (!analysis || gate.projectStatus?.status !== "OK") {
      return hold("The approved revision has no matching passing SonarQube analysis and quality gate.");
    }
    const [currentDraft, currentAnalyses] = await Promise.all([readEvidence(draftApi), readEvidence(sonarListUrl)]);
    if (!matchesDraft(currentDraft, policy) || currentDraft.base?.sha !== draft.base?.sha) {
      return hold("The draft changed while its evidence was collected.");
    }
    const currentAnalysis = matchingSonarAnalysis(currentAnalyses, policy, draftUrl);
    if (currentAnalysis?.analysisDate !== analysis.analysisDate) {
      return hold("The SonarQube analysis changed while its evidence was collected.");
    }
    return {
      status: "ready_for_review", head, baseline, candidateSha256, draftUrl, sonarUrl,
      ciUrl: `https://github.com/${repository}/actions/runs/${ci.id}`,
    };
  } catch {
    return hold("GitHub or SonarQube evidence could not be verified.");
  }
}
