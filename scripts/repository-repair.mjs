import { runRepositoryRepairCase } from "../src/run-repository-case.mjs";

const [manifestPath, caseId] = process.argv.slice(2);
if (!manifestPath || !caseId || process.argv.length !== 4) {
  console.error("Usage: npm run repair:repo -- <local-manifest.json> <case-name>");
  process.exitCode = 2;
} else {
  try {
    const result = await runRepositoryRepairCase({ manifestPath, caseId });
    if (result.repair.status !== "verified") process.exitCode = 1;
    console.log(JSON.stringify(result, null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
