# Repository map

[README](../README.md) · [Running the crew](running.md) · [Judge quickstart](judges.md)

Begin with the scripts in `package.json`. Runtime code lives under `src/`, command entry points and regression tests under `scripts/`, and the reviewed historical evidence under `runs/submission/`.

| Area | Start here | Purpose |
| --- | --- | --- |
| Workflow and recovery | [workflow.mjs](../src/workflow.mjs) | Omega roles, tool steps, journal and saved checkpoint |
| Hosted coordinator | [shift.mjs](../scripts/shift.mjs), [shift-handoff.mjs](../src/shift-handoff.mjs) | Timed reviews, runner transfer and handover |
| Shipping repair | [shipping-repair.mjs](../src/shipping-repair.mjs), [sample](../sample) | Controlled regression, Tirion sandbox and protected tests |
| Real repository repair | [repository-policy.mjs](../src/repository-policy.mjs), [repository-repair.mjs](../src/repository-repair.mjs), [repository-candidate.mjs](../src/repository-candidate.mjs) | Approved revision, isolated candidate, bounded edit and repeat verification |
| Review an approved revision | [repository-review.mjs](../src/repository-review.mjs), [review-evidence.mjs](../src/review-evidence.mjs) | GitHub Actions and SonarQube checks pinned to the candidate |
| Morning Report | [morning-report.mjs](../src/morning-report.mjs), [render-archive-report.mjs](../scripts/render-archive-report.mjs) | Runtime summary and browsable offline evidence |
| Judge evidence | [runs/submission](../runs/submission), [verify-submission-evidence.mjs](../scripts/verify-submission-evidence.mjs) | Original run events, recovery record and archived receipt |
| CI | [.github/workflows](../.github/workflows) | Protected tests, dependency review, hosted shift and reporting |

## Review and run

`npm run test:workflow` covers checkpoint recovery, interrupted repairs and draft holds. `npm run test:repository` covers path controls, candidate scope, repeat verification and exact-revision reviews. `npm run test:evidence` checks the archived log verifier. `npm run report:archive:check` ensures the generated HTML matches the archived input.

Runtime checkpoints and raw sessions stay outside the tracked evidence. See [SECURITY.md](../SECURITY.md) for the security model.
