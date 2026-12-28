# Good morning from CI Night Doctor

Documentation corrected on 28 December 2026, after the 23 December submission deadline. This is a retrospective index of separate recorded runs, not a new qualifying run or a change to the submitted demo. Historical logs and receipts are unchanged.

## Fresh failure repaired · 23 December 2026

**Ready for human review:** [draft #21](https://github.com/Aditya030207/ci-night-doctor/pull/21), candidate `7a6d90e28d89220f15948a6b2a33f5aa19e8e7c8`.

- A new approved-branch push changed the shipping threshold from 5000 to 5002 cents. [Its failed CI](https://github.com/Aditya030207/ci-night-doctor/actions/runs/51285157399) triggered automatic intake.
- The first event-triggered repair held on a Tirion editing timeout and published no draft. A later retry held on the moving trusted baseline. After those fixes, [manual retry 51292200784](https://github.com/Aditya030207/ci-night-doctor/actions/runs/51292200784) completed the repair and published the source-only draft.
- Tirion's first line proposal was rejected for format; its second proposal passed. The unchanged protected checks reproduced the failure three times and passed three times on the candidate.
- [Full candidate CI and exact-revision verification](https://github.com/Aditya030207/ci-night-doctor/actions/runs/51293126534) passed. [SonarQube gate: OK](https://sonarcloud.io/dashboard?id=Aditya030207_ci-night-doctor&pullRequest=21) on that same head.
- Verified source SHA-256: `df3e08d61803031861a860b479292740115b978919af65bed6e2669308d65ace`. GitHub attributes both author and committer to `Aditya030207`.

[Structured evidence](../runs/submission/automatic-repair.json) · [Workflow-generated Morning Report](../runs/submission/automatic-morning-report.md). The draft remains unmerged. This repair is a separate event-intake trial from the historical qualifying shift below.

## Later two-repository shift and separate recovery

The [completed two-repository run 51280610993](https://github.com/Aditya030207/ci-night-doctor/actions/runs/51280610993) recorded **370 active minutes and 28/28 reviews**, but ended **Needs review**. Shipping timed out; the original LifeAdmin candidate passed focused tests but failed TypeScript compilation. Those holds remain historical.

A [fresh recovery run](https://github.com/Aditya030207/ci-night-doctor/actions/runs/51395079425) subsequently qualified both candidates with three red baseline runs, three green candidate runs, full tests and the LifeAdmin build. The [separate short pilot](https://github.com/Aditya030207/ci-night-doctor/actions/runs/51398064664) passed with **2 active minutes and 4/4 handovers**. It does not replace the six-hour evidence.

- Shipping: [draft #25](https://github.com/Aditya030207/ci-night-doctor/pull/25), head `5d3de836da1679bf7d05648f1f5f6c5a194bd86c`, [exact CI](https://github.com/Aditya030207/ci-night-doctor/actions/runs/51391742319), [Sonar gate](https://sonarcloud.io/dashboard?id=Aditya030207_ci-night-doctor&pullRequest=25).
- LifeAdmin: [draft #7](https://github.com/Aditya030207/life-admin-dashboard/pull/7), head `609a4529f33d5ef4e0e5e54bcf4755cc79a3f3de`, [exact CI](https://github.com/Aditya030207/life-admin-dashboard/actions/runs/51397225393), [measured Sonar scan](https://github.com/Aditya030207/life-admin-dashboard/actions/runs/51397529369). The patch removes the custom invalid-date message; maintainer review remains necessary.

[Saved pilot report](../runs/submission/hosted-recovery/morning-report.md) · [Repair receipts](../runs/submission/hosted-recovery/repairs.json) · [Recovery history](hosted-repair-recovery.md)

## Original long shipping shift · run 50513321604

The following sections describe the original long shipping run only. Its final archived review was `ready_for_review` and both Actions jobs succeeded. The separate restart drill is linked from the [judge quickstart](judges.md). These recorded results are not a claim about today's live draft state.

## One shipping regression repaired

- At $50.00, the broken quote charged $4.99 for shipping. The repaired quote charged $0.00.
- The candidate passed all 5 protected shipping tests. The original revision failed 1.
- **Draft** Ready for human review

## What the original final review found

- GitHub Actions passed on the draft revision.
- SonarQube passed on the draft revision.
- The SonarQube gate on `main` passed.

**Needs you** Review the draft.

## Repair evidence

- [Repair commit `7d8a1c5`](https://github.com/Aditya030207/ci-night-doctor/commit/7d8a1c58ebf594c5aa001e0d30b4950bda35a234)
- [GitHub Actions check](https://github.com/Aditya030207/ci-night-doctor/actions/runs/50269518300/job/155047978900)
- [SonarQube check](https://github.com/Aditya030207/ci-night-doctor/runs/155048510119)
- [Repair draft](https://github.com/Aditya030207/ci-night-doctor/pull/1)
- [SonarQube Cloud project](https://sonarcloud.io/project/overview?id=Aditya030207_ci-night-doctor)

## Original overnight activity

- **Shift** 19 Dec 2026, 10:20 PM to 20 Dec 2026, 4:32 AM IST
- **Scheduled reviews** 26
- **Omega reviews completed** 26
- Omega's shift transferred automatically to another GitHub runner after 81 seconds.

[Original GitHub Actions run and event log](https://github.com/Aditya030207/ci-night-doctor/actions/runs/50513321604) · 6 hours 10 minutes of recorded runner activity.
