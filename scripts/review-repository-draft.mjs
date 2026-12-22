import { readFile } from "node:fs/promises";
import { reviewRepositoryDraft } from "../src/repository-review.mjs";

const [policyPath] = process.argv.slice(2);
if (!policyPath || process.argv.length !== 3) {
  console.error("Usage: npm run review:repo -- <local-review-policy.json>");
  process.exitCode = 2;
} else {
  try {
    const policy = JSON.parse(await readFile(policyPath, "utf8"));
    const result = await reviewRepositoryDraft(policy);
    console.log(JSON.stringify(result, null, 2));
    if (result.status !== "ready_for_review") process.exitCode = 1;
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
