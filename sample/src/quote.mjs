import assert from 'node:assert/strict';

export function quoteShipping({ subtotalCents, zone, items, expedited = false }) {
  // Validate inputs per requirements
  assert(typeof subtotalCents === 'number' && Number.isSafeInteger(subtotalCents) && subtotalCents >= 0,
    `subtotalCents must be a safe non-negative integer: ${subtotalCents}`);

  assert(Number.isInteger(items) && items >= 1 && items <= 100,
    `items must be an integer between 1 and 100 inclusive: ${items}`);

  assert(zone === 'domestic' || zone === 'remote',
    `zone must be strictly "domestic" or "remote": ${zone}`);

  assert(typeof expedited === 'boolean',
    `expedited must be strictly boolean: ${expedited}`);

  // Free shipping requires: domestic zone AND not expedited AND subtotal >= 5000 cents
  const freeShipping = zone === 'domestic' && !expedited && subtotalCents >= 5000;

  // Base fee by zone, plus items beyond first (120 each), plus expedited surcharge (750 if enabled)
  let feeCents;
  if (freeShipping) {
    feeCents = 0;
  } else {
    const baseFee = zone === 'domestic' ? 499 : 899;
    feeCents = baseFee + (items - 1) * 120 + (expedited ? 750 : 0);
  }

  return { feeCents, freeShipping };
}
