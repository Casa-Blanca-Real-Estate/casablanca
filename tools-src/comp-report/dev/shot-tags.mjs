// DEV ONLY — the tag picker on Sort's open card, for the tag density pass (2026-12-08).
//   node tools-src/comp-report/dev/shot-tags.mjs <base> <reportId> <out.png> [width]
import { chromium } from 'playwright-core';
import { chromePath } from './chrome-path.mjs';
const [base, id, out, w = '1440'] = process.argv.slice(2);
const b = await chromium.launch({ executablePath: chromePath() });
const ctx = await b.newContext({ viewport: { width: Number(w), height: 1000 } });
await ctx.addInitScript(() => { sessionStorage.setItem('cr-dev-session', 'kimani@casa-blanca.com'); localStorage.setItem('cr-guide-seen', '1'); localStorage.setItem('cr-hubert-tip-seen', '1'); });
const p = await ctx.newPage();
await p.goto(`${base}/tools/comp-report/?report=${id}&step=sort`);
await p.waitForLoadState('networkidle').catch(() => {});
await p.waitForTimeout(1500);
const row = p.locator('.so-row').first();
await row.click().catch(() => {});
await p.waitForTimeout(800);
const edit = p.locator('.so-card').getByRole('button', { name: /edit|change|tags/i }).first();
if (await edit.count()) await edit.click().catch(() => {});
await p.waitForTimeout(800);
const g = p.locator('.tag-groups').first();
if (await g.count()) await g.scrollIntoViewIfNeeded();
await p.screenshot({ path: out, fullPage: false });
await b.close();
