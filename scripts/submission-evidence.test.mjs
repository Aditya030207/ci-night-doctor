import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

const script = "verify-submission-evidence.mjs";
const source = new URL("../runs/submission/", import.meta.url);

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), "night-shift-evidence-test-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const logs = join(root, "runs", "submission");
  mkdirSync(logs, { recursive: true });
  mkdirSync(join(root, "scripts"));
  const program = join(root, "scripts", script);
  copyFileSync(new URL(script, import.meta.url), program);
  for (const filename of ["hosted-shift.jsonl", "restart.jsonl"]) {
    copyFileSync(new URL(filename, source), join(logs, filename));
  }
  const hosted = join(logs, "hosted-shift.jsonl");
  return {
    run: () => execFileSync(process.execPath, [program], { encoding: "utf8", stdio: "pipe" }),
    alter(edit) {
      const events = readFileSync(hosted, "utf8").trimEnd().split("\n").map((line) => JSON.parse(line));
      edit(events);
      writeFileSync(hosted, events.map((event) => JSON.stringify(event)).join("\n") + "\n");
    },
  };
}

test("the published shift and recovery logs pass offline verification", (t) => {
  assert.match(fixture(t).run(), /370 active minutes, 26 completed reviews/);
});

test("reject a review completed before its evidence check", (t) => {
  const f = fixture(t);
  f.alter((events) => {
    const evidence = events.find(({ event }) => event === "evidence_checked");
    const review = events.find(({ event }) => event === "agents_finished_review");
    [evidence.event, review.event] = [review.event, evidence.event];
  });
  assert.throws(f.run, /evidence check must precede its completed review/);
});

test("reject final green checks for a different repair revision", (t) => {
  const f = fixture(t);
  f.alter((events) => {
    events.findLast(({ event }) => event === "evidence_checked").review.revision = "a".repeat(40);
  });
  assert.throws(f.run, /final checks must match the originally reviewed repair revision/);
});
