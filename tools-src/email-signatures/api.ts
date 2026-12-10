// /api/email-signatures — what the Email signature tool (tools/email-signature/) reads.
//
// Dispatch 12, phase 3: each agent's Gmail signature, built from their record in Casa's roster
// (the agent CMS's `cb-agents`) in the house template of the "@ All Email Sigs" doc, with their
// headshot at a real https URL, because Gmail drops a pasted `data:` image.
//
//   GET                    the agents this visit may make a signature for: the team gets the whole
//                          roster; anyone else only their own record (matched by their sign-in email)
//                          → {team, agents: [{slug, name, title, email, phone, photo}]}
//   GET ?slug=<slug>       that agent's signature photo: → {photo: <absolute URL> | null, source: bool}
//                          `source` says the roster has a headshot to make one from when there's no copy yet.
//   GET ?slug=&source=1    the roster headshot's bytes, for the page to cut down to the signature's size
//   POST ?slug=<slug>      body: that cut-down JPEG → {photo: <absolute URL>}
//   POST ?slug=&save=1     body: {name, title, email, phone, photo, html} → {saved}: the signature kept on the
//                          agent (Kimani, 2026-12-01: generated and stored on their CMS page). One per agent,
//                          the latest wins; GET ?slug= returns it, and the list says who has one.
//                          For the team, a name, title, email or phone changed here is written back to the
//                          agent's CMS record too (its draft, as the CMS's own Save does; Kimani 2026-12-09),
//                          → {saved, record: [the fields written]}. Anyone else's save leaves the record alone.
//
// The photo is kept once per headshot in the comp report's public email-photo store
// (server/email-photos.ts: a long random key, served `immutable` from /api/comp-report/email-photo),
// the same route the Designed email's photos use. A new headshot in the roster is a new source, so
// it's cut and kept again; an old signature keeps its old photo.
//
// SECURITY
//   Every request needs the Studio sign-in (requireUser). The roster holds agents' direct phones and
//   emails, so it's read only here, and anyone off the team sees only their own record: opening the
//   tool to everyone in the Access panel can't show one agent another's details.
import type { FileBlobs } from '../agent-pics/files.ts';
import { readPart } from '../agent-pics/files.ts';
import { readPic, type StoredFile } from '../agent-pics/record.ts';
import { keepCopy, photoPath, type EmailPhotoStore } from '../comp-report/server/email-photos.ts';
import { formatPhone, isTeam, text, type SignUser } from '../property-signs/api.ts';

export interface Roster {
  slugs(): Promise<string[]>;
  record(slug: string): Promise<unknown>;
  /** Reads one record fresh (strong), lets `change` edit it, and writes it back (`cb-agents`).
   *  `change` returns false to write nothing. Without `edit`, a save never touches the record. */
  edit?(slug: string, change: (record: Record<string, unknown>) => boolean): Promise<void>;
  files: FileBlobs;
}

/** The part of a Blobs store the saved signatures use (`cb-email-signatures`). */
export interface SavedBlobs {
  get(key: string, opts: { type: 'text' }): Promise<string | null>;
  set(key: string, value: string): Promise<unknown>;
}
export const SAVED_STORE = 'cb-email-signatures';

/** A signature kept on an agent: the fields it was made from, its photo link and the HTML as copied. */
export interface SavedSig {
  name: string; title: string; email: string; phone: string; photo: string | null; html: string;
  at: string; by: string;
}

export interface SigDeps {
  /** The signed-in user; throws a SigError(401/403/503) or HttpError when there's none. */
  user(req: Request): Promise<SignUser>;
  roster: Roster;
  photos: EmailPhotoStore;
  saved: SavedBlobs;
  now: () => number;
}

export class SigError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message?: string) { super(message ?? code); this.status = status; this.code = code; }
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
});
const isObject = (v: unknown): v is Record<string, unknown> => Boolean(v) && typeof v === 'object' && !Array.isArray(v);

/** The headshots that suit the signature, best first: the doc's signatures use the gray square with the logo. */
export const SIG_HEADSHOTS = ['SQ1_GrayLogo', 'SQ2_Clean', 'SQ6_ColorLogo', 'SQ5_ColorClean'];
/** The roster's outputs are far under this; it keeps one response small. */
export const MAX_SOURCE = 5 * 1024 * 1024;
/** The cut-down photo: 232 × 232 (twice the 116 px it shows at), a JPEG of a few dozen KB. */
export const MAX_SIG_PHOTO = 400 * 1024;
export const DEFAULT_TITLE = 'Licensed Real Estate Agent';

export interface SigAgent {
  slug: string;
  name: string;
  title: string;
  email: string;
  phone: string;
  headshot: StoredFile | null;
}

/** One roster record as a signature needs it: the draft first, then live. Archived and nameless records are left out. */
export function sigAgent(slug: string, rec: unknown): SigAgent | null {
  if (!isObject(rec) || rec.status === 'archived') return null;
  const sides = [rec.draft, rec.live].filter(isObject);
  const pick = (group: string, field: string) =>
    sides.map((s) => (isObject(s[group]) ? text((s[group] as Record<string, unknown>)[field]) : '')).find(Boolean) ?? '';
  const name = pick('identity', 'name');
  if (!name) return null;
  const outputs = readPic(rec.pic).outputs;
  const headshot = SIG_HEADSHOTS.map((v) => outputs.find((o) => o.variant === v)).find(Boolean) ?? null;
  return {
    slug,
    name,
    title: pick('identity', 'title') || DEFAULT_TITLE,
    email: pick('contact', 'email').toLowerCase(),
    phone: formatPhone(pick('contact', 'phone')),
    headshot: headshot && headshot.bytes > 0 && headshot.bytes <= MAX_SOURCE && /^image\/(jpeg|png)$/.test(headshot.type) ? headshot : null,
  };
}

const ROSTER_MS = 60_000;
let rosterCache: { at: number; agents: SigAgent[] } | null = null;
/** For tests. */
export function forgetRoster(): void { rosterCache = null; }

/** Every agent, read a few at a time, sorted by name; kept a minute. */
export async function readRoster(roster: Roster, now: number, atOnce = 8): Promise<SigAgent[]> {
  if (rosterCache && now - rosterCache.at < ROSTER_MS) return rosterCache.agents;
  const slugs = await roster.slugs();
  const out: SigAgent[] = [];
  let next = 0;
  const worker = async () => {
    while (next < slugs.length) {
      const slug = slugs[next++]!;
      const a = sigAgent(slug, await roster.record(slug).catch(() => null));
      if (a) out.push(a);
    }
  };
  await Promise.all(Array.from({ length: Math.min(atOnce, slugs.length) }, worker));
  out.sort((a, b) => a.name.localeCompare(b.name));
  rosterCache = { at: now, agents: out };
  return out;
}

/** The record fields the signature's details map to, as the CMS keeps them in a draft. */
const RECORD_FIELDS = [
  ['name', 'identity', 'name'], ['title', 'identity', 'title'], ['email', 'contact', 'email'], ['phone', 'contact', 'phone'],
] as const;

/**
 * Writes the details that differ from the record's into its draft, the way the CMS's Save does
 * (no draft yet: a copy of the live side first). Returns the fields written, none when nothing changed.
 */
export async function writeBack(roster: Roster, a: SigAgent, sig: Pick<SavedSig, 'name' | 'title' | 'email' | 'phone'>, by: string, now: number): Promise<string[]> {
  if (!roster.edit) return [];
  const changed = RECORD_FIELDS.filter(([k]) => sig[k] && sig[k] !== a[k]);
  if (!changed.length) return [];
  let wrote = false;
  await roster.edit(a.slug, (rec) => {
    if (rec.status === 'archived') return false;
    const draft: Record<string, unknown> = isObject(rec.draft) ? rec.draft : isObject(rec.live) ? JSON.parse(JSON.stringify(rec.live)) : {};
    for (const [k, group, field] of changed) {
      if (!isObject(draft[group])) draft[group] = {};
      (draft[group] as Record<string, unknown>)[field] = sig[k];
    }
    rec.draft = draft;
    rec.updatedAt = new Date(now).toISOString();
    rec.updatedBy = by;
    return (wrote = true);
  });
  if (!wrote) return [];
  forgetRoster();
  return changed.map(([k]) => k);
}

async function fileBytes(files: FileBlobs, slug: string, f: StoredFile): Promise<ArrayBuffer | null> {
  const parts: ArrayBuffer[] = [];
  for (let n = 0; n < f.parts; n++) {
    const p = await readPart(files, slug, f.key, n);
    if (!p) return null;
    parts.push(p);
  }
  const out = new Uint8Array(parts.reduce((t, p) => t + p.byteLength, 0));
  if (out.byteLength !== f.bytes) return null;
  let at = 0;
  for (const p of parts) { out.set(new Uint8Array(p), at); at += p.byteLength; }
  return out.buffer;
}

/** Who owns a kept signature photo, and which headshot it was cut from: one copy per headshot. */
const owner = (slug: string) => `email-sig:${slug}`;
const source = (a: SigAgent) => `email-sig:${a.slug}/${a.headshot!.key}`;

/** The kept photo's key for this headshot, without making one. */
async function keptKey(photos: EmailPhotoStore, a: SigAgent): Promise<string | null> {
  return keepCopy(photos, owner(a.slug), source(a), async () => ({ ok: false as const, reason: 'peek' })).catch(() => null);
}

export const MAX_SAVE = 32 * 1024;
const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{0,48}[a-z0-9])?$/;

async function readSaved(store: SavedBlobs, slug: string): Promise<SavedSig | null> {
  const raw = await store.get(`s/${slug}`, { type: 'text' }).catch(() => null);
  try { return raw ? JSON.parse(raw) as SavedSig : null; } catch { return null; }
}
async function readSavedIndex(store: SavedBlobs): Promise<Record<string, { at: string; by: string }>> {
  const raw = await store.get('index', { type: 'text' }).catch(() => null);
  try { const v = raw ? JSON.parse(raw) as unknown : {}; return isObject(v) ? v as Record<string, { at: string; by: string }> : {}; } catch { return {}; }
}

/** The photo link a saved signature may carry: this site's own email-photo route, nothing else. */
function ownPhoto(v: unknown, origin: string): string | null {
  if (typeof v !== 'string') return null;
  try {
    const u = new URL(v);
    return u.origin === origin && u.pathname === '/api/comp-report/email-photo' && /^[A-Za-z0-9_-]{43}$/.test(u.searchParams.get('k') ?? '') ? u.href : null;
  } catch { return null; }
}

const isJpeg = (b: ArrayBuffer) => {
  const u = new Uint8Array(b);
  return u.length > 3 && u[0] === 0xff && u[1] === 0xd8 && u[2] === 0xff;
};

export async function handleSignatures(req: Request, deps: SigDeps): Promise<Response> {
  try {
    const user = await deps.user(req);
    const team = isTeam(user);
    const url = new URL(req.url);
    const origin = url.origin;
    const all = await readRoster(deps.roster, deps.now());
    const mine = (a: SigAgent) => Boolean(a.email) && a.email === user.email.trim().toLowerCase();
    const visible = team ? all : all.filter(mine);
    const slug = url.searchParams.get('slug');

    if (slug === null) {
      if (req.method !== 'GET') throw new SigError(405, 'method_not_allowed');
      const index = await readSavedIndex(deps.saved);
      return json({
        team,
        agents: visible.map((a) => ({
          slug: a.slug, name: a.name, title: a.title, email: a.email, phone: a.phone, photo: Boolean(a.headshot),
          saved: isObject(index[a.slug]) ? index[a.slug] : null,
        })),
      });
    }

    const agent = visible.find((a) => a.slug === slug);
    if (!agent) throw new SigError(404, 'no_agent', 'No agent by that name here.');

    if (req.method === 'GET') {
      if (url.searchParams.get('source') !== null) {
        if (!agent.headshot) throw new SigError(404, 'no_photo');
        const data = await fileBytes(deps.roster.files, agent.slug, agent.headshot);
        if (!data) throw new SigError(404, 'no_photo');
        return new Response(data, { headers: { 'Content-Type': agent.headshot.type, 'Cache-Control': 'private, no-store' } });
      }
      const [key, saved] = await Promise.all([agent.headshot ? keptKey(deps.photos, agent) : null, readSaved(deps.saved, agent.slug)]);
      return json({ photo: key ? origin + photoPath(key) : null, source: Boolean(agent.headshot), saved });
    }

    if (req.method === 'POST' && url.searchParams.get('save') !== null) {
      if (!SLUG_RE.test(agent.slug)) throw new SigError(400, 'bad_slug');
      const raw = await req.text();
      if (raw.length > MAX_SAVE) throw new SigError(413, 'too_large');
      let b: unknown;
      try { b = JSON.parse(raw || '{}'); } catch { throw new SigError(400, 'invalid_json'); }
      if (!isObject(b)) throw new SigError(400, 'invalid_body');
      const sig: SavedSig = {
        name: text(b.name, 80), title: text(b.title, 80), email: text(b.email, 120).toLowerCase(), phone: formatPhone(text(b.phone, 20)),
        photo: ownPhoto(b.photo, origin),
        html: typeof b.html === 'string' ? b.html.slice(0, 16_000) : '',
        at: new Date(deps.now()).toISOString(), by: user.email.trim().toLowerCase(),
      };
      if (!sig.name) throw new SigError(400, 'no_name', 'A signature needs a name.');
      await deps.saved.set(`s/${agent.slug}`, JSON.stringify(sig));
      const index = await readSavedIndex(deps.saved);
      index[agent.slug] = { at: sig.at, by: sig.by };
      await deps.saved.set('index', JSON.stringify(index));
      const record = team ? await writeBack(deps.roster, agent, sig, sig.by, deps.now()) : [];
      return json({ saved: sig, record });
    }

    if (req.method === 'POST') {
      if (!agent.headshot) throw new SigError(404, 'no_photo');
      const declared = Number(req.headers.get('content-length'));
      if (Number.isFinite(declared) && declared > MAX_SIG_PHOTO) throw new SigError(413, 'too_large');
      const data = await req.arrayBuffer();
      if (!data.byteLength || data.byteLength > MAX_SIG_PHOTO) throw new SigError(413, 'too_large');
      if (!isJpeg(data)) throw new SigError(400, 'not_jpeg');
      const key = await keepCopy(deps.photos, owner(agent.slug), source(agent),
        async () => ({ ok: true as const, data, contentType: 'image/jpeg' }), () => new Date(deps.now()));
      if (!key) throw new SigError(500, 'not_kept');
      return json({ photo: origin + photoPath(key) });
    }

    throw new SigError(405, 'method_not_allowed');
  } catch (e) {
    const status = e instanceof SigError ? e.status : (e as { status?: unknown })?.status;
    if (typeof status === 'number' && status >= 400 && status < 600) {
      const code = (e as { code?: unknown }).code;
      return json({ error: typeof code === 'string' ? code : 'error', message: (e as Error).message }, status);
    }
    console.error('email-signatures', e);
    return json({ error: 'server_error', message: 'Something went wrong.' }, 500);
  }
}
