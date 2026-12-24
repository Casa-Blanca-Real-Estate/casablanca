// /api/party-photos — Party photos: event photos, who's in each, and the downloads
// (Kimani, 2026-12-17: the holiday party photos, out to everyone Mon 12-21).
//
// Kimani uploads the event's photos. His browser finds each face and matches it against the
// agents' headshots in the CMS (face-api, in the page: no AI service, no per-photo cost), keeps the
// sure matches, and puts the unsure ones on a review list for him. An agent types a name and gets
// the photos that person is in, each downloadable at full size.
//
//   GET                                     {team, you, albums, people}: the albums this visit may see
//                                           (the team sees all; anyone else only the ones opened to agents)
//                                           and the names to search (the roster, plus anyone Kimani named by hand)
//   GET  ?album=<id>                        {album, photos}: each photo with signed links (thumb, web, the
//                                           original's parts) and who's in it. The team also gets every face.
//   GET  ?album=<id>&descriptors=1          team: {faces: {photoId: [b64 Float32×128 | null per face]}}
//   GET  ?refs=1                            team: {refs: [{slug, name, images: [{source, url}], saved}]}
//   GET  ?img=<signed token>                the bytes of one image or one part of an original; no sign-in,
//                                           the link itself is the key (an <img> can't send a token), a day long
//   POST {action:'album', title, date?}     team: a new album, closed to agents until opened
//   POST {action:'album-edit', album, title?, date?, open?}       team
//   POST {action:'start', album, name, type, bytes, width, height, takenAt?}   team → {photo}: its id and parts
//   PUT  ?album=&photo=&kind=orig|web|thumb&part=<n>   team: one part's bytes (the web and thumb copies are one part)
//   POST {action:'finish', album, photo, faces:[{box, d, slug?, status, dist?}]}   team: the photo goes up
//   POST {action:'faces', album, photo, faces:[…]}   team: the faces found after the photo went up (a
//                                           separate step, so matching can never hold up or lose an upload)
//   POST {action:'tag', album, photo, face?, slug?, person?, status}   team: a face confirmed, renamed or set aside
//   POST {action:'add', album, photo, slug?|person?}    team: someone in the photo with no face found
//   POST {action:'remove', album, photo, tag}           team: a hand-added name off the photo
//   POST {action:'rematch', album, changes:[{photo, face, slug, status, dist}]}   team: matches redone after
//                                           more faces were confirmed; a face Kimani set himself is never touched
//   POST {action:'refs', slug, source, desc:[b64]}      team: an agent's headshot descriptors, worked out once
//   POST {action:'delete', album, photo}                team: the photo and every part of it
//
// SECURITY
//   Reading needs no sign-in (Kimani, 2026-12-23: the album goes out as a link). Signed out sees only
//   open albums and the names of people in them, never the roster. Uploads, tags and faces are the team's.
//   Anyone sees the albums opened to agents, and only who's in each photo, not the
//   face data. An ?img= link is an HMAC over exactly one file part and its expiry; the key is a
//   random secret kept in this store, made on first use.
import { readPic, type StoredFile } from '../agent-pics/record.ts';
import { readPart, type FileBlobs } from '../agent-pics/files.ts';
import { isTeam, text, type SignUser } from '../property-signs/api.ts';

export const PHOTOS_STORE = 'cb-party-photos';

/** The part of a Blobs store this uses (`cb-party-photos`, strong consistency). */
export interface PhotoBlobs {
  get(key: string, opts: { type: 'text' }): Promise<string | null>;
  get(key: string, opts: { type: 'arrayBuffer' }): Promise<ArrayBuffer | null>;
  set(key: string, value: string | ArrayBuffer): Promise<unknown>;
  delete(key: string): Promise<unknown>;
  list(opts: { prefix: string }): Promise<{ blobs: { key: string; etag: string }[] }>;
}

export interface PhotoRoster {
  slugs(): Promise<string[]>;
  record(slug: string): Promise<unknown>;
  files: FileBlobs;
}

export interface PhotoUser extends SignUser { name?: string | null }

export interface PhotoDeps {
  user(req: Request): Promise<PhotoUser>;
  store: PhotoBlobs;
  roster: PhotoRoster;
  now: () => number;
}

export class PhotoError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message?: string) { super(message ?? code); this.status = status; this.code = code; }
}

/* ───────────────────────────── shapes ───────────────────────────── */

export interface Album { id: string; title: string; date: string; open: boolean; createdAt: string; by: string }

export type FaceStatus = 'auto' | 'unsure' | 'unknown' | 'confirmed' | 'ignored';
export interface Face {
  /** x, y, w, h as fractions of the photo. */
  box: [number, number, number, number];
  slug: string | null;
  /** A name typed by hand, for someone who isn't on the roster (a guest, the office). */
  person: string | null;
  status: FaceStatus;
  /** The match's distance (face-api's euclidean, lower is closer), when it came from a match. */
  dist: number | null;
}
/** A name on a photo with no face found for it: `slug` or `x:<name>`. */
export type Tag = string;

export interface Photo {
  id: string;
  album: string;
  name: string;
  type: string;
  bytes: number;
  parts: number;
  width: number;
  height: number;
  takenAt: string;
  uploadedAt: string;
  by: string;
  /** false until every part is in and `finish` says so. */
  done: boolean;
  /** true once the faces were looked for (at `finish`, or later with `faces`). A photo goes up without it. */
  matched?: boolean;
  faces: Face[];
  tags: Tag[];
}

/* ───────────────────────────── limits ───────────────────────────── */

export const PART_SIZE = 4 * 1024 * 1024;
export const MAX_ORIGINAL = 120 * 1024 * 1024;
export const MAX_COPY = 4 * 1024 * 1024; // the web and thumb copies, one part each
export const MAX_FACES = 60;
const MAX_BODY = 512 * 1024;
export const LINK_MS = 24 * 3600 * 1000;
// The matching itself runs in the page (tools/party-photos/index.html: SURE 0.45, UNSURE 0.6, face-api's
// euclidean distance): a face under SURE with a clear gap to the next person counts on its own, under
// UNSURE it goes to Kimani with a guess, above it goes to him with none.

const ID_RE = /^[a-z0-9]{6,32}$/;
const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{0,48}[a-z0-9])?$/;
const B64_RE = /^[A-Za-z0-9+/]+=*$/;
const isObject = (v: unknown): v is Record<string, unknown> => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const newId = () => crypto.randomUUID().replace(/-/g, '').slice(0, 20);

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
});

/* ───────────────────────────── signed links ───────────────────────────── */

const enc = new TextEncoder();
const b64url = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));

let secretCache: CryptoKey | null = null;
/** For tests. */
export function forgetSecret(): void { secretCache = null; }

async function signingKey(store: PhotoBlobs): Promise<CryptoKey> {
  if (secretCache) return secretCache;
  let raw = await store.get('secret', { type: 'text' });
  if (!raw) {
    raw = b64url(crypto.getRandomValues(new Uint8Array(32)));
    await store.set('secret', raw);
    // Two first visits at once: both read back the one that stuck.
    raw = (await store.get('secret', { type: 'text' })) || raw;
  }
  secretCache = await crypto.subtle.importKey('raw', enc.encode(raw), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
  return secretCache;
}

/** What a link opens: one part of a photo's file, or one part of an agent's headshot in the roster. */
type Target = { k: 'p'; a: string; p: string; f: 'orig' | 'web' | 'thumb'; n: number } | { k: 'r'; s: string; f: string; n: number };

async function sign(store: PhotoBlobs, t: Target, exp: number): Promise<string> {
  const body = b64url(enc.encode(JSON.stringify({ ...t, e: Math.floor(exp / 1000) })));
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', await signingKey(store), enc.encode(body)));
  return `${body}.${b64url(sig)}`;
}

async function verify(store: PhotoBlobs, token: string, now: number): Promise<Target | null> {
  const [body, sig] = token.split('.');
  if (!body || !sig || body.length > 400) return null;
  let ok = false;
  try { ok = await crypto.subtle.verify('HMAC', await signingKey(store), fromB64url(sig), enc.encode(body)); } catch { return null; }
  if (!ok) return null;
  try {
    const t = JSON.parse(new TextDecoder().decode(fromB64url(body))) as Target & { e: number };
    return typeof t.e === 'number' && t.e * 1000 > now ? t : null;
  } catch { return null; }
}

/* ───────────────────────────── storage ───────────────────────────── */

const photoKey = (a: string, p: string) => `p/${a}/${p}`;
const descKey = (a: string, p: string) => `d/${a}/${p}`;
const partKey = (a: string, p: string, f: string, n: number) => `f/${a}/${p}/${f}/${n}`;

async function readJson<T>(store: PhotoBlobs, key: string): Promise<T | null> {
  const raw = await store.get(key, { type: 'text' }).catch(() => null);
  if (!raw) return null;
  try { return JSON.parse(raw) as T; } catch { return null; }
}

async function readAlbums(store: PhotoBlobs): Promise<Album[]> {
  const a = await readJson<Album[]>(store, 'albums');
  return Array.isArray(a) ? a : [];
}

/** Every photo of an album: one blob each, read through a cache that keeps the ones whose etag hasn't moved. */
const photoCache = new Map<string, { etag: string; photo: Photo }>();
/** For tests. */
export function forgetPhotos(): void { photoCache.clear(); }

export async function readPhotos(store: PhotoBlobs, album: string): Promise<Photo[]> {
  const { blobs } = await store.list({ prefix: `p/${album}/` });
  const out: Photo[] = [];
  let next = 0;
  const worker = async () => {
    while (next < blobs.length) {
      const b = blobs[next++]!;
      const hit = photoCache.get(b.key);
      if (hit && b.etag && hit.etag === b.etag) { out.push(hit.photo); continue; }
      const p = await readJson<Photo>(store, b.key);
      if (p && p.id) { out.push(p); if (b.etag) photoCache.set(b.key, { etag: b.etag, photo: p }); }
    }
  };
  await Promise.all(Array.from({ length: Math.min(16, blobs.length) }, worker));
  return out.sort((x, y) => (x.takenAt || x.uploadedAt).localeCompare(y.takenAt || y.uploadedAt) || x.name.localeCompare(y.name));
}

async function readPhoto(store: PhotoBlobs, album: string, id: string): Promise<Photo> {
  if (!ID_RE.test(album) || !ID_RE.test(id)) throw new PhotoError(400, 'bad_id', 'That photo id isn’t one of ours.');
  const p = await readJson<Photo>(store, photoKey(album, id));
  if (!p) throw new PhotoError(404, 'no_photo', 'That photo isn’t here any more.');
  return p;
}
async function writePhoto(store: PhotoBlobs, p: Photo): Promise<void> {
  await store.set(photoKey(p.album, p.id), JSON.stringify(p));
}

/* ───────────────────────────── the roster ───────────────────────────── */

export interface Person { slug: string; name: string; email: string; refs: StoredFile[] }

/** The headshots that make the best match: the clean ones first, then any other output, then a raw photo. */
const REF_ORDER = ['SQ2_Clean', 'SQ5_ColorClean', 'SQ1_GrayLogo', 'SQ6_ColorLogo'];
const MAX_REF = 12 * 1024 * 1024;

export function personOf(slug: string, rec: unknown): Person | null {
  if (!isObject(rec) || rec.status === 'archived') return null;
  const sides = [rec.draft, rec.live].filter(isObject);
  const pick = (group: string, field: string) =>
    sides.map((s) => (isObject(s[group]) ? text((s[group] as Record<string, unknown>)[field]) : '')).find(Boolean) ?? '';
  const name = pick('identity', 'name');
  if (!name) return null;
  const pic = readPic(rec.pic);
  const usable = (f: StoredFile) => f.bytes > 0 && f.bytes <= MAX_REF && /^image\/(jpeg|png|webp)$/.test(f.type);
  const outs = pic.outputs.filter(usable);
  const ranked = [...REF_ORDER.map((v) => outs.find((o) => o.variant === v)).filter((f): f is StoredFile => Boolean(f)),
    ...outs.filter((o) => !REF_ORDER.includes(o.variant))];
  // One clean headshot and one other look (a raw photo is a different angle and light), at most three.
  const raws = (pic.raws ?? []).filter(usable);
  const refs = [...ranked.slice(0, 2), ...raws.slice(0, 1)].slice(0, 3);
  return { slug, name, email: pick('contact', 'email').toLowerCase(), refs };
}

let rosterCache: { at: number; people: Person[] } | null = null;
/** For tests. */
export function forgetRoster(): void { rosterCache = null; }

export async function readPeople(roster: PhotoRoster, now: number): Promise<Person[]> {
  if (rosterCache && now - rosterCache.at < 60_000) return rosterCache.people;
  const slugs = await roster.slugs();
  const out: Person[] = [];
  let next = 0;
  const worker = async () => {
    while (next < slugs.length) {
      const slug = slugs[next++]!;
      const p = personOf(slug, await roster.record(slug).catch(() => null));
      if (p) out.push(p);
    }
  };
  await Promise.all(Array.from({ length: Math.min(8, slugs.length) }, worker));
  out.sort((a, b) => a.name.localeCompare(b.name));
  rosterCache = { at: now, people: out };
  return out;
}

/* ───────────────────────────── reading the body ───────────────────────────── */

async function readBody(req: Request): Promise<Record<string, unknown>> {
  const raw = await req.text();
  if (raw.length > MAX_BODY) throw new PhotoError(413, 'too_big', 'That request is too large.');
  try {
    const b = JSON.parse(raw) as unknown;
    if (isObject(b)) return b;
  } catch { /* below */ }
  throw new PhotoError(400, 'bad_body', 'The request body isn’t JSON.');
}

const str = (v: unknown, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

function cleanBox(v: unknown): Face['box'] {
  if (!Array.isArray(v) || v.length !== 4) throw new PhotoError(400, 'bad_face', 'A face needs a box.');
  const b = v.map((x) => num(x));
  if (b.some((x) => x === null || x < -0.05 || x > 1.05)) throw new PhotoError(400, 'bad_face', 'A face’s box is off the photo.');
  return b.map((x) => Math.round(x! * 10000) / 10000) as Face['box'];
}

const STATUSES: FaceStatus[] = ['auto', 'unsure', 'unknown', 'confirmed', 'ignored'];
/** A typed name for someone not on the roster. */
const cleanPerson = (v: unknown) => str(v, 80).replace(/\s+/g, ' ');

/* ───────────────────────────── the handler ───────────────────────────── */

export async function handlePhotos(req: Request, deps: PhotoDeps): Promise<Response> {
  try {
    return await route(req, deps);
  } catch (e) {
    const status = (e as { status?: number }).status;
    if (typeof status === 'number' && status >= 400 && status < 600) {
      return json({ error: (e as { code?: string }).code ?? 'error', message: (e as Error).message }, status);
    }
    console.error('party-photos', e);
    return json({ error: 'server', message: 'Something went wrong on our side. Try again in a moment.' }, 500);
  }
}

async function route(req: Request, deps: PhotoDeps): Promise<Response> {
  const url = new URL(req.url);
  const q = url.searchParams;

  // The one door without a sign-in: a signed link to one file part.
  if (req.method === 'GET' && q.has('img')) return serveImage(deps, q.get('img') || '');

  // Signed out is allowed to look (Kimani, 2026-12-23: the album goes out as a link, no sign-in): GET only,
  // open albums only, and only the names of people in them. Everything that changes anything needs the team.
  const signed = await deps.user(req).catch((e) => { if ((e as { status?: number }).status === 401) return null; throw e; });
  if (!signed && req.method !== 'GET') throw new PhotoError(401, 'signed_out', 'Sign in to the Studio to do that.');
  const user: PhotoUser = signed ?? { email: '', role: 'agent', guest: false, name: null };
  const team = signed ? isTeam(signed) : false;
  const by = user.email;

  if (req.method === 'GET') {
    if (q.has('refs')) return json({ refs: await refs(deps, team) });
    const album = q.get('album');
    if (album) {
      const albums = await readAlbums(deps.store);
      const a = albums.find((x) => x.id === album);
      if (!a || (!a.open && !team)) throw new PhotoError(404, 'no_album', 'That album isn’t open yet.');
      if (q.has('descriptors')) {
        if (!team) throw new PhotoError(403, 'team_only', 'Only the Studio team can see this.');
        return json({ faces: await descriptors(deps.store, album) });
      }
      return json({ album: a, photos: await listing(deps, a, team) });
    }
    const albums = (await readAlbums(deps.store)).filter((a) => team || a.open);
    let people = await readPeople(deps.roster, deps.now());
    const me = signed ? people.find((p) => p.email && p.email === user.email.trim().toLowerCase()) : undefined;
    // Names typed by hand on an album's photos, so a guest can be searched too.
    const extras = new Set<string>();
    const inAlbums = new Set<string>();
    for (const a of albums) for (const p of await readPhotos(deps.store, a.id)) {
      for (const f of p.faces) if (f.person && f.status === 'confirmed') extras.add(f.person);
      for (const t of p.tags) if (t.startsWith('x:')) extras.add(t.slice(2));
      if (p.done) for (const k of peopleIn(p)) inAlbums.add(k);
    }
    // Signed out, the roster isn't listed: only the people who are in an open album's photos.
    if (!signed) people = people.filter((p) => inAlbums.has(p.slug));
    return json({
      team,
      you: signed ? { email: user.email, slug: me?.slug ?? null, name: me?.name ?? user.name ?? null } : null,
      albums,
      people: people.map((p) => ({ slug: p.slug, name: p.name })),
      extras: [...extras].sort(),
    });
  }

  if (!team) throw new PhotoError(403, 'team_only', 'Only the Studio team can add or tag photos.');

  if (req.method === 'PUT') return putPart(req, deps, q);
  if (req.method !== 'POST') throw new PhotoError(405, 'method', 'That method isn’t allowed here.');

  const b = await readBody(req);
  switch (b.action) {
    case 'album': {
      const title = str(b.title, 80);
      if (!title) throw new PhotoError(400, 'no_title', 'Give the album a name.');
      const albums = await readAlbums(deps.store);
      const a: Album = { id: newId(), title, date: str(b.date, 10), open: false, createdAt: new Date(deps.now()).toISOString(), by };
      albums.push(a);
      await deps.store.set('albums', JSON.stringify(albums));
      return json({ album: a });
    }
    case 'album-edit': {
      const albums = await readAlbums(deps.store);
      const a = albums.find((x) => x.id === b.album);
      if (!a) throw new PhotoError(404, 'no_album', 'That album isn’t here.');
      if (typeof b.title === 'string' && str(b.title, 80)) a.title = str(b.title, 80);
      if (typeof b.date === 'string') a.date = str(b.date, 10);
      if (typeof b.open === 'boolean') a.open = b.open;
      await deps.store.set('albums', JSON.stringify(albums));
      return json({ album: a });
    }
    case 'start': return start(deps, b, by);
    case 'finish': return finish(deps, b);
    case 'faces': return setFaces(deps, b);
    case 'tag': return tag(deps, b);
    case 'add': case 'remove': return addRemove(deps, b);
    case 'rematch': return rematch(deps, b);
    case 'refs': {
      const slug = str(b.slug, 50);
      if (!SLUG_RE.test(slug)) throw new PhotoError(400, 'bad_slug', 'That agent isn’t on the roster.');
      const desc = Array.isArray(b.desc) ? b.desc.filter((d): d is string => typeof d === 'string' && d.length < 1000 && B64_RE.test(d)).slice(0, 6) : [];
      await deps.store.set(`r/${slug}`, JSON.stringify({ source: str(b.source, 300), desc }));
      return json({ ok: true });
    }
    case 'delete': {
      const p = await readPhoto(deps.store, str(b.album, 40), str(b.photo, 40));
      await deletePhoto(deps.store, p);
      return json({ ok: true });
    }
    default:
      throw new PhotoError(400, 'bad_action', 'That action isn’t one this page knows.');
  }
}

/* ───────────────────────────── reads ───────────────────────────── */

async function serveImage(deps: PhotoDeps, token: string): Promise<Response> {
  const t = await verify(deps.store, token, deps.now());
  if (!t) return new Response('This link has run out. Reload the page for a fresh one.', { status: 403 });
  let data: ArrayBuffer | null = null;
  let type = 'image/jpeg';
  if (t.k === 'p') {
    data = await deps.store.get(partKey(t.a, t.p, t.f, t.n), { type: 'arrayBuffer' }).catch(() => null);
    if (t.f === 'orig') type = 'application/octet-stream';
  } else {
    data = await readPart(deps.roster.files, t.s, t.f, t.n).catch(() => null);
    type = 'application/octet-stream';
  }
  if (!data) return new Response('Not found', { status: 404 });
  return new Response(data, {
    headers: { 'Content-Type': type, 'Cache-Control': 'private, max-age=86400, immutable', 'X-Content-Type-Options': 'nosniff' },
  });
}

/** One photo as a page shows it: signed links, who's in it, and for the team every face. */
async function listing(deps: PhotoDeps, a: Album, team: boolean) {
  const exp = deps.now() + LINK_MS;
  const photos = (await readPhotos(deps.store, a.id)).filter((p) => p.done || team);
  return Promise.all(photos.map(async (p) => {
    const t = (f: 'orig' | 'web' | 'thumb', n = 0) => sign(deps.store, { k: 'p', a: a.id, p: p.id, f, n }, exp);
    const link = (s: string) => `/api/party-photos?img=${s}`;
    const base = {
      id: p.id, name: p.name, type: p.type, bytes: p.bytes, width: p.width, height: p.height, takenAt: p.takenAt, done: p.done,
      thumb: link(await t('thumb')), web: link(await t('web')),
      orig: await Promise.all(Array.from({ length: p.parts }, async (_, n) => link(await t('orig', n)))),
      people: peopleIn(p),
      // How many faces are in it (named or not): the page leads with the group photos (Kimani, 2026-12-23).
      faceCount: p.faces.filter((f) => f.status !== 'ignored').length,
    };
    return team ? { ...base, faces: p.faces, tags: p.tags, uploadedAt: p.uploadedAt, matched: p.matched ?? p.faces.length > 0 } : base;
  }));
}

/** Who's in a photo, as the search reads it: the sure and confirmed faces, and the names added by hand. */
export function peopleIn(p: Photo): string[] {
  const out = new Set<string>();
  for (const f of p.faces) {
    // A best guess counts too (Kimani, 2026-12-23: he corrects the wrong ones rather than approving each face).
    if (f.status !== 'auto' && f.status !== 'confirmed' && f.status !== 'unsure') continue;
    if (f.slug) out.add(f.slug);
    else if (f.person) out.add(`x:${f.person}`);
  }
  for (const t of p.tags) out.add(t);
  return [...out];
}

async function descriptors(store: PhotoBlobs, album: string): Promise<Record<string, (string | null)[]>> {
  const { blobs } = await store.list({ prefix: `d/${album}/` });
  const out: Record<string, (string | null)[]> = {};
  let next = 0;
  const worker = async () => {
    while (next < blobs.length) {
      const key = blobs[next++]!.key;
      const d = await readJson<(string | null)[]>(store, key);
      if (Array.isArray(d)) out[key.split('/').pop()!] = d;
    }
  };
  await Promise.all(Array.from({ length: Math.min(16, blobs.length) }, worker));
  return out;
}

async function refs(deps: PhotoDeps, team: boolean) {
  if (!team) throw new PhotoError(403, 'team_only', 'Only the Studio team can see this.');
  const exp = deps.now() + LINK_MS;
  const people = await readPeople(deps.roster, deps.now());
  return Promise.all(people.map(async (p) => {
    const saved = await readJson<{ source: string; desc: string[] }>(deps.store, `r/${p.slug}`);
    const images = await Promise.all(p.refs.map(async (f) => ({
      source: f.key,
      bytes: f.bytes,
      urls: await Promise.all(Array.from({ length: f.parts }, async (_, n) => `/api/party-photos?img=${await sign(deps.store, { k: 'r', s: p.slug, f: f.key, n }, exp)}`)),
    })));
    return { slug: p.slug, name: p.name, images, saved: saved && Array.isArray(saved.desc) ? saved : null };
  }));
}

/* ───────────────────────────── writes ───────────────────────────── */

async function start(deps: PhotoDeps, b: Record<string, unknown>, by: string): Promise<Response> {
  const album = str(b.album, 40);
  if (!(await readAlbums(deps.store)).some((a) => a.id === album)) throw new PhotoError(404, 'no_album', 'That album isn’t here.');
  const bytes = num(b.bytes);
  if (!bytes || bytes <= 0 || bytes > MAX_ORIGINAL) throw new PhotoError(413, 'too_big', `A photo can be up to ${MAX_ORIGINAL / 1024 / 1024} MB.`);
  const type = str(b.type, 60) || 'image/jpeg';
  if (!/^image\//.test(type)) throw new PhotoError(400, 'not_image', 'Only photos go in an album.');
  const p: Photo = {
    id: newId(), album, name: str(b.name, 160).replace(/[\\/]/g, '_') || 'photo.jpg', type, bytes,
    parts: Math.ceil(bytes / PART_SIZE),
    width: Math.round(num(b.width) ?? 0), height: Math.round(num(b.height) ?? 0),
    takenAt: str(b.takenAt, 30), uploadedAt: new Date(deps.now()).toISOString(), by,
    done: false, faces: [], tags: [],
  };
  await writePhoto(deps.store, p);
  return json({ photo: { id: p.id, parts: p.parts, partSize: PART_SIZE } });
}

async function putPart(req: Request, deps: PhotoDeps, q: URLSearchParams): Promise<Response> {
  const p = await readPhoto(deps.store, q.get('album') || '', q.get('photo') || '');
  const kind = q.get('kind');
  const n = Number(q.get('part') ?? '0');
  if (kind !== 'orig' && kind !== 'web' && kind !== 'thumb') throw new PhotoError(400, 'bad_kind', 'Which file is this part of?');
  if (!Number.isInteger(n) || n < 0 || (kind === 'orig' ? n >= p.parts : n !== 0)) throw new PhotoError(400, 'bad_part', 'That part isn’t one of this photo’s.');
  const body = await req.arrayBuffer();
  if (kind === 'orig') {
    const want = n === p.parts - 1 ? p.bytes - PART_SIZE * (p.parts - 1) : PART_SIZE;
    if (body.byteLength !== want) throw new PhotoError(400, 'bad_size', `That part should be ${want} bytes; it was ${body.byteLength}.`);
  } else if (!body.byteLength || body.byteLength > MAX_COPY) {
    throw new PhotoError(413, 'too_big', 'The gallery copy is too large.');
  }
  await deps.store.set(partKey(p.album, p.id, kind, n), body);
  return json({ ok: true });
}

async function finish(deps: PhotoDeps, b: Record<string, unknown>): Promise<Response> {
  const p = await readPhoto(deps.store, str(b.album, 40), str(b.photo, 40));
  // Every part in, and both copies: a photo with a hole in it never shows.
  const { blobs } = await deps.store.list({ prefix: `f/${p.album}/${p.id}/` });
  const have = new Set(blobs.map((x) => x.key));
  const missing = [
    ...Array.from({ length: p.parts }, (_, n) => partKey(p.album, p.id, 'orig', n)),
    partKey(p.album, p.id, 'web', 0), partKey(p.album, p.id, 'thumb', 0),
  ].filter((k) => !have.has(k));
  if (missing.length) throw new PhotoError(409, 'parts_missing', `${missing.length} part${missing.length === 1 ? '' : 's'} of this photo didn’t arrive.`);
  if (Array.isArray(b.faces)) await saveFaces(deps, p, b.faces);
  p.done = true;
  await writePhoto(deps.store, p);
  return json({ photo: p });
}

/** The faces on a photo, from the team's browser: replaces what was found before, keeps hand-added names. */
async function saveFaces(deps: PhotoDeps, p: Photo, list: unknown[]): Promise<void> {
  const desc: (string | null)[] = [];
  p.faces = list.slice(0, MAX_FACES).filter(isObject).map((f) => {
    const d = typeof f.d === 'string' && f.d.length < 1000 && B64_RE.test(f.d) ? f.d : null;
    desc.push(d);
    const slug = typeof f.slug === 'string' && SLUG_RE.test(f.slug) ? f.slug : null;
    const status = STATUSES.includes(f.status as FaceStatus) ? (f.status as FaceStatus) : 'unknown';
    return { box: cleanBox(f.box), slug, person: null, status: slug ? status : status === 'ignored' ? 'ignored' : 'unknown', dist: num(f.dist) };
  });
  p.matched = true;
  await deps.store.set(descKey(p.album, p.id), JSON.stringify(desc));
}

async function setFaces(deps: PhotoDeps, b: Record<string, unknown>): Promise<Response> {
  const p = await readPhoto(deps.store, str(b.album, 40), str(b.photo, 40));
  if (!p.done) throw new PhotoError(409, 'not_up', 'That photo hasn’t finished uploading.');
  if (p.faces.some((f) => f.status === 'confirmed' || f.status === 'ignored')) {
    throw new PhotoError(409, 'reviewed', 'Faces on this photo were already reviewed; use Re-match instead.');
  }
  await saveFaces(deps, p, Array.isArray(b.faces) ? b.faces : []);
  await writePhoto(deps.store, p);
  return json({ photo: p });
}

async function tag(deps: PhotoDeps, b: Record<string, unknown>): Promise<Response> {
  const p = await readPhoto(deps.store, str(b.album, 40), str(b.photo, 40));
  const i = num(b.face);
  const f = i !== null ? p.faces[i] : undefined;
  if (!f) throw new PhotoError(400, 'bad_face', 'That face isn’t on this photo.');
  const status = b.status === 'ignored' ? 'ignored' : 'confirmed';
  if (status === 'ignored') {
    f.status = 'ignored';
  } else {
    const slug = typeof b.slug === 'string' && SLUG_RE.test(b.slug) ? b.slug : null;
    const person = slug ? null : cleanPerson(b.person);
    if (!slug && !person) throw new PhotoError(400, 'no_name', 'Pick who this is, or type a name.');
    f.slug = slug; f.person = person; f.status = 'confirmed';
  }
  await writePhoto(deps.store, p);
  return json({ photo: p });
}

async function addRemove(deps: PhotoDeps, b: Record<string, unknown>): Promise<Response> {
  const p = await readPhoto(deps.store, str(b.album, 40), str(b.photo, 40));
  if (b.action === 'add') {
    const slug = typeof b.slug === 'string' && SLUG_RE.test(b.slug) ? b.slug : null;
    const person = slug ? '' : cleanPerson(b.person);
    if (!slug && !person) throw new PhotoError(400, 'no_name', 'Pick who this is, or type a name.');
    const t = slug ?? `x:${person}`;
    if (!p.tags.includes(t)) p.tags.push(t);
  } else {
    p.tags = p.tags.filter((t) => t !== b.tag);
  }
  await writePhoto(deps.store, p);
  return json({ photo: p });
}

async function rematch(deps: PhotoDeps, b: Record<string, unknown>): Promise<Response> {
  const album = str(b.album, 40);
  const changes = Array.isArray(b.changes) ? b.changes.filter(isObject).slice(0, 5000) : [];
  const byPhoto = new Map<string, Record<string, unknown>[]>();
  for (const c of changes) {
    const id = str(c.photo, 40);
    byPhoto.set(id, [...(byPhoto.get(id) ?? []), c]);
  }
  let changed = 0;
  for (const [id, cs] of byPhoto) {
    const p = await readPhoto(deps.store, album, id).catch(() => null);
    if (!p) continue;
    let touched = false;
    for (const c of cs) {
      const f = p.faces[num(c.face) ?? -1];
      // Kimani's own calls stand: only a face the matcher set can be redone.
      if (!f || f.status === 'confirmed' || f.status === 'ignored') continue;
      const status = c.status === 'auto' || c.status === 'unsure' ? c.status : 'unknown';
      const slug = status !== 'unknown' && typeof c.slug === 'string' && SLUG_RE.test(c.slug) ? c.slug : null;
      f.slug = slug; f.status = slug ? status : 'unknown'; f.dist = num(c.dist);
      touched = true; changed++;
    }
    if (touched) await writePhoto(deps.store, p);
  }
  return json({ changed });
}

async function deletePhoto(store: PhotoBlobs, p: Photo): Promise<void> {
  const { blobs } = await store.list({ prefix: `f/${p.album}/${p.id}/` });
  for (const x of blobs) await store.delete(x.key);
  await store.delete(descKey(p.album, p.id));
  await store.delete(photoKey(p.album, p.id));
  photoCache.delete(photoKey(p.album, p.id));
}
