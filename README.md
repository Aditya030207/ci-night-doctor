# CI Night Doctor

CI Night Doctor is a Night Shift project for reproducible functional CI regressions. The first milestone uses a small shipping quote calculator with a known failure at the free shipping threshold.

## Local checks

Use Node.js 22.18 or newer. Install the pinned dependencies with `npm ci --ignore-scripts`.

- `npm test` checks the shipping contract, including the threshold, surrounding values, and invalid inputs.
- `npm run test:replay` checks that the independent verifier rejects a controlled off-by-one regression and accepts the known-good fixture. This test runs without credentials.
- `npm run test:workflow` stops a child process after the triage checkpoint and verifies that Omega resumes at the handover. It uses a scripted model so it can run in CI without a model download or API key.

## Run a local handover with Omega

Start Ollama on `127.0.0.1:11434` and download `qwen3.5:4b` once. Put a short, sanitized CI observation in a text file, then run:

```sh
npm run handover -- observation.txt runs/example
```

Omega first summarizes the observation, then generates a handover with one next action. Each completed step is saved to a checkpoint. Run the same command after an interruption to resume, or to print the stored result for a finished run. Use a fresh state directory for each observation and run one process per directory. Keep the state directory out of Git since it contains the observation and model output.

## Tooling

Tirion generated the initial shipping implementation, and Omega runs the local triage and handover. Codex assists with planning, protected tests and verification. SonarQube Cloud automatically analyzes changes to the default branch.

## Demo evidence

The first public `main` run passed the shipping suite, the independent verifier and Omega's process recovery check. A separate demo branch introduced an off-by-one threshold: GitHub Actions observed a fee of 499 cents at the free-shipping minimum while the other four shipping tests passed. Omega processed a summary of the failure locally. Tirion applied the one-line repair after an operator follow-up, and the operator verified the candidate and opened a draft against the demo branch.

- [Passing baseline on GitHub Actions](https://github.com/Aditya030207/ci-night-doctor/actions/runs/50268099060)
- [Failing scenario on GitHub Actions](https://github.com/Aditya030207/ci-night-doctor/actions/runs/50268830956)
- [Passing candidate on GitHub Actions](https://github.com/Aditya030207/ci-night-doctor/actions/runs/50269518300)
- [Repair draft for the demo branch](https://github.com/Aditya030207/ci-night-doctor/pull/1)
- [SonarQube Cloud project and quality gate](https://sonarcloud.io/project/overview?id=Aditya030207_ci-night-doctor)

## Trust boundaries

The Sample CI workflow runs with read-only repository permissions, pins its Actions releases, and disables persisted checkout credentials. The repair experiment keeps the verification files outside the candidate workspace and checks the original assertions. Raw tool sessions and logs stay local. The initial shipping implementation was written with Tirion's local model; Codex corrected its Node import during review.

Automated intake, candidate-specific gate checks, draft reconciliation and the qualifying unattended shift are later milestones.
