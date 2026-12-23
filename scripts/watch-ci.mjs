import { appendFile, lstat, readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { renderWatchSummary, repairWatchTargets, scanWatchTargets } from "../src/ci-watch.mjs";

const defaultConfig = fileURLToPath(new URL("../.github/ci-watch.json", import.meta.url));
const [config = defaultConfig, mode, ...extra] = process.argv.slice(2);
if (!config || (mode !== undefined && mode !== "--repair") || extra.length) {
  console.error("Usage: npm run watch:ci [-- <watchlist.json> [--repair]]");
  process.exitCode = 2;
} else {
  try {
    const file = await lstat(config);
    if (!file.isFile() || file.size > 16 * 1024) throw new Error("Expected a local JSON watchlist of at most 16 KiB.");
    const targets = JSON.parse(await readFile(config, "utf8"));
    const rows = await scanWatchTargets(targets);
    let repairs = [];
    if (mode === "--repair") {
      const { runRepositoryRepairCase } = await import("../src/run-repository-case.mjs");
      repairs = await repairWatchTargets(targets, rows, ({ manifestPath, ...queued }) =>
        runRepositoryRepairCase({ ...queued, manifestPath: resolve(dirname(config), manifestPath) }));
    }
    if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, renderWatchSummary(rows, repairs));
    console.log(JSON.stringify({ observedAt: new Date().toISOString(), targets: rows, repairs }, null, 2));
    if (rows.every(row => row.status === "unavailable")) process.exitCode = 1;
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
