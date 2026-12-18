import { readFile } from "node:fs/promises";
import { runLocalCase } from "../src/workflow.mjs";

const [observationFile, caseName] = process.argv.slice(2);
if (!observationFile || !caseName || process.argv.length !== 4) {
  console.error("Usage: npm run handover -- <observation.txt> <case-name>");
  process.exitCode = 2;
} else {
  try {
    const observation = await readFile(observationFile, "utf8");
    const result = await runLocalCase({ observation, caseId: caseName.replace(/^runs\//, "") });
    console.log(JSON.stringify({ status: result.status, reused: result.reused ?? false, handover: result.output }));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
