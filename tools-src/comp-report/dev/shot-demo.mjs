// DEV ONLY — Add comps with demo mode off, then on (2026-12-08).
//   node tools-src/comp-report/dev/shot-demo.mjs <base> <reportId> <outDir>
import { chromium } from 'playwright-core';
import { chromePath } from './chrome-path.mjs';
const [base, id, out] = process.argv.slice(2);
const b = await chromium.launch({ executablePath: chromePath() });
const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addInitScript(() => { sessionStorage.setItem('cr-dev-session', 'kimani@casa-blanca.com'); localStorage.setItem('cr-guide-seen', '1'); localStorage.setItem('cr-hubert-tip-seen', '1'); });
const p = await ctx.newPage();
const errors = [];
p.on('pageerror', (e) => errors.push(String(e)));
await p.goto(`${base}/tools/comp-report/?report=${id}&step=comps`);
await p.waitForLoadState('networkidle').catch(() => {});
await p.waitForTimeout(1500);
await p.screenshot({ path: `${out}/demo-off.png` });
await p.getByRole('button', { name: /^demo/i }).click();
await p.waitForLoadState('networkidle').catch(() => {});
await p.waitForTimeout(2000);
await p.screenshot({ path: `${out}/demo-on.png` });
await p.goto(`${base}/tools/comp-report/`);
await p.waitForLoadState('networkidle').catch(() => {});
await p.waitForTimeout(1500);
await p.screenshot({ path: `${out}/demo-on-reports.png`, fullPage: true });
await p.getByRole('button', { name: /^demo/i }).click();
await p.waitForTimeout(2000);
console.log('access fold after off:', await p.locator('#access').count(), errors.join('\n'));
await b.close();
