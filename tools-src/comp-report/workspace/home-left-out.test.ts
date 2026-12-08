// The home is never one of its own comps, whichever way it came in (Noble's walk, NS-2; Dispatch 28's wiring).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseExport } from '../engine/index.ts';
import { homeLeftOut, workspaceComps, type ParsedImport } from './engine-input.ts';
import type { CompJudgment, Intake } from './state.ts';

const NOBLE_CSV = new URL('../../../docs/comp-report/sources/streeteasy-comparables-export-61-eastern-pkwy-5g-2026-12-04.csv', import.meta.url);
const parsed: ParsedImport[] = [{
  importId: 'imp-1', createdAt: '2026-12-04T23:00:00Z',
  parsed: parseExport(new Uint8Array(readFileSync(NOBLE_CSV)), { as_of: '2026-12-04', filename: 'comparables.csv' }),
}];
const home: Intake = { address: { value: '61 Eastern Parkway, Brooklyn, NY' }, unit: { value: '5G' } } as Intake;

test('the comparables CSV: the home\'s row is left out of the list and named', () => {
  const all = workspaceComps(parsed, [], undefined, {});
  const kept = workspaceComps(parsed, [], undefined, { home });
  assert.equal(all.length - kept.length, 1);
  assert.ok(!kept.some((c) => /61 Eastern/i.test(c.record.identity.address.street ?? '') && c.record.identity.unit.normalized === '5G'));
  assert.deepEqual(homeLeftOut(parsed, [], home), ['61 Eastern Parkway #5G']);
  assert.deepEqual(homeLeftOut(parsed, [], null), []);
});

test('a typed-in or link-read comp that is the home is left out too, and named once', () => {
  const typed: CompJudgment = {
    reportCompId: 'rc-1', propertyKey: 'k', evidenceClass: 'active', tier: null, anchor: false, reviewedAt: null, reasons: [],
    source: { kind: 'manual', asOf: '2026-12-04', fields: { address: '61 Eastern Pkwy, Brooklyn, NY', unit: '#5G', status: 'active', price: '625000', date: '2026-11-20' } },
  };
  const kept = workspaceComps([], [typed], undefined, { home });
  assert.equal(kept.length, 0);
  assert.equal(workspaceComps([], [typed], undefined, {}).length, 1);
  assert.equal(homeLeftOut(parsed, [typed], home).length, 1);
});
