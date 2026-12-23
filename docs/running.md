# Running CI Night Doctor

CI Night Doctor is a Night Shift project for reproducible functional CI regressions. The first milestone uses a small shipping quote calculator with a known failure at the free shipping threshold.

[Project README](../README.md) · [Judge quickstart](judges.md) · [Morning Report](morning-report.md)

## Local checks

Use Node.js 22.18 or newer. Install the pinned dependencies with `npm ci --ignore-scripts`.

- `npm test` checks the shipping contract, including the threshold, surrounding values, and invalid inputs.
- `npm run test:replay` checks that the independent verifier rejects a controlled off-by-one regression and accepts the known-good fixture. This test runs without credentials.
- `npm run test:workflow` stops a child process after the triage checkpoint and verifies that Omega resumes at the handover. It uses a scripted model so it can run in CI without a model download or API key.

## Run a local handover with Omega

Start Ollama on `127.0.0.1:11434` and download `qwen3.5:4b` once. Put a short, sanitized CI observation in a text file, then run:

```sh
npm run handover -- observation.txt example
```

Omega first summarizes the observation, then generates a handover with one next action. Each completed step is saved in the local `runs/<case-name>` directory. Run the same command after an interruption to resume, or to print the stored result for a finished run. Use one process per case. The `runs/` directory is ignored by Git because it contains the observation and model output.

## Run the shipping repair and shift

Use the `qwen3.5:4b` model on local Ollama. Start Ollama with `OLLAMA_CONTEXT_LENGTH=32768` and `OLLAMA_NO_CLOUD=1`. Put Tirion on `PATH` or set `TIRION_BIN` to the executable as shown in `.env.example`.

```sh
npm run repair:demo -- shipping-repair
npm run repair:demo -- shipping-review --review
npm run shift -- pilot --smoke
npm run shift -- night-shift
```

On a Mac laptop, use `npm run shift:mac -- night-shift` and keep the adapter connected and the lid open. The launcher checks AC power and lid state, then holds a sleep assertion for the lifetime of the runner. The display can turn off. Closing the lid can still suspend the Mac and break the qualifying run.

The manually dispatched **Hosted night shift verification** workflow runs a two-stage test on standard Linux GitHub runners. It transfers the structured log between machines, checks the original verified repair digest, and continues review numbering without repeating the repair. The full mode measures at least 185 minutes of runner activity on each machine and rejects a runner handoff longer than 15 minutes. Only the structured event log and Morning Report are uploaded. Use pilot mode to verify the Linux toolchain and handoff before a full run.

After a full hosted shift ends, **Night Shift reports** posts the outcome in its GitHub Actions summary. A successful run includes the generated Morning Report and a link to the original evidence.

The repair demo introduces the isolated shipping threshold regression, reproduces it with protected tests, and calls Tirion in a scratch workspace. It accepts only the expected one-line repair and reruns the tests. The optional review checks public GitHub and SonarQube data for the demo draft, including the exact base commit, repair commit, candidate source and check providers. Review goes on hold if the base moves or the draft changes during the check. Reuse a case name to load the saved repair and refresh the draft review, or use a new name to start a new repair.

The shift runs the repair once and schedules ongoing GitHub and SonarQube evidence checks. Omega triages each observation and generates the handover. On a local model timeout, Omega retries the incomplete review once from its saved checkpoint. The coordinator saves timestamped events and a Morning Report containing verified facts and any holds. `--smoke` schedules two minutes of reviews after the initial repair attempt finishes. The full shift runs for six hours and ten minutes with checks every fifteen minutes. Keep the machine running and the configured Ollama server available throughout.

## Tooling

Tirion generated the initial shipping implementation, the repair candidate and the first Morning Report renderer. Omega schedules the workflow steps and saves their progress. SonarQube Cloud automatically analyzes changes to the default branch. Additional AI-assisted development contributed to integration, review and protected test verification.

## Demo evidence

[Morning Report from the completed hosted shift](morning-report.md)

The first public `main` run passed the shipping suite, the independent verifier and Omega's process recovery check. A separate demo branch introduced an off-by-one threshold: GitHub Actions observed a fee of 499 cents at the free-shipping minimum while the other four shipping tests passed. Omega processed a summary of the failure locally. Tirion applied the one-line repair after an operator follow-up, and the operator verified the candidate and opened a draft against the demo branch.

- [Passing baseline on GitHub Actions](https://github.com/Aditya030207/ci-night-doctor/actions/runs/50268099060)
- [Failing scenario on GitHub Actions](https://github.com/Aditya030207/ci-night-doctor/actions/runs/50268830956)
- [Passing candidate on GitHub Actions](https://github.com/Aditya030207/ci-night-doctor/actions/runs/50269518300)
- [Repair draft for the demo branch](https://github.com/Aditya030207/ci-night-doctor/pull/1)
- [SonarQube Cloud project and quality gate](https://sonarcloud.io/project/overview?id=Aditya030207_ci-night-doctor)

## Trust boundaries

The Sample CI workflow runs with read-only repository permissions, pins its Actions releases, and disables persisted checkout credentials. The repair experiment keeps the verification files outside the candidate workspace and checks the original assertions. Raw tool sessions and logs stay local. The initial shipping implementation's Node import was corrected during integration before verification.

Dependabot proposes npm and GitHub Actions patch and minor updates in regular pull requests. The dependency review check fails if a PR introduces a known vulnerability rated moderate or higher. A maintainer reviews updates alongside the project tests and SonarQube checks.

The automated review uses the existing demo draft. General intake and automated draft creation are later milestones.

## Repair a regression in your own repository

The local repository adapter accepts an explicit maintainer-approved contract for a trusted Node.js project. Start with a clean checkout of the failing commit, install its normal locked dependencies, and identify a single source file and a reproducible test. Keep the manifest outside tracked files and the test unchanged throughout the repair.

```sh
npm run repair:repo -- /absolute/path/to/repair.json unique-case-name
```

The local JSON manifest contains the following fields. Replace the example path, revision, test arguments and evidence with the values for your repository.

```json
{
  "repoRoot": "/absolute/path/to/trusted-checkout",
  "revision": "0123456789abcdef0123456789abcdef01234567",
  "sourcePath": "src/quote.js",
  "protectedPaths": ["tests/quote.test.js"],
  "testArgs": ["test"],
  "failureNeedle": "Expected: 0",
  "successNeedle": "1 passed",
  "observation": "A verified test failure describes the incorrect quote at the threshold.",
  "maxChangedLines": 20
}
```

Set up local Tirion and Ollama as above. The worker uses a disposable clone at the pinned revision and copies its installed dependencies. Tests run there with a restricted environment. Tirion receives the approved source, the maintainer's observation and the approved output fragment confirmed by the failing test. For approved files over 16 KiB and up to 64 KiB with at most 4,000 lines, Tirion proposes line edits from numbered source excerpts in fresh, read-only turns. The worker checks every range against the unchanged source before applying the proposal. Other files use scoped search, reads and a patch tool. Raw test output stays in the verifier. Omega saves the triage, repair and handover checkpoints. The worker requires the expected failure in three test processes before asking Tirion for a candidate. A candidate must pass three runs of the unchanged protected test, with its source and protected files checked after each run. Mixed outcomes hold the case and record the observed results. A verified patch is saved in `runs/<case-name>/repair.patch` for the maintainer to inspect. Reusing the same case and unchanged manifest reuses its completed receipt. Use a fresh case name to rerun older receipts under the repeated verification policy.

The default local repair model is `qwen3.5:4b`. For a larger model on suitable hardware, pull `qwen3.5:9b-q4_K_M` with Ollama and set `NIGHT_DOCTOR_REPAIR_MODEL=qwen3.5:9b-q4_K_M` when running `repair:repo`. The model must be served by local Ollama and match Tirion's receipt. Use a fresh case name when selecting a different model. If an otherwise contained edit exceeds the approved changed-line limit, the worker discards it and starts the next attempt from the original source. Unexpected workspace changes still hold the repair.

This adapter is for trusted local repositories and npm commands that the maintainer has reviewed. It is a bounded repair proposal workflow. Review the patch, run the project's complete checks, and open a draft for the exact candidate revision before merger. The automatic hosted shipping review and its SonarQube quality gate remain available through the documented shift workflow.

Run `npm run test:repository` to exercise the repository policy, workspace boundaries and protected verification without a paid AI key.

## Watch multiple repositories for failed CI

The **Approved repository CI watch** GitHub Actions workflow runs hourly from 12:30 to 4:30 AM IST and is also available on demand. The [default watchlist](../.github/ci-watch.json) tracks CI Night Doctor's `main` branch. Each run publishes a job summary and JSON receipt. A completed failed push run is queued only when it matches the named workflow and the current branch commit. Cancelled, pending, outdated and unavailable results are reported separately.

Run the same scan locally without starting a model.

```sh
npm run watch:ci
```

To opt in to a wider scan, copy the watchlist to a separate JSON file, add the repository, workflow and branch for each approved target, and run `npm run watch:ci -- /path/to/watchlist.json`. Use up to eight targets. To opt in on the hosted schedule, update the checked-in watchlist.

For a trusted local checkout and a maintainer-approved functional regression, copy the watchlist outside the repository and add a `repairManifest` path to the relevant target. Use the pinned repair policy described above and run `npm run watch:ci -- /path/to/watchlist.json --repair`. Run one instance per watchlist. Before calling Omega and Tirion, the scanner rechecks the failing revision against the repair policy. The case name stays the same across CI reruns for that repository, branch, workflow and commit. The existing checkpoint and protected tests apply, and a successful result leaves a local patch for review.

The hosted watcher only observes GitHub CI. Its summary links each observed run and lists the next action for failures. In opt-in repair mode, the JSON receipt records the protected test outcomes for each case and explains when a case needs approval or goes on hold. The watcher checks the failing commit before and after repair. If the result changes during repair, the saved patch remains tied to the original commit and the handover asks the maintainer to recheck it.

Local repair requires an approved checkout and test policy. The maintainer reviews and publishes the patch, then uses the verifier below for full CI and SonarQube on that exact draft.

The repository test suite includes a fast watcher-to-repair check. It uses scripted GitHub and model responses to exercise the real command, scheduler, protected test runs, and checkpoint reuse without starting Ollama.

```sh
node --test --test-name-pattern='watch command' scripts/repository-repair.test.mjs
```

## Review a repository repair draft

Run `npm run review:repo -- /absolute/path/to/review.json` after publishing the verified patch to a draft. The JSON policy contains `repository` (owner/name), `pullRequest` (number), `baseline` (the tested commit), `head` (the draft commit), `sourcePath`, `candidateSha256` (from the repair receipt), `workflow` (the full CI workflow filename), and `sonarProject` (the bound SonarQube Cloud project key). The command uses public GitHub and SonarQube evidence. Set `NIGHT_SHIFT_GITHUB_TOKEN` to a GitHub read token if the public API quota is insufficient.

The draft must be a single source-only commit on the tested revision. The reviewer checks the source digest and requires full pull request CI plus the bound SonarQube gate on that exact commit. If evidence is stale, incomplete, or changes during the review, the receipt says what is on hold. A successful review receipt links the commit's checks for the maintainer.
