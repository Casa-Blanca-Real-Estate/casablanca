// How prices read: in a sentence, and in a column (2026-12-04 walk, #26).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clientPrice, columnPrice } from './format.ts';

test('a sentence trims a round price; a column keeps its zeros so the figures line up', () => {
  assert.equal(clientPrice(4_300_000), '$4.3M');
  assert.equal(clientPrice(4_000_000), '$4M');
  assert.equal(columnPrice(4_300_000), '$4.30M');
  assert.equal(columnPrice(4_231_000), '$4.23M');
  assert.equal(columnPrice(12_500_000), '$12.5M');
  assert.equal(columnPrice(950_000), '$950K');
  assert.equal(columnPrice(null), '—');
});
