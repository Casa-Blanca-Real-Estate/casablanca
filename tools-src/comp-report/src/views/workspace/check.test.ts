// The comp against the target, and Hubert's flags against the guidance (comps.md §3–4, 2026-11-18).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { WorkspaceComp } from '../../../workspace/engine-input.ts';
import type { Intake } from '../../../workspace/state.ts';
import { guidanceFlags, versusLine } from './check.ts';

const e = <T,>(value: T) => ({ value, source: 'agent', as_of: '2026-11-18' }) as never;
const home: Intake = { areaSqft: e(2000), floor: e(17), beds: e(3) };

function comp(facts: Record<string, unknown>, status = 'sold', approx = false): WorkspaceComp {
  const record = {
    facts: Object.fromEntries(Object.entries(facts).map(([k, v]) => [k, { value: v, confidence: 'exact' }])),
    flags: { approx_area: approx },
    status: { listing_status: status },
    identity: { address: { street: '200 Chambers Street' }, unit: { raw: '10A' } },
  };
  return { id: 'x', record: record as unknown as WorkspaceComp['record'], origin: 'listing', importId: null, readId: null, unconfirmed: true, judgment: null, unsortable: null };
}

test('the vs line: size, floors and bedrooms against the target', () => {
  const c = comp({ area_sqft: 2201, floor: 10, beds: 3 });
  assert.equal(versusLine(c, home, { sameBuilding: false, miles: 0.2 }), '+201 sq ft · 7 floors lower · same bedrooms');
  const same = comp({ area_sqft: 1847, floor: 12, beds: 3 });
  assert.equal(versusLine(same, home, { sameBuilding: true, miles: null }), 'same building · 153 sq ft smaller · 5 floors lower · same bedrooms');
  assert.equal(versusLine(comp({ area_sqft: 2010, floor: 17, beds: 4 }), home, { sameBuilding: false, miles: 0.1 }), 'same size · same floor · 1 bedroom more');
});

test('flags: distance, age, the floor band, an estimated size', () => {
  const far = comp({ sale_price: 4_000_000, status_date: '2026-03-10', floor: 10, area_sqft: 1840 }, 'sold', true);
  const flags = guidanceFlags(far, home, { sameBuilding: false, miles: 3.1 }, '17L', 'condo', '2026-11-18').map((f) => f.short);
  assert.deepEqual(flags, ['3.1 mi away', 'Sold 8 months ago', 'Floor 10, seven below 17L', 'Size is the listing’s estimate']);
  const fine = comp({ sale_price: 4_000_000, status_date: '2026-09-01', floor: 15, area_sqft: 1950 });
  assert.deepEqual(guidanceFlags(fine, home, { sameBuilding: true, miles: null }, '17L', 'condo', '2026-11-18'), []);
});

test('flags: any type but the report’s, which the numbers leave out, says so on the comp', () => {
  const at = (t: string, type: 'condo' | 'coop' = 'condo') =>
    guidanceFlags(comp({ sale_price: 4_000_000, status_date: '2026-09-01', floor: 15, area_sqft: 1950, property_type: t }), home, { sameBuilding: true, miles: null }, '17L', type, '2026-11-18').map((f) => f.short);
  assert.deepEqual(at('coop'), ['A co-op, not a condo']);
  assert.deepEqual(at('condo', 'coop'), ['A condo, not a co-op']);
  assert.deepEqual(at('townhouse'), ['A townhouse, not a condo']);
  assert.deepEqual(at('other'), ['Another type, not a condo']);
  assert.deepEqual(at('condo'), []);
});

const flagsOf = (facts: Record<string, unknown>, intake: Intake = home, status = 'sold') =>
  guidanceFlags(comp({ sale_price: 4_000_000, status_date: '2026-09-01', floor: 15, area_sqft: 1950, ...facts }, status), intake, { sameBuilding: true, miles: null }, '17L', 'condo', '2026-11-18').map((f) => f.short);

test('flags: a comp missing its price, size or date says which, first', () => {
  assert.deepEqual(flagsOf({ area_sqft: undefined, status_date: undefined }), ['No size or date']);
  assert.deepEqual(flagsOf({ sale_price: undefined, area_sqft: undefined, status_date: undefined }), ['No price, size or date']);
  // An active comp's price is its ask.
  assert.deepEqual(flagsOf({ sale_price: undefined, list_price: 4_100_000 }, home, 'active'), []);
});

test('flags: the first floor, in place of the floor band', () => {
  assert.deepEqual(flagsOf({ floor: 1 }), ['First floor']);
  assert.deepEqual(flagsOf({ floor: 1 }, { ...home, floor: e(1) }), []);
});

test('flags: a size more than a quarter off', () => {
  assert.deepEqual(flagsOf({ area_sqft: 2600 }), ['30% bigger than 17L']);
  assert.deepEqual(flagsOf({ area_sqft: 1400 }), ['30% smaller than 17L']);
  assert.deepEqual(flagsOf({ area_sqft: 2450 }), []);
});

test('flags: outdoor space and new development, on one side only, when both sides are known', () => {
  assert.deepEqual(flagsOf({ outdoor_private: true }, { ...home, outdoorKind: e('none') }), ['Has outdoor space; 17L doesn’t']);
  assert.deepEqual(flagsOf({ outdoor_private: false }, { ...home, outdoorKind: e('terrace') }), ['No outdoor space; 17L has some']);
  assert.deepEqual(flagsOf({ outdoor_private: true }), []);
  assert.deepEqual(flagsOf({ new_development: true }, { ...home, newDevelopment: e(false) }), ['New development; 17L is a resale']);
  assert.deepEqual(flagsOf({ sale_kind: 'resale' }, { ...home, newDevelopment: e(true) }), ['A resale; 17L is new development']);
  assert.deepEqual(flagsOf({ new_development: true }), []);
});
