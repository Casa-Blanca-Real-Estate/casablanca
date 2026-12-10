import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handleStatus, readPlan, runRedraw, type PlanDeps } from './redraw.ts';

const PLAN = {
  walls: [{ x1: 0, y1: 0, x2: 100, y2: 0, exterior: true }, { x1: 100, y1: 0, x2: 100, y2: 900, exterior: true }, { x1: 0, y1: 0, x2: 0, y2: 80, exterior: true }, { x1: 5, y1: 5, x2: 5, y2: 5, exterior: false }],
  windows: [{ x1: 10, y1: 0, x2: 30, y2: 0 }],
  doors: [{ hingeX: 40, hingeY: 0, endX: 60, endY: 0, leafX: 40, leafY: 20 }],
  fixtures: [{ kind: 'toilet', x: 1, y: 1, w: 10, h: 12, facing: 'right' }, { kind: 'jacuzzi', x: 1, y: 1, w: 5, h: 5, facing: 'sideways' }, { kind: 'sink', x: 1, y: 1, w: 0, h: 5, facing: 'up' }],
  labels: [{ x: 50, y: 50, lines: ['BEDROOM', "11' x 16'", ''], size: 'room' }, { x: 1, y: 1, lines: [], size: 'small' }],
  north: { shown: true, degrees: -30 },
  notes: '',
};

test('readPlan keeps a plan, clamps it to the image and drops what is broken', () => {
  const p = readPlan(JSON.stringify(PLAN), 100, 200)!;
  assert.equal(p.walls.length, 3, 'the zero-length wall goes');
  assert.equal(p.walls[1]!.y2, 200, 'clamped to the image');
  assert.deepEqual(p.fixtures.map((f) => [f.kind, f.facing]), [['toilet', 'right'], ['other', 'up']], 'unknown kinds become other; the zero-width one goes');
  assert.deepEqual(p.labels.map((l) => l.lines), [['BEDROOM', "11' x 16'"]]);
  assert.equal(p.north.degrees, -30);
});

test('readPlan refuses what is not a plan', () => {
  assert.equal(readPlan('not json', 10, 10), null);
  assert.equal(readPlan(JSON.stringify({ walls: [] }), 10, 10), null);
});

function deps(email: string, store = new Map<string, unknown>()): PlanDeps & { store: { get: any; setJSON: any }; map: Map<string, unknown> } {
  return {
    map: store,
    user: async () => ({ email }),
    store: { get: async (k: string) => store.get(k) ?? null, setJSON: async (k: string, v: unknown) => { store.set(k, v); } },
    trace: async () => ({ stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(PLAN) }] }) as never,
    now: () => 1,
  };
}
const PNG = 'data:image/png;base64,iVBORw0KGgo=';
const post = (body: unknown) => new Request('https://x/.netlify/functions/floorplan-redraw-background', { method: 'POST', body: JSON.stringify(body) });

test('a redraw is kept for whoever started it, and only they read it back', async () => {
  const d = deps('A@casa-blanca.com');
  const r = await runRedraw(post({ id: 'job-12345678', image: PNG, width: 100, height: 200 }), d);
  assert.equal(r.status, 200);
  const mine = await handleStatus(new Request('https://x/api/floorplans?id=job-12345678'), d);
  const body = await mine.json() as { status: string; plan: { walls: unknown[] }; by?: string };
  assert.equal(body.status, 'done');
  assert.equal(body.plan.walls.length, 3);
  assert.equal(body.by, undefined, 'the owner email is not sent back');
  const theirs = await handleStatus(new Request('https://x/api/floorplans?id=job-12345678'), deps('b@casa-blanca.com', d.map));
  assert.equal(theirs.status, 404);
});

test('a bad image or a refusal is reported, not traced', async () => {
  const d = deps('a@casa-blanca.com');
  assert.equal((await runRedraw(post({ id: 'job-12345678', image: 'data:text/plain;base64,aGk=', width: 1, height: 1 }), d)).status, 400);
  d.trace = async () => ({ stop_reason: 'refusal', content: [] }) as never;
  await runRedraw(post({ id: 'job-abcdefgh', image: PNG, width: 10, height: 10 }), d);
  assert.equal((d.map.get('job-abcdefgh') as { code: string }).code, 'refused');
});
