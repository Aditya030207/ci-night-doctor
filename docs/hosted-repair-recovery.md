# Recovering the two hosted repair holds

> **Post-submission documentation update · 28 December 2026.** Corrections below distinguish recorded runs. They do not change historical logs, the submitted video, or the evidence available by the 23 December deadline.

The completed [original shift](https://github.com/Aditya030207/ci-night-doctor/actions/runs/51280610993) remains historical: 370 active monitoring minutes and 28/28 Omega reviews, with two shipping/review holds. Recovery uses fresh runs and does not restart or amend that shift.

## What failed

Shipping's editor did not return a usable receipt. The hosted workflow now opts into the established `NIGHT_DOCTOR_LINE_PROPOSALS=1` mode. Tirion sees numbered source excerpts, runs with every tool denied, and proposes bounded replacements. The trusted verifier applies the proposal and replays unchanged protected tests three times before and after the change. The receipt cache distinguishes proposal mode from direct editing.

The original LifeAdmin candidate has source SHA-256 `8fa27dd404ada8242c2b9eded70e428c961b5b6f6950cffe5c37c2fd7f6e54e4` on baseline `bd36833b28d0bdf0992a6e115c6af887b8d2aaec`. Its focused contract passed three times and all 30 unit tests pass, but `npm run build` reports TS2531 at `src/domain.ts:18` and `:19` because the regular-expression result may be null. It remains held. Its source differs from reference draft #5, so that draft's checks cannot verify this patch.

## Qualification and review

Fresh candidates must pass full `npm test`; LifeAdmin must also pass `npm run build`. Its trusted build preflight can return bounded compiler locations for the approved source and the model's own rejected source-only patch to the next attempt. Raw protected-test logs stay outside editor prompts. These run in disposable trusted checkouts after generation, with the candidate digest and tracked source scope rechecked after every command. A unit-green/build-red regression test covers the historical failure class.

The workflow has three explicit modes:

- `repair`: discover the approved failing revisions, generate fresh patches, qualify them, and upload immutable receipts. This is the default. With `receipt_run`, it restores only previously qualified cases, replays their three red/three green protected tests plus full checks, and generates fresh repairs for the held cases.
- `pilot`: monitor two short windows and exercise the runner handoff and Morning Report.
- `full`: monitor the two 185-minute windows.

After publishing source-only draft commits, bind their exact heads and PR numbers in `.github/hosted-repair-cases.json`. A review run can set `receipt_run` to the successful repair run. The workflow verifies that run's provenance and qualification receipts (review requires a successful batch), then checks each draft's source digest, CI revision and SonarQube evidence. It does not regenerate a different patch while reviewing the saved one.

```sh
gh workflow run hosted-repair-shift.yml --repo Aditya030207/ci-night-doctor \
  --ref repair-hosted-holds -f mode=repair

gh workflow run hosted-repair-shift.yml --repo Aditya030207/ci-night-doctor \
  --ref repair-hosted-holds -f mode=pilot -f receipt_run=REPAIR_RUN_ID
```

LifeAdmin's separate scanner validates the open draft, source-only commit, original baseline and candidate digest before scanning. It measures real LCOV coverage on the exact source revision. Organization `aditya030207` now enables SonarQube secretless analysis with the user's confirmation; the scanner uses pinned OIDC authentication for the bound project.

The infrastructure and generated repairs stay in unmerged drafts. A fresh pilot establishes current readiness; it does not turn the original held run green.

## Same-case recovery evidence

The [successful repair recovery](https://github.com/Aditya030207/ci-night-doctor/actions/runs/51395079425) restored shipping's exact saved patch and generated a fresh LifeAdmin repair from the original observation. Both cases reproduced three red baseline tests and three green candidate tests, then repeated that protected verification during independent full qualification. LifeAdmin passed full unit tests and the TypeScript/Vite build.

- [Shipping draft #25](https://github.com/Aditya030207/ci-night-doctor/pull/25): head `5d3de836da1679bf7d05648f1f5f6c5a194bd86c`, source SHA-256 `8d8466d9a75eaeff6bb1b16898033455ed964c636f0bab6ecd596ba8102f8ddc`. Its exact pull-request CI and Sonar gate passed.
- [LifeAdmin draft #7](https://github.com/Aditya030207/life-admin-dashboard/pull/7): head `609a4529f33d5ef4e0e5e54bcf4755cc79a3f3de`, source SHA-256 `86e238d7f876ca86af5a4c7dc8e9078a6052f5eef1f2b6633db2c977c7f3d26c`. Exact pull-request CI passed in run 51397225393; measured Sonar scan 51397529369 passed with 100% new-code coverage. The generated patch also removes the custom invalid-date message; this stays visible for maintainer review.

The earlier fresh batches [51384989771](https://github.com/Aditya030207/ci-night-doctor/actions/runs/51384989771) and [51391881077](https://github.com/Aditya030207/ci-night-doctor/actions/runs/51391881077) remain held for LifeAdmin syntax failures. Their saved shipping result was replayed, not regenerated or silently rewritten.


The [short hosted pilot](https://github.com/Aditya030207/ci-night-doctor/actions/runs/51398064664) passed both jobs and published a **Verified** Morning Report. Its exact-draft evidence checks accepted both repairs. This proof is a new short run and does not replace the completed historical shift.

Settings cleanup completed: LifeAdmin **Automatic analysis is On**, restored and visibly verified in the signed-in browser after the temporary coverage scan. Organization secretless analysis remains enabled as approved. Infrastructure PR #24 is merged; repair drafts #25 and #7 remain open and unmerged. The submission description now links the exact verified recovery and short pilot. Its demo URL and video are unchanged.
