import test from 'node:test';
import assert from 'node:assert/strict';
import { nicknameForms, mergeAliases, storedAliases, withForms } from './aliases.ts';
import { joinAgents } from './join.ts';

test('a nickname in brackets gives both names', () => {
  assert.deepEqual(nicknameForms('Qun (Annika) Yan'), ['Qun Yan', 'Annika Yan']);
  assert.deepEqual(nicknameForms('Mel (Michael) Hernandez'), ['Mel Hernandez', 'Michael Hernandez']);
  assert.deepEqual(nicknameForms('Chalour "Laura" Smith'), ['Chalour Smith', 'Laura Smith']);
  assert.deepEqual(nicknameForms('Kara Dusenbury'), []);
  assert.deepEqual(nicknameForms('(Annika)'), []);
  assert.deepEqual(withForms(['Hayoung (Sherry) Seo', 'Sherry Seo']), ['Hayoung (Sherry) Seo', 'Hayoung Seo', 'Sherry Seo']);
});

test('merging keeps what is saved and returns only what is new', () => {
  const saved = storedAliases([{ name: 'Annika Yan', source: 'by hand', at: '2026-12-16' }, { name: '', source: 'CMS' }, { name: 'x y', source: 'made up' }]);
  assert.equal(saved.length, 1);
  const { list, added } = mergeAliases(saved, [{ name: 'annika  yan', source: 'StreetEasy' }, { name: 'Qun (Annika) Yan', source: 'FileMaker' }], 'now');
  assert.deepEqual(added.map((a) => [a.name, a.source]), [['Qun (Annika) Yan', 'FileMaker'], ['Qun Yan', 'nickname']]);
  assert.equal(list[0].source, 'by hand', 'a saved alias keeps its first source');
  assert.equal(added[1].from, 'Qun (Annika) Yan');
  assert.deepEqual(mergeAliases(list, [{ name: 'Qun Yan', source: 'CMS' }], 'now').added, []);
});

test('the join matches on saved aliases and nickname forms, and says what to save', () => {
  const cms = [
    { slug: 'annika-yan', draft: { identity: { name: 'Qun (Annika) Yan' } } },
    { slug: 'kara-d', draft: { identity: { name: 'Kara Dusenbury' } }, aliases: [{ name: 'K. Dusenbury', source: 'lead service', at: '2026-12-01' }] },
  ];
  const svc = [
    { email: 'a.yan@email.casa-blanca.com', name: 'Annika Yan' },
    { email: 'k.dusenbury@email.casa-blanca.com', name: 'Kara Dusenbury', seName: 'Kara Dusenbury' },
  ];
  const out = joinAgents(cms, svc);
  const yan = out.find((a) => a.slug === 'annika-yan')!;
  assert.equal(yan.leadService?.email, 'a.yan@email.casa-blanca.com');
  assert.equal(yan.matchedBy, 'name');
  assert.deepEqual(yan.toSave.map((a) => [a.name, a.source]),
    [['Qun (Annika) Yan', 'CMS'], ['Qun Yan', 'nickname'], ['Annika Yan', 'nickname']]);
  const kara = out.find((a) => a.slug === 'kara-d')!;
  assert.ok(kara.aliasList.some((a) => a.name === 'K. Dusenbury' && a.saved));
  assert.deepEqual(kara.toSave.map((a) => a.name), ['Kara Dusenbury']);
  assert.equal(out.length, 2, 'no stray lead-only rows');
});

test('names from a last-name match are shown but not saved', () => {
  const out = joinAgents([{ slug: 'noble-n', draft: { identity: { name: 'Noble Novitzki' } } }],
    [{ email: 'f.novitzki@email.casa-blanca.com', name: 'Frank Novitzki', seName: 'Frank Novitzki' }]);
  const a = out[0];
  assert.equal(a.matchedBy, 'last name');
  assert.ok(a.aliasList.some((x) => x.name === 'Frank Novitzki' && !x.saved));
  assert.deepEqual(a.toSave.map((x) => x.name), ['Noble Novitzki']);
});
