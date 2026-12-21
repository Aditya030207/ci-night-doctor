# CI Night Doctor judge quickstart

CI Night Doctor reproduces a shipping regression, hands the repair to Tirion, and gives the maintainer a draft backed by protected tests and exact-revision checks. At the free-shipping minimum of $50.00, the broken version charged $4.99. The repaired version charged $0.00 and passed all five shipping tests.

[Watch the 94-second demo](https://github.com/Aditya030207/ci-night-doctor/releases/download/night-shift-demo/night-shift-demo.mp4)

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
```

The shipping replay checks that the broken revision fails at the expected boundary and the repaired revision passes. The workflow replay starts and terminates a real child process and verifies that Omega resumes the unfinished step. The repeatable test uses a scripted model. The separate live restart and hosted run above used Tirion and the local Ollama model.

## Run the hosted crew

In the project repository, a maintainer can dispatch pilot mode for a short run or full mode for a six-hour shift. The workflow checks this repository and its public repair draft. [Hosted workflow](https://github.com/Aditya030207/ci-night-doctor/actions/workflows/hosted-shift.yml) · [Local tool setup](../README.md#run-the-shipping-repair-and-shift)
