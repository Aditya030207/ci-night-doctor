import { realpath, writeFile } from "node:fs/promises";
import { join } from "node:path";

const policy = {
  repoRoot: await realpath("life-admin-baseline"),
  revision: "1eaf7e8187d0fc437ff8a7c3a0b57abc2a29e170",
  sourcePath: "src/App.tsx",
  protectedPaths: [
    "tests/browser/app.spec.ts",
    "tests/browser/overview-home-link.spec.ts",
    "playwright.config.ts",
    "package.json",
    "package-lock.json",
  ],
  testArgs: [
    "run", "test:e2e", "--", "--grep", "overview record shortcuts", "--reporter=line",
    "--timeout=15000", "--workers=1", "--retries=0",
  ],
  failureNeedle: 'Received: "Internet bill"',
  successNeedle: "2 passed",
  observation: "After searching in All records, returning to Overview and opening a record type can hide matching records because the old search is still active. View all records can also keep the previous type filter.",
  maxChangedLines: 20,
};
await writeFile(join(process.env.RUNNER_TEMP, "life-admin-policy.json"), JSON.stringify(policy), { mode: 0o600, flag: "wx" });
