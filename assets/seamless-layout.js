/*
 * SeamlessLayout — lays photos out on one long strip that is cut into
 * Instagram carousel slides, in the style of Casa Blanca's feature
 * carousels: photos of mixed sizes sit on a plain ground, cross the slide
 * edges so the swipe feels continuous, and framed photos float over the
 * seams.
 *
 * No DOM needed: every function here works on plain numbers, so any Studio
 * page (or a Netlify function) can reuse it as is. Used by the Seamless
 * carousel maker (tools/seamless-carousel/), ported 2026-12-24 from Kimani's
 * Claude artifact of the same name, unchanged.
 *
 *   SeamlessLayout.layout(photos, opts) -> { items, unused, width, height }
 *     photos: [{ id, w, h }]  in the order they should run along the strip
 *     opts:   { slides, slideW, slideH, margin, gap, border, seed }
 *     items:  [{ id, x, y, w, h, z, framed, zoom, fx, fy }] in strip pixels
 *
 *   SeamlessLayout.crop(item, photoW, photoH) -> { sx, sy, sw, sh }
 *     the part of the photo that fills the item's box (cover fit, zoom, focus)
 *
 *     opts.style: "centered" (one main photo centred on each slide, framed
 *     transitions across the slide edges) or "flow" (free-running strip)
 *
 *   SeamlessLayout.suggestSlides(photoCount, style) -> number of slides
 *   SeamlessLayout.seamReport(items, opts) -> [{ seam, x, covered }]
 */
(function (root) {
  "use strict";

  function rng(seed) {
    let s = (seed >>> 0) || 1;
    return function () {
      s ^= s << 13; s >>>= 0;
      s ^= s >>> 17;
      s ^= s << 5; s >>>= 0;
      return s / 4294967296;
    };
  }

  const kind = (p) => {
    const a = p.w / p.h;
    return a < 0.92 ? "portrait" : a > 1.12 ? "landscape" : "square";
  };

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  // Flow: about 1.5 photos per slide reads as busy but not crowded.
  // Centered: one main photo per slide plus one transition per slide edge.
  function suggestSlides(count, style) {
    if (style === "centered") return clamp(Math.ceil(count / 2), 2, 20);
    return clamp(Math.round(count / 1.5), 2, 20);
  }
  function photosFor(slides, style) {
    if (style === "centered") return slides * 2 - 1;
    return Math.round(slides * 1.5);
  }

  // One base column: a tall photo, a full-height spread, or two landscapes
  // stacked with a stagger. Cell x values are relative to the column.
  function makeColumn(queue, o, r) {
    const H = o.slideH, m = o.margin, inner = H - 2 * m;
    const p = queue.shift();
    const k = kind(p), a = p.w / p.h;
    const bleed = r() < o.bleedChance;
    if (k === "landscape" && queue.length && kind(queue[0]) === "landscape" && r() < 0.6) {
      const q = queue.shift();
      const vg = Math.max(o.gap, m * 0.75);
      const hh = (inner - vg) / 2;
      const w1 = hh * a, w2 = hh * (q.w / q.h);
      const off = r() * 0.28 * Math.min(w1, w2);
      const topFirst = r() < 0.5;
      const cells = [
        { id: p.id, x: topFirst ? 0 : off, y: m, w: w1, h: hh },
        { id: q.id, x: topFirst ? off : 0, y: m + hh + vg, w: w2, h: hh },
      ];
      const w = Math.max(cells[0].x + w1, cells[1].x + w2);
      return { w, nat: w, cells };
    }
    let h = bleed ? H : inner, y = bleed ? 0 : m;
    if (k === "landscape" && !bleed && r() < 0.35) {
      // a shorter spread, pinned to the top or bottom, leaves air like the reference
      h = inner * 0.66;
      y = r() < 0.5 ? m : H - m - h;
    }
    const w = clamp(h * a, o.slideW * 0.5, o.slideW * 1.85);
    return { w, nat: w, cells: [{ id: p.id, x: 0, y, w, h }] };
  }

  function layout(photos, opts) {
    const o = Object.assign(
      { slides: 8, slideW: 1080, slideH: 1350, margin: 40, gap: 24, border: 12, seed: 1, bleedChance: 0.25, style: "flow" },
      opts || {}
    );
    if (o.style === "centered") {
      const c = layoutCentered(photos, o);
      if (c) return c;
    }
    const N = o.slides, S = o.slideW, H = o.slideH, m = o.margin, g = o.gap;
    const W = N * S;
    const r = rng(o.seed);
    const queue = photos.slice();
    const items = [];
    if (!queue.length) return { items, unused: [], width: W, height: H };

    // Leave about a third of the photos for floaters when there are enough.
    const floatTarget = queue.length >= 4 ? Math.min(N - 1, Math.round(queue.length * 0.3)) : 0;
    const usable = W - 2 * m;
    const cols = [];
    let sum = 0;
    const baseLimit = queue.length - floatTarget;
    let taken = 0;
    while (queue.length && (sum < usable * 0.9 || cols.length === 0) && taken < Math.max(1, baseLimit)) {
      const before = queue.length;
      const c = makeColumn(queue, o, r);
      taken += before - queue.length;
      cols.push(c);
      sum += c.w + (cols.length > 1 ? g : 0);
    }
    // If the floaters ran the base short, pull more photos into the base.
    while (queue.length && sum < usable * 0.75) {
      const c = makeColumn(queue, o, r);
      cols.push(c);
      sum += c.w + g;
    }

    // Stretch or squeeze every column so the base fills the strip exactly.
    const gaps = g * (cols.length - 1);
    const k = (usable - gaps) / (sum - gaps);
    cols.forEach((c) => (c.w *= k));

    // Keep column edges away from slide seams, so photos cross them.
    const near = Math.min(140, S * 0.13), push = Math.min(260, S * 0.24);
    for (let pass = 0; pass < 4; pass++) {
      let x = m;
      for (let i = 0; i < cols.length - 1; i++) {
        x += cols[i].w;
        const gapL = x, gapR = x + g;
        for (let s = 1; s < N; s++) {
          const sx = s * S;
          if (sx > gapL - near && sx < gapR + near) {
            // move the boundary left or right, whichever costs less
            const dR = sx + push - gapL, dL = gapR - (sx - push);
            const canR = cols[i + 1].w - dR > cols[i + 1].nat * k * 0.6 && cols[i].w + dR < cols[i].nat * 2.1;
            const canL = cols[i].w - dL > cols[i].nat * k * 0.6 && cols[i + 1].w + dL < cols[i + 1].nat * 2.1;
            if (canR && (!canL || dR <= dL)) { cols[i].w += dR; cols[i + 1].w -= dR; x += dR; }
            else if (canL) { cols[i].w -= dL; cols[i + 1].w += dL; x -= dL; }
          }
        }
        x += g;
      }
    }

    let x = m, z = 1;
    cols.forEach((c) => {
      const f = c.w / c.nat;
      c.cells.forEach((cell) => {
        items.push({ id: cell.id, x: x + cell.x * f, y: cell.y, w: cell.w * f, h: cell.h, z: z, framed: false, zoom: 1, fx: 0.5, fy: 0.5, role: "base" });
      });
      x += c.w + g;
    });

    // Floaters: framed photos straddling seams, worst-covered seams first.
    const report = seamReport(items, o);
    const seams = report.slice().sort((a, b) => (a.covered === b.covered ? a.seam - b.seam : a.covered ? 1 : -1));
    let top = r() < 0.5;
    const placed = [];
    for (const sm of seams) {
      if (!queue.length) break;
      const p = queue.shift();
      const kk = kind(p), a = p.w / p.h;
      let w, h;
      if (kk === "portrait") { h = H * (0.5 + r() * 0.1); w = h * a; }
      else if (kk === "landscape") { w = S * (0.5 + r() * 0.12); h = w / a; }
      else { w = S * (0.42 + r() * 0.08); h = w; }
      const split = 0.35 + r() * 0.3;
      const fxp = clamp(sm.x - w * split, m, W - m - w);
      const fy = top ? m + r() * 40 : H - m - h - r() * 40;
      placed.push({ id: p.id, x: fxp, y: fy, w, h, z: 10 + placed.length, framed: true, zoom: 1, fx: 0.5, fy: 0.5, role: "float" });
      top = !top;
    }
    return { items: items.concat(placed), unused: queue.map((p) => p.id), width: W, height: H };
  }

  // "Centered" style: every slide has one main photo centred in it, and smaller
  // framed photos sit across the slide edges as transitions between slides.
  // Photos are used in order: main, transition, main, transition, ...
  function layoutCentered(photos, o) {
    const N = o.slides, S = o.slideW, H = o.slideH, m = o.margin, W = N * S;
    const r = rng(o.seed), inner = H - 2 * m;
    const queue = photos.slice();
    if (queue.length < N) return null; // not enough for a main photo on every slide
    const nT = Math.min(N - 1, queue.length - N);
    // spread the transitions evenly over the seams
    const seamHas = new Set();
    for (let k = 0; k < nT; k++) seamHas.add(1 + Math.floor(((k + 0.5) * (N - 1)) / nT));
    const items = [];
    let top = r() < 0.5;
    for (let s = 0; s < N; s++) {
      const p = queue.shift(), a = p.w / p.h, k = kind(p);
      let w, h;
      if (k === "portrait") { h = inner * (0.84 + r() * 0.12); w = h * a; }
      else if (k === "landscape") { w = S * (0.82 + r() * 0.1); h = w / a; }
      else { w = S * (0.72 + r() * 0.1); h = w; }
      if (w > S - 2 * m) { w = S - 2 * m; h = w / a; }
      if (h > inner) { h = inner; w = h * a; }
      if (s === 0 && o.coverBleed) {
        // cover slide: the first photo fills the whole slide, under the title art
        items.push({ id: p.id, x: 0, y: 0, w: S, h: H, z: 0, framed: false, zoom: 1, fx: 0.5, fy: 0.42, role: "cover", bg: true });
      } else {
        let y = (H - h) / 2;
        if (s === N - 1 && o.endReserve) {
          // leave the bottom of the last slide clear for the logo
          const room = H - m - o.endReserve - m;
          if (h > room) { h = room; w = h * a; if (w > S - 2 * m) { w = S - 2 * m; h = w / a; } }
          y = m + (room - h) / 2;
        }
        items.push({ id: p.id, x: s * S + (S - w) / 2, y, w, h, z: 1, framed: false, zoom: 1, fx: 0.5, fy: 0.5, role: "main" });
      }
      const seam = s + 1;
      if (seamHas.has(seam) && queue.length) {
        const q = queue.shift(), b = q.w / q.h, kq = kind(q);
        let tw, th;
        if (kq === "portrait") { th = H * (0.36 + r() * 0.05); tw = th * b; }
        else if (kq === "landscape") { tw = S * (0.44 + r() * 0.06); th = tw / b; }
        else { tw = S * 0.38; th = tw; }
        const tx = seam * S - tw / 2;
        const ty = top ? m * 0.5 : H - m * 0.5 - th;
        items.push({ id: q.id, x: tx, y: ty, w: tw, h: th, z: 10 + seam, framed: true, zoom: 1, fx: 0.5, fy: 0.5, role: "float" });
        top = !top;
      }
    }
    return { items, unused: queue.map((p) => p.id), width: W, height: H };
  }

  // Which seams have a photo running across them (not just touching).
  function seamReport(items, opts) {
    const N = opts.slides, S = opts.slideW, out = [];
    for (let s = 1; s < N; s++) {
      const x = s * S;
      const covered = items.some((it) => it.x < x - 60 && it.x + it.w > x + 60);
      out.push({ seam: s, x, covered });
    }
    return out;
  }

  // Cover-fit the photo into the box, then zoom and move toward the focus point.
  function crop(item, pw, ph) {
    const scale = Math.max(item.w / pw, item.h / ph) * (item.zoom || 1);
    const sw = item.w / scale, sh = item.h / scale;
    const sx = clamp((item.fx ?? 0.5) * pw - sw / 2, 0, pw - sw);
    const sy = clamp((item.fy ?? 0.5) * ph - sh / 2, 0, ph - sh);
    return { sx, sy, sw, sh, scale };
  }

  const api = { layout, crop, seamReport, suggestSlides, photosFor, kind };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.SeamlessLayout = api;
})(typeof self !== "undefined" ? self : this);
