// DEV ONLY — the email-comps picker (CR-19): Send's "Comps in the email" card, as tiered, then with a 2nd-tier
// comp ticked in and a 1st-tier one ticked out. playwright-core isn't a dependency: 'npm i --no-save playwright-core'.
//   node tools-src/comp-report/dev/shot-email-picks.mjs <base> <outDir>
import { chromium } from 'playwright-core';
import { chromePath } from './chrome-path.mjs';
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const [base = 'http://localhost:5173', out = join(here, 'out')] = process.argv.slice(2);
const OWNER = 'kimani@casa-blanca.com';
mkdirSync(out, { recursive: true });
const token = 'dev.' + Buffer.from(OWNER).toString('base64url');
const api = async (path, method = 'GET', body) => {
  const res = await fetch(base + path, { method, headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  if (!res.ok) throw new Error(`${method} ${path} ${res.status} ${await res.text()}`);
  return res.json();
};
const id = execFileSync('node', [join(here, 'seed-report.mjs'), base, 'send', 'buyer', 'condo', OWNER], { encoding: 'utf8' }).trim().split('\n').at(-1);
const workspace = await api(`/api/comp-report/workspace?report=${id}`);
const today = new Date().toISOString().slice(0, 10);
const send = { ...(workspace.state.send ?? {}), headline: { value: 'The closest sales put the home at:', asOf: today }, clientFlowSeen: true, signOff: { value: 'Kimani', asOf: today } };
await api('/api/comp-report/workspace', 'PATCH', { reportId: id, state: { ...workspace.state, send } });

const errors = [];
const browser = await chromium.launch({ executablePath: chromePath() });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
await ctx.addInitScript((e) => sessionStorage.setItem('cr-dev-session', e), OWNER);
await ctx.addInitScript(() => { try { localStorage.setItem('cr-view-as-new-agent', '0'); localStorage.setItem('cr-guide-off', '1'); } catch {} });
const p = await ctx.newPage();
p.on('pageerror', (e) => errors.push(String(e)));
await p.goto(`${base}/tools/comp-report/?report=${id}`);
await p.locator('.sh-step', { hasText: 'Email' }).click({ timeout: 30000 });
await p.waitForSelector('.se2-preview', { timeout: 30000 });
await p.waitForTimeout(1500);
for (let k = 0; k < 3; k++) await p.keyboard.press('Escape');
const card = p.locator('section[aria-label="Comps in the email"]');
await card.scrollIntoViewIfNeeded();
await card.screenshot({ path: join(out, '1-tiers.png') });
const before = (await p.locator('.se2-preview').textContent()).toLowerCase();
await card.getByRole('button', { name: 'Choose' }).click();
await p.waitForTimeout(300);
// Tick the first 2nd-tier comp in; tick the first 1st-tier one out.
const secondRow = card.locator('li', { has: p.locator('.se2-pick-tag') }).first();
const name2 = (await secondRow.locator('.se2-pick-name').textContent()).replace('2nd tier', '').replace('★', '').trim().toLowerCase();
await secondRow.locator('input').check();
await p.waitForTimeout(700);
const firstRow = card.locator('li', { hasNot: p.locator('.se2-pick-tag') }).nth(1);
const name1 = (await firstRow.locator('.se2-pick-name').textContent()).replace('★', '').trim().toLowerCase();
await firstRow.locator('input').uncheck();
await p.waitForTimeout(1200);
await card.screenshot({ path: join(out, '2-picked.png') });
const after = (await p.locator('.se2-preview').textContent()).toLowerCase();
const street = (s) => s.split(' #')[0];
console.log(JSON.stringify({ id, name2, name1, added: !before.includes(street(name2)) && after.includes(street(name2)), dropped: before.includes(street(name1)) && !after.includes(street(name1)), errors }, null, 1));
await p.screenshot({ path: join(out, '3-send.png') });
await browser.close();
