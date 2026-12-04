import test from 'node:test';
import assert from 'node:assert/strict';
import { joinAgents, casaEmail, nameKey } from './join.ts';

test('casaEmail and nameKey', () => {
  assert.equal(casaEmail('E.Maceda@email.casa-blanca.com'), 'e.maceda@casa-blanca.com');
  assert.equal(casaEmail('e.maceda@casa-blanca.com'), 'e.maceda@casa-blanca.com');
  assert.equal(casaEmail('someone@gmail.com'), null);
  assert.equal(nameKey('Erick Maceda'), 'e|maceda');
  assert.equal(nameKey('E. Maceda'), 'e|maceda');
  assert.equal(nameKey('e.maceda@email.casa-blanca.com'), 'e|maceda');
  assert.equal(nameKey('Cher'), null);
});

test('joins by Casa email, falls back to an unambiguous name, never invents a match', () => {
  const cms = [
    { slug: 'erick-maceda', status: 'live', draft: { identity: { name: 'Erick Maceda' }, contact: { email: '' } } },
    { slug: 'chris-gomez', status: 'draft', draft: { identity: { name: 'Chris Gomez' }, contact: { email: 'c.gomez@casa-blanca.com', phone: '212' } }, pic: { outputs: [1, 2] } },
    { slug: 'jo-smith', draft: { identity: { name: 'Jo Smith' } } },
    { slug: 'jay-smith', draft: { identity: { name: 'Jay Smith' } } },
  ];
  const svc = [
    { email: 'e.maceda@casa-blanca.com', name: 'Erick Maceda', hasOwnPassword: true, passwordRejected: true, addedByHand: '2026-11-24' },
    { email: 'c.gomez@email.casa-blanca.com', name: 'C. Gomez' },
    { email: 'j.smith@email.casa-blanca.com', name: 'J. Smith' }, // two J. Smiths in the CMS: no guess
  ];
  const out = joinAgents(cms, svc);
  const by = (n: string) => out.find((a) => a.name === n)!;
  assert.equal(by('Erick Maceda').leadService?.ownPassword, true);
  assert.ok(by('Erick Maceda').gaps.includes('StreetEasy rejected the password'));
  assert.equal(by('Erick Maceda').emails.casa, 'e.maceda@casa-blanca.com');
  assert.equal(by('Chris Gomez').emails.streeteasy, 'c.gomez@email.casa-blanca.com');
  assert.equal(by('Chris Gomez').site?.photos, 2);
  assert.equal(by('Jo Smith').leadService, null);
  assert.equal(by('Jay Smith').leadService, null);
  const lone = by('J. Smith');
  assert.equal(lone.slug, null);
  assert.ok(lone.gaps.includes('No agent record in the CMS'));
  assert.equal(out.length, 5);
  // Nothing that looks like a password is ever in the output.
  assert.doesNotMatch(JSON.stringify(out), /"password"\s*:/);
});

test('lead service unreachable: no "not in the lead service" gaps', () => {
  const out = joinAgents([{ slug: 'a-b', draft: { identity: { name: 'A B' } } }], null);
  assert.ok(!out[0].gaps.includes('Not in the lead service'));
});
