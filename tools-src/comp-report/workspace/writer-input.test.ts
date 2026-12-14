// againstHome: the engine's comparisons as the writers read them.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { againstHome } from './writer-input.ts';

test('against the home: no better-or-worse from what a listing left out, nor the building’s things in the home’s own building (Zach’s report, 2026-12-14)', () => {
  const k = (factor: string, direction: 'comp_inferior' | 'comp_superior', confidence: 'exact' | 'approx' = 'exact') => ({
    line: factor, factor, facet: null, name: factor === 'views' ? 'Views' : 'Parking', status: 'compared' as const, direction, degree: null,
    units: null, unit_label: null, source: 'engine' as const, confidence, basis: '', missing: [],
  }) as unknown as Parameters<typeof againstHome>[0];
  assert.equal(againstHome(k('views', 'comp_inferior')), 'Views: not as good as the home’s');
  assert.equal(againstHome(k('views', 'comp_inferior', 'approx')), null, 'rests on a view the listing didn’t list');
  assert.equal(againstHome(k('views', 'comp_inferior'), { sameBuilding: true }), null);
  assert.equal(againstHome(k('parking', 'comp_inferior'), { sameBuilding: true }), null);
  assert.equal(againstHome(k('parking', 'comp_superior')), 'Parking: better than the home’s');
});
