// Run with: node --test night-shift-local-check.mjs
// Optional: set NIGHT_SHIFT_SOURCE to the path of a trusted, independently reviewed candidate module.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve, join } from "node:path";
import { pathToFileURL } from "node:url";
import test from "node:test";

const candidate = process.env.NIGHT_SHIFT_SOURCE;
const scratch = mkdtempSync(join(tmpdir(), "night-shift-oracle-"));
const localFixture = (inclusive) => `export function quoteShipping({ subtotalCents, zone, items, expedited = false }) {
  if (zone === "domestic" && !expedited && subtotalCents ${inclusive ? ">=" : ">"} 5000) {
    return { feeCents: 0, freeShipping: true };
  }
  return {
    feeCents: (zone === "domestic" ? 499 : 899) + (items - 1) * 120 + (expedited ? 750 : 0),
    freeShipping: false,
  };
}`;

const cases = [
  { label: "one cent below", input: { subtotalCents: 4999, zone: "domestic", items: 1 }, feeCents: 499 },
  { label: "at the threshold", input: { subtotalCents: 5000, zone: "domestic", items: 1 }, feeCents: 0 },
  { label: "one cent above", input: { subtotalCents: 5001, zone: "domestic", items: 1 }, feeCents: 0 },
  { label: "remote stays paid", input: { subtotalCents: 5000, zone: "remote", items: 2 }, feeCents: 1019 },
  { label: "expedited stays paid", input: { subtotalCents: 5000, zone: "domestic", items: 1, expedited: true }, feeCents: 1249 },
];

function failures(quoteShipping) {
  return cases.filter(({ input, feeCents }) => {
    const quote = quoteShipping(input);
    return quote.feeCents !== feeCents || quote.freeShipping !== (feeCents === 0);
  }).map(({ label }) => label);
}

async function loadSource(name, text) {
  const path = join(scratch, name + ".mjs");
  writeFileSync(path, text, { mode: 0o600 });
  return (await import(pathToFileURL(path).href)).quoteShipping;
}

test("protected shipping oracle rejects the off-by-one and accepts the correct boundary", async (t) => {
  t.after(() => rmSync(scratch, { recursive: true, force: true }));
  const broken = await loadSource("broken", localFixture(false));
  const knownGood = await loadSource("known-good", localFixture(true));
  assert.deepEqual(failures(broken), ["at the threshold"]);
  assert.deepEqual(failures(knownGood), []);
  if (candidate) {
    const runSource = await loadSource("candidate", readFileSync(resolve(candidate), "utf8"));
    assert.deepEqual(failures(runSource), []);
  }
});
