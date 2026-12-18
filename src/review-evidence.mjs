import { createHash } from "node:crypto";

const repo = "Aditya030207/ci-night-doctor";
const project = "Aditya030207_ci-night-doctor";
const githubApi = `https://api.github.com/repos/${repo}`;
const sonarApi = "https://sonarcloud.io/api";
const draftUrl = `https://github.com/${repo}/pull/1`;
const projectUrl = `https://sonarcloud.io/project/overview?id=${project}`;

async function readJson(url) {
  const response = await fetch(url, {
    headers: { Accept: "application/json", "User-Agent": "CI-Night-Doctor" },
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
      readJson(`${githubApi}/git/ref/heads/main`),
      readJson(`${sonarApi}/project_analyses/search?project=${project}&branch=main&ps=1`),
    ]);
    if (draft.state !== "open" || !draft.draft || draft.base?.ref !== "nightshift-case/free-shipping-threshold" ||
      draft.head?.repo?.full_name !== repo || !/^[a-f0-9]{40}$/.test(draft.head.sha)) {
      return { status: "held", reason: "The expected demo draft is no longer open at its authorized base.", draftUrl };
    }
    const revision = draft.head.sha;
    const latest = analysis.analyses?.[0];
    if (latest?.revision !== main.object?.sha || !/^[a-f0-9-]+$/i.test(latest.key)) {
      return { status: "held", reason: "SonarQube has not analyzed the current main revision.", draftUrl, projectUrl };
    }

    const [checks, source, gate] = await Promise.all([
      readJson(`${githubApi}/commits/${revision}/check-runs`),
      readJson(`${githubApi}/contents/sample/src/quote.mjs?ref=${revision}`),
      readJson(`${sonarApi}/qualitygates/project_status?analysisId=${latest.key}`),
    ]);
    const succeeded = (name, app) => checks.check_runs.some((check) => check.name === name &&
      check.app?.slug === app && check.head_sha === revision && check.conclusion === "success");
    const shipping = succeeded("verify-shipping", "github-actions");
    const sonar = succeeded("SonarCloud Code Analysis", "sonarqubecloud");
    const sourceMatches = source.encoding === "base64" && source.size <= 20000 &&
      createHash("sha256").update(Buffer.from(source.content, "base64")).digest("hex") === expectedDigest;
    const mainGate = gate.projectStatus?.status ?? "UNKNOWN";
    const ready = shipping && sonar && sourceMatches && mainGate === "OK";
    return {
      status: ready ? "ready_for_review" : "held",
      revision,
      shipping,
      sonar,
      sourceMatches,
      mainGate,
      draftUrl,
      projectUrl,
      ...(ready ? {} : { reason: "The candidate source or a required check did not match the reviewed revision." }),
    };
  } catch {
    return { status: "held", reason: "GitHub or SonarQube evidence could not be verified.", draftUrl, projectUrl };
  }
}
