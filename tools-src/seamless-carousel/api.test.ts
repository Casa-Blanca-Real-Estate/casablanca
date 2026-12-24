// The Seamless carousel maker's backend (api.ts): saving and reading a layout, and Claude's pick.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HttpError } from '../comp-report/server/http.ts';
import { handleCarousel, PICKS_PER_DAY, readPick, type CarouselBlobs, type CarouselDeps, type PickModel } from './api.ts';

function memStore(): CarouselBlobs & { m: Map<string, string> } {
  const m = new Map<string, string>();
  return { m, get: async (k) => m.get(k) ?? null, set: async (k, v) => { m.set(k, v); } };
}

const NOW = Date.parse('2026-12-24T15:00:00Z');
function deps(email: string | null, store = memStore(), pick: PickModel | null = null): CarouselDeps & { store: ReturnType<typeof memStore> } {
  return {
    user: async () => {
      if (!email) throw new HttpError(401, 'signed_out', 'Sign in to continue.');
      return { email };
    },
    store, pick, now: () => NOW,
  };
}
const U = 'https://studio.test/api/seamless-carousel';
const layout = (n = 3) => JSON.stringify({ items: Array.from({ length: n }, (_, i) => ({ id: 'p' + i, x: i * 100, y: 0, w: 90, h: 90 })), slides: 2 });
const put = (body: unknown) => new Request(U, { method: 'PUT', body: JSON.stringify(body) });
const post = (body: unknown) => new Request(U, { method: 'POST', body: JSON.stringify(body) });

test('a saved layout reads back for the same person only', async () => {
  const store = memStore();
  const r = await handleCarousel(put({ state: layout(), names: { p0: 'DSC_1.jpg', p1: 'DSC_2.jpg' }, past: ['x', 3], name: 'Party', locked: true, extra: 'dropped' }), deps('Kimani@Casa.test', store));
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { savedAt: NOW });

  const mine = await (await handleCarousel(new Request(U), deps('kimani@casa.test', store))).json();
  assert.equal(mine.layout.name, 'Party');
  assert.equal(mine.layout.locked, true);
  assert.deepEqual(mine.layout.names, { p0: 'DSC_1.jpg', p1: 'DSC_2.jpg' });
  assert.deepEqual(mine.layout.past, ['x']);
  assert.equal('extra' in mine.layout, false);

  const theirs = await (await handleCarousel(new Request(U), deps('someone@casa.test', store))).json();
  assert.equal(theirs.layout, null);
});

test('a layout that isn’t one is refused', async () => {
  for (const body of [{}, { state: 'not json' }, { state: '{"slides":2}' }]) {
    const r = await handleCarousel(put(body), deps('k@casa.test'));
    assert.equal(r.status, 400, JSON.stringify(body));
  }
});

test('signed out gets nothing', async () => {
  const r = await handleCarousel(new Request(U), deps(null));
  assert.equal(r.status, 401);
});

test('Claude’s pick keeps only numbers that were on the sheets', async () => {
  let asked = '';
  const pick: PickModel = async ({ sheets, prompt }) => { asked = prompt; assert.equal(sheets.length, 2); return JSON.stringify({ picks: [3, 3, 9, 40, 0, 2.5], hero: 9, note: 'Laughs first.' }); };
  const r = await handleCarousel(post({ action: 'pick', sheets: ['QUJD', 'REVG'], count: 30, target: 5 }), deps('k@casa.test', memStore(), pick));
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { picks: [3, 9], hero: 9, note: 'Laughs first.' });
  assert.match(asked, /Pick the 5 best photos/);
  assert.match(asked, /contact sheets of 30 photos/);
});

test('the pick is refused without Claude, with bad sheets, and past the day’s limit', async () => {
  const ok = { action: 'pick', sheets: ['QUJD'], count: 10, target: 3 };
  assert.equal((await handleCarousel(post(ok), deps('k@casa.test'))).status, 503);
  const pick: PickModel = async () => JSON.stringify({ picks: [1], hero: 1, note: '' });
  assert.equal((await handleCarousel(post({ ...ok, sheets: ['<script>'] }), deps('k@casa.test', memStore(), pick))).status, 400);
  assert.equal((await handleCarousel(post({ ...ok, sheets: [] }), deps('k@casa.test', memStore(), pick))).status, 400);
  assert.equal((await handleCarousel(post({ ...ok, target: 11 }), deps('k@casa.test', memStore(), pick))).status, 400);

  const store = memStore();
  for (let i = 0; i < PICKS_PER_DAY; i++) assert.equal((await handleCarousel(post(ok), deps('k@casa.test', store, pick))).status, 200);
  assert.equal((await handleCarousel(post(ok), deps('k@casa.test', store, pick))).status, 429);
  assert.equal((await handleCarousel(post(ok), deps('other@casa.test', store, pick))).status, 200);
});

test('readPick turns no reply into a clear error', () => {
  assert.throws(() => readPick(null, 5), /didn’t come through/);
  assert.throws(() => readPick('{"picks":[7]}', 5), /didn’t come through/);
  assert.deepEqual(readPick('{"picks":[2],"hero":8,"note":5}', 5), { picks: [2], hero: null, note: '' });
});
