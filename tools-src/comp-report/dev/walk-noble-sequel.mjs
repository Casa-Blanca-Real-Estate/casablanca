// DEV ONLY — before/after shots for the follow-ups to Noble's second walk (2026-12-04): his CSV on Add comps,
// Hubert closed with the first-run tip, the General step's tips, the client step's order and Your recommendation,
// and Done. Against the local dev server and the fakes (README, "Local development").
// playwright-core isn't a dependency: run 'npm i --no-save playwright-core' first (it uses the preinstalled Chromium).
//   WALK_WIDTH=1440 node tools-src/comp-report/dev/walk-noble-sequel.mjs <base> <outDir>
import { chromium } from 'playwright-core';
import { chromePath } from './chrome-path.mjs';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const W = Number(process.env.WALK_WIDTH) || 1440;
const [base = 'http://localhost:5173', out = join(here, 'out-noble')] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const email = 'kimani@casa-blanca.com';
const token = 'dev.' + Buffer.from(email).toString('base64url');
const today = new Date().toISOString().slice(0, 10);
const e = (value) => ({ value, asOf: today });
const api = async (path, method = 'GET', body) => {
  const res = await fetch(base + path, { method, headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${path} ${res.status} ${text}`);
  return JSON.parse(text);
};
const seed = (stage) => execFileSync('node', [join(here, 'seed-report.mjs'), base, stage, 'buyer', 'condo', email], { encoding: 'utf8' }).trim().split('\n').at(-1);

// Noble's home and his comparables CSV.
await api('/api/comp-report/me');
const { report } = await api('/api/comp-report/reports', 'POST', { title: '61 Eastern Parkway #5G', propertyType: 'coop' });
const noble = report.id;
await api('/api/comp-report/workspace', 'PATCH', {
  reportId: noble, propertyType: 'coop',
  brief: { audience: e('buyer'), clientName: e('Noble’s client') },
  state: {
    intake: { address: e('61 Eastern Parkway, Brooklyn, NY'), unit: e('5G'), beds: e(1), baths: e(1), askingPrice: e(625000), commonCharges: e(1609) },
    reached: 'comps', hubertSeen: true,
  },
});
const csv = readFileSync(join(here, '../../../docs/comp-report/sources/streeteasy-comparables-export-61-eastern-pkwy-5g-2026-12-04.csv'));
await api('/api/comp-report/imports', 'POST', { reportId: noble, filename: 'comparables.csv', asOf: '2026-12-04', contentBase64: csv.toString('base64') });
const send = seed('send');
const sent = seed('sent');

const errors = [];
const browser = await chromium.launch({ executablePath: chromePath() });
const ctx = await browser.newContext({ viewport: { width: W, height: W > 2000 ? 1300 : 900 } });
await ctx.addInitScript((m) => {
  sessionStorage.setItem('cr-dev-session', m);
  try { localStorage.removeItem('cr-build-notes'); localStorage.setItem('cr-view-as-new-agent', '0'); localStorage.setItem('cr-guide-seen', '1'); } catch {}
}, email);
const p = await ctx.newPage();
p.on('pageerror', (x) => errors.push(`pageerror ${x}`));
const settle = async () => { await p.waitForLoadState('networkidle').catch(() => {}); await p.waitForTimeout(1200); };
const shot = async (name, full = true) => { await p.waitForTimeout(500); await p.screenshot({ path: join(out, `${name}.png`), fullPage: full }); };
const url = (id, q) => `${base}/tools/comp-report/?report=${id}&${q}`;

await p.goto(url(noble, 'step=comps'));
await settle();
await shot('01-add-comps-noble-csv');
await p.goto(url(noble, 'start=general'));
await settle();
await shot('02-general-step', false);
const floorTip = p.getByRole('button', { name: /about floor/i });
if (await floorTip.count()) { await floorTip.first().click(); await shot('02b-floor-tip', false); }
await p.goto(url(send, 'step=send'));
await settle();
await shot('03-client-step-opens', false);
// To the last step of the client flow.
for (let k = 0; k < 12; k++) {
  const next = p.getByRole('dialog').getByRole('button', { name: /^Next →$/ });
  if (!(await next.count())) break;
  await next.click();
  await p.waitForTimeout(400);
}
await p.setViewportSize({ width: W, height: 2000 });
await shot('04-client-step-last', false);
await p.setViewportSize({ width: W, height: W > 2000 ? 1300 : 900 });
await p.goto(url(sent, 'step=done'));
await settle();
await shot('05-done');
await browser.close();
console.log(out);
if (errors.length) console.log(errors.join('\n'));
