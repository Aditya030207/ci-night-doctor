import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { loadRepairPolicy } from "../src/repository-policy.mjs";
import { prepareRepositoryRepair } from "../src/repository-repair.mjs";
import { openCaseDirectory, runLocalCase } from "../src/workflow.mjs";

const [manifestPath, caseId] = process.argv.slice(2);
if (!manifestPath || !caseId || process.argv.length !== 4) {
  console.error("Usage: npm run repair:repo -- <local-manifest.json> <case-name>");
  process.exitCode = 2;
} else {
  try {
    const policy = await loadRepairPolicy(manifestPath);
    const repairRepository = await prepareRepositoryRepair(policy);
    const result = await runLocalCase({ observation: policy.observation, caseId, repairRepository });
    const { patch, ...receipt } = result.repair;
    if (receipt.status === "verified") {
      const patchPath = join(openCaseDirectory(caseId), "repair.patch");
      try {
        await writeFile(patchPath, patch, { flag: "wx", mode: 0o600 });
      } catch (error) {
        if (error.code !== "EEXIST" || await readFile(patchPath, "utf8") !== patch) throw error;
      }
    } else {
      process.exitCode = 1;
    }
    console.log(JSON.stringify({ reused: result.reused ?? false, repair: receipt }, null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
