# CI Night Doctor

CI Night Doctor is a Night Shift project for reproducible functional CI regressions. The first milestone uses a small shipping quote calculator with a known failure at the free shipping threshold.

## Local checks

Use Node.js 22.18 or newer. Install the pinned dependencies with `npm ci`.

- `npm test` checks the shipping contract, including the threshold, surrounding values, and invalid inputs.
- `npm run test:replay` checks that the independent verifier rejects a controlled off-by-one regression and accepts the known-good fixture. This test runs without credentials.

## Tooling

The project uses Tirion as the primary coding agent, Omega for orchestration, and SonarQube Cloud for the event quality gate. Codex assists with planning, protected tests and verification. The local fixture is a separate experiment from the live CI workflow and the qualifying six-hour shift.

## Trust boundaries

The Sample CI workflow runs with read-only repository permissions, pins its Actions releases, and disables persisted checkout credentials. The repair experiment keeps the verification files outside the candidate workspace and checks the original assertions. Raw tool sessions and logs stay local. The initial shipping implementation was written with Tirion's local model; Codex corrected its Node import during review.

Live repair publishing, the SonarQube Cloud gate, and the qualifying unattended shift are later milestones.
