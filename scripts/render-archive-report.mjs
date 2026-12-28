import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import "./verify-submission-evidence.mjs";

const archive = new URL("../runs/submission/", import.meta.url);
const destination = new URL("../docs/shift-report.html", import.meta.url);
const readLog = async (name) => (await readFile(new URL(name, archive), "utf8"))
  .trimEnd().split("\n").map(JSON.parse);
const [events, recovery, life] = await Promise.all([
  readLog("hosted-shift.jsonl"),
  readLog("restart.jsonl"),
  readFile(new URL("life-admin-repair.json", archive), "utf8").then(JSON.parse),
]);
const { repair, review } = life;
const coverage = life.qualityGate.conditions.find((condition) => condition.metricKey === "new_coverage");
assert.equal(repair.status, "verified");
assert.equal(review.status, "ready_for_review");
assert.equal(repair.revision, review.baseline);
assert.equal(repair.candidateSha256, review.candidateSha256);
assert.match(review.head, /^[a-f0-9]{40}$/);
assert.deepEqual(repair.verification.baseline, Array(3).fill("expected_failure"));
assert.deepEqual(repair.verification.candidate, Array(3).fill("passed"));
assert.equal(life.qualityGate.status, "OK");
assert.equal(coverage.status, "OK");

const html = (value) => String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;")
  .replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");
const time = (stamp) => new Date(Date.parse(stamp) + 330 * 60_000).toISOString().slice(11, 16);
const url = (address, label) => {
  const link = new URL(address);
  assert(["https://github.com", "https://sonarcloud.io"].includes(link.origin));
  return `<a href="${html(link.href)}">${html(label)} <span aria-hidden="true">↗</span></a>`;
};
const money = (cents) => "$" + (cents / 100).toFixed(2);
const first = events[0];
const end = events.at(-1);
const initial = events.find(({ event }) => event === "initial_case_finished");
const handoff = events.find(({ event }) => event === "shift_segment_resumed");
const completed = events.filter(({ event }) => event === "agents_finished_review");
const reviews = events.filter(({ event }) => event === "evidence_checked");
const stopped = recovery.find(({ action }) => action === "terminated");
const resumed = recovery.find(({ action }) => action === "resumed_and_finished");
const activeMinutes = Math.floor(end.elapsedMs / 60000);
const elapsed = `${Math.floor(activeMinutes / 60)}h ${activeMinutes % 60}m`;
const gap = Math.round(handoff.gapMs / 1000);
const evidence = initial.repair.evidence;
const checks = reviews.map((item) => {
  const done = completed.find(({ check }) => check === item.check);
  const passed = item.review.status === "ready_for_review";
  return `<tr><td>${String(item.check).padStart(2, "0")}</td><td>${time(item.at)}</td><td>${item.check <= handoff.checks ? "01" : "02"}</td><td><span class="pill ${passed ? "green" : "amber"}">${passed ? "Ready for review" : "Held"}</span></td><td>${time(done.at)}</td></tr>`;
}).join("\n");
const marks = reviews.map((item) => {
  const left = (Date.parse(item.at) - Date.parse(first.at)) / (Date.parse(end.at) - Date.parse(first.at)) * 100;
  const passing = item.review.status === "ready_for_review";
  return `<i class="${passing ? "marker" : "marker held"}" style="left:${left.toFixed(3)}%" title="Review ${item.check}, ${time(item.at)} IST" aria-hidden="true"></i>`;
}).join("");
const graphTransfer = (Date.parse(handoff.at) - Date.parse(first.at)) / (Date.parse(end.at) - Date.parse(first.at)) * 100;
const repairCommit = initial.review.revision;
const repo = "https://github.com/Aditya030207/ci-night-doctor";
const draft = repo + "/pull/1";
const shift = repo + "/actions/runs/50513321604";

const page = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Morning brief • CI Night Doctor</title>
<style>
:root{color-scheme:light;--paper:#f5f2e9;--ink:#21322c;--subtle:#52635a;--line:#cdd4c7;--green:#257a55;--pale:#e4efe5;--amber:#7c4915;--gold:#f4e6cc;--white:#fffcf4;font:16px/1.5 ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
*{box-sizing:border-box}body{margin:0;background:var(--paper);color:var(--ink)}a{color:#1b6444;text-underline-offset:3px}a:hover{color:#102f23}a:focus-visible,summary:focus-visible{outline:3px solid #287b5a;outline-offset:5px}
.shell{max-width:1160px;margin:auto;padding:0 28px}.masthead{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:24px 0;border-bottom:1px solid var(--line)}.brand{display:flex;align-items:center;gap:11px;font-weight:750;letter-spacing:-.035em;font-size:20px}.logo{display:grid;place-items:center;background:#203f33;color:#edf5e8;width:36px;height:36px;border-radius:8px;font-size:27px;font-weight:600}.stamp{font-size:12px;color:var(--subtle);font-family:ui-monospace,SFMono-Regular,monospace;text-transform:uppercase;letter-spacing:.07em}
.hero{padding:45px 0 32px;display:grid;grid-template-columns:1fr 300px;align-items:end;gap:28px}.eyebrow{font-size:12px;letter-spacing:.12em;text-transform:uppercase;color:var(--green);font-weight:750;margin:0 0 10px}h1,h2,h3,p{margin-top:0}h1{font-size:clamp(42px,6vw,76px);line-height:.98;letter-spacing:-.065em;margin-bottom:18px;font-weight:700}h2{font-size:27px;line-height:1.15;letter-spacing:-.035em;margin-bottom:15px}h3{font-size:17px;margin-bottom:7px}.lead{font-size:19px;color:var(--subtle);max-width:650px;margin-bottom:0}.action{border:1px solid #a0b6a1;border-radius:12px;padding:20px;background:#e8efe3}.action p{font-size:14px;margin-bottom:12px}.button{display:inline-flex;align-items:center;justify-content:center;background:#214f3b;color:white;padding:11px 16px;border-radius:7px;font-weight:650;text-decoration:none}.button:hover{background:#16392b;color:white}
.metrics{display:grid;grid-template-columns:repeat(4,1fr);gap:0;border:1px solid var(--line);background:var(--white);border-radius:11px;overflow:hidden;margin-bottom:26px}.metric{padding:18px 21px;border-right:1px solid var(--line)}.metric:last-child{border:0}.metric strong{display:block;font:650 36px/1.2 ui-monospace,SFMono-Regular,monospace;letter-spacing:-.09em}.metric small{color:var(--subtle)}.card{padding:25px;background:var(--white);border:1px solid var(--line);border-radius:12px;margin-bottom:20px}.grid{display:grid;grid-template-columns:1fr 1fr;gap:20px}.grid .card{margin:0 0 20px}.label{font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.1em;color:var(--subtle)}.pill{display:inline-block;padding:4px 9px;font-size:12px;font-weight:700;border-radius:999px;white-space:nowrap}.green{background:var(--pale);color:#205b3d}.amber{background:var(--gold);color:var(--amber)}
.flow-head{display:flex;justify-content:space-between;align-items:start;gap:12px}.flow-head p{margin-bottom:14px;color:var(--subtle);font-size:14px}.chart{height:94px;position:relative;margin:9px 12px 0}.track{height:6px;position:absolute;top:38px;left:0;right:0;background:#b5cbbc;border-radius:3px}.marker{width:8px;height:8px;position:absolute;top:37px;background:#29754f;border-radius:50%;transform:translateX(-50%)}.held{background:#a96e30}.divider{position:absolute;top:8px;height:60px;width:1px;background:#6f7a72;z-index:1}.transfer{font-size:12px;position:absolute;background:var(--white);padding:0 7px;white-space:nowrap;transform:translateX(-50%);top:0;z-index:2;font-weight:650}.axis{position:absolute;top:56px;left:0;right:0;display:flex;justify-content:space-between;font-family:ui-monospace,monospace;color:var(--subtle);font-size:12px}.legend{display:flex;gap:16px;flex-wrap:wrap;font-size:12px;color:var(--subtle);margin:4px 0 18px}.dot{display:inline-block;width:8px;height:8px;border-radius:50%;background:var(--green);margin-right:6px}
details{border-top:1px solid var(--line);padding-top:13px}summary{cursor:pointer;color:var(--green);font-weight:650;font-size:14px}.table-wrap{overflow-x:auto}table{width:100%;border-collapse:collapse;font-size:13px;margin-top:15px;text-align:left}th,td{border-bottom:1px solid var(--line);padding:8px 9px}th{color:var(--subtle);font-weight:600;font-size:12px}td:first-child,td:nth-child(2),td:last-child{font-family:ui-monospace,monospace}.row{display:flex;justify-content:space-between;gap:16px;padding:11px 0;border-bottom:1px solid var(--line)}.row:last-of-type{border:0}.row span:first-child{color:var(--subtle);font-size:14px}.row strong{white-space:nowrap}.large{font-size:30px;letter-spacing:-.045em;font-weight:750}.red-text{color:#9f492f}.green-text{color:#257a55}.links{display:flex;flex-wrap:wrap;gap:8px 15px;margin:17px 0 0;font-size:13px}.case-title{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}.runs{display:flex;align-items:center;gap:7px}.trial{width:18px;height:18px;border-radius:4px;background:#e8b7a5;display:grid;place-items:center;color:#782d1c;font-size:14px}.trial.pass{background:#dcebe0;color:#1c6941}.note{background:#f5ecda;border-left:3px solid #a3713a;padding:11px 13px;color:#62461e;font-size:14px;margin:14px 0 0}.foot{padding:20px 0 38px;color:var(--subtle);border-top:1px solid var(--line);font-size:13px;display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap}code{font-family:ui-monospace,monospace;font-size:.9em;overflow-wrap:anywhere}
@media(max-width:780px){.hero,.grid{grid-template-columns:1fr}.hero{padding-top:32px}.metrics{grid-template-columns:1fr 1fr}.metric:nth-child(2){border-right:0}.metric:nth-child(-n+2){border-bottom:1px solid var(--line)}.metric strong{font-size:30px}.shell{padding:0 17px}.card{padding:18px}.masthead{align-items:flex-start}.stamp{text-align:right}.flow-head{display:block}.transfer{font-size:10px}}
@media(prefers-reduced-motion:reduce){*{scroll-behavior:auto}}
</style>
</head>
<body><main class="shell">
<section class="card"><p class="label">Post-submission documentation correction · 28 December 2026</p><p>This page separates historical runs; it does not amend event logs, the submitted demo, or judging eligibility. <a href="${repo}/blob/main/docs/morning-report.md">Read the retrospective run index</a>.</p></section>
<header class="masthead"><div class="brand"><span class="logo" aria-hidden="true">+</span>CI Night Doctor</div><div class="stamp">Archived evidence<br>19–23 Dec 2026 · IST</div></header>
<section class="hero"><div><p class="eyebrow">Morning brief · 20 December 2026</p><h1>Good morning.<br>Your CI is green.</h1><p class="lead">The crew repaired a shipping regression, kept watch across two Linux runners, and left the patch for review.</p></div><aside class="action"><p class="eyebrow">Needs you</p><h3>Review the shipping repair</h3><p>The verified draft passed its protected tests and SonarQube gate.</p>${url(draft,"Open draft #1")}</aside></section>
<section class="card"><div class="case-title"><p class="label">New event intake trial · 23 December 2026</p><span class="pill green">Ready for review</span></div><h2>A fresh failure, a verified draft</h2><p>A new approved-branch push broke the shipping threshold. Automatic intake detected it. The first repair held on a Tirion timeout; a later attempt held on a moving trusted baseline. After fixes, a manual retry generated and published draft #21.</p><div class="grid"><div><div class="row"><span>Protected baseline replays</span><strong>3 expected failures</strong></div><div class="row"><span>Protected candidate replays</span><strong class="green-text">3 passes</strong></div></div><div><div class="row"><span>Exact candidate</span><code>7a6d90e</code></div><div class="row"><span>Full CI / SonarQube</span><strong class="green-text">Passed / OK</strong></div></div></div><p>The draft changes only the source. Its digest matches the Tirion receipt. Review it before merging.</p><div class="links">${url(repo+"/actions/runs/51285157399","New failed CI")} ${url(repo+"/actions/runs/51292200784","Successful retry")} ${url(repo+"/pull/21","Review draft #21")} ${url(repo+"/actions/runs/51293126534","Exact-candidate CI")} ${url("https://sonarcloud.io/dashboard?id=Aditya030207_ci-night-doctor&pullRequest=21","SonarQube gate")} <a href="${repo}/blob/main/runs/submission/automatic-repair.json">Recorded receipt</a></div><p class="note">This trial is separate from the long shipping run below. Later two-repository run 51280610993 completed 370 active minutes and 28/28 reviews but ended Needs review. Fresh recovery 51395079425 subsequently qualified both patches; separate pilot 51398064664 passed after only two active minutes and 4/4 handovers. See the retrospective run index for exact CI, Sonar and draft links. The short pilot is not six-hour evidence.</p></section>
<section class="metrics" aria-label="Qualifying shift results"><div class="metric"><strong>${elapsed}</strong><small>Active runner time</small></div><div class="metric"><strong>${end.completedReviews}/${end.checks}</strong><small>Scheduled reviews</small></div><div class="metric"><strong>${evidence.candidatePassed}/${evidence.baselinePassed}</strong><small>Protected tests passed</small></div><div class="metric"><strong>${gap}s</strong><small>Runner handoff time</small></div></section>
<section class="card"><div class="flow-head"><div><p class="label">Qualifying run · GitHub-hosted</p><h2>Through the night</h2><p>Every dot is a recorded check. The second runner resumed from the saved review number.</p></div><span class="pill green">Completed</span></div><div class="chart" aria-label="${reviews.length} scheduled reviews across two runners"><div class="track"></div>${marks}<div class="divider" style="left:${graphTransfer.toFixed(3)}%"></div><span class="transfer" style="left:${graphTransfer.toFixed(3)}%">Runner transfer</span><div class="axis"><span>${time(first.at)} IST</span><span>${time(end.at)} IST</span></div></div><div class="legend"><span><i class="dot"></i>Completed review</span><span>26 reviews, one verified repair</span></div><details><summary>All ${reviews.length} review events</summary><div class="table-wrap"><table><thead><tr><th>Review</th><th>Checked (IST)</th><th>Runner</th><th>Decision</th><th>Completed (IST)</th></tr></thead><tbody>${checks}</tbody></table></div></details><div class="links">${url(shift,"Original Actions run")} <a href="${repo}/blob/main/runs/submission/hosted-shift.jsonl">Timestamped log</a> <a href="${repo}/blob/main/docs/morning-report.md">Archived handover</a></div></section>
<div class="grid">
<section class="card"><div class="case-title"><p class="label">Case 01 · Shipping</p><span class="pill green">Verified</span></div><h2>The $50 threshold</h2><p>The minimum order value should qualify for free shipping.</p><div class="row"><span>Broken quote</span><strong class="large red-text">${money(evidence.observedFeeCents)}</strong></div><div class="row"><span>Repaired quote</span><strong class="large green-text">${money(evidence.expectedFeeCents)}</strong></div><div class="row"><span>Verified commit</span><code>${html(repairCommit.slice(0,7))}</code></div><div class="links">${url(repo+"/commit/"+repairCommit,"Patch")} ${url(repo+"/actions/runs/50269518300","GitHub checks")} ${url(repo+"/runs/155048510119","SonarQube")}</div></section>
<section class="card"><div class="case-title"><p class="label">Separate live drill · 18 December</p><span class="pill green">Recovered</span></div><h2>Pull the plug</h2><p>The process was stopped after repair and review. It resumed at the saved handover step.</p><div class="row"><span>Stopped</span><strong>${time(stopped.at)} IST</strong></div><div class="row"><span>Recovery completed in</span><strong>${((Date.parse(resumed.at)-Date.parse(stopped.at))/1000).toFixed(1)}s</strong></div><div class="row"><span>Completed repair / reviews</span><strong>${resumed.completedRepairs} / ${resumed.completedReviews}</strong></div><p class="note">The live stop and the two-runner transfer are separate events.</p><div class="links"><a href="${repo}/blob/main/runs/submission/restart.jsonl">Recovery event log</a> <a href="${repo}/blob/main/docs/judges.md">Reproduce recovery tests</a></div></section>
</div>
<section class="card"><div class="case-title"><p class="label">Case 02 · Life Admin Dashboard · 22 December</p><span class="pill green">Verified draft</span></div><h2>Same stale search, two paths</h2><p>A separate real-repository trial starts from the original short report. Tirion repairs the source and both browser routes pass without changing the tests.</p><div class="grid"><div><div class="row"><span>Three failing baseline runs</span><strong class="runs" aria-label="three expected failures"><i class="trial">×</i><i class="trial">×</i><i class="trial">×</i></strong></div><div class="row"><span>Three candidate runs passed</span><strong class="runs" aria-label="three passes"><i class="trial pass">✓</i><i class="trial pass">✓</i><i class="trial pass">✓</i></strong></div></div><div><div class="row"><span>New-code coverage</span><strong class="green-text">${html(Number(coverage.actualValue))}%</strong></div><div class="row"><span>Verified commit</span><code>${html(review.head.slice(0,7))}</code></div></div></div><div class="links">${url(life.baselineRun,"Failing baseline")} ${url(review.draftUrl,"Repair draft #4")} ${url(review.ciUrl,"Full CI")} ${url(review.sonarUrl,"SonarQube quality gate")} ${url(life.coverageRun,"Coverage job")} <a href="${repo}/blob/main/runs/submission/life-admin-repair.json">Recorded receipt</a></div></section>
<section class="card"><h2>What still needs you</h2><p>Choose the target and approve the protected test contract before an external repair. The worker produces a bounded patch and checks a maintainer-published draft. The qualifying shift handled one shipping repair and reviewed that draft; the Life Admin results come from separate trials.</p><p class="note">Earlier Life Admin attempts were held. A passing test alone is insufficient: mixed test results, stale checks, a changed draft, or a failed SonarQube gate keep the case on hold.</p><div class="links"><a href="${repo}/blob/main/docs/repair-follow-up.md">Repair attempts and limitations</a> <a href="${repo}/blob/main/docs/running.md">Run this project</a> <a href="${repo}/blob/main/docs/judges.md">Judge quickstart</a></div></section>
<footer class="foot"><span>Generated from committed, historical evidence. Verify with <code>npm run report:archive:check</code>.</span><a href="${repo}/blob/main/README.md">Project README</a></footer>
</main></body></html>
`;
if (process.argv.includes("--check")) {
  assert.equal(await readFile(destination, "utf8"), page, "Archive report is stale. Run npm run report:archive.");
  console.log("Archived report matches the verified evidence.");
} else {
  await writeFile(destination, page);
  console.log("Wrote docs/shift-report.html.");
}
