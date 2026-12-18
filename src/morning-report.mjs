const time = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Kolkata",
});

export function renderMorningReport({ startedAt, endedAt, checks, repair, review, notes = [] }) {
  const startDateTime = time.format(new Date(startedAt));
  const endDateTime = time.format(new Date(endedAt));
  const output = [
    "# CI Night Doctor Morning Report",
    "",
    `**Run** ${startDateTime} to ${endDateTime} IST`,
    `**Scheduled evidence checks** ${checks}`,
    "",
  ];

  if (repair?.status === "verified" && repair.evidence) {
    const evidence = repair.evidence;
    output.push(
      `- Verified repair. The original fixture failed ${evidence.failingFailed} test. The candidate passed ${evidence.candidatePassed} tests.`,
      `- At ${evidence.subtotalCents} cents, the fixture charged ${evidence.observedFeeCents} cents. The verified quote charges ${evidence.expectedFeeCents} cents.`,
    );
  } else {
    output.push(`- Repair held. ${repair?.reason ?? "A verified candidate is unavailable."}`);
  }

  const ready = repair?.status === "verified" && review?.status === "ready_for_review";
  if (ready) {
    output.push("- GitHub Actions and SonarQube passed on the matching draft revision.");
  } else {
    output.push(`- Draft review held. ${review?.reason ?? "The required evidence is incomplete."}`);
  }
  if (review?.draftUrl) output.push(`- [Repair draft](${review.draftUrl})`);
  if (review?.projectUrl) output.push(`- [SonarQube Cloud project](${review.projectUrl})`);

  if (notes.length > 0) {
    output.push("", "## Notes", "");
    for (const note of new Set(notes)) output.push(`- ${note}`);
  }

  output.push("", `**Needs you** ${ready ? "Review the draft." : "Inspect the hold before proceeding."}`);
  return output.join("\n") + "\n";
}
