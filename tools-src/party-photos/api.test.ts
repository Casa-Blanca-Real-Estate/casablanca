// Party photos' backend (api.ts): who may do what, the upload in parts, the tags, and the signed links.
import assert from 'node:assert/strict';
import { test, beforeEach } from 'node:test';
import {
  forgetPhotos, forgetRoster, forgetSecret, handlePhotos, peopleIn, personOf, PART_SIZE,
  type PhotoBlobs, type PhotoDeps, type PhotoUser,
} from './api.ts';

function memStore(): PhotoBlobs & { m: Map<string, string | ArrayBuffer> } {
  const m = new Map<string, string | ArrayBuffer>();
  let v = 0;
  const etags = new Map<string, string>();
  return {
    m,
    get: (async (k: string, o: { type: string }) => {
      const x = m.get(k);
      if (x === undefined) return null;
      if (o.type === 'arrayBuffer') return typeof x === 'string' ? new TextEncoder().encode(x).buffer : x;
      return typeof x === 'string' ? x : new TextDecoder().decode(x);
    }) as PhotoBlobs['get'],
    set: async (k, val) => { m.set(k, val); etags.set(k, String(++v)); },
    delete: async (k) => { m.delete(k); etags.delete(k); },
    list: async ({ prefix }) => ({ blobs: [...m.keys()].filter((k) => k.startsWith(prefix)).sort().map((key) => ({ key, etag: etags.get(key)! })) }),
  };
}

const KIMANI: PhotoUser = { email: 'casacalliste@gmail.com', role: 'admin', guest: false };
const AGENT: PhotoUser = { email: 'a.ruiz@casa-blanca.com', role: 'agent', guest: false };

const ROSTER: Record<string, unknown> = {
  'ana-r': { status: 'draft', draft: { identity: { name: 'Ana Ruiz' }, contact: { email: 'A.Ruiz@casa-blanca.com' } },
    pic: { outputs: [{ key: 'k1', kind: 'output', filename: 'a.jpg', type: 'image/jpeg', bytes: 10, parts: 1, uploadedAt: '', capturedAt: '', width: 1, height: 1, variant: 'SQ2_Clean' }] } },
  'bo-k': { status: 'live', live: { identity: { name: 'Bo Kim' } } },
  'old-x': { status: 'archived', live: { identity: { name: 'Old X' } } },
};

let clock = Date.parse('2026-12-17T20:00:00Z');
function deps(user: PhotoUser | null, store = memStore()): PhotoDeps & { store: ReturnType<typeof memStore> } {
  return {
    user: async () => { if (!user) throw Object.assign(new Error('Sign in'), { status: 401, code: 'signed_out' }); return user; },
    store,
    roster: {
      slugs: async () => Object.keys(ROSTER),
      record: async (s) => ROSTER[s] ?? null,
      files: { get: async () => new Uint8Array([1, 2, 3]).buffer } as never,
    },
    now: () => clock,
  };
}
const U = 'https://studio.test/api/party-photos';
const call = async (d: PhotoDeps, init: RequestInit = {}, q = '') => {
  const r = await handlePhotos(new Request(U + q, init), d);
  return { status: r.status, body: r.headers.get('content-type')?.includes('json') ? await r.json() as Record<string, any> : null, r };
};
/** One character changed well inside the link (the last base64 character can carry only padding bits). */
const tamper = (u: string) => { const i = u.length - 6; return u.slice(0, i) + (u[i] === 'A' ? 'B' : 'A') + u.slice(i + 1); };
const post = (d: PhotoDeps, body: unknown) => call(d, { method: 'POST', body: JSON.stringify(body) });

beforeEach(() => { forgetPhotos(); forgetRoster(); forgetSecret(); });

/** An album with one finished photo of `bytes` bytes, Ana's face sure and one stranger's. */
async function seed(bytes = PART_SIZE + 10) {
  const d = deps(KIMANI);
  const a = (await post(d, { action: 'album', title: 'Holiday party 2026', date: '2026-12-16' })).body!.album;
  const s = await post(d, { action: 'start', album: a.id, name: 'IMG_1.jpg', type: 'image/jpeg', bytes, width: 6000, height: 4000 });
  assert.equal(s.status, 200);
  const ph = s.body!.photo;
  assert.equal(ph.parts, 2);
  const put = (kind: string, n: number, size: number) => call(d, { method: 'PUT', body: new Uint8Array(size) }, `?album=${a.id}&photo=${ph.id}&kind=${kind}&part=${n}`);
  assert.equal((await put('orig', 0, PART_SIZE)).status, 200);
  // Not done yet: a part is missing.
  const early = await post(d, { action: 'finish', album: a.id, photo: ph.id, faces: [] });
  assert.equal(early.status, 409);
  assert.equal((await put('orig', 1, 10)).status, 200);
  await put('web', 0, 500); await put('thumb', 0, 50);
  const fin = await post(d, { action: 'finish', album: a.id, photo: ph.id, faces: [
    { box: [0.1, 0.1, 0.1, 0.15], d: 'AAAA', slug: 'ana-r', status: 'auto', dist: 0.38 },
    { box: [0.5, 0.1, 0.1, 0.15], d: 'AAAA', slug: null, status: 'unknown', dist: null },
  ] });
  assert.equal(fin.status, 200);
  return { d, album: a, photo: ph };
}

test('the roster: names, emails lower-cased, the clean headshot first, archived left out', () => {
  const p = personOf('ana-r', ROSTER['ana-r'])!;
  assert.equal(p.email, 'a.ruiz@casa-blanca.com');
  assert.equal(p.refs[0]!.key, 'k1');
  assert.equal(personOf('old-x', ROSTER['old-x']), null);
});

test('signed out can only look at open albums; an agent sees no closed album and can’t upload', async () => {
  const { d, album } = await seed();
  const out = deps(null, d.store);
  const none = await call(out);
  assert.equal(none.status, 200);
  assert.equal(none.body!.albums.length, 0);
  assert.equal(none.body!.you, null);
  assert.equal(none.body!.people.length, 0);
  assert.equal((await call(out, {}, `?album=${album.id}`)).status, 404);
  assert.equal((await post(out, { action: 'album', title: 'x' })).status, 401);
  await post(d, { action: 'album-edit', album: album.id, open: true });
  const open = await call(out);
  assert.equal(open.body!.albums.length, 1);
  assert.deepEqual(open.body!.people.map((p: { slug: string }) => p.slug), ['ana-r']);
  const got = await call(out, {}, `?album=${album.id}`);
  assert.equal(got.status, 200);
  assert.equal(got.body!.photos[0].faces, undefined);
  assert.equal((await call(out, {}, '?refs=1')).status, 403);
  assert.equal((await call(out, { method: 'PUT', body: new Uint8Array(1) }, `?album=${album.id}&photo=x&kind=orig&part=0`)).status, 401);
  await post(d, { action: 'album-edit', album: album.id, open: false });
  const agent = deps(AGENT, d.store);
  const list = await call(agent);
  assert.equal(list.body!.albums.length, 0);
  assert.equal(list.body!.you.slug, 'ana-r');
  assert.equal((await call(agent, {}, `?album=${album.id}`)).status, 404);
  assert.equal((await post(agent, { action: 'album', title: 'x' })).status, 403);
  assert.equal((await call(agent, {}, '?refs=1')).status, 403);
});

test('opened, an agent sees who’s in each photo but not the faces, and the links open the bytes', async () => {
  const { d, album } = await seed();
  await post(d, { action: 'album-edit', album: album.id, open: true });
  const agent = deps(AGENT, d.store);
  const got = await call(agent, {}, `?album=${album.id}`);
  assert.equal(got.status, 200);
  const ph = got.body!.photos[0];
  assert.deepEqual(ph.people, ['ana-r']);
  assert.equal(ph.faces, undefined);
  assert.equal(ph.orig.length, 2);
  const img = await handlePhotos(new Request('https://studio.test' + ph.orig[1]), deps(null, d.store));
  assert.equal(img.status, 200);
  assert.equal((await img.arrayBuffer()).byteLength, 10);
  // A tampered link, and a stale one, are refused.
  const bad = await handlePhotos(new Request('https://studio.test' + tamper(ph.thumb)), deps(null, d.store));
  assert.equal(bad.status, 403);
  clock += 2 * 24 * 3600 * 1000;
  assert.equal((await handlePhotos(new Request('https://studio.test' + ph.thumb), deps(null, d.store))).status, 403);
  clock -= 2 * 24 * 3600 * 1000;
  assert.equal((await call(agent, {}, `?album=${album.id}&descriptors=1`)).status, 403);
});

test('Kimani names a stranger, adds someone by hand, and the search names include them', async () => {
  const { d, album, photo } = await seed();
  assert.equal((await post(d, { action: 'tag', album: album.id, photo: photo.id, face: 1, person: 'Erez  (guest)' })).status, 200);
  await post(d, { action: 'add', album: album.id, photo: photo.id, slug: 'bo-k' });
  const team = await call(d, {}, `?album=${album.id}`);
  const ph = team.body!.photos[0];
  assert.deepEqual(ph.people.sort(), ['ana-r', 'bo-k', 'x:Erez (guest)']);
  assert.equal(ph.faces[1].status, 'confirmed');
  const top = await call(d);
  assert.deepEqual(top.body!.extras, ['Erez (guest)']);
  await post(d, { action: 'remove', album: album.id, photo: photo.id, tag: 'bo-k' });
  assert.deepEqual((await call(d, {}, `?album=${album.id}`)).body!.photos[0].people.sort(), ['ana-r', 'x:Erez (guest)']);
});

test('a rematch redoes the matcher’s faces and never Kimani’s', async () => {
  const { d, album, photo } = await seed();
  await post(d, { action: 'tag', album: album.id, photo: photo.id, face: 0, slug: 'ana-r' });
  const r = await post(d, { action: 'rematch', album: album.id, changes: [
    { photo: photo.id, face: 0, slug: 'bo-k', status: 'auto', dist: 0.3 },
    { photo: photo.id, face: 1, slug: 'bo-k', status: 'unsure', dist: 0.5 },
  ] });
  assert.equal(r.body!.changed, 1);
  const f = (await call(d, {}, `?album=${album.id}`)).body!.photos[0].faces;
  assert.equal(f[0].slug, 'ana-r');
  assert.equal(f[1].slug, 'bo-k');
  assert.equal(f[1].status, 'unsure');
  // A best guess is in the search too; Kimani corrects the wrong ones.
  assert.deepEqual(peopleIn({ faces: f, tags: [] } as never), ['ana-r', 'bo-k']);
});

test('the descriptors and the headshot links are the team’s; a delete takes every part', async () => {
  const { d, album, photo } = await seed();
  const desc = await call(d, {}, `?album=${album.id}&descriptors=1`);
  assert.deepEqual(desc.body!.faces[photo.id], ['AAAA', 'AAAA']);
  const refs = await call(d, {}, '?refs=1');
  const ana = refs.body!.refs.find((r: { slug: string }) => r.slug === 'ana-r');
  assert.equal(ana.images[0].urls.length, 1);
  const img = await handlePhotos(new Request('https://studio.test' + ana.images[0].urls[0]), deps(null, d.store));
  assert.equal((await img.arrayBuffer()).byteLength, 3);
  await post(d, { action: 'refs', slug: 'ana-r', source: 'k1', desc: ['AAAA'] });
  assert.deepEqual((await call(d, {}, '?refs=1')).body!.refs.find((r: { slug: string }) => r.slug === 'ana-r').saved.desc, ['AAAA']);
  await post(d, { action: 'delete', album: album.id, photo: photo.id });
  assert.equal([...d.store.m.keys()].filter((k) => k.includes(photo.id)).length, 0);
});

test('a part of the wrong size, and a too-large photo, are refused', async () => {
  const d = deps(KIMANI);
  const a = (await post(d, { action: 'album', title: 'x' })).body!.album;
  assert.equal((await post(d, { action: 'start', album: a.id, name: 'big.jpg', type: 'image/jpeg', bytes: 500 * 1024 * 1024 })).status, 413);
  const ph = (await post(d, { action: 'start', album: a.id, name: 'a.jpg', type: 'image/jpeg', bytes: 100 })).body!.photo;
  const r = await call(d, { method: 'PUT', body: new Uint8Array(99) }, `?album=${a.id}&photo=${ph.id}&kind=orig&part=0`);
  assert.equal(r.status, 400);
});

test('a photo goes up with no faces looked for, and the faces come after as their own step', async () => {
  const d = deps(KIMANI);
  const a = (await post(d, { action: 'album', title: 'Party' })).body!.album;
  const ph = (await post(d, { action: 'start', album: a.id, name: 'IMG_2.jpg', type: 'image/jpeg', bytes: 10, width: 10, height: 10 })).body!.photo;
  const put = (kind: string) => call(d, { method: 'PUT', body: new Uint8Array(10) }, `?album=${a.id}&photo=${ph.id}&kind=${kind}&part=0`);
  // Faces on an unfinished photo are refused.
  assert.equal((await post(d, { action: 'faces', album: a.id, photo: ph.id, faces: [] })).status, 409);
  await put('orig'); await put('web'); await put('thumb');
  assert.equal((await post(d, { action: 'finish', album: a.id, photo: ph.id })).status, 200);
  let got = (await call(d, {}, `?album=${a.id}`)).body!.photos[0];
  assert.equal(got.done, true);
  assert.equal(got.matched, false);
  const f = await post(d, { action: 'faces', album: a.id, photo: ph.id, faces: [{ box: [0.1, 0.1, 0.2, 0.2], d: 'AAAA', slug: 'ana-r', status: 'auto', dist: 0.4 }] });
  assert.equal(f.status, 200);
  got = (await call(d, {}, `?album=${a.id}`)).body!.photos[0];
  assert.equal(got.matched, true);
  assert.deepEqual(got.people, ['ana-r']);
  // Once a face is reviewed, this step won't overwrite it.
  await post(d, { action: 'tag', album: a.id, photo: ph.id, face: 0, slug: 'bo-k', status: 'confirmed' });
  assert.equal((await post(d, { action: 'faces', album: a.id, photo: ph.id, faces: [] })).status, 409);
  assert.equal((await post(deps(AGENT, d.store), { action: 'faces', album: a.id, photo: ph.id, faces: [] })).status, 403);
});
