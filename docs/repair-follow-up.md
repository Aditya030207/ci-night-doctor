# Reusable repair follow-up

The original Life Admin Dashboard repair fixed stale search filters in the overview shortcuts. Tirion completed the fix after a focused follow-up, and the same browser test went from red to green. The repair remains in a draft PR. [Draft PR](https://github.com/Aditya030207/life-admin-dashboard/pull/1) · [Failing CI](https://github.com/Aditya030207/life-admin-dashboard/actions/runs/50603296674) · [Passing CI](https://github.com/Aditya030207/life-admin-dashboard/actions/runs/50603759074)

The reusable verifier reproduced the failure and accepted a replay of the known patch. Fresh Tirion attempts on the browser regression and the year-zero case were held because the candidates exceeded scope, failed the protected check, or lacked a completed receipt. No fresh patch was published in those initial attempts; the later independent repairs are described below.

The retry now distinguishes the original assertion from a new failure. A candidate that introduces a different failure is discarded before the next attempt. The checkpoint records each attempt's receipt and test outcome.

Two fresh guided replays passed in one attempt each. The manifest described the exact edit locations.

- **Year zero** The protected test failed before the edit and passed after it. It also checks that years 1 and 9999 remain valid. The full GitHub suite passed on the repair commit. [Regression test commit](https://github.com/Aditya030207/life-admin-dashboard/commit/bd36833b28d0bdf0992a6e115c6af887b8d2aaec) · [Repair commit](https://github.com/Aditya030207/life-admin-dashboard/commit/eaaf246f7a475bad304eecc7a05dcbeeccfaf8bd) · [Full GitHub checks](https://github.com/Aditya030207/life-admin-dashboard/actions/runs/50737524273)
- **Overview shortcuts** The same browser test went from failing to passing. The new candidate's source matched the exact file already checked in the draft's passing CI run.

## Independent short-description repair

The same short description initially failed because Tirion spent its eight model requests navigating a 1,237-line source file, with three denied navigation calls. Allowing scoped searches and edit recovery let it produce candidates, but the protected test still rejected them.

An independent trial then supplied the full approved file as source context. Tirion received the original observation and the runtime assertion fragment, with no instructions for the exact edits. The first attempt left the file unchanged. The second generated a four-line repair using the local 4B model, and Omega verified it against the original protected browser test. The exact source also passed lint, 29 unit tests, a production build and 20 browser tests. Both GitHub CI runs passed on the independent repair commit. [Independent draft](https://github.com/Aditya030207/life-admin-dashboard/pull/2) · [Passing CI](https://github.com/Aditya030207/life-admin-dashboard/actions/runs/50871498424)

## Three fresh runs

The reusable worker now asks Tirion for read-only proposals using numbered source excerpts selected from the original file and short description. It applies only valid, disjoint line ranges. The separate protected verifier still rejects oversized edits and checks the unchanged test on the original and repaired source.

Three fresh runs using the configured local 9B model reproduced the original failure and produced candidates that passed the unchanged browser test. They took two, one, and four attempts. The three generated patches had different contents. This measured three successful repairs of the tested workflow, with each run starting from the same failing revision and receiving the same description and approved failure fragment. The earlier 4B batch held all three repairs when its proposals could not be applied.

The earlier [independent repair draft](https://github.com/Aditya030207/life-admin-dashboard/pull/2) preserves the four-line patch and its original CI evidence.

A separate browser check returned to Overview through the Life Admin brand link. The first new variant and the earlier draft both retained the previous search through that route. The three replay passes cover the original protected sidebar workflow. The generated variants remain local.

The Life Admin repair drafts are open. The later [home-link repair](https://github.com/Aditya030207/life-admin-dashboard/pull/3) is a direct code fix with separate regression tests and CI. The autonomous repair evidence above covers the original sidebar case.

## Independent two-route repair

A fresh Tirion repair then handled both Overview routes from the original short report and protected test feedback. It changed only the approved source file. Omega verified three failing baseline runs and three passing candidate runs. On the same commit, the full Life Admin CI workflow passed and SonarQube measured 100% coverage on the new code. [Draft repair](https://github.com/Aditya030207/life-admin-dashboard/pull/4) · [Full CI](https://github.com/Aditya030207/life-admin-dashboard/actions/runs/51129059109) · [SonarQube gate](https://sonarcloud.io/dashboard?id=Aditya030207_life-admin-dashboard&pullRequest=4) · [Browser coverage run](https://github.com/Aditya030207/life-admin-dashboard/actions/runs/51131839881)


## Later year-zero recovery · 23 December

The original year-zero candidate in run 51280610993 passed focused tests but failed its full build. It remains held. A different fresh Tirion candidate in [recovery run 51395079425](https://github.com/Aditya030207/ci-night-doctor/actions/runs/51395079425) passed protected replays, full tests and build, then exact CI and a measured Sonar scan as [draft #7](https://github.com/Aditya030207/life-admin-dashboard/pull/7). Its removed invalid-date message remains a review item. Neither the earlier reference patch nor its checks are credited to this candidate. See the [run-by-run recovery history](hosted-repair-recovery.md).

This clarification was written after the submission deadline. Historical receipts and repair drafts are unchanged.
