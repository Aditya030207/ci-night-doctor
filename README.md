# CI Night Doctor

<p align="center">
  <img src="docs/assets/cover.webp" alt="CI Night Doctor. Evidence you can review over your morning coffee." width="100%">
</p>

**An overnight crew for reproducible CI regressions.** Omega coordinates the work and recovers interrupted steps. Tirion writes a bounded repair. Protected tests and SonarQube determine whether the candidate is ready for human review.

[Watch the submitted demo (2:59.8)](https://youtu.be/-cWBHfImBEA) · [Judge quickstart](docs/judges.md) · [Interactive Morning Brief](https://aditya030207.github.io/ci-night-doctor/shift-report.html) · [Run the crew](docs/running.md)

[![CI on main](https://github.com/Aditya030207/ci-night-doctor/actions/workflows/sample-ci.yml/badge.svg?branch=main)](https://github.com/Aditya030207/ci-night-doctor/actions/workflows/sample-ci.yml)
[![SonarQube main quality gate](https://sonarcloud.io/api/project_badges/measure?project=Aditya030207_ci-night-doctor&metric=alert_status)](https://sonarcloud.io/project/overview?id=Aditya030207_ci-night-doctor)
[![MIT License](https://img.shields.io/badge/license-MIT-285c45)](LICENSE)

> **Post-submission documentation update · 28 December 2026.** Corrections below distinguish recorded runs. They do not change historical logs, the submitted video, or the evidence available by the 23 December deadline.

## Latest verified two-repository recovery

**Both exact repair drafts are ready for maintainer review.** The [fresh recovery](https://github.com/Aditya030207/ci-night-doctor/actions/runs/51395079425) qualified both patches; the [short hosted pilot](https://github.com/Aditya030207/ci-night-doctor/actions/runs/51398064664) passed both runner jobs, completed **4/4 Omega handovers**, and published a **Verified** report after **2 active minutes**. This is separate from the six-hour evidence below.

| Case | Exact source-only repair head | Passing CI | SonarQube |
| --- | --- | --- | --- |
| [Shipping draft #25](https://github.com/Aditya030207/ci-night-doctor/pull/25) | `5d3de836da1679bf7d05648f1f5f6c5a194bd86c` | [Full PR CI](https://github.com/Aditya030207/ci-night-doctor/actions/runs/51391742319) | [Exact-head gate: OK](https://sonarcloud.io/dashboard?id=Aditya030207_ci-night-doctor&pullRequest=25) |
| [LifeAdmin draft #7](https://github.com/Aditya030207/life-admin-dashboard/pull/7) | `609a4529f33d5ef4e0e5e54bcf4755cc79a3f3de` | [Full PR CI](https://github.com/Aditya030207/life-admin-dashboard/actions/runs/51397225393) | [Measured scan passed](https://github.com/Aditya030207/life-admin-dashboard/actions/runs/51397529369), [new-code coverage: 100%](https://sonarcloud.io/dashboard?id=Aditya030207_life-admin-dashboard&pullRequest=7) |

Each patch reproduced three protected baseline failures and passed three candidate runs; independent qualification replayed both and ran full tests. LifeAdmin also passed the TypeScript/Vite build. The reviewer binds the source digest, original parent, draft head, PR CI and Sonar analysis. Repair drafts remain unmerged. The generated LifeAdmin patch removes the custom invalid-date message, which remains a maintainer-review item.

[Verified Morning Report](runs/submission/hosted-recovery/morning-report.md) · [Repair receipts](runs/submission/hosted-recovery/repairs.json) · [Timestamped pilot log](runs/submission/hosted-recovery/events.jsonl) · [Recovery details and limitations](docs/hosted-repair-recovery.md)

The [completed two-repository six-hour run](https://github.com/Aditya030207/ci-night-doctor/actions/runs/51280610993) recorded **370 active minutes and 28/28 reviews**, but finished **Needs review**. Its original shipping timeout and build-invalid LifeAdmin candidate remain historical holds. Two later held attempts are preserved; the green recovery and pilot above are new runs. Twenty-eight reviews are not twenty-eight repairs.

## The morning brief

[![Morning brief showing the overnight timeline, 26 completed reviews, five passing protected tests and the 81-second runner transfer](docs/assets/morning-brief.png)](https://aditya030207.github.io/ci-night-doctor/shift-report.html)

The qualifying shift ran for **6 hours 10 minutes** across two GitHub-hosted Linux runners. It repaired one shipping regression and completed 26 scheduled reviews. The Morning Report tells the maintainer what happened and which draft is ready for review. The interactive archive also includes the separate live restart drill and Life Admin repair.

[Open the interactive report](https://aditya030207.github.io/ci-night-doctor/shift-report.html) · [Markdown Morning Report](docs/morning-report.md) · [Original hosted run](https://github.com/Aditya030207/ci-night-doctor/actions/runs/50513321604) · [Timestamped logs](runs/submission/hosted-shift.jsonl)

## Proof, by case

| Outcome | Recorded evidence |
| --- | --- |
| **New failure detected; repaired draft verified** | A new approved-branch failure triggered intake. Two held attempts preceded a successful manual retry. Tirion reproduced the failure 3×, passed the unchanged checks 3×, and the published source-only candidate passed full CI and SonarQube at the same head. [Draft #21](https://github.com/Aditya030207/ci-night-doctor/pull/21) · [Exact-candidate CI](https://github.com/Aditya030207/ci-night-doctor/actions/runs/51293126534) · [Receipt](runs/submission/automatic-repair.json) |
| **A $50 shipping regression repaired** | The broken boundary returned $4.99. Tirion restored the $0.00 fee; all five protected tests passed. [Failing CI](https://github.com/Aditya030207/ci-night-doctor/actions/runs/50268830956) · [Repair](https://github.com/Aditya030207/ci-night-doctor/pull/1) · [Passing CI](https://github.com/Aditya030207/ci-night-doctor/actions/runs/50269518300) |
| **The crew survived an interruption** | A separate live process kill stopped after repair and review. Omega resumed at handover, recording one completed repair and one completed review. [Restart log](runs/submission/restart.jsonl) · [Reproduce the checks](#try-the-checks) |
| **A real app repaired from a short report** | Life Admin Dashboard had stale search and type filters through two Overview navigation routes. Tirion generated the patch from the original description. Both unchanged browser tests failed in three baseline runs and passed in three candidate runs. [Failing baseline](https://github.com/Aditya030207/life-admin-dashboard/actions/runs/51119868490) · [Tirion draft](https://github.com/Aditya030207/life-admin-dashboard/pull/4) |
| **The same Life Admin revision passed both gates** | Commit `3508f30` passed lint, build, 29 unit tests and 21 browser tests. SonarQube measured 100% coverage on the new code. [Full CI](https://github.com/Aditya030207/life-admin-dashboard/actions/runs/51129059109) · [SonarQube](https://sonarcloud.io/dashboard?id=Aditya030207_life-admin-dashboard&pullRequest=4) · [Receipt](runs/submission/life-admin-repair.json) |

[![Recorded Life Admin home-link regression before and after Tirion repair](docs/assets/life-admin-before-after.webp)](https://github.com/Aditya030207/life-admin-dashboard/pull/4)

The Life Admin repairs are separate trials. The six-hour qualifying log covers the shipping repair and its scheduled reviews.

## How the repository repair works

```mermaid
flowchart TD
    A["Maintainer approves a failure and test contract"] --> B["Omega triage"]
    B --> C["Protected baseline replay"]
    C -->|"Stable failure"| D["Tirion in isolated candidate"]
    C -->|"Mixed or unknown"| H["Hold for review"]
    D --> E["Protected tests and scope checks"]
    E -->|"Verified patch"| F["Maintainer publishes draft"]
    E -->|"Unverified"| H
    F --> G["Exact revision: CI + SonarQube"]
    G -->|"Both pass"| I["Morning Report / ready for review"]
    G -->|"Stale or failed"| H
    H --> I
```

- **Omega** runs the triage, repair, review and handover workflow with persistent checkpoints. The hosted shift transfers its structured evidence between runners.
- **Tirion** works in a disposable candidate directory. The repository adapter verifies the same failure three times and accepts a candidate only after three passing runs with unchanged protected files.
- **SonarQube and GitHub Actions** validate the exact draft commit. The reviewer checks the source digest and confirms the full CI run and SonarQube analysis correspond to the approved pull request.

## Try the checks

Node.js 22.18+ and npm. The archived evidence replay and deterministic regression tests need no AI credentials.

```bash
git clone https://github.com/Aditya030207/ci-night-doctor.git
cd ci-night-doctor
npm ci --ignore-scripts
npm test
npm run test:replay
npm run test:workflow
npm run test:repository
npm run test:evidence
npm run report:archive:check
```

The workflow tests use scripted models and real child-process termination. The archived hosted shift and separate restart logs record live Tirion and Omega execution.

Generate the browsable archive with `npm run report:archive`; open `docs/shift-report.html` locally. Full setup for [local inference](docs/running.md#run-the-shipping-repair-and-shift), [hosted shifts](docs/running.md#run-the-shipping-repair-and-shift), [your own repository](docs/running.md#repair-a-regression-in-your-own-repository), and [exact-draft review](docs/running.md#review-a-repository-repair-draft) is in the running guide.

## Judging evidence

| Criterion | Where to check |
| --- | --- |
| Tirion and SonarQube | [Build journal](docs/build-journal.md) and [Life Admin repair](https://github.com/Aditya030207/life-admin-dashboard/pull/4) |
| Omega | [6-hour log](runs/submission/hosted-shift.jsonl), [restart evidence](runs/submission/restart.jsonl), [workflow tests](scripts/workflow-replay.test.mjs) |
| Tools working together | [Exact revision reviewer](src/repository-review.mjs), [protected repair worker](src/repository-repair.mjs) |
| Real-world trust | [Failed attempts and fixes](docs/repair-follow-up.md), [security policy](SECURITY.md) |
| Demo | [Submitted demo (2:59.8)](https://youtu.be/-cWBHfImBEA) and [judge quickstart](docs/judges.md) |

## What went wrong and what remains

Early attempts at the two-route Life Admin repair were held. A stronger model through Tirion eventually generated an independently verified patch from the same short description. The initial SonarQube scan had no coverage data. Rerunning the unchanged protected browser tests with measurement produced the passing coverage report.

## Watch CI

Run `npm run watch:ci` to check CI Night Doctor's `main` branch. The scheduled GitHub workflow uses the same [single-repository watchlist](.github/ci-watch.json).

To watch multiple repositories, save a separate JSON watchlist and pass it with `npm run watch:ci -- /path/to/watchlist.json`. Include one entry per repository, branch, and workflow you approve, up to eight entries. This example checks both projects.

```json
[
  { "repository": "Aditya030207/ci-night-doctor", "workflow": "sample-ci.yml", "branch": "main" },
  { "repository": "Aditya030207/life-admin-dashboard", "workflow": "ci.yml", "branch": "main" }
]
```

Cases keep the same ID across scans of the same failing commit. Repair is opt-in and saves a local patch for review. See the [watch and repair guide](docs/running.md#watch-multiple-repositories-for-failed-ci) for setup.

A [live two-repository replay](docs/judges.md#live-multi-repository-replay) verified both candidates and reused both results on rescan. It also shows why a passing local patch cannot inherit CI or SonarQube approval from a different draft.

[Full repair history](docs/repair-follow-up.md) · [Repository map](docs/repository-map.md) · [Build journal](docs/build-journal.md) · [Security](SECURITY.md)

Built for [WeMakeDevs Night Shift](https://www.wemakedevs.org/hackathons/nightshift) with Tirion, Omega and SonarQube. MIT licensed.
