// DEV ONLY — Zach's walk (2026-12-14): Send with things to check (Copy open) and with one that can't go to a
// client (Copy greyed; a press says why and marks it), and the progress row's Email step. 1440 and 2400 wide.
//   node tools-src/comp-report/dev/shot-send-unblock.mjs <base> <outDir>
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
const seed = () => execFileSync('node', [join(here, 'seed-report.mjs'), base, 'send', 'buyer', 'condo', OWNER], { encoding: 'utf8' }).trim().split('\n').at(-1);
/** Puts a headline on the seeded report's email: the only change each case needs. */
async function withHeadline(id, value, signed) {
  const workspace = await api(`/api/comp-report/workspace?report=${id}`);
  const today = new Date().toISOString().slice(0, 10);
  const send = { ...(workspace.state.send ?? {}), headline: { value, asOf: today }, clientFlowSeen: true, ...(signed ? { signOff: { value: signed, asOf: today } } : {}) };
  await api('/api/comp-report/workspace', 'PATCH', { reportId: id, state: { ...workspace.state, send } });
}
// To check: a figure QA can't trace (Copy stays open). Must fix: the email isn't signed (Copy waits).
const cases = [
  ['to-check', 'The closest sales put the home near $5.55M, a little above where I’d start.', 'Kimani'],
  ['must-fix', 'The closest sales put the home near $5.55M, a little above where I’d start.', null],
];
const ids = {};
for (const [name, headline, signed] of cases) {
  ids[name] = seed();
  await withHeadline(ids[name], headline, signed);
}
const errors = [];
const browser = await chromium.launch({ executablePath: chromePath() });
for (const width of [1440, 2400]) {
  const ctx = await browser.newContext({ viewport: { width, height: 1000 }, deviceScaleFactor: 1 });
  await ctx.addInitScript((e) => sessionStorage.setItem('cr-dev-session', e), OWNER);
  await ctx.addInitScript(() => { try { localStorage.removeItem('cr-build-notes'); localStorage.setItem('cr-view-as-new-agent', '0'); localStorage.setItem('cr-guide-off', '1'); } catch {} });
  for (const [name] of cases) {
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errors.push(`${name}: ${e}`));
    await p.goto(`${base}/tools/comp-report/?report=${ids[name]}`);
    await p.locator('.sh-step', { hasText: 'Email' }).click({ timeout: 30000 });
    await p.waitForSelector('.se2-preview', { timeout: 30000 });
    await p.waitForTimeout(1500);
    // Close anything that opened over Send (the client step, the guide).
    for (let k = 0; k < 3; k++) await p.keyboard.press('Escape');
    // Read it to the end.
    await p.locator('.se2-preview').evaluate((el) => { el.scrollTop = el.scrollHeight; el.dispatchEvent(new Event('scroll')); });
    await p.waitForTimeout(800);
    await p.screenshot({ path: join(out, `${width}-${name}-1-rail.png`) });
    if (name === 'must-fix') {
      await p.locator('.se2-open').click({ force: true }); // aria-disabled, but it answers a press
      await p.waitForTimeout(900);
      await p.screenshot({ path: join(out, `${width}-${name}-2-pressed.png`) });
    }
    await p.locator('.sh-step', { hasText: 'Email' }).blur();
    await p.mouse.move(5, 500);
    await p.locator('.sh-steps').screenshot({ path: join(out, `${width}-${name}-steps.png`) });
    await p.close();
  }
  await ctx.close();
}
await browser.close();
console.log(JSON.stringify({ ids, errors }, null, 1));
