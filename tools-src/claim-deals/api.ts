// /api/claim-deals — the StreetEasy deals waiting to be claimed, and their history.
//
// From the call with Erez and Derek, 2026-12-16 (docs/claim-deals/README.md): when a deal closes, Casa's
// server emails "Deal <id> is complete. <address>". The deal then has to be claimed by hand on its
// StreetEasy closing page, in the agent's account: StreetEasy puts a "Press & Hold" bot check on the final
// click, so nothing here ever clicks it. A person (the VA, or Derek) claims it and marks it claimed on the
// Studio page; a check about 48 hours later confirms the agent is still on the closing page, because a
// listing agent can remove them and StreetEasy says nothing.
//
// What this keeps, per deal: the facts from the closing email, the closing page's link once found, where
// it stands (waiting → ready → claimed → verified or rejected, or dropped), and every change with who and
// when, so the page can show how long each one waited.
//
// SECURITY
//   The page and the reads need the Studio sign-in and either the Studio team or an email on the
//   claimers list (the VA: she gets this page and nothing else of the team's). Claimers can mark a deal
//   claimed, add the link, add a note or say it isn't claimable yet; the rest (verify, reject, drop,
//   reopen, the claimers list) is the team's. Closing emails come in from Make with a shared secret
//   (CLAIM_DEALS_SECRET, the x-claim-secret header), never from the page. Nothing here holds or shows
//   an agent's password.

export const CLAIMS_STORE = 'cb-claim-deals';

/** The old dev sign-in's list, as assets/studio-auth.js keeps it. */
export const TEAM_EMAILS = ['creative@email.casa-blanca.com', 'creative@casa-blanca.com', 'derek@casa-blanca.com', 'd.prestly@casa-blanca.com', 'emma@casa-blanca.com', 'erez@casa-blanca.com'];

export interface ClaimUser { email: string; role: string; guest: boolean; team?: boolean }
export const isTeam = (u: ClaimUser) => u.team === true || u.role === 'admin' || u.guest || TEAM_EMAILS.includes(u.email.trim().toLowerCase());

/** The part of a Blobs store this uses. */
export interface ClaimBlobs {
  get(key: string, opts: { type: 'text' }): Promise<string | null>;
  set(key: string, value: string): Promise<unknown>;
}

export interface ClaimDeps {
  /** The signed-in user; throws an error with status/code (401/403/503) when there's none. */
  user(req: Request): Promise<ClaimUser>;
  store: ClaimBlobs;
  now: () => number;
  /** CLAIM_DEALS_SECRET: what Make sends with a closing email. Unset, the ingest door is shut. */
  secret: string | undefined;
}

export class ClaimError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message?: string) { super(message ?? code); this.status = status; this.code = code; }
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
});
const isObject = (v: unknown): v is Record<string, unknown> => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
/** Plain text: controls and angle brackets out, spaces collapsed, trimmed, capped. */
export const text = (v: unknown, max = 200): string =>
  (typeof v === 'string' ? v : '').replace(/[\u0000-\u001F\u007F-\u009F<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

/* ───────────────────────────── the record ───────────────────────────── */

/**
 * waiting   closed, but StreetEasy's closing page isn't claimable yet (or not found yet)
 * ready     the closing page is found and can be claimed: the VA's turn
 * claimed   a person claimed it on StreetEasy
 * verified  the agent was still on the closing page at the check
 * rejected  the agent was gone at the check: the listing agent removed them. Not fought (Erez, 12-16)
 * dropped   not ours to claim, or given up on
 */
export const STATES = ['waiting', 'ready', 'claimed', 'verified', 'rejected', 'dropped'] as const;
export type ClaimState = (typeof STATES)[number];

export interface ClaimEvent { at: string; by: string; state: ClaimState | null; note: string }

export interface Deal {
  /** Casa's deal number from the closing email ("Deal 109529 is complete"), or m<random> for one added by hand. */
  id: string;
  /** The street address with the unit, as the email gives it: "625 New York Ave., #5C". */
  address: string;
  unit: string;
  neighborhood: string;
  borough: string;
  zip: string;
  /** "Agent on the deal": the account it's claimed in. */
  agent: string;
  price: number | null;
  /** The date the email says the deal completed, YYYY-MM-DD. */
  closedOn: string | null;
  closingUrl: string | null;
  state: ClaimState;
  /** When it entered its current state. */
  since: string;
  createdAt: string;
  updatedAt: string;
  claimedAt: string | null;
  claimedBy: string | null;
  history: ClaimEvent[];
}

const ID_RE = /^(?:\d{3,9}|m[a-f0-9]{12})$/;
const INDEX = 'index';
const CLAIMERS = 'claimers';
const MAX_DEALS = 2000;
const MAX_HISTORY = 100;
const MAX_BODY = 200_000;
const EMAIL_RE = /^[^\s@<>]+@[^\s@<>]+\.[a-z]{2,}$/i;

/** A StreetEasy page, and only that: https, streeteasy.com, no credentials in it. */
export function closingUrl(v: unknown): string | null {
  const s = typeof v === 'string' ? v.trim() : '';
  if (!s) return null;
  let u: URL;
  try { u = new URL(s); } catch { throw new ClaimError(400, 'bad_url', 'That isn’t a link.'); }
  if (u.protocol !== 'https:' || !/(^|\.)streeteasy\.com$/i.test(u.hostname) || u.username || u.password) {
    throw new ClaimError(400, 'bad_url', 'The closing page has to be a streeteasy.com link.');
  }
  u.hash = '';
  return u.toString().slice(0, 500);
}

/* ─────────────────────────── the closing email ─────────────────────────── */

export interface ClosingFacts {
  id: string; address: string; unit: string; neighborhood: string; borough: string; zip: string;
  agent: string; price: number | null; closedOn: string | null;
}

/**
 * Reads Casa's closing email. The subject is "Deal 109529 is complete. 625 New York Ave., #5C ,
 * Prospect Lefferts Gardens, Brooklyn, NY, 11225, United States" (with "Fwd: " when Derek forwards one,
 * and folded across lines inside a forward's quoted header); the body has "complete as of 11/17/2026",
 * "Purchase price $572,760" and "Agent on the deal Arianna Fotinos". Returns null for anything else.
 */
export function readClosingEmail(subject: string, body: string): ClosingFacts | null {
  const find = (s: string) => /Deal\s+(\d{3,9})\s+is\s+complete\.\s*([\s\S]+?)(?:,\s*United States)?\s*$/i.exec(s.replace(/\s+/g, ' ').trim());
  // A forward's quoted "Subject:" line is the original; the outer subject has the same, after "Fwd:".
  const quoted = /Subject:\s*(Deal\s+\d{3,9}\s+is\s+complete\.[\s\S]*?)\n\s*(?:To|Date|From|Cc):/i.exec(body)?.[1];
  const m = find(subject) ?? (quoted ? find(quoted) : null);
  if (!m) return null;
  const parts = m[2]!.split(/\s*,\s*/).map((p) => p.trim()).filter(Boolean);
  // From the end: zip, state, borough, neighborhood; what's before them is the street and the unit.
  let zip = '', borough = '', neighborhood = '';
  if (parts.length && /^\d{5}(?:-\d{4})?$/.test(parts[parts.length - 1]!)) zip = parts.pop()!;
  if (parts.length && /^[A-Z]{2}$/.test(parts[parts.length - 1]!)) parts.pop();
  if (parts.length > 2) borough = parts.pop()!;
  if (parts.length > 2 || (parts.length === 2 && !/^#|^(apt|unit)\b/i.test(parts[1]!))) neighborhood = parts.pop()!;
  const unitPart = parts.find((p, i) => i > 0 && /^#|^(apt|unit)\b/i.test(p)) ?? '';
  const unit = unitPart.replace(/^(#|apt\.?|unit)\s*/i, '').trim();
  const address = parts.join(', ');
  const flat = body.replace(/\r/g, '');
  const agent = text(/Agent on the deal[:\s]+([^\n]+)/i.exec(flat)?.[1], 80);
  const priceRaw = /Purchase price[:\s]+\$?\s*([\d,]+(?:\.\d+)?)/i.exec(flat)?.[1];
  const price = priceRaw ? Math.round(Number(priceRaw.replace(/,/g, ''))) : null;
  const d = /complete as of\s+(\d{1,2})\/(\d{1,2})\/(\d{4})/i.exec(flat);
  const closedOn = d ? `${d[3]}-${d[1]!.padStart(2, '0')}-${d[2]!.padStart(2, '0')}` : null;
  return {
    id: m[1]!, address: text(address, 160), unit: text(unit, 20), neighborhood: text(neighborhood, 80),
    borough: text(borough, 40), zip, agent, price: Number.isFinite(price) ? price : null, closedOn,
  };
}

/* ───────────────────────────── storage ───────────────────────────── */

async function readJson<T>(store: ClaimBlobs, key: string, fallback: T): Promise<T> {
  const raw = await store.get(key, { type: 'text' });
  try { return raw ? JSON.parse(raw) as T : fallback; } catch { return fallback; }
}
export const readDeal = (store: ClaimBlobs, id: string) =>
  ID_RE.test(id) ? readJson<Deal | null>(store, `d/${id}`, null) : Promise.resolve(null);

/** Writes the deal, then its line in the index (the whole list, newest change first: what the page reads). */
export async function writeDeal(store: ClaimBlobs, deal: Deal): Promise<void> {
  await store.set(`d/${deal.id}`, JSON.stringify(deal));
  const index = (await readJson<Deal[]>(store, INDEX, [])).filter((d) => d.id !== deal.id);
  index.unshift(deal);
  await store.set(INDEX, JSON.stringify(index.slice(0, MAX_DEALS)));
}
export const readClaimers = async (store: ClaimBlobs) =>
  (await readJson<unknown>(store, CLAIMERS, [])) as string[];

function event(deal: Deal, at: string, by: string, state: ClaimState | null, note: string): Deal {
  const changed = state !== null && state !== deal.state;
  return {
    ...deal,
    ...(changed ? { state: state!, since: at } : {}),
    updatedAt: at,
    history: [...deal.history, { at, by, state: changed ? state : null, note: text(note, 500) }].slice(-MAX_HISTORY),
  };
}

/** A new deal from a closing email's facts (or the page's form): waiting until its closing page is found. */
export function newDeal(f: ClosingFacts, at: string, by: string, url: string | null = null): Deal {
  const deal: Deal = {
    ...f, closingUrl: url, state: url ? 'ready' : 'waiting', since: at, createdAt: at, updatedAt: at,
    claimedAt: null, claimedBy: null, history: [],
  };
  return { ...deal, history: [{ at, by, state: deal.state, note: by === 'closing email' ? 'Closing email received.' : 'Added by hand.' }] };
}

/* ───────────────────────────── handler ───────────────────────────── */

/** What a claimer (not the team) may do. */
const CLAIMER_ACTIONS = new Set(['claimed', 'link', 'note', 'waiting']);

export async function handleClaims(req: Request, deps: ClaimDeps): Promise<Response> {
  try {
    const url = new URL(req.url);
    const at = new Date(deps.now()).toISOString();

    // Make posts each closing email here: { subject, text }, with the shared secret. Idempotent by deal number.
    if (req.method === 'POST' && url.searchParams.has('ingest')) {
      const given = req.headers.get('x-claim-secret') ?? '';
      if (!deps.secret || !safeEqual(given, deps.secret)) throw new ClaimError(401, 'bad_secret');
      const b = await body(req);
      const facts = readClosingEmail(typeof b.subject === 'string' ? b.subject : '', typeof b.text === 'string' ? b.text : '');
      if (!facts) return json({ ok: true, skipped: 'not a closing email' });
      const had = await readDeal(deps.store, facts.id);
      if (had) return json({ ok: true, deal: had.id, existing: true });
      const deal = newDeal(facts, at, 'closing email');
      await writeDeal(deps.store, deal);
      return json({ ok: true, deal: deal.id, created: true });
    }

    const user = await deps.user(req);
    const email = user.email.trim().toLowerCase();
    const team = isTeam(user);
    const claimers = await readClaimers(deps.store);
    if (!team && !claimers.includes(email)) throw new ClaimError(403, 'not_allowed', 'Claim Deals is for the Studio team and the people who claim deals.');

    if (req.method === 'GET') {
      const deals = await readJson<Deal[]>(deps.store, INDEX, []);
      return json({ deals, claimers: team ? claimers : undefined, you: { email, team } });
    }
    if (req.method !== 'POST') throw new ClaimError(405, 'method_not_allowed');

    const b = await body(req);
    const action = typeof b.action === 'string' ? b.action : '';
    if (!team && !CLAIMER_ACTIONS.has(action)) throw new ClaimError(403, 'team_only', 'Only the Studio team can do that.');

    if (action === 'claimers') {
      const list = Array.isArray(b.emails) ? b.emails : [];
      const clean = [...new Set(list.map((e) => text(e, 120).toLowerCase()).filter((e) => EMAIL_RE.test(e)))].slice(0, 20);
      await deps.store.set(CLAIMERS, JSON.stringify(clean));
      return json({ claimers: clean });
    }

    if (action === 'add') {
      const link = closingUrl(b.closingUrl);
      const address = text(b.address, 160);
      if (!address) throw new ClaimError(400, 'no_address', 'A deal needs its address.');
      const given = text(b.id, 12);
      const id = given ? given : `m${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
      if (!ID_RE.test(id)) throw new ClaimError(400, 'bad_id', 'The deal number is the digits from the closing email.');
      if (await readDeal(deps.store, id)) throw new ClaimError(409, 'exists', `Deal ${id} is already on the list.`);
      const priceN = Number(String(b.price ?? '').replace(/[$,\s]/g, ''));
      const closedOn = typeof b.closedOn === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(b.closedOn) ? b.closedOn : null;
      const deal = newDeal({
        id, address, unit: text(b.unit, 20), neighborhood: text(b.neighborhood, 80), borough: text(b.borough, 40),
        zip: text(b.zip, 10), agent: text(b.agent, 80), price: priceN > 0 ? Math.round(priceN) : null, closedOn,
      }, at, email, link);
      await writeDeal(deps.store, deal);
      return json({ deal });
    }

    const deal = await readDeal(deps.store, text(b.id, 20));
    if (!deal) throw new ClaimError(404, 'no_deal', 'That deal isn’t on the list.');
    const note = text(b.note, 500);
    let next: Deal;
    switch (action) {
      case 'link': {
        const link = closingUrl(b.closingUrl);
        next = event({ ...deal, closingUrl: link }, at, email, link && deal.state === 'waiting' ? 'ready' : null,
          note || (link ? 'Closing page added.' : 'Closing page removed.'));
        break;
      }
      case 'claimed':
        if (!['waiting', 'ready'].includes(deal.state)) throw new ClaimError(409, 'wrong_state', `This deal is already ${deal.state}.`);
        next = { ...event(deal, at, email, 'claimed', note || 'Claimed on StreetEasy.'), claimedAt: at, claimedBy: email };
        break;
      case 'waiting':
        if (!['waiting', 'ready'].includes(deal.state)) throw new ClaimError(409, 'wrong_state', `This deal is already ${deal.state}.`);
        next = event(deal, at, email, 'waiting', note || 'Not claimable on StreetEasy yet.');
        break;
      case 'note':
        if (!note) throw new ClaimError(400, 'no_note');
        next = event(deal, at, email, null, note);
        break;
      case 'verified':
      case 'rejected':
        if (deal.state !== 'claimed' && deal.state !== (action === 'verified' ? 'rejected' : 'verified')) {
          throw new ClaimError(409, 'wrong_state', 'Only a claimed deal can be checked.');
        }
        next = event(deal, at, email, action, note || (action === 'verified' ? 'The agent is still on the closing page.' : 'The agent is no longer on the closing page.'));
        break;
      case 'dropped':
        next = event(deal, at, email, 'dropped', note || 'Dropped.');
        break;
      case 'reopen':
        next = { ...event(deal, at, email, deal.closingUrl ? 'ready' : 'waiting', note || 'Reopened.'), claimedAt: null, claimedBy: null };
        break;
      default:
        throw new ClaimError(400, 'unknown_action');
    }
    await writeDeal(deps.store, next);
    return json({ deal: next });
  } catch (e) {
    if (e instanceof ClaimError) return json({ error: e.code, message: e.message }, e.status);
    if (e && typeof e === 'object' && 'status' in e && 'code' in e && typeof (e as { status: unknown }).status === 'number') {
      const h = e as { status: number; code: string; message?: string };   // the comp report's HttpError, from the sign-in check
      return json({ error: h.code, message: h.message }, h.status);
    }
    console.error('claim-deals: unhandled error', e);
    return json({ error: 'internal', message: 'Something went wrong on our side.' }, 500);
  }
}

async function body(req: Request): Promise<Record<string, unknown>> {
  const declared = Number(req.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > MAX_BODY) throw new ClaimError(413, 'too_large');
  const raw = await req.text();
  if (raw.length > MAX_BODY) throw new ClaimError(413, 'too_large');
  let v: unknown;
  try { v = JSON.parse(raw || '{}'); } catch { throw new ClaimError(400, 'invalid_json'); }
  if (!isObject(v)) throw new ClaimError(400, 'invalid_body');
  return v;
}

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
