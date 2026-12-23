import { constants } from "node:fs";
import { open, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { loadRepairPolicy } from "./repository-policy.mjs";
import { prepareRepositoryRepair } from "./repository-repair.mjs";
import { openCaseDirectory, runLocalCase } from "./workflow.mjs";

export async function runRepositoryRepairCase({ manifestPath, caseId, revision, buildPreflight = false }) {
  const policy = await loadRepairPolicy(manifestPath);
  if (revision && policy.revision !== revision) {
    return { reused: false, repair: { status: "held", reason: "The approved policy targets a different commit." } };
  }
  const repairRepository = await prepareRepositoryRepair(policy, { buildPreflight });
  const result = await runLocalCase({ observation: policy.observation, caseId, repairRepository });
  const { patch, ...receipt } = result.repair;
  if (receipt.status === "verified") {
    const patchPath = join(openCaseDirectory(caseId), "repair.patch");
    try {
      await writeFile(patchPath, patch, { flag: "wx", mode: 0o600 });
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
      const saved = await open(patchPath, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
      try {
        const entry = await saved.stat();
        if (!entry.isFile() || entry.size !== Buffer.byteLength(patch) || await saved.readFile("utf8") !== patch) throw error;
      } finally {
        await saved.close();
      }
    }
  }
  return { reused: result.reused ?? false, repair: receipt };
}
