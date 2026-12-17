// The email-comps picker (CR-19): which comps the email shows, apart from which ones set the range.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compute, parseExport } from '../engine/index.ts';
import { SAMPLE_EXPORT } from '../server/sample/barclay-17l-export.ts';
import { SAMPLE_INTAKE, SAMPLE_TIERS } from '../server/sample/barclay-17l.ts';
import { clientSteps } from './client-words.ts';
import { buildEmail, countedComps, emailChoices, hasPick, togglePick, type EmailInput } from './email.ts';
import { emailComps, engineInput, workspaceComps } from './engine-input.ts';
import { writerInputFrom, writerInputKey } from './writer-input.ts';

const parsed = parseExport(new TextEncoder().encode(SAMPLE_EXPORT.csv), { as_of: SAMPLE_EXPORT.asOf });
const comps = workspaceComps([{ importId: 'i', createdAt: '2026-09-29T00:00:00Z', parsed }], SAMPLE_TIERS.map((t, i) => ({
  reportCompId: `rc${i}`, propertyKey: t.propertyKey, evidenceClass: 'sold', tier: t.tier, anchor: Boolean(t.anchor), reviewedAt: null,
  reasons: [{ tier: t.tier, reason: t.reason, reasonType: t.reasonType, actor: 'agent', at: '2026-09-29T00:00:00Z', by: 'k', sample: true }],
  source: { kind: 'export' as const, importId: 'i' },
})));
const output = compute(engineInput({ asOf: '2026-09-29', intake: SAMPLE_INTAKE, comps }));
const R = 'with_estimates' as const;
const ids = (rows: { comp: { id: string } }[]) => rows.map((r) => r.comp.id).sort();
const second = comps.find((c) => c.judgment?.tier === 'secondary')!;
const first = countedComps(output, R, comps)[0]!.comp;
const excluded = comps.find((c) => c.judgment?.tier === 'excluded')!;
const base: EmailInput = {
  homeLine: '100 Barclay Street #17L', audience: 'buyer', output, result: R, comps, agentName: 'Frankie',
  clientName: 'Leeann', headline: 'The closest sales put 17L at about $4.23M–$4.92M.', length: 'full', sample: false,
};

test('no pick, or an empty one, is today’s set: the comps the range counted', () => {
  const today = ids(countedComps(output, R, comps));
  assert.ok(today.length > 0);
  assert.deepEqual(ids(countedComps(output, R, comps, null)), today);
  assert.deepEqual(ids(countedComps(output, R, comps, { add: [], drop: [] })), today);
  assert.ok(!today.includes(second.id), 'a 2nd-tier comp isn’t in the email beside a 1st tier');
  const choices = emailChoices(output, R, comps, null);
  assert.deepEqual(choices.filter((c) => c.inEmail).map((c) => c.comp.id).sort(), today);
  assert.ok(choices.some((c) => c.tier === 'secondary' && !c.inEmail && !c.inRange));
  assert.ok(!choices.some((c) => c.comp.id === excluded.id), 'an excluded comp is never offered');
});

test('ticking a 2nd-tier comp puts its box in the email, with the same line as the rest; the range doesn’t move', () => {
  const pick = togglePick(null, second.id, false, true);
  assert.deepEqual(pick, { add: [second.id], drop: [] });
  const rows = countedComps(output, R, comps, pick);
  assert.ok(rows.some((r) => r.comp.id === second.id));
  assert.match(rows.find((r) => r.comp.id === second.id)!.line, /^(sold for|asking|last asking|on the market for) \$/);
  const before = buildEmail(base).text, after = buildEmail({ ...base, emailPick: pick }).text;
  const addr = second.record.identity.address.street!;
  assert.ok(!before.includes(addr) && after.includes(addr));
  // The headline's range comes from the output, untouched.
  assert.equal(before.split('\n')[2], after.split('\n')[2]);
  // Its client paragraph is asked for too.
  assert.ok(clientSteps(output, R, comps, pick).some((c) => c.id === second.id));
});

test('unticking a 1st-tier comp takes it out; ticking it back clears the override', () => {
  let pick = togglePick(null, first.id, true, false);
  assert.deepEqual(pick.drop, [first.id]);
  assert.ok(!countedComps(output, R, comps, pick).some((r) => r.comp.id === first.id));
  assert.ok(!clientSteps(output, R, comps, pick).some((c) => c.id === first.id));
  pick = togglePick(pick, first.id, true, true);
  assert.equal(hasPick(pick), false);
});

test('an excluded comp can’t be added by a stray id', () => {
  assert.ok(!countedComps(output, R, comps, { add: [excluded.id] }).some((r) => r.comp.id === excluded.id));
});

test('with no 1st tier the 2nd still stands in, and the picker can take one of those out', () => {
  const only2 = comps.map((c) => (c.judgment?.tier === 'primary' ? { ...c, judgment: { ...c.judgment, tier: 'excluded' as const } } : c));
  const out2 = compute(engineInput({ asOf: '2026-09-29', intake: SAMPLE_INTAKE, comps: emailComps(only2) }));
  const rows = countedComps(out2, R, only2);
  assert.ok(rows.length > 0 && rows.every((r) => r.comp.judgment?.tier === 'secondary'));
  const drop = togglePick(null, rows[0]!.comp.id, true, false);
  assert.equal(countedComps(out2, R, only2, drop).length, rows.length - 1);
});

test('the writer’s input (and its key) is unchanged until the agent picks; a pick changes it', () => {
  const args = { output, comps, intake: SAMPLE_INTAKE, brief: {}, result: R, length: 'full' as const };
  const plain = writerInputKey(writerInputFrom({ ...args, send: {} }));
  assert.equal(writerInputKey(writerInputFrom({ ...args, send: { emailComps: { add: [], drop: [] } } })), plain);
  const picked = writerInputFrom({ ...args, send: { emailComps: { add: [second.id] } } });
  assert.notEqual(writerInputKey(picked), plain);
  assert.ok(picked.comps.some((c) => c.id === second.id && c.tier === 'secondary'));
});
