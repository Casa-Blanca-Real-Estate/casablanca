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
  files: FileBlobs;
}

export interface SigDeps {
  /** The signed-in user; throws a SigError(401/403/503) or HttpError when there's none. */
  user(req: Request): Promise<SignUser>;
  roster: Roster;
  photos: EmailPhotoStore;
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
      return json({
        team,
        agents: visible.map((a) => ({ slug: a.slug, name: a.name, title: a.title, email: a.email, phone: a.phone, photo: Boolean(a.headshot) })),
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
      const key = agent.headshot ? await keptKey(deps.photos, agent) : null;
      return json({ photo: key ? origin + photoPath(key) : null, source: Boolean(agent.headshot) });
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
