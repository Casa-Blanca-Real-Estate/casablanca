// /api/seamless-carousel — the Seamless carousel maker's server side (tools/seamless-carousel/).
// Ported from Kimani's Claude artifact "Seamless carousel maker" (2026-12-23), where the layout was
// kept in the Claude account. In the Studio it's kept here instead, per signed-in person.
//
// The photos never leave the browser: they live in the page's IndexedDB. What's kept here is the
// layout alone, with the file name of each photo it uses, so a lost browser session (a cleared
// cache, another computer) is rebuilt by adding the same folder again. That's the rule behind the
// artifact's Dec 23 reload bug: never save before restore finishes, and keep a copy of the layout
// outside the browser.
//
//   GET                          {layout: Saved | null}: this person's last saved layout
//   PUT  Saved                   saves it (one per person; the newest wins) → {savedAt}
//   POST {action:'pick', sheets:[base64 JPEG], count, target}
//                                Claude looks at contact sheets of the photos (each photo numbered)
//                                and picks `target` of them for the carousel, plus one to open it.
//                                → {picks:[n], hero:n|null, note}. At most PICKS_PER_DAY a person a day.
//
// SECURITY
//   Every call needs the Studio sign-in, and the netlify function holds it to the tool's level in the
//   Access panel (key "seamless"). A layout is keyed by the signed-in email: nobody reads another's.
import { HttpError, json, readBoundedText, respond, allowMethods } from '../comp-report/server/http.ts';

export const CAROUSEL_STORE = 'cb-seamless-carousel';
export const MAX_LAYOUT = 2 * 1024 * 1024;
export const MAX_SHEETS = 6;
export const MAX_SHEET_B64 = 900 * 1024;
export const PICKS_PER_DAY = 25;

/** The part of a Blobs store this uses. */
export interface CarouselBlobs {
  get(key: string, opts: { type: 'text' }): Promise<string | null>;
  set(key: string, value: string): Promise<unknown>;
}

export interface CarouselUser { email: string }

/** One call to Claude: contact sheets and the ask in, the reply's JSON text out (null: no usable reply). */
export type PickModel = (input: { sheets: string[]; prompt: string }) => Promise<string | null>;

export interface CarouselDeps {
  user(req: Request): Promise<CarouselUser>;
  store: CarouselBlobs;
  pick: PickModel | null;
  now(): number;
}

/** What the page saves: the layout as its own JSON string, its undo steps, and photo id → file name. */
export interface Saved {
  v: 1;
  savedAt: number;
  name: string;
  locked: boolean;
  state: string;
  past: string[];
  names: Record<string, string>;
}

const layoutKey = (email: string) => `layouts/${encodeURIComponent(email.trim().toLowerCase())}`;
const pickKey = (email: string, day: string) => `picks/${day}/${encodeURIComponent(email.trim().toLowerCase())}`;

/** Checks what the page sent, keeping only the fields it may save. */
export function readSaved(b: Record<string, unknown>, now: number): Saved {
  if (typeof b.state !== 'string' || !b.state) throw new HttpError(400, 'no_layout', 'Send the layout.');
  let state: { items?: unknown };
  try { state = JSON.parse(b.state); } catch { throw new HttpError(400, 'bad_layout', 'The layout isn’t valid JSON.'); }
  if (!state || !Array.isArray(state.items)) throw new HttpError(400, 'bad_layout', 'The layout has no photos.');
  const names: Record<string, string> = {};
  if (b.names && typeof b.names === 'object' && !Array.isArray(b.names)) {
    for (const [id, n] of Object.entries(b.names as Record<string, unknown>)) {
      if (typeof n === 'string' && id.length <= 80) names[id] = n.slice(0, 300);
    }
  }
  const past = Array.isArray(b.past) ? b.past.filter((s): s is string => typeof s === 'string').slice(-15) : [];
  return {
    v: 1,
    savedAt: now,
    name: typeof b.name === 'string' ? b.name.slice(0, 120) : '',
    locked: b.locked === true,
    state: b.state,
    past,
    names,
  };
}

export function pickPrompt(count: number, target: number): string {
  return `These images are contact sheets of ${count} photos from a Casa Blanca event (a real estate brokerage in New York). Each photo has a white number in a black box at its top-left corner.
Pick the ${target} best photos for an Instagram carousel that celebrates the event: sharp and well lit, people looking good (eyes open, not mid-blink or mid-bite, no unflattering angles), real moments and laughter, a mix of groups, pairs and a few details of the room, food or decor, and no two near-identical shots. Also pick the one strongest photo to open the carousel.
Reply with JSON: picks (the numbers you chose), hero (the opening photo's number) and note (one short sentence on what you favoured). Use only numbers that appear on the sheets.`;
}

/** The JSON schema the reply is held to. */
export const PICK_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['picks', 'hero', 'note'],
  properties: {
    picks: { type: 'array', items: { type: 'integer' } },
    hero: { type: 'integer' },
    note: { type: 'string' },
  },
} as const;

/** Keeps only numbers that were on the sheets, once each. */
export function readPick(text: string | null, count: number): { picks: number[]; hero: number | null; note: string } {
  let o: { picks?: unknown; hero?: unknown; note?: unknown };
  try { o = JSON.parse(text ?? ''); } catch { throw new HttpError(502, 'pick_failed', 'Claude’s pick didn’t come through. Try again, or use Pick for me.'); }
  const ok = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 1 && (n as number) <= count;
  const picks = [...new Set(Array.isArray(o?.picks) ? o.picks.filter(ok) : [])];
  if (!picks.length) throw new HttpError(502, 'pick_failed', 'Claude’s pick didn’t come through. Try again, or use Pick for me.');
  return { picks, hero: ok(o.hero) ? o.hero : null, note: typeof o.note === 'string' ? o.note.slice(0, 240) : '' };
}

export function handleCarousel(req: Request, deps: CarouselDeps): Promise<Response> {
  return respond(async () => {
    allowMethods(req, 'GET', 'PUT', 'POST');
    const user = await deps.user(req);
    const email = user.email.trim().toLowerCase();

    if (req.method === 'GET') {
      const raw = await deps.store.get(layoutKey(email), { type: 'text' });
      let layout: Saved | null = null;
      try { layout = raw ? (JSON.parse(raw) as Saved) : null; } catch { layout = null; }
      return json({ layout });
    }

    if (req.method === 'PUT') {
      const text = await readBoundedText(req, MAX_LAYOUT);
      let b: unknown;
      try { b = JSON.parse(text || '{}'); } catch { throw new HttpError(400, 'invalid_json'); }
      if (!b || typeof b !== 'object' || Array.isArray(b)) throw new HttpError(400, 'invalid_body', 'Send a JSON object.');
      const saved = readSaved(b as Record<string, unknown>, deps.now());
      await deps.store.set(layoutKey(email), JSON.stringify(saved));
      return json({ savedAt: saved.savedAt });
    }

    // POST: Claude's pick
    const text = await readBoundedText(req, MAX_SHEETS * MAX_SHEET_B64 + 4096);
    let b: { action?: unknown; sheets?: unknown; count?: unknown; target?: unknown };
    try { b = JSON.parse(text || '{}'); } catch { throw new HttpError(400, 'invalid_json'); }
    if (b?.action !== 'pick') throw new HttpError(400, 'unknown_action', 'Unknown action.');
    if (!deps.pick) throw new HttpError(503, 'pick_off', 'Claude isn’t set up here, so use Pick for me instead.');
    const sheets = Array.isArray(b.sheets) ? b.sheets : [];
    if (!sheets.length || sheets.length > MAX_SHEETS) throw new HttpError(400, 'bad_sheets', `Send 1 to ${MAX_SHEETS} contact sheets.`);
    if (!sheets.every((s): s is string => typeof s === 'string' && s.length <= MAX_SHEET_B64 && /^[A-Za-z0-9+/=]+$/.test(s))) {
      throw new HttpError(400, 'bad_sheets', 'Each contact sheet is a base64 JPEG, under 900 KB.');
    }
    const count = Number(b.count), target = Number(b.target);
    if (!Number.isInteger(count) || count < 1 || count > MAX_SHEETS * 24) throw new HttpError(400, 'bad_count');
    if (!Number.isInteger(target) || target < 1 || target > count) throw new HttpError(400, 'bad_target');

    const day = new Date(deps.now()).toISOString().slice(0, 10);
    const used = Number((await deps.store.get(pickKey(email, day), { type: 'text' })) || 0);
    if (used >= PICKS_PER_DAY) throw new HttpError(429, 'too_many_picks', 'That’s today’s Claude picks used up. Pick for me still works.');
    await deps.store.set(pickKey(email, day), String(used + 1));

    const reply = await deps.pick({ sheets: sheets as string[], prompt: pickPrompt(count, target) });
    return json(readPick(reply, count));
  });
}
