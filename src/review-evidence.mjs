import { createHash } from "node:crypto";

const repo = "Aditya030207/ci-night-doctor";
const project = "Aditya030207_ci-night-doctor";
const githubApi = `https://api.github.com/repos/${repo}`;
const sonarApi = "https://sonarcloud.io/api";
const reviewRevision = "7d8a1c58ebf594c5aa001e0d30b4950bda35a234";
const mainRefUrl = `${githubApi}/git/ref/heads/main`;
const mainAnalysisUrl = `${sonarApi}/project_analyses/search?project=${project}&branch=main&ps=1`;
const draftUrl = `https://github.com/${repo}/pull/1`;
const projectUrl = `https://sonarcloud.io/project/overview?id=${project}`;

async function readJson(url) {
  const headers = { Accept: "application/json", "User-Agent": "CI-Night-Doctor" };
  if (url.startsWith(`${githubApi}/`) && process.env.NIGHT_SHIFT_GITHUB_TOKEN) {
    headers.Authorization = `Bearer ${process.env.NIGHT_SHIFT_GITHUB_TOKEN}`;
  }
  const response = await fetch(url, {
    headers,
    redirect: "error",
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error(`Evidence service returned ${response.status}.`);
  return response.json();
}

export async function reviewShippingDraft(expectedDigest) {
  try {
    const [draft, main, analysis] = await Promise.all([
      readJson(`${githubApi}/pulls/1`),
      readJson(mainRefUrl),
      readJson(mainAnalysisUrl),
    ]);
    if (draft.state !== "open" || !draft.draft || draft.base?.ref !== "nightshift-case/free-shipping-threshold" ||
      draft.head?.repo?.full_name !== repo || draft.head.sha !== reviewRevision) {
      return { status: "held", reason: "The demo draft has changed or was closed after the candidate was approved.", draftUrl };
    }
    const latest = analysis.analyses?.[0];
    if (!latest?.key || latest.revision !== main.object?.sha) {
      return { status: "held", reason: "SonarQube has not analyzed the current main revision.", draftUrl, projectUrl };
    }

    const [checks, source, gate] = await Promise.all([
      readJson(`${githubApi}/commits/${reviewRevision}/check-runs`),
      readJson(`${githubApi}/contents/sample/src/quote.mjs?ref=${reviewRevision}`),
      readJson(`${sonarApi}/qualitygates/project_status?projectKey=${project}&branch=main`),
    ]);
    const [currentMain, currentAnalysis] = await Promise.all([readJson(mainRefUrl), readJson(mainAnalysisUrl)]);
    if (currentMain.object?.sha !== main.object.sha || currentAnalysis.analyses?.[0]?.key !== latest.key) {
      return { status: "held", reason: "The main revision or analysis changed during the evidence check.", draftUrl, projectUrl };
    }
    const passingCheck = (name, app) => checks.check_runs.find((check) => check.name === name &&
      check.app?.slug === app && check.head_sha === reviewRevision && check.conclusion === "success");
    const shippingCheck = passingCheck("verify-shipping", "github-actions");
    const sonarCheck = passingCheck("SonarCloud Code Analysis", "sonarqubecloud");
    const shipping = Boolean(shippingCheck);
    const sonar = Boolean(sonarCheck);
    const sourceMatches = source.encoding === "base64" && source.size <= 20000 &&
      createHash("sha256").update(Buffer.from(source.content, "base64")).digest("hex") === expectedDigest;
    const reportedGate = gate.projectStatus?.status;
    const mainGate = ["OK", "ERROR", "WARN", "NONE"].includes(reportedGate) ? reportedGate : "UNKNOWN";
    const ready = shipping && sonar && sourceMatches && mainGate === "OK";
    const reason = [
      !sourceMatches && "The draft source does not match the verified repair.",
      !shipping && "GitHub Actions has no passing shipping check for the draft revision.",
      !sonar && "SonarQube has no passing check for the draft revision.",
      mainGate !== "OK" && "The SonarQube quality gate for the current main revision is not passing.",
    ].filter(Boolean).join(" ");
    return {
      status: ready ? "ready_for_review" : "held",
      revision: reviewRevision,
      shipping,
      sonar,
      shippingCheckUrl: shippingCheck?.html_url,
      sonarCheckUrl: sonarCheck?.html_url,
      sourceMatches,
      mainGate,
      draftUrl,
      projectUrl,
      ...(ready ? {} : { reason }),
    };
  } catch {
    return { status: "held", reason: "GitHub or SonarQube evidence could not be verified.", draftUrl, projectUrl };
  }
}
