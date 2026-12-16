// Claim Deals' backend (api.ts): reading the closing email, who may do what, and each deal's states and history.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { closingUrl, handleClaims, readClosingEmail, type ClaimBlobs, type ClaimDeps, type ClaimUser } from './api.ts';

const FWD = `Derek Prestly

---------- Forwarded message ---------
From: Casa Blanca Server <noreply@email.casa-blanca.com>
Date: Thu, Nov 19, 2026 at 12:15 AM
Subject: Deal 109529 is complete. 625 New York Ave., #5C , Prospect
Lefferts Gardens, Brooklyn, NY, 11225, United States
To: <experts@casa-blanca.com>, <accounting@casa-blanca.com>

Deal 109529 is complete as of 11/17/2026

Street Easy invoice no.

Purchase price $572,760

Success fee $4,295.70

Agent on the deal Arianna Fotinos`;
const SUBJECT = 'Fwd: Deal 109529 is complete. 625 New York Ave., #5C , Prospect Lefferts Gardens, Brooklyn, NY, 11225, United States';

function memStore(): ClaimBlobs & { m: Map<string, string> } {
  const m = new Map<string, string>();
  return { m, get: async (k) => m.get(k) ?? null, set: async (k, v) => { m.set(k, v); } };
}
const KIMANI: ClaimUser = { email: 'casacalliste@gmail.com', role: 'admin', guest: false };
const VA: ClaimUser = { email: 'va@example.com', role: 'agent', guest: false };
const AGENT: ClaimUser = { email: 'a.ruiz@casa-blanca.com', role: 'agent', guest: false };

let clock = Date.parse('2026-12-16T15:00:00Z');
function deps(user: ClaimUser | null, store = memStore()): ClaimDeps & { store: ReturnType<typeof memStore> } {
  return {
    user: async () => { if (!user) throw Object.assign(new Error('Sign in'), { status: 401, code: 'signed_out' }); return user; },
    store, now: () => clock, secret: 's3cret-value',
  };
}
const URL_ = 'https://studio.test/api/claim-deals';
const get = (d: ClaimDeps) => handleClaims(new Request(URL_), d);
const post = (d: ClaimDeps, body: unknown) => handleClaims(new Request(URL_, { method: 'POST', body: JSON.stringify(body) }), d);
const ingest = (d: ClaimDeps, body: unknown, secret = 's3cret-value') =>
  handleClaims(new Request(`${URL_}?ingest=1`, { method: 'POST', headers: { 'x-claim-secret': secret }, body: JSON.stringify(body) }), d);

test('the closing email: the deal, the address split into its parts, the agent, the price and the date', () => {
  const f = readClosingEmail(SUBJECT, FWD)!;
  assert.deepEqual(f, {
    id: '109529', address: '625 New York Ave., #5C', unit: '5C', neighborhood: 'Prospect Lefferts Gardens',
    borough: 'Brooklyn', zip: '11225', agent: 'Arianna Fotinos', price: 572760, closedOn: '2026-11-17',
  });
  // The quoted subject inside a forward is enough when the outer one is something else.
  assert.equal(readClosingEmail('Fwd: see below', FWD)?.id, '109529');
  const pearl = readClosingEmail('Deal 109224 is complete. 333 Pearl St, #27H, Fulton/Seaport, Manhattan, NY, 10038, United States',
    'Deal 109224 is complete as of 11/20/2026\nPurchase price $730,000\nAgent on the deal Stacey Giambastiani')!;
  assert.equal(pearl.address, '333 Pearl St, #27H');
  assert.equal(pearl.neighborhood, 'Fulton/Seaport');
  assert.equal(pearl.agent, 'Stacey Giambastiani');
  assert.equal(readClosingEmail('Your authentication code', 'Code 123456'), null);
});

test('closing pages: streeteasy.com over https only', () => {
  assert.equal(closingUrl('https://streeteasy.com/building/x/5c#top'), 'https://streeteasy.com/building/x/5c');
  assert.equal(closingUrl(''), null);
  assert.throws(() => closingUrl('http://streeteasy.com/x'));
  assert.throws(() => closingUrl('https://streeteasy.com.evil.test/x'));
  assert.throws(() => closingUrl('https://u:p@streeteasy.com/x'));
  assert.throws(() => closingUrl('javascript:alert(1)'));
});

test('ingest: needs the secret, adds a deal once, ignores other mail', async () => {
  const d = deps(null);
  assert.equal((await ingest(d, { subject: SUBJECT, text: FWD }, 'wrong')).status, 401);
  assert.equal((await ingest({ ...d, secret: undefined }, { subject: SUBJECT, text: FWD })).status, 401);
  assert.deepEqual(await (await ingest(d, { subject: SUBJECT, text: FWD })).json(), { ok: true, deal: '109529', created: true });
  assert.deepEqual(await (await ingest(d, { subject: SUBJECT, text: FWD })).json(), { ok: true, deal: '109529', existing: true });
  assert.equal((await (await ingest(d, { subject: 'Hello', text: 'x' })).json()).skipped, 'not a closing email');
  const deals = JSON.parse(d.store.m.get('index')!);
  assert.equal(deals.length, 1);
  assert.equal(deals[0].state, 'waiting');
  assert.equal(deals[0].history[0].by, 'closing email');
});

test('who gets in: the team, and claimers the team adds; nobody else', async () => {
  const store = memStore();
  assert.equal((await get(deps(null, store))).status, 401);
  assert.equal((await get(deps(VA, store))).status, 403);
  assert.equal((await get(deps(AGENT, store))).status, 403);
  const team = await (await get(deps(KIMANI, store))).json();
  assert.deepEqual(team.you, { email: 'casacalliste@gmail.com', team: true });
  // Only the team sets the claimers; junk is dropped.
  assert.equal((await post(deps(VA, store), { action: 'claimers', emails: ['va@example.com'] })).status, 403);
  const set = await (await post(deps(KIMANI, store), { action: 'claimers', emails: ['VA@example.com ', 'not an email', 'va@example.com'] })).json();
  assert.deepEqual(set.claimers, ['va@example.com']);
  const va = await (await get(deps(VA, store))).json();
  assert.equal(va.you.team, false);
  assert.equal(va.claimers, undefined);   // the list is the team's
});

test('a deal through its states, with who and when at every step', async () => {
  const store = memStore();
  await post(deps(KIMANI, store), { action: 'claimers', emails: ['va@example.com'] });
  await ingest(deps(null, store), { subject: SUBJECT, text: FWD });
  const va = deps(VA, store), me = deps(KIMANI, store);

  // A claimer adds the closing page: waiting → ready.
  clock += 3600_000;
  let r = await (await post(va, { action: 'link', id: '109529', closingUrl: 'https://streeteasy.com/sale/123' })).json();
  assert.equal(r.deal.state, 'ready');
  // A claimer can't verify, drop or reopen.
  for (const action of ['verified', 'rejected', 'dropped', 'reopen']) {
    assert.equal((await post(va, { action, id: '109529' })).status, 403, action);
  }
  // Claimed.
  clock += 3600_000;
  r = await (await post(va, { action: 'claimed', id: '109529' })).json();
  assert.equal(r.deal.state, 'claimed');
  assert.equal(r.deal.claimedBy, 'va@example.com');
  assert.equal(r.deal.since, new Date(clock).toISOString());
  assert.equal((await post(va, { action: 'claimed', id: '109529' })).status, 409);
  // A note doesn't change the state.
  r = await (await post(va, { action: 'note', id: '109529', note: 'Claimed in Arianna’s account' })).json();
  assert.equal(r.deal.state, 'claimed');
  assert.equal(r.deal.history.at(-1).state, null);
  // The check.
  clock += 48 * 3600_000;
  r = await (await post(me, { action: 'verified', id: '109529' })).json();
  assert.equal(r.deal.state, 'verified');
  assert.deepEqual(r.deal.history.map((h: { state: string | null }) => h.state), ['waiting', 'ready', 'claimed', null, 'verified']);
  // Reopened, it goes back to ready (it has a link) and forgets the claim.
  r = await (await post(me, { action: 'reopen', id: '109529' })).json();
  assert.equal(r.deal.state, 'ready');
  assert.equal(r.deal.claimedBy, null);
  // The index has the latest.
  const list = await (await get(me)).json();
  assert.equal(list.deals[0].state, 'ready');
});

test('adding by hand: a deal number or none, no duplicates, the address required', async () => {
  const me = deps(KIMANI);
  assert.equal((await post(me, { action: 'add', address: '' })).status, 400);
  const a = await (await post(me, { action: 'add', id: '109544', address: '342 East 50th St., #3B', agent: 'Marc Josephs', price: '$530,000', closedOn: '2026-11-24' })).json();
  assert.equal(a.deal.state, 'waiting');
  assert.equal(a.deal.price, 530000);
  assert.equal((await post(me, { action: 'add', id: '109544', address: 'x' })).status, 409);
  const b = await (await post(me, { action: 'add', address: '1 Main St', closingUrl: 'https://streeteasy.com/x' })).json();
  assert.match(b.deal.id, /^m[a-f0-9]{12}$/);
  assert.equal(b.deal.state, 'ready');
  assert.equal((await post(me, { action: 'add', id: '../x', address: 'x' })).status, 400);
  assert.equal((await post(me, { action: 'claimed', id: 'nope' })).status, 404);
});
