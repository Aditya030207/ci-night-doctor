import { test } from "node:test";
import assert from "node:assert/strict";
import { quoteShipping } from "../src/quote.mjs";

const domestic = { zone: "domestic", items: 1 };

test("standard domestic shipping is free at exactly 5000 cents", () => {
  assert.deepEqual(quoteShipping({ ...domestic, subtotalCents: 5000 }), {
    feeCents: 0,
    freeShipping: true,
  });
});

test("domestic shipping still charges below the threshold", () => {
  assert.deepEqual(quoteShipping({ ...domestic, subtotalCents: 4999 }), {
    feeCents: 499,
    freeShipping: false,
  });
});

test("standard domestic shipping is free above the threshold", () => {
  assert.deepEqual(quoteShipping({ ...domestic, subtotalCents: 5001 }), {
    feeCents: 0,
    freeShipping: true,
  });
});

test("remote and expedited orders still incur their fees", () => {
  assert.deepEqual(quoteShipping({ zone: "remote", items: 2, subtotalCents: 5000 }), {
    feeCents: 1019,
    freeShipping: false,
  });
  assert.deepEqual(quoteShipping({ ...domestic, subtotalCents: 5000, expedited: true }), {
    feeCents: 1249,
    freeShipping: false,
  });
});

test("invalid billing inputs are rejected", () => {
  for (const overrides of [
    { subtotalCents: -1 },
    { subtotalCents: 10.5 },
    { subtotalCents: Number.MAX_SAFE_INTEGER + 1 },
    { zone: "unknown" },
    { items: 0 },
    { items: 101 },
    { expedited: "yes" },
  ]) {
    assert.throws(() => quoteShipping({ ...domestic, subtotalCents: 1000, ...overrides }));
  }
});
