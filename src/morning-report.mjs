const time = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Kolkata",
});

const dollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const repository = "https://github.com/Aditya030207/ci-night-doctor";

function checkUrl(url) {
  const prefix = `${repository}/`;
  if (typeof url === "string" && url.startsWith(prefix) &&
      /^(runs\/\d+|actions\/runs\/\d+\/job\/\d+)$/.test(url.slice(prefix.length))) {
    return url;
  }
}

export function renderMorningReport({ startedAt, endedAt, checks, completedReviews, repair, review, notes = [], smoke = false }) {
  const startDateTime = time.format(new Date(startedAt));
  const endDateTime = time.format(new Date(endedAt));
  const evidence = repair?.status === "verified" ? repair.evidence : undefined;
  const ready = Boolean(evidence) && review?.status === "ready_for_review";
  const output = [
    "# Good morning from CI Night Doctor",
    "",
    `Here's what your CI crew found during the ${smoke ? "short pilot" : "shift"}.`,
    "",
    evidence ? "## One shipping regression repaired" : "## Shipping regression on hold",
    "",
  ];

  if (evidence) {
    const subtotal = dollars.format(evidence.subtotalCents / 100);
    const observedFee = dollars.format(evidence.observedFeeCents / 100);
    const expectedFee = dollars.format(evidence.expectedFeeCents / 100);
    output.push(
      `- At ${subtotal}, the broken quote charged ${observedFee} for shipping. The repaired quote charged ${expectedFee}.`,
      `- The candidate passed all ${evidence.candidatePassed} protected shipping tests. The original revision failed ${evidence.failingFailed}.`,
    );
  } else {
    output.push(`- Repair on hold. ${repair?.reason ?? "The shift has no verified local candidate."}`);
  }
  output.push(`- **Draft** ${ready ? "Ready for human review" : "On hold"}`);

  output.push("", "## What the latest review found", "");
  for (const [service, passed] of [["GitHub Actions", review?.shipping], ["SonarQube", review?.sonar]]) {
    if (passed === true) output.push(`- ${service} passed on the draft revision.`);
    if (passed === false) output.push(`- ${service} had no verified passing check on the draft revision.`);
  }
  if (review?.sourceMatches === false) output.push("- The draft source could not be matched to the verified repair.");

  const { mainGate } = review ?? {};
  const mainBlocker = mainGate !== undefined && mainGate !== "OK";
  if (mainGate === "OK") output.push("- The SonarQube gate on `main` passed.");
  if (mainGate === "ERROR") output.push("- The SonarQube gate on `main` failed.");
  if (mainBlocker && mainGate !== "ERROR") output.push("- The SonarQube gate on `main` was unverified or did not pass.");

  const explained = mainBlocker || review?.shipping === false || review?.sonar === false || review?.sourceMatches === false;
  if (!ready && !explained) {
    output.push(`- ${review?.reason ?? "The shift has incomplete repair or draft evidence."}`);
  }

  let next = "Inspect the hold before proceeding.";
  if (ready) next = "Review the draft.";
  if (!evidence) next = "Inspect the local repair results before reviewing the draft.";
  if (evidence && mainBlocker && review.shipping && review.sonar && review.sourceMatches) {
    next = "Open SonarQube and confirm the `main` gate passes before reviewing the draft.";
  }
  output.push("", `**Needs you** ${next}`);

  const links = [];
  if (evidence && review?.sourceMatches === true && /^[0-9a-f]{40}$/.test(review.revision)) {
    const commit = `${repository}/commit/${review.revision}`;
    const shippingCheck = review.shipping === true && checkUrl(review.shippingCheckUrl);
    const sonarCheck = review.sonar === true && checkUrl(review.sonarCheckUrl);
    links.push(`- [Repair commit \`${review.revision.slice(0, 7)}\`](${commit})`);
    if (shippingCheck) links.push(`- [GitHub Actions check](${shippingCheck})`);
    if (sonarCheck) links.push(`- [SonarQube check](${sonarCheck})`);
    if (!shippingCheck || !sonarCheck) links.push(`- [Checks for this commit](${commit}/checks)`);
  }
  if (review?.draftUrl) links.push(`- [Repair draft](${review.draftUrl})`);
  if (review?.projectUrl) links.push(`- [SonarQube Cloud project](${review.projectUrl})`);
  if (links.length) output.push("", "## Repair evidence", "", ...links);

  output.push(
    "", "## Overnight activity", "",
    `- **${smoke ? "Pilot run" : "Shift"}** ${startDateTime} to ${endDateTime} IST`,
    `- **Scheduled reviews** ${checks}`,
  );
  if (Number.isSafeInteger(completedReviews) && completedReviews >= 0) {
    output.push(`- **Omega reviews completed** ${completedReviews}`);
  }
  for (const note of new Set(notes)) {
    if (note !== review?.reason) output.push(`- ${note}`);
  }
  return output.join("\n") + "\n";
}
