import { reviewShippingDraft } from "../src/review-evidence.mjs";
import { prepareShippingRepair, shippingObservation } from "../src/shipping-repair.mjs";
import { runLocalCase } from "../src/workflow.mjs";

const [caseName, ...rest] = process.argv.slice(2);
const includeReview = rest.length === 1 && rest[0] === "--review";
if (!caseName || (rest.length !== 0 && !includeReview)) {
  console.error("Usage: npm run repair:demo -- <case-name> [--review]");
  process.exitCode = 2;
} else {
  try {
    const repairShipping = await prepareShippingRepair();
    const reviewShipping = includeReview ? () => reviewShippingDraft(repairShipping.expectedDigest) : undefined;
    const result = await runLocalCase({ observation: shippingObservation, caseId: caseName, repairShipping, reviewShipping });
    console.log(JSON.stringify({ reused: result.reused ?? false, repair: result.repair, review: result.review, handover: result.output }, null, 2));
    if (result.repair?.status !== "verified" || (includeReview && result.review?.status !== "ready_for_review")) process.exitCode = 1;
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
