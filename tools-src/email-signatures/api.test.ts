// The Email signature tool's backend (api.ts): the roster as a signature needs it, the team
// sees everyone and anyone else only their own record, and the photo is kept once per headshot.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import type { FileBlobs } from '../agent-pics/files.ts';
import type { EmailPhotoStore } from '../comp-report/server/email-photos.ts';
import type { SignUser } from '../property-signs/api.ts';
import { DEFAULT_TITLE, forgetRoster, handleSignatures, sigAgent, type Roster, type SigDeps } from './api.ts';

const GRAY = 'g'.repeat(24);
const CLEAN = 'c'.repeat(24);
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 1, 2, 3, 4, 5, 6, 7]);
const out = (variant: string, key: string, type = 'image/jpeg', bytes = 10, parts = 2) => ({
  key, kind: 'output', filename: `x_${variant}.jpg`, type, bytes, parts, uploadedAt: '2026-10-01T00:00:00.000Z',
  capturedAt: '', width: 1080, height: 1080, variant,
});
const sam = {
  slug: 'sam-v', status: 'published',
  draft: { identity: { name: 'Sam Valk', title: 'Head of Agent Success' }, contact: { email: 'Sam@Casa-Blanca.com', phone: '(212) 555-0101' } },
  live: { identity: { name: 'Sam Valk (old)' }, contact: { email: 'sam@casa-blanca.com' } },
  pic: { outputs: [out('SQ2_Clean', CLEAN), out('SQ1_GrayLogo', GRAY)] },
};
const ana = { slug: 'ana-r', draft: { identity: { name: 'Ana Ruiz' }, contact: { email: 'a.ruiz@casa-blanca.com', phone: '' } } };
const gone = { slug: 'old-x', status: 'archived', draft: { identity: { name: 'Old X' } } };

function roster(records: Record<string, unknown>): Roster {
  const blobs = new Map<string, ArrayBuffer>([
    [`f/sam-v/${GRAY}/0000`, JPEG.slice(0, 6).buffer],
    [`f/sam-v/${GRAY}/0001`, JPEG.slice(6).buffer],
  ]);
  const files = { get: async (k: string) => blobs.get(k) ?? null } as unknown as FileBlobs;
  return { slugs: async () => Object.keys(records), record: async (s) => records[s] ?? null, files };
}
function photoStore(): EmailPhotoStore & { photos: Map<string, ArrayBuffer> } {
  const photos = new Map<string, ArrayBuffer>(), index = new Map<string, string>();
  return {
    photos,
    getPhoto: async (k) => (photos.has(k) ? { data: photos.get(k)!, contentType: 'image/jpeg' } : null),
    setPhoto: async (k, d) => { photos.set(k, d); },
    getIndex: async (n) => index.get(n) ?? null,
    setIndex: async (n, k) => { index.set(n, k); },
  };
}
function savedStore() {
  const m = new Map<string, string>();
  return { get: async (k: string) => m.get(k) ?? null, set: async (k: string, v: string) => { m.set(k, v); } };
}
const KIMANI: SignUser = { email: 'casacalliste@gmail.com', role: 'admin', guest: false };
const SAM: SignUser = { email: 'sam@casa-blanca.com', role: 'agent', guest: false };
const ANA: SignUser = { email: 'a.ruiz@casa-blanca.com', role: 'agent', guest: false };

let deps: SigDeps & { photos: ReturnType<typeof photoStore> };
const as = (u: SignUser | null) => ({
  ...deps, user: async () => { if (!u) throw Object.assign(new Error('Sign in to continue.'), { status: 401, code: 'signed_out' }); return u; },
});
const call = (u: SignUser | null, qs = '', init?: RequestInit) =>
  handleSignatures(new Request(`https://studio.test/api/email-signatures${qs}`, init), as(u));

beforeEach(() => {
  forgetRoster();
  deps = { user: async () => KIMANI, roster: roster({ 'sam-v': sam, 'ana-r': ana, 'old-x': gone }), photos: photoStore(), saved: savedStore(), now: () => Date.parse('2026-12-01T12:00:00Z') };
});

test('a record as a signature needs it: draft first, Casa phone format, the gray square first', () => {
  const a = sigAgent('sam-v', sam)!;
  assert.equal(a.name, 'Sam Valk');
  assert.equal(a.title, 'Head of Agent Success');
  assert.equal(a.email, 'sam@casa-blanca.com');
  assert.equal(a.phone, '212.555.0101');
  assert.equal(a.headshot?.key, GRAY);
  assert.equal(sigAgent('ana-r', ana)!.title, DEFAULT_TITLE);
  assert.equal(sigAgent('ana-r', ana)!.headshot, null);
  assert.equal(sigAgent('old-x', gone), null);
});

test('signed out is refused', async () => {
  const r = await call(null);
  assert.equal(r.status, 401);
});

test('the team gets the whole roster, archived agents left out', async () => {
  const body = await (await call(KIMANI)).json();
  assert.equal(body.team, true);
  assert.deepEqual(body.agents.map((a: { slug: string }) => a.slug), ['ana-r', 'sam-v']);
  assert.equal(body.agents[1].photo, true);
});

test('anyone else gets only their own record, and can’t ask for another’s', async () => {
  const body = await (await call(SAM)).json();
  assert.equal(body.team, false);
  assert.deepEqual(body.agents.map((a: { slug: string }) => a.slug), ['sam-v']);
  assert.equal((await call(SAM, '?slug=ana-r')).status, 404);
  assert.equal((await call(ANA, '?slug=sam-v&source=1')).status, 404);
});

test('the photo: none kept yet, the source served, the cut-down copy kept once and reused', async () => {
  const first = await (await call(KIMANI, '?slug=sam-v')).json();
  assert.deepEqual(first, { photo: null, source: true, saved: null });
  const src = await call(KIMANI, '?slug=sam-v&source=1');
  assert.equal(src.headers.get('content-type'), 'image/jpeg');
  assert.deepEqual(new Uint8Array(await src.arrayBuffer()), JPEG);

  const small = new Uint8Array([0xff, 0xd8, 0xff, 9, 9]);
  const kept = await (await call(KIMANI, '?slug=sam-v', { method: 'POST', body: small })).json();
  assert.match(kept.photo, /^https:\/\/studio\.test\/api\/comp-report\/email-photo\?k=[A-Za-z0-9_-]{43}$/);
  assert.equal(deps.photos.photos.size, 1);

  const again = await (await call(SAM, '?slug=sam-v')).json();
  assert.equal(again.photo, kept.photo);
  const second = await (await call(KIMANI, '?slug=sam-v', { method: 'POST', body: small })).json();
  assert.equal(second.photo, kept.photo);
  assert.equal(deps.photos.photos.size, 1);
});

test('only a small JPEG is kept, and only for an agent with a headshot', async () => {
  assert.equal((await call(KIMANI, '?slug=sam-v', { method: 'POST', body: new Uint8Array([1, 2, 3, 4]) })).status, 400);
  assert.equal((await call(KIMANI, '?slug=sam-v', { method: 'POST', body: new Uint8Array(500 * 1024).fill(0xff) })).status, 413);
  assert.equal((await call(KIMANI, '?slug=ana-r', { method: 'POST', body: JPEG })).status, 404);
  assert.equal((await call(KIMANI, '?slug=ana-r')).status, 200);
  assert.deepEqual(await (await call(KIMANI, '?slug=ana-r')).json(), { photo: null, source: false, saved: null });
});

test('a signature saved on an agent: cleaned, read back, listed, and only this site’s photo links kept', async () => {
  const photo = `https://studio.test/api/comp-report/email-photo?k=${'a'.repeat(43)}`;
  const post = (u: SignUser, slug: string, body: unknown) =>
    call(u, `?slug=${slug}&save=1`, { method: 'POST', body: JSON.stringify(body) });
  const r = await post(KIMANI, 'sam-v', { name: ' Sam Valk ', title: 'Agent<script>', email: 'S.Valk@Casa-Blanca.com', phone: '2125550101', photo, html: '<div>x</div>' });
  assert.equal(r.status, 200);
  const { saved } = await r.json();
  assert.equal(saved.name, 'Sam Valk');
  assert.equal(saved.title, 'Agentscript');
  assert.equal(saved.email, 's.valk@casa-blanca.com');
  assert.equal(saved.phone, '212.555.0101');
  assert.equal(saved.photo, photo);
  assert.equal(saved.by, 'casacalliste@gmail.com');
  const back = await (await call(SAM, '?slug=sam-v')).json();
  assert.equal(back.saved.name, 'Sam Valk');
  const list = await (await call(KIMANI)).json();
  assert.equal(list.agents.find((a: { slug: string }) => a.slug === 'sam-v').saved.by, 'casacalliste@gmail.com');
  assert.equal(list.agents.find((a: { slug: string }) => a.slug === 'ana-r').saved, null);
  const elsewhere = await (await post(KIMANI, 'ana-r', { name: 'Ana', photo: 'https://evil.test/x.jpg' })).json();
  assert.equal(elsewhere.saved.photo, null);
  assert.equal((await post(KIMANI, 'ana-r', { name: '' })).status, 400);
  assert.equal((await post(ANA, 'sam-v', { name: 'Sam' })).status, 404);
  assert.equal((await post(ANA, 'ana-r', { name: 'Ana Ruiz' })).status, 200);
});

test('a team save writes the changed details back to the agent’s CMS draft; anyone else’s leaves the record alone', async () => {
  const records: Record<string, Record<string, unknown>> = {
    'sam-v': JSON.parse(JSON.stringify(sam)),
    'ana-r': { slug: 'ana-r', live: { identity: { name: 'Ana Ruiz' }, contact: { email: 'a.ruiz@casa-blanca.com', phone: '' } } },
  };
  const r = roster(records);
  let writes = 0;
  r.edit = async (slug, change) => { const rec = records[slug]; if (rec && change(rec)) writes++; };
  deps.roster = r;
  const save = (u: SignUser, slug: string, body: unknown) =>
    call(u, `?slug=${slug}&save=1`, { method: 'POST', body: JSON.stringify(body) });

  // Nothing changed: no write.
  let res = await (await save(KIMANI, 'sam-v', { name: 'Sam Valk', title: 'Head of Agent Success', email: 'sam@casa-blanca.com', phone: '212.555.0101' })).json();
  assert.deepEqual(res.record, []);
  assert.equal(writes, 0);

  // Title and phone changed: those two, into the draft; the live side untouched.
  res = await (await save(KIMANI, 'sam-v', { name: 'Sam Valk', title: 'Director', email: 'sam@casa-blanca.com', phone: '212 555 0199' })).json();
  assert.deepEqual(res.record, ['title', 'phone']);
  const d = records['sam-v']!.draft as { identity: Record<string, string>; contact: Record<string, string> };
  assert.equal(d.identity.title, 'Director');
  assert.equal(d.contact.phone, '212.555.0199');
  assert.equal((records['sam-v']!.live as { identity: Record<string, string> }).identity.name, 'Sam Valk (old)');
  assert.equal(records['sam-v']!.updatedBy, 'casacalliste@gmail.com');
  // And the tool reads it straight back.
  const list = await (await call(KIMANI, '')).json();
  assert.equal(list.agents.find((a: { slug: string }) => a.slug === 'sam-v').title, 'Director');

  // No draft yet: a copy of the live side, then the change.
  res = await (await save(KIMANI, 'ana-r', { name: 'Ana Ruiz', title: 'Licensed Real Estate Agent', email: 'a.ruiz@casa-blanca.com', phone: '646 555 0100' })).json();
  assert.deepEqual(res.record, ['phone']);
  const ad = records['ana-r']!.draft as { identity: Record<string, string>; contact: Record<string, string> };
  assert.equal(ad.identity.name, 'Ana Ruiz');
  assert.equal(ad.contact.phone, '646.555.0100');

  // An agent saving their own signature: kept, the record left alone.
  const before = writes;
  res = await (await save(ANA, 'ana-r', { name: 'Ana Ruiz', title: 'Boss', email: 'a.ruiz@casa-blanca.com', phone: '' })).json();
  assert.deepEqual(res.record, []);
  assert.equal(writes, before);
});
