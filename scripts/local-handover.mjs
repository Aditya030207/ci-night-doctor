import { readFile } from "node:fs/promises";
import { runLocalCase } from "../src/workflow.mjs";

const [observationFile, stateDir] = process.argv.slice(2);
if (!observationFile || !stateDir || process.argv.length !== 4) {
  console.error("Usage: npm run handover -- <observation.txt> <state-directory>");
  process.exitCode = 2;
} else {
  try {
    const observation = await readFile(observationFile, "utf8");
    const result = await runLocalCase({ observation, stateDir });
    console.log(JSON.stringify({ status: result.status, reused: result.reused ?? false, handover: result.output }));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
