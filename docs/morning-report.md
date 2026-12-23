# Good morning from CI Night Doctor

Here's what your CI crew found during the shift.

## Fresh failure repaired · 23 December 2026

**Ready for human review:** [draft #21](https://github.com/Aditya030207/ci-night-doctor/pull/21), candidate `7a6d90e28d89220f15948a6b2a33f5aa19e8e7c8`.

- A new approved-branch push changed the shipping threshold from 5000 to 5002 cents. [Its failed CI](https://github.com/Aditya030207/ci-night-doctor/actions/runs/51285157399) triggered automatic intake.
- The first event-triggered repair held on a Tirion editing timeout and published no draft. A later retry held on the moving trusted baseline. After those fixes, [manual retry 51292200784](https://github.com/Aditya030207/ci-night-doctor/actions/runs/51292200784) completed the repair and published the source-only draft.
- Tirion's first line proposal was rejected for format; its second proposal passed. The unchanged protected checks reproduced the failure three times and passed three times on the candidate.
- [Full candidate CI and exact-revision verification](https://github.com/Aditya030207/ci-night-doctor/actions/runs/51293126534) passed. [SonarQube gate: OK](https://sonarcloud.io/dashboard?id=Aditya030207_ci-night-doctor&pullRequest=21) on that same head.
- Verified source SHA-256: `df3e08d61803031861a860b479292740115b978919af65bed6e2669308d65ace`. GitHub attributes both author and committer to `Aditya030207`.

[Structured evidence](../runs/submission/automatic-repair.json) · [Workflow-generated Morning Report](../runs/submission/automatic-morning-report.md). The draft remains unmerged. This repair is a separate event-intake trial from the historical qualifying shift below.

The [new six-hour run](https://github.com/Aditya030207/ci-night-doctor/actions/runs/51280610993) was still monitoring its first window at this snapshot. Its initial shipping attempt held on a Tirion timeout; the Life Admin year-zero candidate passed three protected replays (source digest `8fa27dd404ada8242c2b9eded70e428c961b5b6f6950cffe5c37c2fd7f6e54e4`). These are intermediate results, not a completed six-hour result or exact-head approval of that Life Admin candidate.

## One shipping regression repaired

- At $50.00, the broken quote charged $4.99 for shipping. The repaired quote charged $0.00.
- The candidate passed all 5 protected shipping tests. The original revision failed 1.
- **Draft** Ready for human review

## What the latest review found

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

## Overnight activity

- **Shift** 19 Dec 2026, 10:20 PM to 20 Dec 2026, 4:32 AM IST
- **Scheduled reviews** 26
- **Omega reviews completed** 26
- Omega's shift transferred automatically to another GitHub runner after 81 seconds.

[Original GitHub Actions run and event log](https://github.com/Aditya030207/ci-night-doctor/actions/runs/50513321604) · 6 hours 10 minutes of recorded runner activity.
