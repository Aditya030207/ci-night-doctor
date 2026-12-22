import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const minute = 60_000;

async function readEvents(name) {
  const text = await readFile(new URL(`../runs/submission/${name}.jsonl`, import.meta.url), "utf8");
  const events = text.trimEnd().split("\n").map((line) => JSON.parse(line));
  const timestamps = events.map((entry) => Date.parse(entry.at));
  assert(timestamps.every((time, index) => Number.isFinite(time) &&
    (index === 0 || time >= timestamps[index - 1])), `${name} has invalid or unordered timestamps.`);
  return { events, timestamps };
}

const { events, timestamps } = await readEvents("hosted-shift");
const start = events[0];
const end = events.at(-1);
assert(start.event === "shift_started" && end.event === "shift_finished" &&
  start.smoke === false && end.smoke === false && end.continuous === true, "Expected a completed hosted shift.");
assert(Number.isSafeInteger(end.elapsedMs) && end.elapsedMs >= 360 * minute &&
  timestamps.at(-1) - timestamps[0] >= end.elapsedMs, "The recorded shift does not show six active hours.");
assert(!events.some(({ event }) => ["check_interval_missed", "agents_failed_review", "initial_case_failed"].includes(event)),
  "The shift log contains missed checks or failed reviews.");

const repairs = events.filter(({ event }) => event === "initial_case_finished");
const repair = repairs[0]?.repair;
assert(repairs.length === 1 && repair?.status === "verified" &&
  repair.evidence?.failingFailed === 1 && repair.evidence?.candidatePassed === 5,
  "Expected one verified repair with five passing protected tests.");

const saved = events.map(({ event }, index) => event === "shift_segment_finished" ? index : -1).filter((index) => index >= 0);
const resumed = events.map(({ event }, index) => event === "shift_segment_resumed" ? index : -1).filter((index) => index >= 0);
const [savedIndex] = saved;
const [resumedIndex] = resumed;
assert(saved.length === 1 && resumed.length === 1 && resumedIndex === savedIndex + 1,
  "Expected one saved runner segment followed by one resume.");
const gapMs = timestamps[resumedIndex] - timestamps[savedIndex];
const checkpoint = events[savedIndex];
assert(gapMs === events[resumedIndex].gapMs && gapMs <= 15 * minute &&
  checkpoint.continuous === true && Number.isSafeInteger(checkpoint.activeMs) &&
  checkpoint.activeMs >= 185 * minute && end.elapsedMs - checkpoint.activeMs >= 185 * minute,
  "The runner handoff or segment duration does not match the recorded evidence.");

function reviewNumbers(slice, eventName) {
  return slice.filter(({ event }) => event === eventName).map(({ check }) => check);
}

const expected = reviewNumbers(events, "evidence_checked");
assert(expected.length > 0 && expected.length === end.checks && expected.length === end.completedReviews &&
  expected.every((number, index) => number === index + 1), "The scheduled review numbers are incomplete.");
const reviewSteps = events.filter(({ event }) => event === "evidence_checked" || event === "agents_finished_review");
assert.deepEqual(
  reviewSteps.map(({ event, check }) => [event, check]),
  expected.flatMap((check) => [["evidence_checked", check], ["agents_finished_review", check]]),
  "Each evidence check must precede its completed review exactly once.",
);
const beforeTransfer = reviewNumbers(events.slice(0, savedIndex), "agents_finished_review").length;
assert(beforeTransfer === checkpoint.checks && beforeTransfer === checkpoint.completedReviews &&
  beforeTransfer === events[resumedIndex].checks, "The resumed runner did not start at the saved review.");

const finalReview = events.findLast(({ event }) => event === "evidence_checked")?.review;
assert(finalReview?.status === "ready_for_review" && finalReview.shipping === true &&
  finalReview.sonar === true && finalReview.sourceMatches === true && finalReview.mainGate === "OK" &&
  /^[0-9a-f]{40}$/.test(finalReview.revision), "The final review is missing passing checks for the recorded revision.");
assert.equal(finalReview.revision, repairs[0].review?.revision,
  "The final checks must match the originally reviewed repair revision.");

const { events: recovery } = await readEvents("restart");
const stop = recovery.at(-2);
const finish = recovery.at(-1);
assert(stop?.action === "terminated" && finish?.action === "resumed_and_finished" &&
  finish.completedRepairs === 1 && finish.completedReviews === 1, "The restart did not finish one repair and one review.");
assert.deepEqual(stop.next, ["handover"], "The interruption did not leave handover pending.");
assert.deepEqual(stop.completed, ["input", "triage", "repair", "review"], "The restart log is missing completed work.");
const handover = recovery.filter(({ action, next }) => action === "checkpoint_saved" && next?.includes("handover"));
assert.equal(handover.length, 1, "Expected one saved handover checkpoint.");
assert.deepEqual(handover[0].completed, stop.completed, "The saved checkpoint differs from the stopped process.");

console.log(`Archived evidence checks passed. ${Math.floor(end.elapsedMs / minute)} active minutes, ${expected.length} completed reviews, and an ${Math.round(gapMs / 1000)}-second runner transfer.`);
console.log(`Recorded repair revision: ${finalReview.revision}`);
