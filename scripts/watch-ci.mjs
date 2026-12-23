import { appendFile, lstat, readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { renderWatchSummary, scanWatchTargets } from "../src/ci-watch.mjs";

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
    const repairs = [];
    if (mode === "--repair") {
      const { runRepositoryRepairCase } = await import("../src/run-repository-case.mjs");
      for (const [index, queued] of rows.entries()) {
        const target = targets[index];
        if (queued.status !== "queued" || !target.repairManifest) continue;
        const [current] = await scanWatchTargets([target]);
        if (current.caseId !== queued.caseId) {
          repairs.push({ caseId: queued.caseId, status: "held", reason: "The failing commit or CI result changed." });
          continue;
        }
        try {
          const manifestPath = resolve(dirname(config), target.repairManifest);
          const result = await runRepositoryRepairCase({ manifestPath, caseId: queued.caseId, revision: queued.revision });
          repairs.push({ caseId: queued.caseId, status: result.repair.status, reused: result.reused });
        } catch {
          repairs.push({ caseId: queued.caseId, status: "held", reason: "The local policy or repair could not be verified." });
        }
      }
    }
    if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, renderWatchSummary(rows));
    console.log(JSON.stringify({ observedAt: new Date().toISOString(), targets: rows, repairs }, null, 2));
    if (rows.every(row => row.status === "unavailable")) process.exitCode = 1;
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
