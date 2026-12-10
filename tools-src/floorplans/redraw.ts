// The floor-plan redraw behind the Show Sheet's "Redraw it clean" button (tools/show-sheet/).
//
// An agent uploads a floor plan (often a grainy scan); Claude traces it into a plan: every wall,
// window, door, fixture and label, in the image's own pixel coordinates. It returns no drawing.
// The page draws the trace in the house style (renderPlan in tools/show-sheet/index.html), so every
// redraw looks the same, and it's shown side by side with the original before it can be used.
//
//   POST /.netlify/functions/floorplan-redraw-background  {id, image: data URL}   → 202 at once
//   GET  /api/floorplans?id=<id>                           → {status: running|done|error, plan?, message?}
//
// SECURITY: both need the Studio sign-in (the comp report's requireUser, the X-Studio-Token header),
// and a job is read back only by whoever started it. The image is sent to Claude and not kept;
// the job record holds the trace only, and is overwritten by the next run with the same id.
import Anthropic from '@comp-report/anthropic-sdk';

export const PLANS_STORE = 'cb-floorplans';

export const REDRAW = {
  model: 'claude-opus-5-5',
  effort: 'high' as const,
  maxTokens: 64000,
  timeoutMs: 10 * 60 * 1000,
  betas: ['server-side-fallback-2026-07-01'] satisfies Anthropic.Beta.AnthropicBeta[],
};

/** Biggest image accepted, in bytes of the data URL's payload (the page sends ~1600 px on the long side). */
export const MAX_IMAGE = 4_500_000;

export interface User { email: string }

export interface PlanDeps {
  user(req: Request): Promise<User>;
  store: {
    get(key: string, opts: { type: 'json' }): Promise<unknown>;
    setJSON(key: string, value: unknown): Promise<unknown>;
  };
  /** Sends one trace request; returns the model's final message. */
  trace(image: { mediaType: string; data: string; width: number; height: number }): Promise<Anthropic.Beta.BetaMessage>;
  now(): number;
}

export class PlanError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message?: string) { super(message ?? code); this.status = status; this.code = code; }
}

const FIXTURES = ['toilet', 'sink', 'vanity', 'tub', 'shower', 'range', 'fridge', 'dishwasher', 'counter', 'island',
  'builtin', 'closet_shelf', 'washer_dryer', 'stairs', 'fireplace', 'radiator', 'other'] as const;
const FACING = ['up', 'down', 'left', 'right'] as const;

const num = { type: 'number' } as const;
const obj = (properties: Record<string, unknown>) => ({ type: 'object', additionalProperties: false, required: Object.keys(properties), properties });

export const PLAN_SCHEMA = obj({
  walls: { type: 'array', items: obj({ x1: num, y1: num, x2: num, y2: num, exterior: { type: 'boolean' } }) },
  windows: { type: 'array', items: obj({ x1: num, y1: num, x2: num, y2: num }) },
  doors: { type: 'array', items: obj({ hingeX: num, hingeY: num, endX: num, endY: num, leafX: num, leafY: num }) },
  fixtures: { type: 'array', items: obj({ kind: { type: 'string', enum: [...FIXTURES] }, x: num, y: num, w: num, h: num, facing: { type: 'string', enum: [...FACING] } }) },
  labels: { type: 'array', items: obj({ x: num, y: num, lines: { type: 'array', items: { type: 'string' } }, size: { type: 'string', enum: ['room', 'small'] } }) },
  north: obj({ shown: { type: 'boolean' }, degrees: num }),
  notes: { type: 'string' },
});

export const SYSTEM = `You trace residential floor plans for a real-estate brokerage's print sheets. You get one floor plan image, often a low-quality scan. You return a precise trace of it as JSON, in the image's own pixel coordinates (origin top-left, x right, y down). A program redraws your trace in a clean house style, and an agent prints it for buyers, so it has to match the original one to one: same rooms, same walls, every door and window where it is, every fixture where it is and turned the way it is, every label with its exact words.

How to trace:
- walls: every wall as straight segments along the wall's centerline. Mark the outer shell exterior: true; walls between rooms exterior: false. Draw walls straight through doors and windows; the doors and windows are drawn on top of them. Close every corner (segments meet end to end). Include short returns, jogs, notches, columns and the walls of closets.
- windows: each window as a segment on the wall it sits in, from one end of the glass to the other. One entry per window opening; a run of separate windows is several entries.
- doors: each swinging door. hinge = the end of the opening where the door is hinged; end = the other end of the opening (both on the wall line); leaf = the free end of the door leaf as the plan draws it open, so the leaf runs from hinge to leaf and the swing arc from leaf to end. Pocket, sliding and bifold doors: hinge and end on the opening, leaf = end.
- fixtures: everything drawn inside the rooms, as an axis-aligned box (x, y = top-left corner, w, h). facing is the way its front faces, away from the wall it backs onto: a toilet's bowl points that way; a sink, range or counter faces the room that way. Kinds: toilet, sink (a basin on its own or in a counter), vanity, tub, shower (a stall, usually drawn with an X or a drain), range (burners), fridge (often labelled REF), dishwasher (DW), counter (a run of counter), island, builtin (built-in cabinets, shelving, a media or TV unit drawn against a wall), closet_shelf, washer_dryer, stairs, fireplace, radiator, other.
- labels: every piece of text on the plan except the compass letters, at the center of where it's written. lines = the text exactly as printed, one entry per printed line (a room name and its dimensions are two lines of one label, e.g. ["PRIMARY BEDROOM", "11' x 18'"]). Copy dimensions character for character. size = room for room names with their dimensions; small for everything else (CL, WIC, REF, DW, BAR, ENTRY, SERVICE ENTRANCE).
- north: shown = true if the plan has a compass or north arrow, and degrees = the direction north points, clockwise from straight up.
- notes: anything you couldn't read or weren't sure of, in one or two plain sentences; empty if none.

Where traces go wrong, so check each before you answer:
- Which side a door is hinged on, and which room it swings into. Look at where the leaf meets the wall: that end is the hinge. A door drawn as a bare angled line still has a hinge end and a swing side.
- Closet doors. Every closet (CL, WIC, a closet beside an entry) has an opening and usually a door; trace the door, on the side the closet opens to, so the closet reads as belonging to the room it opens into and not to the room behind it.
- Fixtures flush to walls. A fridge, counter, tub or toilet that the plan draws against a wall touches that wall in your trace: its box starts at the wall's inner face, not in the room.
- Runs of counter. Trace the counter as one box, and the appliances in it (dishwasher, sink, range) as boxes inside it at their drawn widths and positions, so the spacing on either side of a sink matches the original.

Be exact about positions: measure against the image, don't idealize the layout or straighten what is jogged. Leave out the brokerage's logo, borders and any watermark.`;

export interface Plan {
  width: number; height: number;
  walls: { x1: number; y1: number; x2: number; y2: number; exterior: boolean }[];
  windows: { x1: number; y1: number; x2: number; y2: number }[];
  doors: { hingeX: number; hingeY: number; endX: number; endY: number; leafX: number; leafY: number }[];
  fixtures: { kind: string; x: number; y: number; w: number; h: number; facing: string }[];
  labels: { x: number; y: number; lines: string[]; size: string }[];
  north: { shown: boolean; degrees: number };
  notes: string;
}

/** The model's JSON, checked and clamped to the image; null when it isn't a plan. */
export function readPlan(text: string, width: number, height: number): Plan | null {
  let raw: Record<string, unknown>;
  try { raw = JSON.parse(text); } catch { return null; }
  if (!raw || typeof raw !== 'object') return null;
  const n = (v: unknown, max: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(0, v)) : NaN);
  const list = <T>(v: unknown, f: (o: Record<string, unknown>) => T | null): T[] =>
    Array.isArray(v) ? v.map((o) => (o && typeof o === 'object' ? f(o as Record<string, unknown>) : null)).filter((x): x is T => x !== null) : [];
  const ok = (...xs: number[]) => xs.every((x) => !Number.isNaN(x));
  const walls = list(raw.walls, (o) => {
    const w = { x1: n(o.x1, width), y1: n(o.y1, height), x2: n(o.x2, width), y2: n(o.y2, height), exterior: o.exterior === true };
    return ok(w.x1, w.y1, w.x2, w.y2) && (w.x1 !== w.x2 || w.y1 !== w.y2) ? w : null;
  });
  if (walls.length < 3) return null;
  return {
    width, height, walls,
    windows: list(raw.windows, (o) => { const w = { x1: n(o.x1, width), y1: n(o.y1, height), x2: n(o.x2, width), y2: n(o.y2, height) }; return ok(w.x1, w.y1, w.x2, w.y2) ? w : null; }),
    doors: list(raw.doors, (o) => {
      const d = { hingeX: n(o.hingeX, width), hingeY: n(o.hingeY, height), endX: n(o.endX, width), endY: n(o.endY, height), leafX: n(o.leafX, width), leafY: n(o.leafY, height) };
      return ok(d.hingeX, d.hingeY, d.endX, d.endY, d.leafX, d.leafY) ? d : null;
    }),
    fixtures: list(raw.fixtures, (o) => {
      const f = { kind: FIXTURES.includes(o.kind as never) ? String(o.kind) : 'other', x: n(o.x, width), y: n(o.y, height), w: n(o.w, width), h: n(o.h, height), facing: FACING.includes(o.facing as never) ? String(o.facing) : 'up' };
      return ok(f.x, f.y, f.w, f.h) && f.w > 0 && f.h > 0 ? f : null;
    }),
    labels: list(raw.labels, (o) => {
      const lines = Array.isArray(o.lines) ? o.lines.filter((l): l is string => typeof l === 'string' && l.trim() !== '').map((l) => l.trim().slice(0, 60)).slice(0, 4) : [];
      const l = { x: n(o.x, width), y: n(o.y, height), lines, size: o.size === 'room' ? 'room' : 'small' };
      return ok(l.x, l.y) && lines.length ? l : null;
    }),
    north: { shown: (raw.north as { shown?: unknown })?.shown === true, degrees: Number((raw.north as { degrees?: unknown })?.degrees) || 0 },
    notes: typeof raw.notes === 'string' ? raw.notes.slice(0, 500) : '',
  };
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const ID = /^[A-Za-z0-9_-]{8,64}$/;

function readImage(dataUrl: unknown): { mediaType: string; data: string } {
  const m = typeof dataUrl === 'string' ? /^data:(image\/(?:png|jpeg|webp|gif));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl) : null;
  if (!m || !m[1] || !m[2]) throw new PlanError(400, 'bad_image', 'Send the floor plan as a PNG or JPEG.');
  if (m[2].length > MAX_IMAGE) throw new PlanError(413, 'too_big', 'That image is too large. Try a smaller copy.');
  return { mediaType: m[1], data: m[2] };
}

/** The background function: trace one plan and keep the result for its owner. */
export async function runRedraw(req: Request, deps: PlanDeps): Promise<Response> {
  let id = '';
  let email = '';
  try {
    if (req.method !== 'POST') throw new PlanError(405, 'post_only');
    const user = await deps.user(req);
    email = user.email.toLowerCase();
    const body = (await req.json().catch(() => null)) as { id?: unknown; image?: unknown; width?: unknown; height?: unknown } | null;
    id = typeof body?.id === 'string' && ID.test(body.id) ? body.id : '';
    if (!id) throw new PlanError(400, 'bad_id');
    const image = readImage(body?.image);
    const width = Math.round(Number(body?.width)), height = Math.round(Number(body?.height));
    if (!(width > 0 && height > 0 && width <= 4000 && height <= 4000)) throw new PlanError(400, 'bad_size');
    await deps.store.setJSON(id, { status: 'running', by: email, at: deps.now() });
    const m = await deps.trace({ ...image, width, height });
    let result: Record<string, unknown>;
    if (m.stop_reason === 'refusal') result = { status: 'error', code: 'refused', message: 'This image couldn’t be traced. Use the original.' };
    else if (m.stop_reason === 'max_tokens') result = { status: 'error', code: 'incomplete', message: 'The trace was cut off. Try again.' };
    else {
      const text = m.content.filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === 'text').map((b) => b.text).join('');
      const plan = readPlan(text, width, height);
      result = plan ? { status: 'done', plan } : { status: 'error', code: 'unreadable', message: 'That didn’t come back as a floor plan. Is the image a floor plan?' };
    }
    await deps.store.setJSON(id, { ...result, by: email, at: deps.now() });
    return json({ ok: true });
  } catch (error) {
    const e = error instanceof PlanError ? error : null;
    if (!e) console.error('floorplans: the redraw failed', error instanceof Error ? error.message : error);
    if (id && email) await deps.store.setJSON(id, { status: 'error', code: e?.code ?? 'failed', message: e?.message ?? 'The redraw didn’t finish. Try again.', by: email, at: deps.now() }).catch(() => {});
    const status = e?.status ?? (error as { status?: number })?.status ?? 500;
    return json({ error: e?.code ?? 'failed', message: e?.message ?? 'The redraw failed.' }, status);
  }
}

/** GET /api/floorplans?id=: a job's state, for the person who started it. */
export async function handleStatus(req: Request, deps: PlanDeps): Promise<Response> {
  try {
    if (req.method !== 'GET') throw new PlanError(405, 'get_only');
    const user = await deps.user(req);
    const id = new URL(req.url).searchParams.get('id') ?? '';
    if (!ID.test(id)) throw new PlanError(400, 'bad_id');
    const rec = (await deps.store.get(id, { type: 'json' })) as { by?: string; status?: string } | null;
    // Not started yet (the background call hasn't written) reads the same as running.
    if (!rec) return json({ status: 'running' });
    if (rec.by !== user.email.toLowerCase()) throw new PlanError(404, 'not_found');
    const { by: _by, ...out } = rec;
    return json(out);
  } catch (error) {
    const e = error instanceof PlanError ? error : null;
    const status = e?.status ?? (error as { status?: number })?.status ?? 500;
    return json({ error: e?.code ?? (error as { code?: string })?.code ?? 'failed', message: e?.message ?? (error as Error)?.message ?? 'failed' }, status);
  }
}

/** The request: the image first, then the ask; structured output so the answer is the plan's JSON. */
export function traceRequest(image: { mediaType: string; data: string; width: number; height: number }) {
  return {
    model: REDRAW.model,
    max_tokens: REDRAW.maxTokens,
    betas: REDRAW.betas,
    fallbacks: 'default' as const,
    thinking: { type: 'adaptive' as const },
    output_config: { effort: REDRAW.effort, format: { type: 'json_schema' as const, schema: PLAN_SCHEMA as unknown as Record<string, unknown> } },
    system: SYSTEM,
    messages: [{
      role: 'user' as const,
      content: [
        { type: 'image' as const, source: { type: 'base64' as const, media_type: image.mediaType as 'image/png', data: image.data } },
        { type: 'text' as const, text: `Trace this floor plan. The image is ${image.width} × ${image.height} pixels.` },
      ],
    }],
  };
}

export function productionTrace(apiKey: string | undefined) {
  return async (image: { mediaType: string; data: string; width: number; height: number }) => {
    if (!apiKey) throw new PlanError(503, 'not_configured', 'The redraw has no API key in this environment.');
    const client = new Anthropic({ apiKey, maxRetries: 2 });
    const stream = client.beta.messages.stream(traceRequest(image), { timeout: REDRAW.timeoutMs });
    return stream.finalMessage();
  };
}
