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
//   reopen, the claimers list, the switches) is the team's. The machines use the lead service's key
//   (SE_AUTOMATION_SECRET here, CASA_SECRET on Railway, Make's "Casa lead service (x-casa-secret)" key) as the
//   x-casa-secret header: Make posting a closing email (?ingest), the lead service's daily sweep asking what's
//   due and reporting what it saw (?due, ?report), and Make fetching the morning digest (?digest).
//   CLAIM_DEALS_SECRET (x-claim-secret) is also taken for ingest. Nothing here holds or shows an agent's password.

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
  /** CLAIM_DEALS_SECRET, sent as x-claim-secret: taken for ingest only. */
  secret: string | undefined;
  /** SE_AUTOMATION_SECRET (the lead service's CASA_SECRET), sent as x-casa-secret: ingest, due, report, digest. */
  serviceSecret?: string | undefined;
  /** The page's address, for the digest's links. */
  siteUrl?: string;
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
  /** The lead service's last look at the closing page (the daily sweep). */
  lastFind?: Look | null;
  lastVerify?: Look | null;
  verifyTries?: number;
  history: ClaimEvent[];
}
export interface Look { at: string; state: string; reason: string | null }

/** The switches on the page: the sweep (the lead service's daily look) and the morning digest. Off until the team turns them on. */
export interface Settings {
  sweepOn: boolean;
  digestOn: boolean;
  /** Blank: the claimers list. */
  digestTo: string[];
  digestCc: string[];
  lastDigestAt: string | null;
}
export const DEFAULT_SETTINGS: Settings = {
  sweepOn: false, digestOn: false, digestTo: [], digestCc: ['d.prestly@casa-blanca.com', 'casacalliste@gmail.com'], lastDigestAt: null,
};

const ID_RE = /^(?:\d{3,9}|m[a-f0-9]{12})$/;
const INDEX = 'index';
const CLAIMERS = 'claimers';
const SETTINGS = 'settings';
const H = 3600_000;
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
export const readSettings = async (store: ClaimBlobs): Promise<Settings> =>
  ({ ...DEFAULT_SETTINGS, ...(await readJson<Partial<Settings>>(store, SETTINGS, {})) });
const cleanEmails = (v: unknown) => [...new Set((Array.isArray(v) ? v : []).map((e) => text(e, 120).toLowerCase()).filter((e) => EMAIL_RE.test(e)))].slice(0, 20);

/* ─────────────────────────── the daily sweep ─────────────────────────── */

export interface DueDeal { id: string; kind: 'find' | 'verify'; agent: string; address: string; unit: string; neighborhood: string; closingUrl: string | null }

/**
 * What the lead service should look at today (Kimani, 12-16): a deal not claimable yet, daily for two weeks after it
 * comes in, then every third day to a month, then not at all (it stays on the page); a claimed deal once 48 hours
 * after the claim, again the next day if the look didn't settle it, three tries at most.
 */
export function dueDeals(deals: Deal[], now: number): DueDeal[] {
  const out: DueDeal[] = [];
  const since = (l: Look | null | undefined) => (l ? now - Date.parse(l.at) : Infinity);
  for (const d of deals) {
    const pick = (kind: DueDeal['kind']) => out.push({ id: d.id, kind, agent: d.agent, address: d.address, unit: d.unit, neighborhood: d.neighborhood, closingUrl: d.closingUrl });
    if (d.state === 'waiting') {
      const age = now - Date.parse(d.createdAt);
      if (age <= 14 * 24 * H ? since(d.lastFind) >= 20 * H : age <= 30 * 24 * H && since(d.lastFind) >= 68 * H) pick('find');
    } else if (d.state === 'claimed' && d.claimedAt && now - Date.parse(d.claimedAt) >= 48 * H && (d.verifyTries ?? 0) < 3 && since(d.lastVerify) >= 20 * H) {
      pick('verify');
    }
  }
  return out;
}

/** One look reported by the sweep, applied to the deal. Only a clear answer changes the state. */
export function applyReport(deal: Deal, r: { kind: string; state: string; url: string | null; reason: string | null }, at: string): Deal {
  const by = 'lead service';
  const look: Look = { at, state: text(r.state, 30), reason: r.reason ? text(r.reason, 300) : null };
  let url: string | null = null;
  try { url = closingUrl(r.url); } catch { url = null; }
  if (r.kind === 'find') {
    let next: Deal = { ...deal, lastFind: look, updatedAt: at };
    if (deal.state !== 'waiting') return next;
    const newUrl = url && url !== deal.closingUrl;
    if (newUrl) next = { ...next, closingUrl: url };
    if (look.state === 'would-claim') return event(next, at, by, 'ready', 'The Claim deal button is on the closing page.');
    if (look.state === 'already') return { ...event(next, at, by, 'claimed', 'The closing page already shows the deal claimed for this account.'), claimedAt: at, claimedBy: by };
    if (newUrl) return event(next, at, by, null, look.state === 'not-yet' ? 'Closing page found; no Claim deal button yet.' : 'Closing page found.');
    // A failure is noted once, not every day.
    if (look.state !== 'not-yet' && deal.lastFind?.state !== look.state) return event(next, at, by, null, `Couldn’t check the closing page: ${look.reason || look.state}.`);
    return next;
  }
  if (r.kind === 'verify') {
    let next: Deal = { ...deal, lastVerify: look, verifyTries: (deal.verifyTries ?? 0) + 1, updatedAt: at };
    if (deal.state !== 'claimed') return next;
    if (url && !deal.closingUrl) next = { ...next, closingUrl: url };
    if (look.state === 'already') return event(next, at, by, 'verified', 'The agent is still on the closing page (48-hour check).');
    if (look.state === 'would-claim') return event(next, at, by, 'rejected', 'The Claim deal button is back: the listing agent removed the agent.');
    return event(next, at, by, null, `The 48-hour check didn’t settle it: ${look.reason || look.state}.${next.verifyTries! >= 3 ? ' No more tries; check it by hand.' : ' Trying again tomorrow.'}`);
  }
  return deal;
}

/* ─────────────────────────── the morning digest ─────────────────────────── */

export interface Digest { send: boolean; to: string[]; cc: string[]; subject: string; html: string; counts: Record<string, number> }

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const days = (ms: number) => { const d = Math.floor(ms / (24 * H)); return d < 1 ? 'today' : d === 1 ? '1 day' : `${d} days`; };
const who = (e: string | null) => (!e ? '' : e === 'lead service' ? 'already on StreetEasy' : e.split('@')[0]!);

/**
 * The morning email (Kimani, 12-16): what's ready to claim, what was claimed since the last one, what the 48-hour
 * check found, and what StreetEasy hasn't opened yet. Sent only when something is ready or something changed.
 */
export function buildDigest(deals: Deal[], settings: Settings, claimers: string[], now: number, siteUrl: string): Digest {
  const last = settings.lastDigestAt ? Date.parse(settings.lastDigestAt) : now - 24 * H;
  const page = `${siteUrl.replace(/\/$/, '')}/tools/claim-deals/`;
  const ready = deals.filter((d) => d.state === 'ready').sort((a, b) => Date.parse(a.since) - Date.parse(b.since));
  const claimed = deals.filter((d) => d.claimedAt && Date.parse(d.claimedAt) > last);
  const checked = deals.filter((d) => (d.state === 'verified' || d.state === 'rejected') && Date.parse(d.since) > last);
  const waiting = deals.filter((d) => d.state === 'waiting').sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
  const pending = deals.filter((d) => d.state === 'claimed' && !(d.claimedAt && Date.parse(d.claimedAt) > last));
  const newIn = waiting.filter((d) => Date.parse(d.createdAt) > last);
  const line = (d: Deal, extra: string) =>
    `<li style="margin:0 0 10px"><b>${esc(d.address)}</b>${d.neighborhood ? `, ${esc(d.neighborhood)}` : ''}<br>` +
    `<span style="color:#6b6862">${d.agent ? `Claim for <b style="color:#0f0f0f">${esc(d.agent)}</b> · ` : ''}${extra}</span>` +
    (d.closingUrl && d.state === 'ready' ? `<br><a href="${esc(d.closingUrl)}" style="color:#3c3654;font-weight:bold">Open the closing page</a>` : '') + '</li>';
  const section = (title: string, items: string[]) => items.length ? `<h3 style="font-size:14px;margin:22px 0 8px">${esc(title)} (${items.length})</h3><ul style="padding-left:18px;margin:0">${items.join('')}</ul>` : '';
  const body = [
    section('Ready to claim', ready.map((d) => line(d, `ready ${days(now - Date.parse(d.since))}`))),
    section('Claimed since the last email', claimed.map((d) => line(d, `claimed by ${esc(who(d.claimedBy))}; checked 48 hours after`))),
    section('Checked 48 hours after the claim', checked.map((d) => line(d, d.state === 'verified' ? 'still on the closing page ✓' : 'removed by the listing agent (not pursued)'))),
    section('Claimed, waiting for the 48-hour check', pending.map((d) => line(d, `claimed ${days(now - Date.parse(d.claimedAt ?? d.since))} ago`))),
    section('Not claimable on StreetEasy yet', waiting.map((d) => line(d, `on the list ${days(now - Date.parse(d.createdAt))}${d.closingUrl ? ' · closing page found' : ''}`))),
  ].join('');
  const send = ready.length > 0 || claimed.length > 0 || checked.length > 0 || newIn.length > 0;
  const subject = ready.length ? `Deals to claim: ${ready.length} ready` + (claimed.length ? `, ${claimed.length} claimed` : '') : `Claim Deals: ${claimed.length + checked.length + newIn.length} updates`;
  const html = `<div style="font-family:Helvetica,Arial,sans-serif;font-size:14px;line-height:1.5;color:#0f0f0f;max-width:620px">` +
    `<p>Good morning. ${ready.length ? `${ready.length === 1 ? 'One deal is' : `${ready.length} deals are`} ready to claim on StreetEasy. Open the closing page, sign in as the agent, claim it, then mark it claimed on the Claim Deals page.` : 'Nothing is ready to claim this morning.'}</p>` +
    body +
    `<p style="margin-top:24px"><a href="${esc(page)}" style="color:#3c3654;font-weight:bold">Open Claim Deals</a></p>` +
    `<p style="color:#6b6862;font-size:12px">From the Casa Blanca Studio. Claiming is always done by a person on StreetEasy.</p></div>`;
  const to = settings.digestTo.length ? settings.digestTo : claimers;
  return { send: send && to.length > 0, to, cc: settings.digestCc.filter((e) => !to.includes(e)), subject, html,
    counts: { ready: ready.length, claimed: claimed.length, checked: checked.length, waiting: waiting.length, pending: pending.length, newIn: newIn.length } };
}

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

    const machine = () => {
      const casa = req.headers.get('x-casa-secret') ?? '';
      return Boolean(deps.serviceSecret && safeEqual(casa, deps.serviceSecret));
    };

    // Make posts each closing email here: { subject, text }, JSON or a form. Idempotent by deal number.
    if (req.method === 'POST' && url.searchParams.has('ingest')) {
      const given = req.headers.get('x-claim-secret') ?? '';
      if (!machine() && !(deps.secret && safeEqual(given, deps.secret))) throw new ClaimError(401, 'bad_secret');
      const b = await body(req);
      const facts = readClosingEmail(typeof b.subject === 'string' ? b.subject : '', typeof b.text === 'string' ? b.text : '');
      if (!facts) return json({ ok: true, skipped: 'not a closing email' });
      const had = await readDeal(deps.store, facts.id);
      if (had) return json({ ok: true, deal: had.id, existing: true });
      const deal = newDeal(facts, at, 'closing email');
      await writeDeal(deps.store, deal);
      return json({ ok: true, deal: deal.id, created: true });
    }

    // The lead service's daily sweep: what's due, and what it saw.
    if (url.searchParams.has('due') || url.searchParams.has('report') || (url.searchParams.has('digest') && !req.headers.get('authorization'))) {
      if (!machine()) throw new ClaimError(401, 'bad_secret');
      const settings = await readSettings(deps.store);
      if (req.method === 'GET' && url.searchParams.has('due')) {
        if (!settings.sweepOn) return json({ on: false, deals: [] });
        return json({ on: true, deals: dueDeals(await readJson<Deal[]>(deps.store, INDEX, []), deps.now()) });
      }
      if (req.method === 'POST' && url.searchParams.has('report')) {
        const b = await body(req);
        const deal = await readDeal(deps.store, text(b.id, 20));
        if (!deal) throw new ClaimError(404, 'no_deal');
        const next = applyReport(deal, { kind: text(b.kind, 10), state: text(b.state, 30), url: typeof b.url === 'string' ? b.url : null, reason: typeof b.reason === 'string' ? b.reason : null }, at);
        await writeDeal(deps.store, next);
        return json({ ok: true, state: next.state });
      }
      // Make's morning run fetches the digest and sends it when `send` is true; fetching it marks it sent.
      if (req.method === 'GET' && url.searchParams.has('digest')) {
        const deals = await readJson<Deal[]>(deps.store, INDEX, []);
        const d = buildDigest(deals, settings, await readClaimers(deps.store), deps.now(), deps.siteUrl ?? url.origin);
        const send = settings.digestOn && d.send;
        if (send) await deps.store.set(SETTINGS, JSON.stringify({ ...settings, lastDigestAt: at }));
        return json({ ...d, send, to: d.to.join(','), cc: d.cc.join(',') });
      }
      throw new ClaimError(405, 'method_not_allowed');
    }

    const user = await deps.user(req);
    const email = user.email.trim().toLowerCase();
    const team = isTeam(user);
    const claimers = await readClaimers(deps.store);
    if (!team && !claimers.includes(email)) throw new ClaimError(403, 'not_allowed', 'Claim Deals is for the Studio team and the people who claim deals.');

    if (req.method === 'GET') {
      const deals = await readJson<Deal[]>(deps.store, INDEX, []);
      if (url.searchParams.has('digest')) {
        if (!team) throw new ClaimError(403, 'team_only', 'Only the Studio team can do that.');
        // The team's preview: exactly what the morning email would say now, without marking anything sent.
        return json(buildDigest(deals, await readSettings(deps.store), claimers, deps.now(), deps.siteUrl ?? url.origin));
      }
      return json({ deals, claimers: team ? claimers : undefined, settings: team ? await readSettings(deps.store) : undefined, you: { email, team } });
    }
    if (req.method !== 'POST') throw new ClaimError(405, 'method_not_allowed');

    const b = await body(req);
    const action = typeof b.action === 'string' ? b.action : '';
    if (!team && !CLAIMER_ACTIONS.has(action)) throw new ClaimError(403, 'team_only', 'Only the Studio team can do that.');

    if (action === 'claimers') {
      const clean = cleanEmails(b.emails);
      await deps.store.set(CLAIMERS, JSON.stringify(clean));
      return json({ claimers: clean });
    }

    if (action === 'settings') {
      const cur = await readSettings(deps.store);
      const next: Settings = {
        ...cur,
        ...(typeof b.sweepOn === 'boolean' ? { sweepOn: b.sweepOn } : {}),
        ...(typeof b.digestOn === 'boolean' ? { digestOn: b.digestOn } : {}),
        ...(Array.isArray(b.digestTo) ? { digestTo: cleanEmails(b.digestTo) } : {}),
        ...(Array.isArray(b.digestCc) ? { digestCc: cleanEmails(b.digestCc) } : {}),
      };
      await deps.store.set(SETTINGS, JSON.stringify(next));
      return json({ settings: next });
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
        next = { ...event(deal, at, email, 'claimed', note || 'Claimed on StreetEasy.'), claimedAt: at, claimedBy: email, verifyTries: 0, lastVerify: null };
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
        next = { ...event(deal, at, email, deal.closingUrl ? 'ready' : 'waiting', note || 'Reopened.'), claimedAt: null, claimedBy: null, verifyTries: 0, lastVerify: null };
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
  if (/application\/x-www-form-urlencoded/i.test(req.headers.get('content-type') ?? '')) return Object.fromEntries(new URLSearchParams(raw));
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
