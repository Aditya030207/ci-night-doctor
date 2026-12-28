# CI Night Doctor judge quickstart

CI Night Doctor reproduces a shipping regression, hands the repair to Tirion, and gives the maintainer a draft backed by protected tests and exact-revision checks. At the free-shipping minimum of $50.00, the broken version charged $4.99. The repaired version charged $0.00 and passed all five shipping tests.

[Watch the submitted demo (2:59.8)](https://youtu.be/-cWBHfImBEA) · [Open the interactive Morning Brief](https://aditya030207.github.io/ci-night-doctor/shift-report.html)

> **Post-submission documentation update · 28 December 2026.** Corrections below distinguish recorded runs. They do not change historical logs, the submitted video, or the evidence available by the 23 December deadline.

## Latest verified two-repository recovery

**Both exact repair drafts are ready for maintainer review.** The [fresh recovery](https://github.com/Aditya030207/ci-night-doctor/actions/runs/51395079425) qualified both patches; the [short hosted pilot](https://github.com/Aditya030207/ci-night-doctor/actions/runs/51398064664) passed both runner jobs, completed **4/4 Omega handovers**, and published a **Verified** report after **2 active minutes**. This is separate from the six-hour evidence below.

| Case | Exact source-only repair head | Passing CI | SonarQube |
| --- | --- | --- | --- |
| [Shipping draft #25](https://github.com/Aditya030207/ci-night-doctor/pull/25) | `5d3de836da1679bf7d05648f1f5f6c5a194bd86c` | [Full PR CI](https://github.com/Aditya030207/ci-night-doctor/actions/runs/51391742319) | [Exact-head gate: OK](https://sonarcloud.io/dashboard?id=Aditya030207_ci-night-doctor&pullRequest=25) |
| [LifeAdmin draft #7](https://github.com/Aditya030207/life-admin-dashboard/pull/7) | `609a4529f33d5ef4e0e5e54bcf4755cc79a3f3de` | [Full PR CI](https://github.com/Aditya030207/life-admin-dashboard/actions/runs/51397225393) | [Measured scan passed](https://github.com/Aditya030207/life-admin-dashboard/actions/runs/51397529369), [new-code coverage: 100%](https://sonarcloud.io/dashboard?id=Aditya030207_life-admin-dashboard&pullRequest=7) |

Each patch reproduced three protected baseline failures and passed three candidate runs; independent qualification replayed both and ran full tests. LifeAdmin also passed the TypeScript/Vite build. The reviewer binds the source digest, original parent, draft head, PR CI and Sonar analysis. Repair drafts remain unmerged. The generated LifeAdmin patch removes the custom invalid-date message, which remains a maintainer-review item.

[Verified Morning Report](../runs/submission/hosted-recovery/morning-report.md) · [Repair receipts](../runs/submission/hosted-recovery/repairs.json) · [Timestamped pilot log](../runs/submission/hosted-recovery/events.jsonl) · [Recovery details and limitations](hosted-repair-recovery.md)

The [completed two-repository six-hour run](https://github.com/Aditya030207/ci-night-doctor/actions/runs/51280610993) recorded **370 active minutes and 28/28 reviews**, but finished **Needs review**. Its original shipping timeout and build-invalid LifeAdmin candidate remain historical holds. Two later held attempts are preserved; the green recovery and pilot above are new runs. Twenty-eight reviews are not twenty-eight repairs.

## Evidence from the hosted shift

- **Repair** Tirion made the one-line change inside the Omega workflow. The verifier matched the repaired file to the draft revision. [Repair commit](https://github.com/Aditya030207/ci-night-doctor/commit/7d8a1c58ebf594c5aa001e0d30b4950bda35a234) · [Protected shipping checks](https://github.com/Aditya030207/ci-night-doctor/actions/runs/50269518300/job/155047978900) · [Draft SonarQube check](https://github.com/Aditya030207/ci-night-doctor/runs/155048510119)
- **Clock out** The crew ran for 6 hours 10 minutes on GitHub-hosted runners and completed 26 Omega reviews. The second runner restored the verified repair automatically after an 81-second transfer. [Original workflow](https://github.com/Aditya030207/ci-night-doctor/actions/runs/50513321604) · [Timestamped run log](../runs/submission/hosted-shift.jsonl)
- **Pull the plug** In a separate live run, the process was killed after the repair and review were saved. Omega restarted at handover, with one completed repair and one completed review. [Recorded restart events](../runs/submission/restart.jsonl)
- **Handover** The final report leads with the verified repair and leaves the draft for maintainer review. [Morning Report](morning-report.md) · [SonarQube gate on main](https://sonarcloud.io/dashboard?id=Aditya030207_ci-night-doctor&branch=main)

The hosted log preserves original event timestamps and selected verification fields. It excludes raw model output and local runtime paths. The separate restart log records the actual termination and recovery.

Run `node scripts/verify-submission-evidence.mjs` to check the archived logs locally. It checks the recorded duration, review sequence, runner handoff, final check results, and restart counts. The original Actions and SonarQube links above provide the live records.

## Reproduce the protected checks

From a fresh checkout, use Node.js 22.18 or later.

```sh
npm ci --ignore-scripts
npm test
npm run test:replay
npm run test:workflow
npm run test:repository
npm run test:evidence
```

The shipping replay checks that the broken revision fails at the expected boundary and the repaired revision passes. The workflow suite kills a real child process after triage and again during a separate repair attempt. It checks that Omega reruns the isolated shipping repair and reuses completed triage. An interrupted repository adapter case stops for maintainer review because its npm scripts can have external effects. These repeatable tests use a scripted model. The separate live restart and hosted run above used Tirion and the local Ollama model.

## Evidence on a second repository

The protected browser test in Life Admin Dashboard failed on the pinned original revision. In a separate live trial, Omega gave Tirion a short bug description, approved source and the reproduced assertion. Tirion generated a bounded patch. Both the push and pull request verified that exact patch through lint, build, unit and browser checks. [Original failed CI](https://github.com/Aditya030207/life-admin-dashboard/actions/runs/50603296674) · [Tirion repair draft](https://github.com/Aditya030207/life-admin-dashboard/pull/2) · [Passing pull request CI](https://github.com/Aditya030207/life-admin-dashboard/actions/runs/50871498424)

A later home-link test caught a navigation path outside the original repair's coverage. The standalone app draft includes the separately implemented fix for both routes. [Repair scope and replay results](repair-follow-up.md) · [Home-link follow-up](https://github.com/Aditya030207/life-admin-dashboard/pull/3)

A fresh Tirion repair then handled both Overview routes from the original short report and protected test feedback. It changed only the approved source file. Omega verified three failing baseline runs and three passing candidate runs. On the same commit, the full Life Admin CI workflow passed and SonarQube measured 100% coverage on the new code. [Draft repair](https://github.com/Aditya030207/life-admin-dashboard/pull/4) · [Full CI](https://github.com/Aditya030207/life-admin-dashboard/actions/runs/51129059109) · [SonarQube gate](https://sonarcloud.io/dashboard?id=Aditya030207_life-admin-dashboard&pullRequest=4) · [Browser coverage run](https://github.com/Aditya030207/life-admin-dashboard/actions/runs/51131839881)

## Fresh failure repaired · 23 December 2026

**Ready for human review:** [draft #21](https://github.com/Aditya030207/ci-night-doctor/pull/21), candidate `7a6d90e28d89220f15948a6b2a33f5aa19e8e7c8`.

- A new approved-branch push changed the shipping threshold from 5000 to 5002 cents. [Its failed CI](https://github.com/Aditya030207/ci-night-doctor/actions/runs/51285157399) triggered automatic intake.
- The first event-triggered repair held on a Tirion editing timeout and published no draft. A later retry held on the moving trusted baseline. After those fixes, [manual retry 51292200784](https://github.com/Aditya030207/ci-night-doctor/actions/runs/51292200784) completed the repair and published the source-only draft.
- Tirion's first line proposal was rejected for format; its second proposal passed. The unchanged protected checks reproduced the failure three times and passed three times on the candidate.
- [Full candidate CI and exact-revision verification](https://github.com/Aditya030207/ci-night-doctor/actions/runs/51293126534) passed. [SonarQube gate: OK](https://sonarcloud.io/dashboard?id=Aditya030207_ci-night-doctor&pullRequest=21) on that same head.
- Verified source SHA-256: `df3e08d61803031861a860b479292740115b978919af65bed6e2669308d65ace`. GitHub attributes both author and committer to `Aditya030207`.

[Structured evidence](../runs/submission/automatic-repair.json) · [Workflow-generated Morning Report](../runs/submission/automatic-morning-report.md). The draft remains unmerged. This repair is a separate event-intake trial from the historical qualifying shift below.

The [completed two-repository shift](https://github.com/Aditya030207/ci-night-doctor/actions/runs/51280610993) recorded 370 active minutes and 28/28 Omega reviews and ended **Needs review**. Shipping's initial edit timed out. The original LifeAdmin candidate passed its focused tests but failed the full TypeScript build and differed from reference draft #5. It remains held. The fresh source-only drafts, full qualification, exact CI/Sonar and passing short pilot are linked at the top of this page. This recovery does not rewrite the original shift.

## Repeated verification

The repository adapter stops before editing if the protected failure disappears during replay. It emits a patch only after three passing results for the same candidate and keeps the outcome sequence in the receipt. Regression tests cover an inconsistent baseline and a candidate that passes once before failing. Repeated verification was inspired by [Flaky Hunter](https://github.com/Bharath-970/flaky-hunter) and [TestTrust](https://github.com/Kunal-deadlock/TestTrust).

## Live multi-repository replay

In a short controlled replay, one watch batch found two existing failed workflows on explicitly approved branches. Omega ran the protected checks and Tirion generated a candidate for each case on its first attempt. Both cases reproduced the failure in three fresh runs and passed three runs with the patch. The rescan reused both Omega results without invoking Tirion. With the repair policies omitted, both cases requested approval.

| Case | Watched CI | Verification and next action |
| --- | --- | --- |
| Shipping threshold | [Failed CI](https://github.com/Aditya030207/ci-night-doctor/actions/runs/50268830956) | The generated source matched the existing draft. GitHub CI and SonarQube passed for that exact revision. [Review the draft](https://github.com/Aditya030207/ci-night-doctor/pull/1) |
| Life Admin record navigation | [Failed CI](https://github.com/Aditya030207/life-admin-dashboard/actions/runs/51119868490) | The fresh patch passed lint, build, 29 unit tests, and 21 browser tests locally. Its source differed from the previous green draft, so the exact-revision verifier held it for separate CI and SonarQube checks. [Previously reviewed draft](https://github.com/Aditya030207/life-admin-dashboard/pull/4) |
| Life Admin main | [Passing CI](https://github.com/Aditya030207/life-admin-dashboard/actions/runs/38878479913) | Skipped. |

[Structured replay receipt](../runs/submission/watch-batch.json). This replay used Tirion's subscription-backed model with an isolated test adapter. The original six-hour shift remains the evidence for unattended runtime.

## Review the exact repair commit

The repository adapter's [draft reviewer](running.md#review-a-repository-repair-draft) matches the published source to the protected repair receipt. It holds a draft if the source, baseline, full GitHub CI run, or SonarQube result is missing or belongs to a different commit. This review step takes inspiration from the linked checks in [Mafia CI's repair proof](https://github.com/prx-my/mdutils-mafia/pull/2) and [Doorknock's morning report](https://github.com/big14way/doorknock/blob/main/runs/night-2026-12-22/morning-report.md).

## Run the hosted crew

In the project repository, a maintainer can dispatch pilot mode for a short run or full mode for a six-hour shift. The workflow checks this repository and its public repair draft. [Hosted workflow](https://github.com/Aditya030207/ci-night-doctor/actions/workflows/hosted-shift.yml) · [Local tool setup](running.md#run-the-shipping-repair-and-shift)
