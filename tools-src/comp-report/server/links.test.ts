// Which links the tool reads, and how it reads them: StreetEasy only, sale
// listings only, canonical; a per-person limit; and the Firecrawl reader's
// handling of bot walls, missing pages, a busy service and a missing key.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LISTING_EXTRACT_SCHEMA } from '../engine/index.ts';
import { checkListingLink, firecrawlReader, newYorkToday, readLimit, titleFromLink } from './links.ts';
import { forHome } from '../workspace/links.ts';

test('only StreetEasy sale listings are read, canonical and without tracking', () => {
  const ok = (raw: string) => {
    const c = checkListingLink(raw);
    return c.ok ? c.url : `refused: ${c.reason}`;
  };
  assert.equal(ok('https://streeteasy.com/building/200-chambers-street-new_york/10a?sst=abc#photos'), 'https://streeteasy.com/building/200-chambers-street-new_york/10a');
  assert.equal(ok('  www.streeteasy.com/building/200-chambers-street-new_york/10a  '), 'https://streeteasy.com/building/200-chambers-street-new_york/10a');
  assert.equal(ok('http://streeteasy.com/sale/1234567'), 'https://streeteasy.com/sale/1234567');
  assert.equal(ok('https://streeteasy.com/closing/11324235'), 'https://streeteasy.com/closing/11324235');
  assert.match(ok('https://streeteasy.com/rental/4455667'), /rental/);
  assert.match(ok('https://streeteasy.com/building/200-chambers-street-new_york'), /building’s page/);
  assert.match(ok('https://streeteasy.com/for-sale/tribeca'), /isn’t a listing/);
  assert.match(ok('https://streeteasy.com.evil.example/building/x/1'), /Only StreetEasy/);
  assert.match(ok('https://evil.example/?u=https://streeteasy.com/sale/1'), /Only StreetEasy/);
  assert.match(ok('javascript:alert(1)'), /Only StreetEasy/);
  assert.match(ok(''), /Paste/);
  assert.match(ok(`https://streeteasy.com/sale/${'1'.repeat(600)}`), /too long/);
});

test('a title from a link, before the page is read', () => {
  assert.equal(titleFromLink('https://streeteasy.com/building/100-barclay-street-new_york/17l'), '100 Barclay Street #17L');
  assert.equal(titleFromLink('https://streeteasy.com/building/the-greenwich-club-brooklyn/ph2'), 'The Greenwich Club #PH2');
  assert.equal(titleFromLink('https://streeteasy.com/sale/1234567'), null);
});

test('each person reads up to 60 links a day (admins 200), unless the site sets another limit', () => {
  assert.equal(readLimit('agent', {}), 60);
  assert.equal(readLimit('admin', {}), 200);
  assert.equal(readLimit('agent', { CR_LINK_READS_PER_DAY: '25' }), 25);
  assert.equal(readLimit('admin', { CR_LINK_READS_PER_DAY: '300' }), 300);
  assert.equal(readLimit('agent', { CR_LINK_READS_PER_DAY: 'lots' }), 60);
});

test('the as-of date is New York’s day', () => {
  assert.equal(newYorkToday(new Date('2026-10-01T03:30:00Z')), '2026-09-30');
  assert.equal(newYorkToday(new Date('2026-10-01T05:30:00Z')), '2026-10-01');
});

type Answer = { status: number; body: unknown } | 'throw';

function fakeFetch(answers: Answer[]) {
  const sent: { url: string; body: Record<string, unknown>; auth: string | null }[] = [];
  const fn = (async (url: string | URL | Request, init?: RequestInit) => {
    sent.push({ url: String(url), body: JSON.parse(String(init?.body)), auth: new Headers(init?.headers).get('authorization') });
    const next = answers.shift();
    if (!next) throw new Error('no answer queued');
    if (next === 'throw') throw Object.assign(new Error('network down'), { name: 'TypeError' });
    return new Response(JSON.stringify(next.body), { status: next.status, headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;
  return { fn, sent };
}

const page = (extract: unknown, markdown = '# 200 Chambers Street #10A', statusCode = 200) =>
  ({ status: 200, body: { success: true, data: { json: extract, markdown, metadata: { title: 'StreetEasy', statusCode } } } });

test('the reader asks Firecrawl for the listing schema, stealth first, and returns what the page gave', async () => {
  const { fn, sent } = fakeFetch([page({ address: '200 Chambers Street', status: 'Sold' })]);
  const reader = firecrawlReader({ apiKey: 'fc-key', baseUrl: 'https://fc.test/', fetch: fn, backoffMs: [1] });
  const read = await reader.read('https://streeteasy.com/building/200-chambers-street-new_york/10a');
  assert.deepEqual(read, { ok: true, extract: { address: '200 Chambers Street', status: 'Sold' } });
  assert.equal(sent.length, 1);
  assert.equal(sent[0]!.url, 'https://fc.test/v2/scrape');
  assert.equal(sent[0]!.auth, 'Bearer fc-key');
  const formats = sent[0]!.body.formats as Array<unknown>;
  assert.deepEqual((formats[0] as { type: string; schema: unknown }).type, 'json');
  assert.deepEqual((formats[0] as { schema: unknown }).schema, LISTING_EXTRACT_SCHEMA);
  assert.equal(sent[0]!.body.proxy, 'enhanced');
  assert.equal(sent[0]!.body.maxAge, 0, 'always the live page, never v2’s two-day cache');
  assert.deepEqual(formats.slice(1), ['markdown'], 'no screenshots, and no images fetched');
});

test('the reader keeps a photo URL only through cleanPhotoUrls: StreetEasy’s image hosts, https, hero first', async () => {
  const z = 'https://photos.zillowstatic.com/fp';
  const { fn } = fakeFetch([page({
    address: '200 Chambers Street',
    heroImageUrl: 'https://user@evil.example/hero.jpg',
    photos: [`${z}/a.webp`, 'http://photos.zillowstatic.com/fp/b.webp', 'https://streeteasy.com.evil.example/c.jpg', `${z}/a.webp`, `${z}/d.webp`],
  })]);
  const read = await firecrawlReader({ apiKey: 'k', fetch: fn, backoffMs: [1] }).read('https://streeteasy.com/sale/1');
  assert.deepEqual(read, { ok: true, extract: { address: '200 Chambers Street', photos: [`${z}/a.webp`, `${z}/d.webp`] } });
});

test('a quick refusal of the stealth proxy gets a plain request', async () => {
  const { fn, sent } = fakeFetch([{ status: 402, body: { success: false, error: 'stealth not on this plan' } }, page({ address: '1 A St', status: 'Sold' }, '# 1 A St')]);
  const read = await firecrawlReader({ apiKey: 'k', fetch: fn, backoffMs: [1] }).read('https://streeteasy.com/sale/1');
  assert.equal(read.ok, true);
  assert.deepEqual(sent.map((s) => s.body.proxy ?? 'plain'), ['enhanced', 'plain']);
});

test('StreetEasy’s bot wall, a missing page and an empty read each say so', async () => {
  const wall = await firecrawlReader({ apiKey: 'k', fetch: fakeFetch([page({}, 'Pardon Our Interruption… verify you are human')]).fn }).read('https://streeteasy.com/sale/1');
  assert.deepEqual(wall.ok ? null : wall.code, 'blocked');
  const gone = await firecrawlReader({ apiKey: 'k', fetch: fakeFetch([page({ address: '' }, 'Not found', 404)]).fn }).read('https://streeteasy.com/sale/1');
  assert.deepEqual(gone.ok ? null : gone.code, 'not_found');
  const empty = await firecrawlReader({ apiKey: 'k', fetch: fakeFetch([page({ address: '', history: [] })]).fn }).read('https://streeteasy.com/sale/1');
  assert.deepEqual(empty.ok ? null : empty.code, 'unreadable');
});

test('a busy Firecrawl is waited for and tried again; one that stays down is a failure, not a hang', async () => {
  const busy = fakeFetch([{ status: 429, body: { success: false } }, { status: 503, body: { success: false } }, page({ address: '1 A St' }, '# 1 A St')]);
  const read = await firecrawlReader({ apiKey: 'k', fetch: busy.fn, backoffMs: [1, 1] }).read('https://streeteasy.com/sale/1');
  assert.equal(read.ok, true);
  assert.equal(busy.sent.length, 3);
  const down = fakeFetch(['throw', 'throw', 'throw']);
  const failed = await firecrawlReader({ apiKey: 'k', fetch: down.fn, backoffMs: [1, 1] }).read('https://streeteasy.com/sale/1');
  assert.deepEqual(failed.ok ? null : failed.code, 'provider_error');
  assert.equal(down.sent.length, 3);
});

test('a read has 2½ minutes in all: no retry starts that can’t finish, and running out says so', async () => {
  let t = 0;
  const busy = fakeFetch([{ status: 503, body: { success: false } }, { status: 503, body: { success: false } }, page({ address: '1 A St' }, '# 1 A St')]);
  const slowFetch = (async (...args: Parameters<typeof fetch>) => {
    t += 70_000; // each request takes 70 s
    return busy.fn(...args);
  }) as typeof fetch;
  const read = await firecrawlReader({ apiKey: 'k', fetch: slowFetch, backoffMs: [1, 1], now: () => t }).read('https://streeteasy.com/sale/1');
  assert.deepEqual(read.ok ? null : read.code, 'timeout');
  assert.match(read.ok ? '' : read.message, /more than 3 minutes/);
  assert.equal(busy.sent.length, 2, 'the third try would start with 10 s left: it isn’t sent');
  assert.equal(busy.sent[0]!.body.timeout, 55_000);
  // Firecrawl's own limit is what's left, less a margin, and never more than 55 s.
  const short = fakeFetch([page({ address: '1 A St' }, '# 1 A St')]);
  await firecrawlReader({ apiKey: 'k', fetch: short.fn, budgetMs: 40_000, now: () => 0 }).read('https://streeteasy.com/sale/1');
  assert.equal(short.sent[0]!.body.timeout, 35_000);
});

test('without a key nothing is sent', async () => {
  const { fn, sent } = fakeFetch([]);
  const read = await firecrawlReader({ apiKey: undefined, fetch: fn }).read('https://streeteasy.com/sale/1');
  assert.deepEqual(read.ok ? null : read.code, 'not_configured');
  assert.equal(sent.length, 0);
});

test('the home’s own listing is refused as one of its comps, and only as a comp', async () => {
  const { queueReads } = await import('./api/links.ts');
  const HOME = 'https://streeteasy.com/building/100-barclay-street-new_york/17l';
  const inserted: string[] = [];
  const tx = {
    async query(text: string, params: unknown[] = []) {
      if (text.includes("purpose = 'subject'")) return { rows: [{ url: HOME }], rowCount: 1 };
      if (text.includes('count(*)')) return { rows: [{ n: '0' }], rowCount: 1 };
      if (text.startsWith('insert')) {
        inserted.push(String(params[2]));
        return { rows: [{ id: `r${inserted.length}` }], rowCount: 1 };
      }
      return { rows: [], rowCount: 0 };
    },
  };
  const user = { email: 'agent@casa-blanca.com' } as Parameters<typeof queueReads>[1];
  const comp = 'https://streeteasy.com/building/200-chambers-street-new_york/10a';
  const r = await queueReads(tx as never, user, 'rep', [`${HOME}?sst=x`, comp], 'comp', 60);
  assert.deepEqual(inserted, [comp]);
  assert.equal(r.refused.length, 1);
  assert.match(r.refused[0]!.reason, /home’s own listing/);
  inserted.length = 0;
  await queueReads(tx as never, user, 'rep', [HOME], 'subject', 60);
  assert.deepEqual(inserted, [HOME]);
});

test('a read’s message for the home points at its fields, not at typing a comp in (2026-12-04 walk, #24)', () => {
  assert.equal(forHome('The page couldn’t be read just now. Try the link again, or type it in.'), 'The page couldn’t be read just now. Try the link again, or fill the fields in yourself.');
  assert.equal(forHome('Nothing could be read from that page. Type it in instead.'), 'Nothing could be read from that page. Fill the fields in yourself.');
  assert.equal(forHome('Only StreetEasy listing links can be read. Paste a StreetEasy link, or type it in.'), 'Only StreetEasy listing links can be read. Paste a StreetEasy link, or fill the fields in yourself.');
  assert.equal(forHome('Too many reads at once.'), 'Too many reads at once.');
});

test('a page with no listing on it is refused, not read: the extract made the listing up', async () => {
  const { fn, sent } = fakeFetch([page({ address: '71 Bleecker St', unit: '#2E', neighborhood: 'Tribeca' }, '# NYC Apartments for Sale\n\n1,204 results')]);
  const read = await firecrawlReader({ apiKey: 'k', fetch: fn, backoffMs: [1] }).read('https://streeteasy.com/for-sale/nyc');
  assert.deepEqual(read.ok ? null : read.code, 'unreadable');
  const actions = sent[0]!.body.actions as Array<{ type: string }>;
  assert.ok(actions.some((a) => a.type === 'executeJavascript'), 'opens “Read more” before the extract');
});
