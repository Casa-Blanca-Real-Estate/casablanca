// /api/blasts — the Blast Builder (docs/blasts/README.md; Kimani's brief of 2026-12-17).
//
// A blast is a record in Netlify Blobs (`cb-blasts`, b/<id>), and the email is rendered from it by
// assets/blast-render.mjs, the same renderer the page's live preview uses. Editing a draft pushes the
// new HTML to the same Mailchimp campaign; editing a scheduled one unschedules, pushes and schedules
// again. Agents approve their own blasts, so the checks (checkBlast) are strict and run here too.
//
// Audience (brief §7): agents can't choose it. Each kind maps to segments in the settings; Premium is
// added for Lux and at or above the price threshold when its segment is set. An admin (a comp report
// admin: CR_ADMIN_EMAILS or the Access panel) can change the segment, exclude or add people per blast;
// that becomes a static segment for the blast, and the override is kept on the record. Nothing ever
// goes to the whole list: the Mailchimp client refuses recipients without a segment.
import { addressLine, agentsOf, campaignTitle, checkBlast, defaultSendTime, KINDS, priceNumber, renderBlast, toSlot } from '../../assets/blast-render.mjs';
import { writeIso, writePropertyCopy, type CopyModel, type IsoInput } from './copy.ts';
import { MailchimpError, type Mailchimp, type Recipients } from './mailchimp.ts';

export const BLASTS_STORE = 'cb-blasts';
const INDEX = 'index';
const SETTINGS = 'settings';
const NOTICES = 'notices';

/* ───────────────────────────── types ───────────────────────────── */

export interface BlastUser { email: string; name: string | null; role: string; guest: boolean; team?: boolean }

export interface BlastBlobs {
  get(key: string, opts: { type: 'text' }): Promise<string | null>;
  set(key: string, value: string): Promise<unknown>;
}

export interface AgentProfile { name: string; title: string; email: string; phone: string; photo: string }

export interface Notice { subject: string; text: string; link?: string }

export interface BlastDeps {
  user(req: Request): Promise<BlastUser>;
  store: BlastBlobs;
  now: () => number;
  /** null when MAILCHIMP_API_KEY isn't set: the page still builds and previews, but can't draft. */
  mailchimp: Mailchimp | null;
  /** The writer (Anthropic); throws when there's no key. */
  model: () => CopyModel;
  /** A Casa agent's card from the roster, by email: name, title, phone, headshot (absolute URL). */
  agentCard(email: string): Promise<AgentProfile | null>;
  /** The roster, for the co-agent search. */
  roster(): Promise<{ name: string; email: string }[]>;
  /** Tells Kimani (brief §11): the email path, plus the notices list on the page. */
  notify(n: Notice): Promise<void>;
  siteUrl: string;
}

export class BlastError extends Error {
  readonly status: number;
  readonly code: string;
  readonly extra: Record<string, unknown>;
  constructor(status: number, code: string, message?: string, extra: Record<string, unknown> = {}) {
    super(message ?? code); this.status = status; this.code = code; this.extra = extra;
  }
}

export interface Settings {
  listId: string;
  /** Segments by name: id (a saved or static segment's id) and how it reads on the page. */
  segments: Record<string, { id: number | null; label: string }>;
  /** Each kind's default audience: segment names. */
  kindAudience: Record<string, string[]>;
  /** Premium agents are added at or above this price (Lux always). */
  premiumThreshold: number;
  /** Mailchimp campaign folders, by template: iso / property. Empty for none. */
  folders: { iso: string; property: string };
  /** The From address when Mailchimp won't take the agent's own. */
  fallbackReplyTo: string;
  /** Who's told about every scheduled blast, sender trouble and custom requests. */
  notifyTo: string[];
  /** Non-admins must have had a test sent since their last change before scheduling. */
  requireTest: boolean;
  /** The default send time, New York, on a weekday. */
  sendTime: string;
  /** The Mailchimp File Manager folder for uploaded off-market photos (0 for none). */
  fileFolder: number;
}

/** The defaults: from the live ISO scenario (list "Casa Blanca", segment "Internal AND External Agents", folder "ISO Blasts"). */
export const DEFAULT_SETTINGS: Settings = {
  listId: 'b38d4e378f',
  segments: {
    agents: { id: 12459822, label: 'Internal + External agents' },
    premium: { id: null, label: 'Premium agents' },
  },
  kindAudience: { listed: ['agents'], lux: ['agents'], openhouse: ['agents'], pricedrop: ['agents'], offmarket: ['agents'], iso: ['agents'] },
  premiumThreshold: 2_000_000,
  folders: { iso: 'a9b14d88b6', property: '' },
  fallbackReplyTo: 'creative@casa-blanca.com',
  notifyTo: ['creative@casa-blanca.com'],
  requireTest: true,
  sendTime: '09:45',
  fileFolder: 0,
};

export type BlastStatus = 'draft' | 'tested' | 'scheduled' | 'sent' | 'cancelled' | 'requested';

export interface Blast {
  id: string;
  kind: keyof typeof KINDS;
  status: BlastStatus;
  owner: string;
  createdAt: string;
  updatedAt: string;
  agents: AgentProfile[];
  listing: Record<string, string>;
  photos: { url: string; role: 'hero' | 'extra' | ''; staged: boolean }[];
  copy: { subject: string; preview: string; headline: string; body: string };
  openHouses: { date: string; start: string; end: string; note: string }[];
  iso: { input: Partial<IsoInput>; intro: string; criteria: { label: string; value: string }[]; closing: string; signoff: string };
  custom: { description: string };
  audience: {
    segments: string[]; premium: boolean; count: number | null; staticSegmentId: number | null;
    override: { segmentId: number | null; exclude: string[]; add: string[]; by: string; at: string } | null;
  };
  mailchimp: { campaignId: string | null; webId: number | null; sender: 'agent' | 'fallback' | null; testedAt: string | null; pushedAt: string | null };
  sendAt: string | null;
  /** When the content last changed: a test older than this doesn't count. */
  changedAt: string;
  history: { at: string; by: string; what: string }[];
}

/* ───────────────────────────── helpers ───────────────────────────── */

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
});
const isObject = (v: unknown): v is Record<string, unknown> => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
/** Plain text, newlines kept: controls and angle brackets out, capped. */
export const text = (v: unknown, max = 200): string =>
  (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000B-\u001F\u007F-\u009F<>]/g, '').trim().slice(0, max);
const line = (v: unknown, max = 200) => text(v, max).replace(/\s+/g, ' ');
const EMAIL_RE = /^[^\s@<>]+@[^\s@<>]+\.[a-z]{2,}$/i;
const emailOf = (v: unknown) => { const e = line(v, 160).toLowerCase(); return EMAIL_RE.test(e) ? e : ''; };
const httpsUrl = (v: unknown, max = 600) => { const u = line(v, max); return /^https:\/\//i.test(u) ? u : ''; };
const emails = (v: unknown) => [...new Set((Array.isArray(v) ? v : typeof v === 'string' ? v.split(/[\s,;]+/) : []).map(emailOf).filter(Boolean))].slice(0, 500);

async function readJson<T>(store: BlastBlobs, key: string, fallback: T): Promise<T> {
  const raw = await store.get(key, { type: 'text' });
  if (!raw) return fallback;
  try { return JSON.parse(raw) as T; } catch { return fallback; }
}

export const isAdmin = (u: BlastUser) => u.role === 'admin';

export async function readSettings(store: BlastBlobs): Promise<Settings> {
  const saved = await readJson<Partial<Settings>>(store, SETTINGS, {});
  return {
    ...DEFAULT_SETTINGS, ...saved,
    segments: { ...DEFAULT_SETTINGS.segments, ...(saved.segments ?? {}) },
    kindAudience: { ...DEFAULT_SETTINGS.kindAudience, ...(saved.kindAudience ?? {}) },
    folders: { ...DEFAULT_SETTINGS.folders, ...(saved.folders ?? {}) },
  };
}

function cleanSettings(b: Record<string, unknown>, cur: Settings): Settings {
  const segs: Settings['segments'] = { ...cur.segments };
  if (isObject(b.segments)) {
    for (const [k, v] of Object.entries(b.segments)) {
      if (!/^[a-z][a-z0-9_]{0,30}$/.test(k) || !isObject(v)) continue;
      const id = Number(v.id);
      segs[k] = { id: Number.isInteger(id) && id > 0 ? id : null, label: line(v.label, 60) || k };
    }
  }
  const ka: Settings['kindAudience'] = { ...cur.kindAudience };
  if (isObject(b.kindAudience)) {
    for (const k of Object.keys(KINDS)) {
      const v = b.kindAudience[k];
      if (Array.isArray(v)) ka[k] = v.map((x) => line(x, 31)).filter((x) => x in segs).slice(0, 5);
    }
  }
  const n = Number(b.premiumThreshold);
  const ff = Number(b.fileFolder);
  return {
    listId: line(b.listId, 20) || cur.listId,
    segments: segs,
    kindAudience: ka,
    premiumThreshold: Number.isFinite(n) && n > 0 ? Math.round(n) : cur.premiumThreshold,
    folders: isObject(b.folders) ? { iso: line(b.folders.iso, 20), property: line(b.folders.property, 20) } : cur.folders,
    fallbackReplyTo: emailOf(b.fallbackReplyTo) || cur.fallbackReplyTo,
    notifyTo: Array.isArray(b.notifyTo) || typeof b.notifyTo === 'string' ? emails(b.notifyTo).slice(0, 10) : cur.notifyTo,
    requireTest: typeof b.requireTest === 'boolean' ? b.requireTest : cur.requireTest,
    sendTime: /^\d{2}:(00|15|30|45)$/.test(line(b.sendTime, 5)) ? line(b.sendTime, 5) : cur.sendTime,
    fileFolder: Number.isInteger(ff) && ff >= 0 ? ff : cur.fileFolder,
  };
}

/** The audience a blast gets by its kind and price; an admin's override is applied when it's sent. */
export function audienceFor(rec: Pick<Blast, 'kind' | 'listing'>, settings: Settings): { segments: string[]; premium: boolean } {
  const base = (settings.kindAudience[rec.kind] ?? ['agents']).filter((k) => settings.segments[k]?.id);
  const price = priceNumber(rec.listing?.price);
  const wantPremium = KINDS[rec.kind]?.property && (rec.kind === 'lux' || (price != null && price >= settings.premiumThreshold));
  const premium = Boolean(wantPremium && settings.segments.premium?.id);
  return { segments: premium && !base.includes('premium') ? [...base, 'premium'] : base, premium };
}

/* ───────────────────────────── the record ───────────────────────────── */

const newId = (now: number) => now.toString(36) + Math.random().toString(36).slice(2, 8);

function cleanAgent(v: unknown): AgentProfile | null {
  if (!isObject(v)) return null;
  const a = { name: line(v.name, 80), title: line(v.title, 80), email: emailOf(v.email), phone: line(v.phone, 30), photo: httpsUrl(v.photo) };
  return a.name ? a : null;
}

/** The record as the page sent it, cleaned; what only the server sets is taken from `prev`. */
export function cleanBlast(b: Record<string, unknown>, prev: Blast | null, who: BlastUser, at: string): Blast {
  const kind = (line(b.kind, 20) in KINDS ? line(b.kind, 20) : prev?.kind ?? 'listed') as Blast['kind'];
  const l = isObject(b.listing) ? b.listing : {};
  const listing: Record<string, string> = {};
  for (const [k, max] of [['url', 600], ['address', 160], ['unit', 20], ['neighborhood', 80], ['borough', 40], ['price', 30], ['oldPrice', 30], ['beds', 10], ['baths', 10], ['sqft', 12], ['propertyType', 40], ['monthlies', 80], ['description', 8000], ['agentNote', 600]] as const) {
    listing[k] = k === 'description' || k === 'agentNote' ? text(l[k], max) : line(l[k], max);
  }
  if (listing.url && !/^https:\/\//i.test(listing.url)) listing.url = '';
  const photos = (Array.isArray(b.photos) ? b.photos : []).map((p) => {
    if (!isObject(p)) return null;
    const url = httpsUrl(p.url);
    const role = p.role === 'hero' || p.role === 'extra' ? p.role : '';
    return url ? { url, role, staged: p.staged === true } : null;
  }).filter((p): p is Blast['photos'][number] => Boolean(p)).slice(0, 40);
  // One hero at most.
  let heroSeen = false;
  for (const p of photos) { if (p.role === 'hero') { if (heroSeen) p.role = 'extra'; heroSeen = true; } }
  const c = isObject(b.copy) ? b.copy : {};
  const iso = isObject(b.iso) ? b.iso : {};
  const isoIn = isObject(iso.input) ? iso.input : {};
  const input: Partial<IsoInput> = { mode: isoIn.mode === 'form' ? 'form' : 'freeform' };
  for (const k of ['freeform', 'clientType', 'qualifiers', 'budget', 'propertyType', 'offMarket', 'timing', 'neighborhoods', 'otherLocation', 'sqft', 'beds', 'baths', 'unitAmenities', 'buildingAmenities', 'dealBreakers', 'subject', 'anythingElse', 'tone'] as const) {
    (input as Record<string, string>)[k] = text(isoIn[k], k === 'freeform' ? 5000 : 800);
  }
  const agents = (Array.isArray(b.agents) ? b.agents : []).map(cleanAgent).filter((a): a is AgentProfile => Boolean(a)).slice(0, 2);
  const blast: Blast = {
    id: prev?.id ?? newId(Date.parse(at)),
    kind,
    status: prev?.status ?? 'draft',
    owner: prev?.owner ?? who.email.toLowerCase(),
    createdAt: prev?.createdAt ?? at,
    updatedAt: at,
    agents,
    listing,
    photos,
    copy: { subject: line(c.subject, 150), preview: line(c.preview, 200), headline: line(c.headline, 120), body: text(c.body, 4000) },
    openHouses: (Array.isArray(b.openHouses) ? b.openHouses : []).map((o) => (isObject(o) ? {
      date: /^\d{4}-\d{2}-\d{2}$/.test(line(o.date, 10)) ? line(o.date, 10) : '',
      start: /^\d{2}:\d{2}$/.test(line(o.start, 5)) ? line(o.start, 5) : '',
      end: /^\d{2}:\d{2}$/.test(line(o.end, 5)) ? line(o.end, 5) : '',
      note: line(o.note, 80),
    } : null)).filter((o): o is Blast['openHouses'][number] => Boolean(o && (o.date || o.start))).slice(0, 6),
    iso: {
      input,
      intro: text(iso.intro, 600),
      criteria: (Array.isArray(iso.criteria) ? iso.criteria : []).map((x) => (isObject(x) ? { label: line(x.label, 60), value: text(x.value, 600) } : null))
        .filter((x): x is { label: string; value: string } => Boolean(x && (x.label || x.value))).slice(0, 14),
      closing: text(iso.closing, 400),
      signoff: text(iso.signoff, 120),
    },
    custom: { description: text(isObject(b.custom) ? b.custom.description : '', 4000) },
    audience: prev?.audience ?? { segments: [], premium: false, count: null, staticSegmentId: null, override: null },
    mailchimp: prev?.mailchimp ?? { campaignId: null, webId: null, sender: null, testedAt: null, pushedAt: null },
    sendAt: prev?.sendAt ?? null,
    changedAt: prev?.changedAt ?? at,
    history: prev?.history ?? [],
  };
  // An admin's override (brief §7): only an admin may set or clear it.
  if (isAdmin(who) && 'override' in (isObject(b.audience) ? b.audience : {})) {
    const o = isObject(b.audience) ? b.audience.override : null;
    if (isObject(o)) {
      const segId = Number(o.segmentId);
      const next = { segmentId: Number.isInteger(segId) && segId > 0 ? segId : null, exclude: emails(o.exclude), add: emails(o.add), by: who.email, at };
      const was = blast.audience.override;
      if (!was || JSON.stringify([was.segmentId, was.exclude, was.add]) !== JSON.stringify([next.segmentId, next.exclude, next.add])) {
        blast.audience = { ...blast.audience, override: next };
        blast.history = [...blast.history, { at, by: who.email, what: `Audience override: ${next.segmentId ? 'segment ' + next.segmentId : 'default segment'}${next.exclude.length ? `, ${next.exclude.length} excluded` : ''}${next.add.length ? `, ${next.add.length} added` : ''}.` }];
      }
    } else if (o === null && blast.audience.override) {
      blast.audience = { ...blast.audience, override: null };
      blast.history = [...blast.history, { at, by: who.email, what: 'Audience override removed.' }];
    }
  }
  // Content changed: a test sent before it no longer counts.
  if (prev && renderBlast(prev) !== renderBlast(blast)) blast.changedAt = at;
  return blast;
}

interface Summary { id: string; kind: string; status: BlastStatus; owner: string; agents: string[]; title: string; subject: string; sendAt: string | null; updatedAt: string; hero: string | null }

const summarize = (b: Blast): Summary => ({
  id: b.id, kind: b.kind, status: b.status, owner: b.owner, agents: b.agents.map((a) => a.name),
  title: b.kind === 'iso' || b.kind === 'custom' ? (b.copy.subject || KINDS[b.kind].label) : (addressLine(b.listing) || 'New blast'),
  subject: b.copy.subject, sendAt: b.sendAt, updatedAt: b.updatedAt, hero: b.photos.find((p) => p.role === 'hero')?.url ?? null,
});

async function writeBlast(store: BlastBlobs, b: Blast): Promise<void> {
  await store.set(`b/${b.id}`, JSON.stringify(b));
  const index = await readJson<Summary[]>(store, INDEX, []);
  const next = [summarize(b), ...index.filter((s) => s.id !== b.id)].slice(0, 2000);
  await store.set(INDEX, JSON.stringify(next));
}

async function readBlast(store: BlastBlobs, id: string): Promise<Blast | null> {
  if (!/^[a-z0-9]{6,20}$/.test(id)) return null;
  return readJson<Blast | null>(store, `b/${id}`, null);
}

const mayOpen = (u: BlastUser, b: Blast) => isAdmin(u) || b.owner === u.email.toLowerCase() || b.agents.some((a) => a.email === u.email.toLowerCase());

const log = (b: Blast, at: string, by: string, what: string) => { b.history = [...b.history, { at, by, what }].slice(-100); };

/* ───────────────────────────── Mailchimp steps ───────────────────────────── */

function needMailchimp(deps: BlastDeps): Mailchimp {
  if (!deps.mailchimp) throw new BlastError(503, 'mailchimp_not_configured', "Mailchimp isn't connected here yet (MAILCHIMP_API_KEY in Netlify).");
  return deps.mailchimp;
}

function mcMessage(e: unknown): string {
  if (e instanceof MailchimpError) return [e.detail, ...e.errors.map((x) => [x.field, x.message].filter(Boolean).join(': '))].filter(Boolean).join(' ');
  return e instanceof Error ? e.message : String(e);
}

/** The recipients for this blast: one saved segment, or a static segment made for it. */
async function recipients(mc: Mailchimp, b: Blast, s: Settings): Promise<{ recipients: Recipients; count: number; note: string | null }> {
  const auto = audienceFor(b, s);
  b.audience.segments = auto.segments;
  b.audience.premium = auto.premium;
  const o = b.audience.override;
  const ids = o?.segmentId ? [o.segmentId] : auto.segments.map((k) => s.segments[k]!.id!).filter(Boolean);
  if (!ids.length) throw new BlastError(409, 'no_audience', 'No audience is set for this kind of blast. Ask Kimani to set its segment.');
  if (ids.length === 1 && !o?.exclude.length && !o?.add.length) {
    const count = await mc.segmentCount(s.listId, ids[0]!);
    return { recipients: { list_id: s.listId, segment_opts: { saved_segment_id: ids[0]! } }, count, note: null };
  }
  // Several segments, or people excluded or added: a static segment of exactly these people.
  const members = new Set<string>();
  for (const id of ids) for (const e of await mc.segmentMembers(s.listId, id)) members.add(e);
  for (const e of o?.exclude ?? []) members.delete(e);
  for (const e of o?.add ?? []) members.add(e);
  const list = [...members];
  if (!list.length) throw new BlastError(409, 'empty_audience', 'That audience has nobody in it.');
  const seg = await mc.staticSegment(s.listId, `Studio blast ${b.id}`, list, b.audience.staticSegmentId);
  b.audience.staticSegmentId = seg.id;
  const missing = list.length - seg.count;
  return {
    recipients: { list_id: s.listId, segment_opts: { saved_segment_id: seg.id } },
    count: seg.count,
    note: missing > 0 ? `${missing} of the people added aren't subscribed to the list, so they won't get it.` : null,
  };
}

const DOMAIN_KEY = 'domains';
/** Whether Mailchimp takes this sender: its domain is verified (brief §8). Kept a day. */
async function senderOk(mc: Mailchimp, store: BlastBlobs, email: string, now: number): Promise<boolean> {
  const domain = email.split('@')[1] ?? '';
  let cached = await readJson<{ at: number; ok: string[] } | null>(store, DOMAIN_KEY, null);
  if (!cached || now - cached.at > 86400e3) {
    const list = await mc.verifiedDomains().catch(() => null);
    if (!list) return true; // can't tell: try the agent, the checklist catches a refusal
    cached = { at: now, ok: list.filter((d) => d.verified).map((d) => d.domain.toLowerCase()) };
    await store.set(DOMAIN_KEY, JSON.stringify(cached));
  }
  return cached.ok.includes(domain);
}

async function agentRecord(store: BlastBlobs, email: string): Promise<{ phone?: string; sender?: string }> {
  return readJson(store, `agent/${email}`, {});
}

async function settingsFor(b: Blast, deps: BlastDeps, s: Settings, at: string, who: string) {
  const mc = needMailchimp(deps);
  const agents = agentsOf(b) as AgentProfile[];
  const lead = agents[0]!;
  let sender: 'agent' | 'fallback' = 'agent';
  if (!(await senderOk(mc, deps.store, lead.email, deps.now()))) {
    sender = 'fallback';
    const rec = await agentRecord(deps.store, lead.email);
    if (rec.sender !== 'needs verification') {
      await deps.store.set(`agent/${lead.email}`, JSON.stringify({ ...rec, sender: 'needs verification' }));
      await deps.notify({ subject: `Mailchimp sender: ${lead.email} needs verifying`, text: `${lead.name}'s blast is going out from ${s.fallbackReplyTo} with their name, because Mailchimp doesn't accept ${lead.email} as a sender yet. Verify the address or its domain in Mailchimp.`, link: `${deps.siteUrl}/tools/blasts/?id=${b.id}` });
    }
    log(b, at, who, `Sent from ${s.fallbackReplyTo}: Mailchimp doesn't take ${lead.email} as a sender yet. Kimani was told.`);
  }
  return {
    sender,
    settings: {
      subject_line: b.copy.subject,
      preview_text: b.copy.preview,
      title: campaignTitle(b),
      from_name: `${agents.map((a) => a.name).join(' & ')} - Casa Blanca`.slice(0, 100),
      reply_to: sender === 'agent' ? lead.email : s.fallbackReplyTo,
      ...((b.kind === 'iso' ? s.folders.iso : s.folders.property) ? { folder_id: b.kind === 'iso' ? s.folders.iso : s.folders.property } : {}),
    },
  };
}

/** Creates or updates the campaign, puts the HTML on it, and returns the recipient count. */
async function push(b: Blast, deps: BlastDeps, s: Settings, at: string, who: string): Promise<{ count: number; note: string | null }> {
  const mc = needMailchimp(deps);
  const aud = await recipients(mc, b, s);
  const { sender, settings } = await settingsFor(b, deps, s, at, who);
  try {
    if (b.mailchimp.campaignId) {
      await mc.updateCampaign(b.mailchimp.campaignId, aud.recipients, settings);
    } else {
      const c = await mc.createCampaign(aud.recipients, settings);
      b.mailchimp.campaignId = c.id;
      b.mailchimp.webId = c.web_id ?? null;
      log(b, at, who, 'Draft made in Mailchimp.');
    }
    await mc.setContent(b.mailchimp.campaignId!, renderBlast(b));
  } catch (e) {
    throw new BlastError(502, 'mailchimp_failed', `Mailchimp said: ${mcMessage(e)}`);
  }
  b.mailchimp.sender = sender;
  b.mailchimp.pushedAt = at;
  b.audience.count = aud.count;
  return aud;
}

async function sendTest(b: Blast, deps: BlastDeps, at: string, who: string, to: string[]): Promise<void> {
  const mc = needMailchimp(deps);
  try { await mc.test(b.mailchimp.campaignId!, to); } catch (e) { throw new BlastError(502, 'test_failed', `The test didn't send. Mailchimp said: ${mcMessage(e)}`); }
  b.mailchimp.testedAt = at;
  log(b, at, who, `Test sent to ${to.join(', ')}.`);
}

function problems(b: Blast, now: number): void {
  const list = checkBlast(b, now);
  if (list.length) throw new BlastError(422, 'not_ready', 'Fix these first.', { problems: list });
}

/** A send time on Mailchimp's quarter hours, at least 15 minutes away. */
function sendTimeFrom(v: unknown, now: number): number {
  const t = Date.parse(line(v, 40));
  if (!Number.isFinite(t)) throw new BlastError(400, 'bad_time', 'Pick a send time.');
  const slot = toSlot(t);
  if (slot < now + 15 * 60000) throw new BlastError(400, 'too_soon', 'Pick a time at least 15 minutes from now.');
  if (slot > now + 60 * 86400e3) throw new BlastError(400, 'too_far', 'Pick a time within the next 60 days.');
  return slot;
}

async function schedule(b: Blast, deps: BlastDeps, s: Settings, when: number, at: string, who: string): Promise<void> {
  const mc = needMailchimp(deps);
  const check = await mc.checklist(b.mailchimp.campaignId!).catch(() => null);
  if (check && !check.ready) {
    const senderIssue = check.items.some((i) => /reply|from|sender|domain/i.test(i.heading + ' ' + i.details));
    if (senderIssue && b.mailchimp.sender === 'agent') {
      // Mailchimp won't send from the agent: fall back to Casa's address and tell Kimani (brief §8).
      const lead = agentsOf(b)[0] as AgentProfile;
      await deps.store.set(`agent/${lead.email}`, JSON.stringify({ ...(await agentRecord(deps.store, lead.email)), sender: 'needs verification' }));
      await deps.store.set(DOMAIN_KEY, JSON.stringify({ at: deps.now(), ok: [] }));
      await push(b, deps, s, at, who);
    } else {
      throw new BlastError(409, 'mailchimp_not_ready', `Mailchimp won't send it yet: ${check.items.map((i) => i.heading + (i.details ? ' (' + i.details + ')' : '')).join('; ')}`);
    }
  }
  try { await mc.schedule(b.mailchimp.campaignId!, new Date(when)); } catch (e) { throw new BlastError(502, 'schedule_failed', `Mailchimp didn't schedule it: ${mcMessage(e)}`); }
  b.status = 'scheduled';
  b.sendAt = new Date(when).toISOString();
}

/** A scheduled blast whose time has passed: ask Mailchimp whether it went. */
async function refresh(b: Blast, deps: BlastDeps): Promise<boolean> {
  if (b.status !== 'scheduled' || !b.sendAt || Date.parse(b.sendAt) > deps.now() || !deps.mailchimp || !b.mailchimp.campaignId) return false;
  const c = await deps.mailchimp.getCampaign(b.mailchimp.campaignId).catch(() => null);
  if (c && (c.status === 'sent' || c.status === 'sending')) { b.status = 'sent'; return true; }
  return false;
}

const nyTime = (iso: string) => new Date(iso).toLocaleString('en-US', { timeZone: 'America/New_York', weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

/* ───────────────────────────── the handler ───────────────────────────── */

async function body(req: Request): Promise<Record<string, unknown>> {
  const b = await req.json().catch(() => null);
  return isObject(b) ? b : {};
}

export async function handleBlasts(req: Request, deps: BlastDeps): Promise<Response> {
  try {
    const url = new URL(req.url);
    const q = (k: string) => url.searchParams.get(k);
    const user = await deps.user(req);
    const me = user.email.trim().toLowerCase();
    const admin = isAdmin(user);
    const at = new Date(deps.now()).toISOString();
    const settings = await readSettings(deps.store);

    if (req.method === 'GET') {
      if (url.searchParams.has('me')) {
        const card = await deps.agentCard(me).catch(() => null);
        const saved = await agentRecord(deps.store, me);
        return json({
          you: { email: me, name: user.name, admin },
          agent: card ? { ...card, phone: card.phone || saved.phone || '' } : (saved.phone ? { name: user.name ?? '', title: '', email: me, phone: saved.phone, photo: '' } : null),
          configured: { mailchimp: Boolean(deps.mailchimp) },
          settings: admin ? settings : { premiumThreshold: settings.premiumThreshold, sendTime: settings.sendTime, requireTest: settings.requireTest },
          defaultSendAt: new Date(defaultSendTime(deps.now(), settings.sendTime)).toISOString(),
        });
      }
      if (q('read')) {
        const job = await readJson<Record<string, unknown> | null>(deps.store, `read/${line(q('read'), 40)}`, null);
        if (!job) return json({ status: 'queued' });
        if (job.owner !== me && !admin) throw new BlastError(404, 'no_read');
        return json(job);
      }
      if (url.searchParams.has('agents')) {
        const term = line(q('agents'), 60).toLowerCase();
        const all = await deps.roster();
        const hits = all.filter((a) => a.email && (a.name.toLowerCase().includes(term) || a.email.includes(term))).slice(0, 12);
        return json({ agents: hits.map((a) => ({ name: a.name, email: a.email })) });
      }
      if (q('agent')) {
        const card = await deps.agentCard(emailOf(q('agent')));
        if (!card) throw new BlastError(404, 'no_agent', "That agent isn't in the roster.");
        const saved = await agentRecord(deps.store, card.email);
        return json({ agent: { ...card, phone: card.phone || saved.phone || '' } });
      }
      if (url.searchParams.has('notices')) {
        if (!admin) throw new BlastError(403, 'admins_only');
        return json({ notices: await readJson(deps.store, NOTICES, []) });
      }
      if (url.searchParams.has('segments')) {
        if (!admin) throw new BlastError(403, 'admins_only');
        const mc = needMailchimp(deps);
        return json({ segments: await mc.segments(settings.listId).catch((e) => { throw new BlastError(502, 'mailchimp_failed', mcMessage(e)); }) });
      }
      if (url.searchParams.has('reference')) {
        // An admin's look at a sent campaign's HTML (brief §4: start each template from a real one).
        if (!admin) throw new BlastError(403, 'admins_only');
        const mc = needMailchimp(deps);
        const ref = line(q('reference'), 120);
        if (/^[a-f0-9]{10}$/.test(ref)) return new Response(await mc.getContent(ref), { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
        return json({ campaigns: await mc.findCampaigns(ref) });
      }
      if (q('id')) {
        const b = await readBlast(deps.store, line(q('id'), 20));
        if (!b || !mayOpen(user, b)) throw new BlastError(404, 'no_blast', "That blast isn't here.");
        if (await refresh(b, deps)) await writeBlast(deps.store, b);
        return json({ blast: b, problems: checkBlast(b, deps.now()) });
      }
      const index = await readJson<Summary[]>(deps.store, INDEX, []);
      const mine = admin && q('all') ? index : index.filter((s) => s.owner === me);
      return json({ blasts: mine.slice(0, 200) });
    }

    if (req.method !== 'POST') throw new BlastError(405, 'method_not_allowed');
    const b = await body(req);
    const action = line(b.action, 20);

    if (action === 'settings') {
      if (!admin) throw new BlastError(403, 'admins_only');
      const next = cleanSettings(isObject(b.settings) ? b.settings : {}, settings);
      await deps.store.set(SETTINGS, JSON.stringify(next));
      return json({ settings: next });
    }

    if (action === 'phone') {
      const phone = line(b.phone, 30);
      if (phone.replace(/\D/g, '').length < 10) throw new BlastError(400, 'bad_phone', 'That phone number looks short.');
      const rec = await agentRecord(deps.store, me);
      await deps.store.set(`agent/${me}`, JSON.stringify({ ...rec, phone }));
      return json({ ok: true });
    }

    if (action === 'upload') {
      // An off-market photo, already resized to about 1200px by the page, into Mailchimp's File Manager.
      const mc = needMailchimp(deps);
      const data = typeof b.data === 'string' ? b.data.replace(/^data:image\/(jpeg|png);base64,/, '') : '';
      if (!data || !/^[A-Za-z0-9+/=]+$/.test(data)) throw new BlastError(400, 'bad_image', 'That image could not be read.');
      if (data.length > 4_000_000) throw new BlastError(413, 'too_big', 'That image is too big (keep it under about 3 MB).');
      const name = `studio-${Date.now().toString(36)}-${line(b.name, 60).replace(/[^\w.-]+/g, '-').replace(/\.(png|jpe?g|webp|heic)$/i, '') || 'photo'}.jpg`;
      try { return json({ url: await mc.uploadFile(name, data, settings.fileFolder || null) }); } catch (e) { throw new BlastError(502, 'upload_failed', `Mailchimp didn't take the photo: ${mcMessage(e)}`); }
    }

    if (action === 'write') {
      // Claude writes the words; nothing is saved here.
      const draft = cleanBlast(isObject(b.blast) ? b.blast : {}, null, user, at);
      let model: CopyModel;
      try { model = deps.model(); } catch { throw new BlastError(503, 'writer_not_configured', 'The writer has no API key here.'); }
      try {
        if (draft.kind === 'iso') {
          const lead = agentsOf(draft)[0] as AgentProfile | undefined;
          const iso = await writeIso(model, { ...(draft.iso.input as IsoInput), agentName: agentsOf(draft).map((a: AgentProfile) => a.name).join(' and ') || lead?.name || user.name || '' });
          return json({ copy: { subject: iso.subject, preview: iso.preview }, iso: { intro: iso.intro, criteria: iso.criteria, closing: iso.closing, signoff: iso.signoff } });
        }
        if (!KINDS[draft.kind].property) throw new BlastError(400, 'nothing_to_write');
        if (!draft.listing.address && !draft.listing.description) throw new BlastError(400, 'no_listing', 'Fill in the listing first.');
        return json({ copy: await writePropertyCopy(model, { kind: draft.kind, listing: draft.listing, openHouses: draft.openHouses, agentNote: draft.listing.agentNote }) });
      } catch (e) {
        if (e instanceof BlastError) throw e;
        throw new BlastError(502, 'writer_failed', 'The writer had a problem. Try again, or write it yourself.');
      }
    }

    // The rest act on one blast.
    const id = line(b.id ?? (isObject(b.blast) ? b.blast.id : ''), 20);
    const prev = id ? await readBlast(deps.store, id) : null;
    if (id && (!prev || !mayOpen(user, prev))) throw new BlastError(404, 'no_blast', "That blast isn't here.");
    if (prev && (prev.status === 'sent' || prev.status === 'cancelled') && action !== 'duplicate') {
      throw new BlastError(409, 'closed', prev.status === 'sent' ? 'This blast has gone out; it can only be copied.' : 'This blast was cancelled; copy it to start again.');
    }

    if (action === 'duplicate') {
      if (!prev) throw new BlastError(404, 'no_blast');
      const copy: Blast = {
        ...structuredClone(prev), id: newId(deps.now()), status: 'draft', owner: me, createdAt: at, updatedAt: at, changedAt: at, sendAt: null,
        audience: { ...prev.audience, staticSegmentId: null, count: null, override: admin ? prev.audience.override : null },
        mailchimp: { campaignId: null, webId: null, sender: null, testedAt: null, pushedAt: null },
        history: [{ at, by: me, what: `Copied from ${prev.id}.` }],
      };
      await writeBlast(deps.store, copy);
      return json({ blast: copy, problems: checkBlast(copy, deps.now()) });
    }

    if (action === 'save' || action === 'draft' || action === 'custom') {
      const blast = cleanBlast(isObject(b.blast) ? b.blast : {}, prev, user, at);
      if (!prev) log(blast, at, me, 'Started.');

      if (action === 'custom') {
        if (!blast.custom.description) throw new BlastError(422, 'not_ready', 'Describe what you need.', { problems: [{ field: 'custom.description', message: 'Describe what you need.' }] });
        blast.status = 'requested';
        log(blast, at, me, 'Sent to Kimani as a custom request.');
        await writeBlast(deps.store, blast);
        await deps.notify({
          subject: `Custom blast request from ${user.name || me}`,
          text: `${user.name || me} asked for a blast that doesn't fit a template:\n\n${blast.custom.description}\n\nEverything they filled in is saved on the blast.`,
          link: `${deps.siteUrl}/tools/blasts/?id=${blast.id}`,
        });
        return json({ blast });
      }

      if (action === 'save' && !blast.mailchimp.campaignId) {
        await writeBlast(deps.store, blast);
        return json({ blast, problems: checkBlast(blast, deps.now()) });
      }

      // A draft (first time), or saving changes to one that's in Mailchimp: checks, push, test.
      problems(blast, deps.now());
      const wasScheduled = blast.status === 'scheduled' && blast.mailchimp.campaignId;
      if (wasScheduled) {
        try { await needMailchimp(deps).unschedule(blast.mailchimp.campaignId!); } catch (e) { throw new BlastError(502, 'unschedule_failed', `Mailchimp didn't unschedule it: ${mcMessage(e)}`); }
        blast.status = 'tested';
        log(blast, at, me, 'Unscheduled to save changes.');
      }
      const aud = await push(blast, deps, settings, at, me);
      const changed = !prev || blast.changedAt === at || !blast.mailchimp.testedAt;
      if (action === 'draft' || changed) {
        // Brief §8.2: every draft gets a test to the agent(s) before it can be scheduled.
        await sendTest(blast, deps, at, me, [...new Set<string>((agentsOf(blast) as AgentProfile[]).map((a) => a.email).concat(me))]);
      }
      if (blast.status === 'draft') blast.status = 'tested';
      if (wasScheduled && blast.sendAt) {
        const when = Math.max(Date.parse(blast.sendAt), toSlot(deps.now() + 15 * 60000));
        await schedule(blast, deps, settings, when, at, me);
        log(blast, at, me, `Saved and scheduled again for ${nyTime(blast.sendAt!)}.`);
      } else {
        log(blast, at, me, action === 'draft' ? 'Draft ready.' : 'Changes saved to Mailchimp.');
      }
      await writeBlast(deps.store, blast);
      return json({ blast, count: aud.count, note: aud.note, problems: [] });
    }

    if (!prev) throw new BlastError(404, 'no_blast', "That blast isn't here.");
    const blast = prev;

    if (action === 'test') {
      if (!blast.mailchimp.campaignId) throw new BlastError(409, 'no_draft', 'Make the draft first.');
      await sendTest(blast, deps, at, me, [...new Set<string>((agentsOf(blast) as AgentProfile[]).map((a) => a.email).concat(me))]);
      await writeBlast(deps.store, blast);
      return json({ blast });
    }

    if (action === 'schedule') {
      if (!blast.mailchimp.campaignId) throw new BlastError(409, 'no_draft', 'Make the draft first.');
      problems(blast, deps.now());
      if (b.confirm !== true) throw new BlastError(400, 'confirm', 'Confirm the send first.');
      if (settings.requireTest && !admin && (!blast.mailchimp.testedAt || blast.mailchimp.testedAt < blast.changedAt)) {
        throw new BlastError(409, 'needs_test', 'Send yourself a test of this version first.');
      }
      const when = sendTimeFrom(b.sendAt, deps.now());
      if (blast.status === 'scheduled') {
        try { await needMailchimp(deps).unschedule(blast.mailchimp.campaignId); } catch (e) { throw new BlastError(502, 'unschedule_failed', mcMessage(e)); }
      }
      await schedule(blast, deps, settings, when, at, me);
      log(blast, at, me, `Scheduled for ${nyTime(blast.sendAt!)} to ${blast.audience.count ?? '?'} people.`);
      await writeBlast(deps.store, blast);
      // FYI only (brief §8.5): Kimani doesn't have to do anything.
      await deps.notify({
        subject: `Blast scheduled: ${blast.copy.subject}`,
        text: `${agentsOf(blast).map((a: AgentProfile) => a.name).join(' & ')} scheduled "${blast.copy.subject}" for ${nyTime(blast.sendAt!)} (New York) to ${blast.audience.count ?? '?'} people${blast.audience.premium ? ', Premium agents included' : ''}${blast.audience.override ? ' (audience changed by an admin)' : ''}.`,
        link: `${deps.siteUrl}/tools/blasts/?id=${blast.id}`,
      }).catch(() => undefined);
      return json({ blast });
    }

    if (action === 'unschedule') {
      if (blast.status !== 'scheduled') throw new BlastError(409, 'not_scheduled', "It isn't scheduled.");
      try { await needMailchimp(deps).unschedule(blast.mailchimp.campaignId!); } catch (e) { throw new BlastError(502, 'unschedule_failed', mcMessage(e)); }
      blast.status = 'tested';
      blast.sendAt = null;
      log(blast, at, me, 'Unscheduled.');
      await writeBlast(deps.store, blast);
      return json({ blast });
    }

    if (action === 'cancel') {
      const mc = deps.mailchimp;
      if (blast.mailchimp.campaignId && mc) {
        try {
          if (blast.status === 'scheduled') await mc.unschedule(blast.mailchimp.campaignId);
          await mc.remove(blast.mailchimp.campaignId);
        } catch (e) {
          if (!(e instanceof MailchimpError && e.status === 404)) throw new BlastError(502, 'cancel_failed', `Mailchimp didn't cancel it: ${mcMessage(e)}`);
        }
      }
      blast.status = 'cancelled';
      blast.mailchimp.campaignId = null;
      log(blast, at, me, 'Cancelled.');
      await writeBlast(deps.store, blast);
      return json({ blast });
    }

    throw new BlastError(400, 'unknown_action');
  } catch (e) {
    if (e instanceof BlastError) return json({ error: e.code, message: e.message, ...e.extra }, e.status);
    const status = (e as { status?: number }).status;
    const code = (e as { code?: string }).code;
    if (typeof status === 'number' && status >= 400 && status < 600) return json({ error: code ?? 'error', message: (e as Error).message }, status);
    console.error('blasts:', e);
    return json({ error: 'server_error', message: 'Something went wrong. Try again.' }, 500);
  }
}

/** Keeps the last 100 notices for the admin view. */
export async function recordNotice(store: BlastBlobs, n: Notice, at: string, sent: boolean): Promise<void> {
  const list = await readJson<(Notice & { at: string; sent: boolean })[]>(store, NOTICES, []);
  await store.set(NOTICES, JSON.stringify([{ ...n, at, sent }, ...list].slice(0, 100)));
}
