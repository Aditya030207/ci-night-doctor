import { lstat, readFile } from "node:fs/promises";
import { join } from "node:path";

const maximumGapMs = 15 * 60_000;

export async function restoreShift(stateRoot, expectedDigest, smoke) {
  const logPath = join(stateRoot, "events.jsonl");
  const entry = await lstat(logPath);
  if (!entry.isFile() || entry.size > 1024 * 1024) throw new Error("Invalid shift handoff log.");
  const events = (await readFile(logPath, "utf8")).trim().split("\n").map((line) => JSON.parse(line));
  const first = events[0];
  const last = events.at(-1);
  const initial = events.find(({ event }) => event === "initial_case_finished");
  const reviews = events.filter(({ event }) => event === "evidence_checked");
  const summaries = events.filter(({ event }) => event === "agents_finished_review");
  const validChecks = reviews.every((review, index) => review.check === index + 1 && summaries[index]?.check === review.check);
  if (first?.event !== "shift_started" || first.smoke !== smoke || last?.event !== "shift_segment_finished" ||
      initial?.repair?.status !== "verified" || initial.repair.sourceSha256 !== expectedDigest ||
      !last.continuous || !reviews.length || last.checks !== reviews.length || summaries.length !== reviews.length || !validChecks ||
      !Number.isFinite(last.activeMs) || last.activeMs < (smoke ? 60_000 : 185 * 60_000)) {
    throw new Error("The first shift segment has incomplete or mismatched evidence.");
  }
  const gapMs = Date.now() - Date.parse(last.at);
  if (!Number.isFinite(gapMs) || gapMs < 0 || gapMs > maximumGapMs) throw new Error("The unattended runner handoff exceeded 15 minutes.");
  return { startedAt: first.at, initial, checks: reviews.length, review: reviews.at(-1).review,
    activeMs: last.activeMs, gapMs, notes: reviews.map((event) => event.review?.reason).filter(Boolean) };
}
