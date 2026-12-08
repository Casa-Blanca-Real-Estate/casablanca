// DEV ONLY — the 2026-12-08 team meeting's fixes (docs/comp-report/feedback/2026-12-08-team-meeting/notes.md):
// Sponsor unit beside the type (TM-14), several outdoor spaces and the outdoor size's Estimate (TM-2, TM-3),
// unticking a service while the building's laundry is set and Virtual doorman (TM-4, TM-5), All cash first
// (TM-9), and Sort's open tag picker (TM-8). Against the local dev server and the fakes.
// Needs 'npm i --no-save playwright-core' (the preinstalled Chromium).
//   WALK_WIDTH=1440 node tools-src/comp-report/dev/walk-team-meeting.mjs <base> <outDir>
import { chromium } from 'playwright-core';
import { chromePath } from './chrome-path.mjs';
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const W = Number(process.env.WALK_WIDTH) || 1440;
const H = W > 2000 ? 1300 : 900;
const [base = 'http://localhost:5173', out = 'out'] = process.argv.slice(2);
const OWNER = 'kimani@casa-blanca.com';
mkdirSync(out, { recursive: true });
const errors = [];
const check = (ok, what) => { if (!ok) errors.push(`expected: ${what}`); };
const LINK = 'https://streeteasy.com/building/100-barclay-street-new_york/17l';

const browser = await chromium.launch({ executablePath: chromePath() });
const ctx = await browser.newContext({ viewport: { width: W, height: H } });
await ctx.addInitScript((e) => sessionStorage.setItem('cr-dev-session', e), OWNER);
await ctx.addInitScript(() => { try { localStorage.removeItem('cr-build-notes'); localStorage.setItem('cr-nc-hubert-open', '0'); } catch {} });
await ctx.route('https://photos.zillowstatic.com/**', (r) => r.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="400"><rect width="800" height="400" fill="#c9c3e6"/></svg>' }));
const p = await ctx.newPage();
p.on('pageerror', (e) => errors.push(`pageerror ${e}`));
p.on('console', (m) => { if (m.type() === 'error' && !/favicon|status of 4/.test(m.text())) errors.push(`console ${m.text()}`); });
const settle = async (ms = 600) => { await p.waitForLoadState('networkidle').catch(() => {}); await p.waitForTimeout(ms); };
const shot = async (name) => { await p.waitForTimeout(300); await p.screenshot({ path: join(out, `${name}.png`) }); };
const next = () => p.locator('.nc-foot .nc-bp').click();
const pressed = async (group, name) => (await p.getByRole('group', { name: group, exact: true }).first().getByRole('button', { name, exact: true }).getAttribute('aria-pressed')) === 'true';
const chip = (group, name) => p.getByRole('group', { name: group, exact: true }).first().getByRole('button', { name, exact: true });

// 1 · Basics: Sponsor unit beside Condop / Townhouse / House.
await p.goto(`${base}/tools/comp-report/`);
await settle();
await p.getByRole('button', { name: '+ New comp' }).first().click();
await p.waitForTimeout(500);
await p.locator('#sh-nc-line').fill(LINK);
await p.locator('#sh-nc-line').press('Enter');
await p.waitForURL(/start=basics/, { timeout: 20000 });
await p.waitForFunction(() => !document.querySelector('.nc-pct'), null, { timeout: 30000 }).catch(() => errors.push('the read never landed'));
await settle();
await p.locator('.nc-hub .hb-close').click().catch(() => {});
await p.getByRole('button', { name: 'Sponsor unit', exact: true }).click();
check((await p.getByRole('button', { name: 'Sponsor unit', exact: true }).getAttribute('aria-pressed')) === 'true', 'Sponsor unit toggles on');
await shot('01-basics-sponsor-unit');

// 3 · Laundry / outdoors: a balcony and a terrace, then the size as an estimate.
await next(); await settle(400);
await next(); await settle(400);
const outdoor = p.getByRole('group', { name: 'The home’s own' }).nth(1);
await outdoor.getByRole('button', { name: 'Balcony', exact: true }).click();
await outdoor.getByRole('button', { name: 'Terrace', exact: true }).click();
await p.waitForTimeout(300);
check((await outdoor.getByRole('button', { name: 'Balcony', exact: true }).getAttribute('aria-pressed')) === 'true'
  && (await outdoor.getByRole('button', { name: 'Terrace', exact: true }).getAttribute('aria-pressed')) === 'true', 'balcony and terrace both picked');
check((await outdoor.getByRole('button', { name: 'None', exact: true }).getAttribute('aria-pressed')) !== 'true', 'None cleared by a pick');
await p.getByLabel('Outdoor size in square feet').fill('120');
await p.getByLabel('Outdoor size in square feet').press('Tab');
await p.locator('.nc-row', { hasText: 'Its size' }).getByRole('button', { name: /Estimate/ }).click();
check(/✓ Estimate/.test(await p.locator('.nc-row', { hasText: 'Its size' }).getByRole('button', { name: /Estimate/ }).innerText()), 'the outdoor size takes an estimate');
await shot('02-outdoor-several-estimate');

// 5 · Building amenities: the building's laundry is set (on the floor), a service unticks, Virtual doorman.
await p.getByRole('group', { name: 'The building’s' }).first().getByRole('button', { name: 'On the floor' }).click();
await next(); await settle(400);
// 4 · Home amenities: a decorative fireplace (Kara), and the exposure's one-per-side hint.
await chip('Fireplace', 'Decorative').click();
await p.waitForTimeout(300);
check(await pressed('Fireplace', 'Decorative'), 'Decorative fireplace picks');
check(/North or East/.test(await p.locator('.nc-row', { hasText: 'Exposure' }).first().innerText()), 'the exposure says one per side');
await shot('03a-home-amenities-fireplace-exposure');
await next(); await settle(400);
await chip('Services and facilities', 'Elevator').click();
await p.waitForTimeout(300);
const elevatorOn = await pressed('Services and facilities', 'Elevator');
await chip('Services and facilities', 'Elevator').click();
await p.waitForTimeout(300);
check((await pressed('Services and facilities', 'Elevator')) === !elevatorOn, 'Elevator ticks and unticks with the building laundry set');
await chip('Services and facilities', 'Doorman').click();
await p.waitForTimeout(200);
await chip('Services and facilities', 'Virtual doorman').click();
await p.waitForTimeout(300);
check(await pressed('Services and facilities', 'Virtual doorman'), 'Virtual doorman on');
check(!(await pressed('Services and facilities', 'Doorman')), 'Doorman off once Virtual doorman is picked');
await chip('Services and facilities', 'Part-time doorman').click();
await p.waitForTimeout(300);
check(await pressed('Services and facilities', 'Part-time doorman') && !(await pressed('Services and facilities', 'Virtual doorman')), 'Part-time doorman replaces Virtual doorman');
await shot('03-building-virtual-doorman');

// 6 · Client info: All cash first.
await next(); await settle(400);
const first = await p.getByRole('group', { name: 'Financing' }).getByRole('button').first().innerText();
check(first === 'All cash', `All cash leads Financing (${first})`);
await shot('04-client-cash-first');

// Sort: the open card's tag picker saves on a tap.
const id = execFileSync('node', [join(here, 'seed-report.mjs'), base, 'sort', 'buyer', 'condo', OWNER], { encoding: 'utf8' }).trim().split('\n').at(-1);
await p.goto(`${base}/tools/comp-report/?report=${id}&step=sort`);
// Sort opens straight into one comp at a time, with a way to the whole list.
await p.waitForSelector('.rv-modal', { timeout: 15000 }).catch(() => errors.push('Sort didn’t open into Review comps'));
await settle(800);
await shot('05a-sort-opens-one-at-a-time');
await p.getByRole('button', { name: 'See the whole list' }).click();
await p.waitForTimeout(500);
check(await p.locator('.rv-modal').count() === 0, 'See the whole list closes the flow');
await p.waitForSelector('.so-group');
await p.locator('.so-row').first().click();
await p.waitForTimeout(600);
const picker = p.locator('.so-card .so-tagsec .tag-groups').first();
check(await picker.count() === 1, 'the open card shows the tag picker');
const tag = picker.getByRole('button', { name: 'Same layout', exact: true });
const before = await tag.getAttribute('aria-pressed');
await tag.click();
await settle(900);
check((await picker.getByRole('button', { name: 'Same layout', exact: true }).getAttribute('aria-pressed')) !== before, 'a tap on a tag saves it');
await p.locator('.so-card .so-tagsec').first().scrollIntoViewIfNeeded();
await shot('05b-sort-tags-open');

await browser.close();
console.log(errors.length ? `PROBLEMS:\n${errors.join('\n')}` : 'all checks passed');
