const time = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Kolkata",
});

const dollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

export function renderMorningReport({ startedAt, endedAt, checks, repair, review, notes = [], smoke = false }) {
  const startDateTime = time.format(new Date(startedAt));
  const endDateTime = time.format(new Date(endedAt));
  const evidence = repair?.status === "verified" ? repair.evidence : undefined;
  const ready = Boolean(evidence) && review?.status === "ready_for_review";
  const output = [
    "# Good morning from CI Night Doctor",
    "",
    `Here's what your CI crew found during the ${smoke ? "short pilot" : "shift"}.`,
    "",
    `- **${smoke ? "Pilot run" : "Shift"}** ${startDateTime} to ${endDateTime} IST`,
    `- **Scheduled reviews** ${checks}`,
    `- **Draft** ${ready ? "Ready for human review" : "On hold"}`,
    "",
    "## What changed",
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

  const otherNotes = [...new Set(notes)].filter((note) => note !== review?.reason);
  if (otherNotes.length > 0) {
    output.push("", "## Earlier events", "");
    for (const note of otherNotes) output.push(`- ${note}`);
  }

  if (review?.draftUrl || review?.projectUrl) output.push("");
  if (review?.draftUrl) output.push(`- [Repair draft](${review.draftUrl})`);
  if (review?.projectUrl) output.push(`- [SonarQube Cloud project](${review.projectUrl})`);
  return output.join("\n") + "\n";
}
