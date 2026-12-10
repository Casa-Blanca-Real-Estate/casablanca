// Films the loading counter for the Brand Assets page's pre-rendered downloads (MOV/WebM need ffmpeg; the page
// makes the PNG sequence, WebM and MP4 for any colour itself, in the browser).
//   node tools-src/brand-motion/render.mjs [outDir]          → assets/brand/motion/ by default
//   node tools-src/brand-motion/render.mjs --stills a,b,c     → PNG stills of those values, black, in /tmp/counter-stills
// Needs Playwright's Chromium and ffmpeg (libvpx-vp9, prores_ks).
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const COLORS = { black: '#0f0f0f', white: '#ffffff', lavender: '#aaa3cf' };
const args = process.argv.slice(2);
// Playwright from the project if installed, else the global install (the cloud env has it globally).
let chromium;
try { ({ chromium } = await import('playwright')); }
catch { ({ chromium } = createRequire(import.meta.url)(path.join(execFileSync('npm', ['root', '-g']).toString().trim(), 'playwright'))); }
const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto('file://' + path.join(here, 'harness.html'));
await page.evaluate(() => CasaLoadingCounter.ready());
const save = (file, url) => fs.writeFileSync(file, Buffer.from(url.split(',')[1], 'base64'));
const ff = (...a) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a], { stdio: 'inherit' });
if (args[0] === '--stills') {
  const out = '/tmp/counter-stills'; fs.mkdirSync(out, { recursive: true });
  for (const v of args[1].split(',')) save(path.join(out, `still_${v}.png`), await page.evaluate(([v]) => valueData(+v, '#0f0f0f'), [v]));
  console.log('stills in', out);
} else {
  const outDir = path.resolve(args[0] || path.join(repo, 'assets/brand/motion'));
  const frames = await page.evaluate(() => CasaLoadingCounter.FRAMES);
  for (const [name, hex] of Object.entries(COLORS)) {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'counter-'));
    for (let f = 0; f < frames; f++) save(path.join(tmp, `frame_${String(f).padStart(4, '0')}.png`), await page.evaluate(([f, c]) => frameData(f, c), [f, hex]));
    const seq = path.join(tmp, 'frame_%04d.png'), base = path.join(outDir, `casa-loading-counter-${name}`);
    ff('-framerate', '30', '-i', seq, '-c:v', 'prores_ks', '-profile:v', '4444', '-pix_fmt', 'yuva444p10le', '-alpha_bits', '16', '-vendor', 'apl0', base + '.tmp.mov');
    fs.renameSync(base + '.tmp.mov', base + '.mov');
    ff('-framerate', '30', '-i', seq, '-c:v', 'libvpx-vp9', '-pix_fmt', 'yuva420p', '-crf', '18', '-b:v', '0', '-auto-alt-ref', '0', '-row-mt', '1', base + '.tmp.webm');
    fs.renameSync(base + '.tmp.webm', base + '.webm');
    if (name === 'black') {
      ff('-f', 'lavfi', '-i', 'color=white:s=1080x1080:r=30', '-framerate', '30', '-i', seq, '-filter_complex', '[0][1]overlay=shortest=1,format=yuv420p', '-c:v', 'libx264', '-crf', '18', '-preset', 'veryfast', '-movflags', '+faststart', base + '-preview.tmp.mp4');
      fs.renameSync(base + '-preview.tmp.mp4', base + '-preview.mp4');
    }
    fs.rmSync(tmp, { recursive: true });
    console.log('rendered', name);
  }
}
await browser.close();
