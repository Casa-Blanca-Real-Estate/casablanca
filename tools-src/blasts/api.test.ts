import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blocksShown, campaignTitle, checkBlast, defaultSendTime, nyToUtc, priceShort, renderBlast } from '../../assets/blast-render.mjs';
import { audienceFor, DEFAULT_SETTINGS, handleBlasts, type BlastBlobs, type BlastDeps, type Notice } from './api.ts';
import { assertSegmented, mailchimpConfig, type Mailchimp } from './mailchimp.ts';
import { emailPhotoUrl } from './read.ts';

const NOW = Date.parse('2026-12-17T20:00:00Z'); // a Thursday, 3 PM in New York

function memory(): BlastBlobs & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return { map, get: async (k) => map.get(k) ?? null, set: async (k, v) => { map.set(k, v); } };
}

const AGENT = { name: 'Zachary Spiess', title: 'Licensed Real Estate Agent', email: 'z.spiess@casa-blanca.com', phone: '530.228.2882', photo: 'https://casa-blanca-creative-studio.netlify.app/api/comp-report/email-photo?k=x' };

function listed(over: Record<string, unknown> = {}) {
  return {
    kind: 'listed',
    agents: [AGENT],
    listing: { url: 'https://streeteasy.com/building/65_60-wetherole-street-rego_park/4l', address: '65-60 Wetherole St', unit: '4L', neighborhood: 'Rego Park', borough: 'Queens', price: '275000', beds: '1', baths: '1', sqft: '' },
    photos: [
      { url: 'https://photos.zillowstatic.com/fp/aaa-se_extra_large_1500_800.jpg', role: 'hero', staged: false },
      { url: 'https://photos.zillowstatic.com/fp/bbb-se_extra_large_1500_800.jpg', role: 'extra', staged: true },
      { url: 'https://photos.zillowstatic.com/fp/ccc-se_extra_large_1500_800.jpg', role: 'extra', staged: false },
    ],
    copy: { subject: 'LISTED: A Sunny 1 Bed in Rego Park, Queens for $275K', preview: 'Low maintenance, near the M and R', headline: 'Sunny One Bedroom in Rego Park', body: 'A bright one bedroom.\n\nNear the train.' },
    openHouses: [],
    ...over,
  };
}

interface Call { op: string; args: unknown[] }
function fakeMailchimp(calls: Call[], opts: { verified?: string[] } = {}): Mailchimp {
  const rec = (op: string) => (...args: unknown[]) => { calls.push({ op, args }); return Promise.resolve(undefined as never); };
  return {
    createCampaign: async (r, s) => { assertSegmented(r); calls.push({ op: 'create', args: [r, s] }); return { id: 'abc123def0', web_id: 77, status: 'save' }; },
    updateCampaign: async (id, r, s) => { assertSegmented(r); calls.push({ op: 'update', args: [id, r, s] }); return { id, web_id: 77, status: 'save' }; },
    getCampaign: async (id) => ({ id, web_id: 77, status: 'sent' }),
    setContent: rec('content'),
    getContent: async () => '<html></html>',
    test: rec('test'),
    schedule: rec('schedule'),
    unschedule: rec('unschedule'),
    remove: rec('remove'),
    checklist: async () => ({ ready: true, items: [] }),
    segmentCount: async () => 412,
    segmentMembers: async (_l, id) => (id === 12459822 ? ['a@x.com', 'b@x.com', 'c@x.com'] : ['p@x.com']),
    staticSegment: async (_l, name, emails, existing) => { calls.push({ op: 'static', args: [name, emails, existing] }); return { id: existing ?? 999, count: emails.length }; },
    segments: async () => [],
    verifiedDomains: async () => (opts.verified ?? ['casa-blanca.com']).map((domain) => ({ domain, verified: true, authenticated: true })),
    uploadFile: async () => 'https://mcusercontent.com/x.jpg',
    findCampaigns: async () => [],
  };
}

function deps(over: Partial<BlastDeps> = {}, who = { email: 'z.spiess@casa-blanca.com', name: 'Zachary Spiess', role: 'agent', guest: false }) {
  const notices: Notice[] = [];
  const calls: Call[] = [];
  const d: BlastDeps = {
    user: async () => who,
    store: memory(),
    now: () => NOW,
    mailchimp: fakeMailchimp(calls),
    model: () => { throw new Error('no'); },
    agentCard: async () => AGENT,
    roster: async () => [{ name: 'Zachary Spiess', email: 'z.spiess@casa-blanca.com' }, { name: 'Noble Novitzki', email: 'n.novitzki@casa-blanca.com' }],
    notify: async (n) => { notices.push(n); },
    siteUrl: 'https://studio.test',
    ...over,
  };
  return { d, notices, calls };
}

const post = (d: BlastDeps, body: unknown) => handleBlasts(new Request('https://studio.test/api/blasts', { method: 'POST', body: JSON.stringify(body) }), d);
const get = (d: BlastDeps, q: string) => handleBlasts(new Request('https://studio.test/api/blasts' + q), d);

/* ───── the renderer ───── */

test('a block shows only when it has content', () => {
  const shown = Object.fromEntries(blocksShown(listed()).map((b: { name: string; shown: boolean }) => [b.name, b.shown]));
  assert.equal(shown.openHouse, false);
  assert.equal(shown.seButton, true);
  assert.equal(shown.photoPair, true);
  assert.equal(shown.stagedNote, true);
  const off = Object.fromEntries(blocksShown(listed({ kind: 'offmarket' })).map((b: { name: string; shown: boolean }) => [b.name, b.shown]));
  assert.equal(off.seButton, false, 'no StreetEasy button off-market');
  const one = Object.fromEntries(blocksShown(listed({ photos: [listed().photos[0]] })).map((b: { name: string; shown: boolean }) => [b.name, b.shown]));
  assert.equal(one.photoPair, false);
  const oh = Object.fromEntries(blocksShown(listed({ kind: 'openhouse', openHouses: [{ date: '2026-12-20', start: '12:00', end: '14:00' }] })).map((b: { name: string; shown: boolean }) => [b.name, b.shown]));
  assert.equal(oh.openHouse, true);
});

test('the email has the merge tags, the agent, and a struck old price on a price drop', () => {
  const html = renderBlast(listed({ kind: 'pricedrop', listing: { ...listed().listing, oldPrice: '299000' } }));
  for (const tag of ['*|CURRENT_YEAR|*', '*|UNSUB|*', '*|ARCHIVE|*']) assert.ok(html.includes(tag), tag);
  assert.match(html, /line-through[^>]*>\$299,000/);
  assert.ok(html.includes('$275,000'));
  assert.ok(html.includes('mailto:z.spiess@casa-blanca.com'));
  assert.ok(html.includes('530.228.2882'));
  assert.ok(html.includes('Some photos virtually staged'));
});

test('two agents: one contact button to both', () => {
  const html = renderBlast(listed({ agents: [AGENT, { ...AGENT, name: 'Noble Novitzki', email: 'n.novitzki@casa-blanca.com' }] }));
  assert.ok(html.includes('mailto:z.spiess@casa-blanca.com,n.novitzki@casa-blanca.com'));
  assert.ok(html.includes('Noble Novitzki'));
});

test('text is escaped; links must be https', () => {
  const html = renderBlast(listed({ copy: { ...listed().copy, headline: '<script>x</script>' }, listing: { ...listed().listing, url: 'javascript:alert(1)' } }));
  assert.ok(!html.includes('<script>x'));
  assert.ok(!html.includes('javascript:'));
});

test('ISO renders the criteria on the purple block', () => {
  const html = renderBlast({ kind: 'iso', agents: [AGENT], copy: { subject: 'ISO: x', preview: 'y' }, iso: { intro: 'I have a buyer:', criteria: [{ label: 'Budget', value: 'Up to $1.1M' }], closing: 'Please reach out!', signoff: 'Best,\nZachary' } });
  assert.ok(html.includes('#beacf2'));
  assert.ok(html.includes('Budget:'));
  assert.ok(html.includes('Hi *|FNAME|*,'));
  assert.ok(html.includes('Best,<br>Zachary'));
});

test('names and prices follow past blasts', () => {
  assert.equal(priceShort('275000'), '$275K');
  assert.equal(priceShort('$1,250,000'), '$1.25M');
  assert.equal(campaignTitle(listed()), 'LISTED: 65-60 Wetherole St #4L, Rego Park 1BR for $275K');
});

test('the checks catch what the brief lists', () => {
  assert.deepEqual(checkBlast(listed(), NOW), []);
  const fields = (r: unknown) => checkBlast(r, NOW).map((p: { field: string }) => p.field);
  assert.ok(fields(listed({ agents: [{ ...AGENT, photo: '' }] })).includes('agents.0.photo'));
  assert.ok(fields(listed({ copy: { ...listed().copy, body: 'Near [the train].' } })).includes('copy'));
  assert.ok(fields(listed({ copy: { ...listed().copy, subject: 'x'.repeat(95) } })).includes('copy.subject'));
  assert.ok(fields(listed({ kind: 'openhouse' })).includes('openHouses'));
  assert.ok(fields(listed({ kind: 'openhouse', openHouses: [{ date: '2026-12-01', start: '12:00' }] })).includes('openHouses.0'));
  assert.ok(fields(listed({ listing: { ...listed().listing, url: 'https://zillow.com/x' } })).includes('listing.url'));
  assert.ok(fields(listed({ photos: [] })).includes('photos'));
  assert.ok(!fields(listed({ kind: 'offmarket', listing: { ...listed().listing, url: '' } })).includes('listing.url'));
});

test('the default send time is the next weekday at 9:45 New York', () => {
  assert.equal(new Date(defaultSendTime(NOW)).toISOString(), '2026-12-18T14:45:00.000Z');
  const fri = Date.parse('2026-12-18T21:00:00Z');
  assert.equal(new Date(defaultSendTime(fri)).toISOString(), '2026-12-21T14:45:00.000Z');
  assert.equal(new Date(nyToUtc('2026-07-01', '09:00')).toISOString(), '2026-07-01T13:00:00.000Z');
});

/* ───── Mailchimp pieces ───── */

test('the key works with or without the prefix variable', () => {
  assert.deepEqual(mailchimpConfig({ MAILCHIMP_API_KEY: 'abc-us12' }), { apiKey: 'abc-us12', server: 'us12' });
  assert.deepEqual(mailchimpConfig({ MAILCHIMP_API_KEY: 'abc-us12', MAILCHIMP_SERVER_PREFIX: 'US12 ' }), { apiKey: 'abc-us12', server: 'us12' });
  assert.equal(mailchimpConfig({}), null);
});

test('recipients without a segment are refused', () => {
  assert.throws(() => assertSegmented({ list_id: 'b38d4e378f' } as never));
  assert.throws(() => assertSegmented({ list_id: 'b38d4e378f', segment_opts: { saved_segment_id: 0 } }));
});

test('StreetEasy photos become the large JPG without a query', () => {
  assert.equal(emailPhotoUrl('https://photos.zillowstatic.com/fp/0ab12-se_large_800_400.webp?x=1'), 'https://photos.zillowstatic.com/fp/0ab12-se_extra_large_1500_800.jpg');
  assert.equal(emailPhotoUrl('https://cdn.streeteasy.com/logo.svg'), null);
});

test('premium agents join for Lux and at the threshold, once their segment is set', () => {
  const s = { ...DEFAULT_SETTINGS, segments: { ...DEFAULT_SETTINGS.segments, premium: { id: 55, label: 'Premium' } } };
  assert.deepEqual(audienceFor({ kind: 'listed', listing: { price: '275000' } }, s), { segments: ['agents'], premium: false });
  assert.deepEqual(audienceFor({ kind: 'lux', listing: { price: '275000' } }, s), { segments: ['agents', 'premium'], premium: true });
  assert.deepEqual(audienceFor({ kind: 'listed', listing: { price: '2500000' } }, s), { segments: ['agents', 'premium'], premium: true });
  assert.deepEqual(audienceFor({ kind: 'lux', listing: {} }, DEFAULT_SETTINGS), { segments: ['agents'], premium: false }, 'no premium segment set yet');
  assert.deepEqual(audienceFor({ kind: 'iso', listing: { price: '9000000' } }, s), { segments: ['agents'], premium: false });
});

/* ───── the flow ───── */

test('save, draft (with a test), schedule, edit while scheduled, cancel', async () => {
  const { d, notices, calls } = deps();
  let r = await post(d, { action: 'save', blast: listed() });
  assert.equal(r.status, 200);
  let j = await r.json();
  const id = j.blast.id;
  assert.equal(j.blast.status, 'draft');
  assert.equal(calls.length, 0, 'saving a draft touches nothing in Mailchimp');

  r = await post(d, { action: 'draft', blast: { ...j.blast } });
  j = await r.json();
  assert.equal(r.status, 200, JSON.stringify(j));
  assert.equal(j.blast.status, 'tested');
  assert.equal(j.count, 412);
  const create = calls.find((c) => c.op === 'create')!;
  assert.deepEqual((create.args[0] as { segment_opts: unknown }).segment_opts, { saved_segment_id: 12459822 });
  assert.equal((create.args[1] as { from_name: string }).from_name, 'Zachary Spiess - Casa Blanca');
  assert.equal((create.args[1] as { reply_to: string }).reply_to, 'z.spiess@casa-blanca.com');
  assert.ok(calls.some((c) => c.op === 'content'));
  assert.deepEqual(calls.find((c) => c.op === 'test')!.args[1], ['z.spiess@casa-blanca.com']);

  r = await post(d, { action: 'schedule', id, sendAt: '2026-12-18T14:40:00Z' });
  assert.equal(r.status, 400, 'needs a confirm');
  r = await post(d, { action: 'schedule', id, sendAt: '2026-12-18T14:40:00Z', confirm: true });
  j = await r.json();
  assert.equal(r.status, 200, JSON.stringify(j));
  assert.equal(j.blast.status, 'scheduled');
  assert.equal(j.blast.sendAt, '2026-12-18T14:45:00.000Z', 'on the quarter hour');
  assert.equal(notices.length, 1, 'Kimani gets an FYI');

  // Editing after scheduling: unschedule, push to the same campaign, test, schedule again.
  calls.length = 0;
  r = await post(d, { action: 'save', blast: { ...j.blast, copy: { ...j.blast.copy, headline: 'Bright One Bedroom' } } });
  j = await r.json();
  assert.equal(r.status, 200, JSON.stringify(j));
  assert.deepEqual(calls.map((c) => c.op), ['unschedule', 'update', 'content', 'test', 'schedule']);
  assert.equal(j.blast.status, 'scheduled');
  assert.equal(j.blast.mailchimp.campaignId, 'abc123def0', 'the same campaign');

  r = await post(d, { action: 'cancel', id });
  j = await r.json();
  assert.equal(j.blast.status, 'cancelled');
});

test('the checks block a draft, and the page gets the list', async () => {
  const { d, calls } = deps();
  const r = await post(d, { action: 'draft', blast: listed({ photos: [] }) });
  assert.equal(r.status, 422);
  const j = await r.json();
  assert.ok(j.problems.some((p: { field: string }) => p.field === 'photos'));
  assert.equal(calls.length, 0);
});

test('a scheduled blast needs a test of the latest version (non-admins)', async () => {
  const { d } = deps();
  let j = await (await post(d, { action: 'draft', blast: listed() })).json();
  const id = j.blast.id;
  // Content changes without pushing aren't possible once in Mailchimp (save pushes), so fake an old test:
  const raw = JSON.parse((d.store as ReturnType<typeof memory>).map.get(`b/${id}`)!);
  raw.mailchimp.testedAt = '2026-12-01T00:00:00.000Z';
  await d.store.set(`b/${id}`, JSON.stringify(raw));
  const r = await post(d, { action: 'schedule', id, sendAt: '2026-12-18T14:45:00Z', confirm: true });
  j = await r.json();
  assert.equal(r.status, 409);
  assert.equal(j.error, 'needs_test');
});

test('an unverified sender falls back to Casa and tells Kimani', async () => {
  const calls: Call[] = [];
  const { d, notices } = deps({ mailchimp: fakeMailchimp(calls, { verified: ['other.com'] }) });
  const r = await post(d, { action: 'draft', blast: listed() });
  const j = await r.json();
  assert.equal(r.status, 200, JSON.stringify(j));
  assert.equal((calls.find((c) => c.op === 'create')!.args[1] as { reply_to: string }).reply_to, 'creative@casa-blanca.com');
  assert.equal(j.blast.mailchimp.sender, 'fallback');
  assert.ok(notices.some((n) => /needs verifying/.test(n.subject)));
});

test("an agent can't set the audience; an admin's override becomes a static segment", async () => {
  const { d } = deps();
  const override = { segmentId: null, exclude: ['b@x.com'], add: ['new@x.com'] };
  let j = await (await post(d, { action: 'save', blast: { ...listed(), audience: { override } } })).json();
  assert.equal(j.blast.audience.override, null, 'ignored for an agent');

  const admin = deps({}, { email: 'creative@casa-blanca.com', name: 'Kimani', role: 'admin', guest: false });
  const r = await post(admin.d, { action: 'draft', blast: { ...listed(), audience: { override } } });
  j = await r.json();
  assert.equal(r.status, 200, JSON.stringify(j));
  const st = admin.calls.find((c) => c.op === 'static')!;
  assert.deepEqual([...(st.args[1] as string[])].sort(), ['a@x.com', 'c@x.com', 'new@x.com']);
  assert.equal(j.blast.audience.staticSegmentId, 999);
  assert.ok(j.blast.history.some((h: { what: string }) => /override/i.test(h.what)));
});

test('premium is added as a static segment of both', async () => {
  const admin = deps({}, { email: 'creative@casa-blanca.com', name: 'Kimani', role: 'admin', guest: false });
  await post(admin.d, { action: 'settings', settings: { segments: { premium: { id: 55, label: 'Premium agents' } } } });
  const r = await post(admin.d, { action: 'draft', blast: listed({ kind: 'lux' }) });
  const j = await r.json();
  assert.equal(r.status, 200, JSON.stringify(j));
  assert.equal(j.blast.audience.premium, true);
  assert.deepEqual([...(admin.calls.find((c) => c.op === 'static')!.args[1] as string[])].sort(), ['a@x.com', 'b@x.com', 'c@x.com', 'p@x.com']);
});

test('agents only see their own blasts', async () => {
  const { d } = deps();
  const j = await (await post(d, { action: 'save', blast: listed() })).json();
  const other = { ...d, user: async () => ({ email: 'someone@casa-blanca.com', name: 'S', role: 'agent', guest: false }) };
  assert.equal((await get(other, `?id=${j.blast.id}`)).status, 404);
  assert.equal((await (await get(other, '')).json()).blasts.length, 0);
  assert.equal((await (await get(d, '')).json()).blasts.length, 1);
});

test('a custom request is saved and emails Kimani', async () => {
  const { d, notices } = deps();
  const r = await post(d, { action: 'custom', blast: { kind: 'custom', agents: [AGENT], custom: { description: 'A two-listing blast' } } });
  const j = await r.json();
  assert.equal(j.blast.status, 'requested');
  assert.equal(notices.length, 1);
});

test('without Mailchimp the page still saves, and a draft says why it cannot go', async () => {
  const { d } = deps({ mailchimp: null });
  assert.equal((await post(d, { action: 'save', blast: listed() })).status, 200);
  const r = await post(d, { action: 'draft', blast: listed() });
  assert.equal(r.status, 503);
});
