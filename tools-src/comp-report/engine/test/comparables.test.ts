// StreetEasy's comparables export (Dispatch 28, CR-2.5): Noble's real file for
// 61 Eastern Parkway #5G, read into the same records as the comp export; the
// home left out of its own comps (NS-2); the floor from the unit number (NS-9);
// and one clear message for a file the parser can't read at all.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  compRecordFromListing, compRecordFromManual, compute, compInputsFromExport, floorFromUnitLabel, isFloorFromUnit, isHome,
  identify, leaveOutHome, parseCsvExport, parseExport, type CompRecord, type ParsedExport,
} from '../index.ts';
import { UNRECOGNISED_FILE_MESSAGE } from '../parser/index.ts';
import { EXPORT_DATE, fixtureBytes, fixtureText, HANNAH_CSV, hannah, input, KEY } from './helpers.ts';

const NOBLE_CSV = new URL('../../../../docs/comp-report/sources/streeteasy-comparables-export-61-eastern-pkwy-5g-2026-12-04.csv', import.meta.url);
const NOBLE_DATE = '2026-12-04';
const HOME = { address: '61 Eastern Parkway, Brooklyn, NY', unit: '#5G' };

const noble = (home: { address: string; unit?: string | null } | null = HOME): ParsedExport =>
  parseExport(new Uint8Array(readFileSync(NOBLE_CSV)), { as_of: NOBLE_DATE, filename: 'comparables.csv', home });

const byStatus = (p: ParsedExport, status: string) => p.comps.filter((c) => c.status.evidence_class === status);
const label = (c: CompRecord) => `${c.identity.address.street} ${c.identity.unit.raw}`;

test("Noble's comparables export: read by its sections, the home left out", () => {
  const p = noble();
  assert.equal(p.layout, 'comparables');
  assert.equal(p.format, 'csv');
  assert.deepEqual(p.comps.map(label), [
    '77 Eastern Parkway #2D', '786 Washington Avenue #2', // active (the home, #5G, left out)
    '786 Washington Avenue #4FR', // in contract
    '806 Washington Avenue #3C', '361 Sterling Place #204', '400 Lincoln Place #3H', // sold
  ]);
  assert.equal(byStatus(p, 'active').length, 2);
  assert.equal(byStatus(p, 'in_contract').length, 1);
  assert.equal(byStatus(p, 'sold').length, 3);
  assert.equal(p.comps.length, 6); // no rentals, nothing "can't be sorted"
  assert.ok(p.comps.every((c) => c.status.evidence_class !== null));

  // The home: left out and reported back, in Dispatch 27's words.
  assert.deepEqual(p.left_out, [{ row: 8, key: 'pk1|||61 eastern pkwy|5G', reason: 'home', message: "Left out 61 Eastern Parkway #5G: it's the home" }]);
  assert.ok(p.warnings.some((w) => w.code === 'home_left_out' && w.row === 8 && w.message === "Left out 61 Eastern Parkway #5G: it's the home"));

  // Without a home, all three actives come in.
  const all = noble(null);
  assert.equal(byStatus(all, 'active').length, 3);
  assert.deepEqual(all.left_out, []);
});

test('the sold rows: closing price is the sale, filing date its date, price the last ask', () => {
  const sold = byStatus(noble(), 'sold');
  assert.deepEqual(sold.map((c) => c.facts.sale_price?.value), [575_000, 596_500, 635_000]);
  assert.deepEqual(sold.map((c) => c.facts.status_date?.value), ['2026-10-22', '2026-09-29', '2026-11-05']);
  assert.deepEqual(sold.map((c) => c.facts.list_price?.value), [575_000, 595_000, 630_000]);
  assert.deepEqual(sold.map((c) => c.status.raw), ['Sold', 'Sold', 'Sold']);
});

test('active and in-contract rows: price is the ask; days on market, maintenance and type are read', () => {
  const p = noble();
  const [eastern, washington] = byStatus(p, 'active');
  assert.equal(eastern!.facts.list_price?.value, 595_000);
  assert.equal(eastern!.facts.days_on_market?.value, 69);
  assert.equal(eastern!.facts.maintenance_monthly?.value, 1076);
  assert.equal(eastern!.facts.property_type?.value, 'coop');
  assert.equal(eastern!.facts.beds?.value, 1);
  assert.equal(eastern!.facts.baths?.value, 1);
  assert.equal(eastern!.facts.sale_price, undefined);
  assert.equal(washington!.facts.list_price?.value, 599_000);
  const [contract] = byStatus(p, 'in_contract');
  assert.equal(contract!.facts.list_price?.value, 599_000);
  assert.equal(contract!.facts.maintenance_monthly?.value, 1093);
  // Columns the engine doesn't use are kept as written.
  assert.deepEqual(eastern!.extra_columns, { monthly_costs: '1.79' });
  // The export's own $/sqft is kept for audit and never used; a blank one is none.
  assert.deepEqual(eastern!.ignored_export_price_per_sqft, { raw: '991', value: 991 });
  assert.equal(washington!.ignored_export_price_per_sqft, null);
});

test('size 0 is unknown, never 0 sq ft', () => {
  const p = noble();
  assert.deepEqual(p.comps.map((c) => c.facts.area_sqft?.value ?? null), [600, null, null, null, null, null]);
  assert.ok(!p.warnings.some((w) => w.code === 'unreadable_value'));
  // The home's row was 0 too: six zeros in the file, one warning that says what they mean.
  const sizes = p.warnings.filter((w) => w.code === 'size_unknown');
  assert.equal(sizes.length, 1);
  assert.match(sizes[0]!.message, /^6 comps' sizes are 0 in the export/);
});

test('floors come from the unit number, marked derived, and enter the results', () => {
  const p = noble();
  const floors = (status: string) => byStatus(p, status).map((c) => c.facts.floor?.value ?? null);
  assert.deepEqual(floors('active'), [2, 2]);
  assert.deepEqual(floors('in_contract'), [4]);
  assert.deepEqual(floors('sold'), [3, 2, 3]);
  for (const c of p.comps) {
    assert.equal(c.facts.floor!.confidence, 'approx');
    assert.equal(c.facts.floor!.note, `floor from the unit number ${c.identity.unit.raw}`);
    assert.ok(isFloorFromUnit(c.facts.floor));
    assert.equal(c.suggestions, undefined); // a fact, not a pending suggestion
  }
});

test('the floor from a unit label: the tested cases', () => {
  const cases: [string, number | null][] = [
    // Dispatch 28's own cases
    ['#5G', 5], ['#204', 2], ['#1202', 12], ['#10A', 10], ['#4FR', 4], ['#A', null], ['#PH', null], ['#GARDEN', null],
    // the fixture's
    ['#2D', 2], ['#2', 2], ['#3C', 3], ['#3H', 3],
    // ambiguous, so left blank: a bare two-digit number could be floor 1 door 2, or apartment 12 anywhere
    ['#12', null], ['#10', null], ['#0A', null], ['#PH2', null], ['#R1', null], ['#12345', null], ['#B2', null],
    // a bare single digit is the floor (a walk-up's floor-through)
    ['#3', 3], ['3', 3],
  ];
  for (const [unit, floor] of cases) assert.equal(floorFromUnitLabel(unit), floor, unit);
});

test("there's no link: nothing reads as broken", () => {
  const p = noble();
  for (const c of p.comps) {
    assert.equal(c.identity.streeteasy, null);
    assert.equal(c.flags.closing_record, false);
    assert.equal(c.neighborhood, null);
  }
  assert.deepEqual(p.columns.missing, ['Listing URL', 'Floor', 'Neighborhood']);
  assert.ok(!p.warnings.some((w) => w.code === 'missing_column' || w.code === 'unrecognised_status' || w.code === 'unknown_column'));
  assert.match(p.warnings[0]!.message, /^StreetEasy's comparables export: no listing links, photos, floors or neighborhoods/);
});

test('the engine runs on the comparables comps, and prices the sold ones', () => {
  const out = compute(input({ comps: compInputsFromExport(noble(), { tier: 'primary' }) }));
  assert.equal(out.comps.length, 6);
  assert.deepEqual(out.comps.map((c) => c.evidence_class).sort(), ['active', 'active', 'in_contract', 'sold', 'sold', 'sold']);
});

test('Past Listings: rentals are skipped and said so; an off-market sale comes in but enters no statistic', () => {
  const file = [
    'Past Listings',
    'address,price_per_month,unit,days_on_market,listing_type,beds,baths',
    '1 Test Street,3200,#4B,20,Rental,1,1',
    '',
    '2 Test Street,,#2A,90,Off market,1,1',
    '',
    'Recorded Sales',
    'address,price,unit,days_on_market,property_type,beds,bath,size_sqft,cost_per_sqft,monthly_costs,tax_abatement,filing_date,closing_price',
    '3 Test Street,500000,#1A,30,Co-op,1,1.0,650,,,,11/01/2026,510000',
  ].join('\n');
  const p = parseCsvExport(file, { as_of: NOBLE_DATE });
  assert.deepEqual(p.comps.map(label), ['2 Test Street #2A', '3 Test Street #1A']);
  assert.ok(p.warnings.some((w) => w.code === 'rental_listing' && /^skipped 1 rental in Past Listings/.test(w.message)));
  assert.equal(p.comps[0]!.status.evidence_class, null);
  assert.equal(p.comps[0]!.status.raw, 'Off market');
  assert.equal(p.comps[1]!.facts.area_sqft?.value, 650);
  assert.ok(!p.comps.some((c) => c.status.evidence_class === null && c.status.raw === 'Rental'));
});

test('the home matches whatever the spelling: Avenue/Ave, #5G/5G, any case', () => {
  const row = identify({ address: '786 Washington Avenue', unit: '#4FR' });
  for (const home of [
    { address: '786 Washington Ave', unit: '4FR' },
    { address: '786 WASHINGTON AVENUE, Brooklyn, NY 11238', unit: '#4fr' },
    { address: '786 washington ave #4FR' },
    { address: '786 Washington Avenue, Apt 4-FR' },
  ]) assert.ok(isHome(row, home), JSON.stringify(home));
  assert.ok(!isHome(row, { address: '786 Washington Avenue', unit: '#2' })); // another unit
  assert.ok(!isHome(row, { address: '786 Washington Avenue' })); // the home has no unit, the row does
  assert.ok(!isHome(row, { address: '788 Washington Avenue', unit: '#4FR' }));
  assert.ok(!isHome(row, { address: '', unit: '#4FR' }));
  // A townhouse: no unit on either side.
  assert.ok(isHome(identify({ address: '12 Test Place' }), { address: '12 Test Pl' }));
});

test('the home is left out of the comp export too', () => {
  const p = parseExport(fixtureBytes(HANNAH_CSV), { as_of: EXPORT_DATE, home: { address: '200 Chambers St, New York, NY', unit: '10A' } });
  assert.equal(p.layout, 'comp_export');
  assert.equal(p.comps.length, hannah().comps.length - 1);
  assert.ok(!p.comps.some((c) => c.identity.key === KEY.chambers));
  assert.equal(p.left_out.length, 1);
  assert.equal(p.left_out[0]!.key, KEY.chambers);
  assert.match(p.left_out[0]!.message, /^Left out 200 Chambers Street #?10A: it's the home$/);
  // No home given: nothing left out, as before.
  assert.deepEqual(hannah().left_out, []);
});

test("and from the PDF's links and typed-in comps: leaveOutHome runs on any record", () => {
  const extract = JSON.parse(fixtureText('listings/sold-200-chambers-10a.json'));
  const { record } = compRecordFromListing(extract, { as_of: EXPORT_DATE, url: null });
  const typed = compRecordFromManual({ address: '5 Test Street, New York, NY', unit: '1A', status: 'sold', price: 1_500_000, date: '9/1/2026', area_sqft: 1000 }, { as_of: EXPORT_DATE }).record;
  const { kept, left_out } = leaveOutHome([record, typed], { address: '200 Chambers Street', unit: '#10A' });
  assert.deepEqual(kept, [typed]);
  assert.equal(left_out.length, 1);
  assert.equal(left_out[0]!.reason, 'home');
  assert.deepEqual(leaveOutHome([record], null).left_out, []);
});

test("a file that's neither export: one clear message, no rows of junk", () => {
  for (const text of ['name,email\nNoble,n@example.com\nKimani,k@example.com', 'just some text\nmore text']) {
    const p = parseCsvExport(text, { as_of: NOBLE_DATE });
    assert.equal(p.layout, 'unrecognised');
    assert.deepEqual(p.comps, []);
    assert.deepEqual(p.warnings.filter((w) => w.code === 'unrecognised_file').map((w) => w.message), [UNRECOGNISED_FILE_MESSAGE]);
    assert.equal(UNRECOGNISED_FILE_MESSAGE, "This file isn't a StreetEasy export the tool knows. Try the comp report's Print → Save as PDF.");
  }
});
