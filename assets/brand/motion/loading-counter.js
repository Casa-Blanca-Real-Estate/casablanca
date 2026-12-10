/* Casa Blanca — the loading counter (0% → 100%), as a motion asset.
   One drawing for everything: the Brand Assets page's Motion tab previews and exports with it, and the
   pre-rendered MOV/WebM files in this folder were filmed from it (tools-src/brand-motion/render.mjs).

   Look (Kimani, 2026-11-11 → 2026-12-10):
   - Object Sans Heavy (800), 260px on a 1080 × 1080 frame, centred. Tracking −50 (the brand guidelines' kerning).
   - Tabular digits: the font has no tnum, so each digit sits in a slot as wide as its widest digit (0.738 em)
     and the number doesn't jitter as it counts. A leading 1 (10–19%, 100%) takes its own width instead,
     so it doesn't stand apart from the digits after it.
   - 30 fps, 2.5 s of counting: 0 → 90 decelerating (100/s down to 20/s), then 90 → 100 over the last second
     with a quadratic ease-out, so the slowdown reads from 90. 100% holds to the end (106 frames, ≈3.5 s).

   CasaLoadingCounter.draw(ctx, frame, color) clears and draws one frame on a 1080 × 1080 canvas.
   The page must have Object Sans 800 loaded first (await CasaLoadingCounter.ready()). */
(function (root) {
  var W = 1080, H = 1080, FPS = 30, FRAMES = 106;
  var SIZE = 260, TRACK = -0.05, SLOT = 0.738, ONE = 0.452;
  var FONT = '800 ' + SIZE + 'px "Object Sans"';

  function valueAt(f) {
    var t = f / FPS;
    if (t >= 2.5) return 100;
    if (t < 1.5) return Math.round(100 * t - 80 / 3 * t * t);
    var s = t - 1.5;
    return Math.round(90 + 10 * (1 - (1 - s) * (1 - s)));
  }

  function drawValue(ctx, v, color) {
    ctx.clearRect(0, 0, W, H);
    ctx.font = FONT;
    ctx.fillStyle = color || '#0f0f0f';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    var str = String(v), cells = [];
    for (var i = 0; i < str.length; i++) {
      cells.push({ ch: str[i], w: (i === 0 && str[i] === '1' && str.length > 1 ? ONE : SLOT) * SIZE });
    }
    cells.push({ ch: '%', w: ctx.measureText('%').width });
    var total = TRACK * SIZE * (cells.length - 1);
    cells.forEach(function (c) { total += c.w; });
    var m = ctx.measureText('0');
    var base = H / 2 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2;
    var x = (W - total) / 2;
    cells.forEach(function (c) {
      ctx.fillText(c.ch, x + c.w / 2, base);
      x += c.w + TRACK * SIZE;
    });
  }

  function draw(ctx, f, color) { drawValue(ctx, valueAt(f), color); }

  function ready() {
    return document.fonts ? document.fonts.load(FONT, '0123456789%') : Promise.resolve();
  }

  root.CasaLoadingCounter = { W: W, H: H, FPS: FPS, FRAMES: FRAMES, valueAt: valueAt, draw: draw, drawValue: drawValue, ready: ready };
})(typeof window !== 'undefined' ? window : this);
