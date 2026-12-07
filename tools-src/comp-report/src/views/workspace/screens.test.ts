// What Findings waits for, by the agent's level (NB-8, Kimani's A on 2026-10-21):
// a practice agent needs a tier, a note and tags; a full agent a tier and tags.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { WorkspaceComp } from '../../../workspace/engine-input.ts';
import type { CompJudgment } from '../../../workspace/state.ts';
import { needsOf, readinessLine, skipQuestion, sortReadiness } from './screens.ts';

function comp(j: Partial<CompJudgment>): WorkspaceComp {
  const judgment: CompJudgment = {
    reportCompId: 'rc-1', propertyKey: 'pk', evidenceClass: 'sold', tier: null, anchor: false, reviewedAt: null,
    reasons: [], source: { kind: 'export', importId: null }, ...j,
  };
  return { id: 'pk', record: {} as WorkspaceComp['record'], origin: 'export', importId: null, readId: null, unconfirmed: false, judgment, unsortable: null };
}

test('a practice agent needs a tier, a note and tags', () => {
  assert.deepEqual(needsOf(comp({}), 'practice'), ['tier', 'note', 'tag']);
  assert.deepEqual(needsOf(comp({ tier: 'primary', tags: ['Same area'] }), 'practice'), ['note']);
  assert.deepEqual(needsOf(comp({ tier: 'primary', tags: ['Same area'], note: 'Close match.' }), 'practice'), []);
});

test('a full agent needs a tier and tags; the note is optional', () => {
  assert.deepEqual(needsOf(comp({}), 'full'), ['tier', 'tag']);
  assert.deepEqual(needsOf(comp({ tier: 'primary', tags: ['Same area'] }), 'full'), []);
  const r = sortReadiness([comp({ tier: 'primary', tags: ['Same area'] })], 'full');
  assert.equal(r.ready, true);
});

test('a comp marked ✕ needs no tags: it’s out of the numbers and the email; a practice agent still writes its note', () => {
  assert.deepEqual(needsOf(comp({ tier: 'excluded' }), 'full'), []);
  assert.deepEqual(needsOf(comp({ tier: 'excluded' }), 'practice'), ['note']);
});

test('the helper line says what still holds Findings: a tier (tags and notes only ask, NS-14)', () => {
  const todo = [comp({}), comp({ tier: 'secondary' })];
  assert.equal(readinessLine(sortReadiness(todo, 'practice')), '1 comp needs a tier');
  assert.equal(readinessLine(sortReadiness(todo, 'full')), '1 comp needs a tier');
  assert.equal(readinessLine(sortReadiness([comp({}), comp({})], 'full')), '2 comps need a tier');
  assert.equal(readinessLine(sortReadiness([], 'full')), 'Add comps to sort');
});

test('NS-14: missing tags or notes don’t hold Findings; it asks first', () => {
  const r = sortReadiness([comp({ tier: 'primary' }), comp({ tier: 'secondary' }), comp({ tier: 'primary', tags: ['Same area'] })], 'full');
  assert.equal(r.ready, true);
  assert.equal(r.complete, false);
  assert.equal(skipQuestion(r), '2 comps have no tags. Continue anyway?');
  const p = sortReadiness([comp({ tier: 'primary', tags: ['Same area'] }), comp({ tier: 'primary' })], 'practice');
  assert.equal(skipQuestion(p), '1 comp has no tags, and 2 comps have no note. Continue anyway?');
  // A missing tier still holds it, and nothing to ask when it's all there.
  const untiered = sortReadiness([comp({}), comp({ tier: 'primary', tags: ['Same area'] })], 'full');
  assert.equal(untiered.ready, false);
  assert.equal(skipQuestion(untiered), null);
  const done = sortReadiness([comp({ tier: 'primary', tags: ['Same area'] })], 'full');
  assert.deepEqual([done.ready, done.complete, skipQuestion(done)], [true, true, null]);
  // A comp still to check holds it too.
  const unchecked = { ...comp({ tier: 'primary', tags: ['Same area'] }), unconfirmed: true };
  assert.equal(sortReadiness([unchecked, comp({ tier: 'primary', tags: ['Same area'] })], 'full').ready, false);
});

test('NS-8: features saved on a comp aren’t tags, so it still needs one (the card says so on save)', () => {
  const featured = comp({ tier: 'primary', features: { condition: ['Well kept'], policies: ['Smoke-free'] } as CompJudgment['features'] });
  assert.deepEqual(needsOf(featured, 'full'), ['tag']);
  // An agent's own free tag says something, but it isn't one of the list's: Dispatch 20's rule stands.
  assert.deepEqual(needsOf(comp({ tier: 'primary', tags: ['South-facing'] }), 'full'), ['tag']);
  assert.deepEqual(needsOf(comp({ tier: 'primary', tags: ['South-facing', 'Similar size'] }), 'full'), []);
});
