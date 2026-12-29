import { curve } from './geometry.js';

const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c.getContext('2d', { willReadFrequently: true }); };
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
function random(seed) { return () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

// Three moving-average passes: nearly a Gaussian and the same in every browser (ctx.filter is not).
function soften(m, W, H, sigma) {
  const r = Math.max(1, Math.round(sigma * .95)), d = 2 * r + 1; let a = m, b = new Float32Array(m.length);
  for (let g = 0; g < 3; g++) {
    for (let y = 0; y < H; y++) { const o = y * W; let s = a[o] * r; for (let x = 0; x < r; x++) s += a[o + Math.min(x, W - 1)];
      for (let x = 0; x < W; x++) { s += a[o + Math.min(x + r, W - 1)]; b[o + x] = s / d; s -= a[o + Math.max(x - r, 0)]; } }
    const c = g ? a : new Float32Array(m.length);
    for (let x = 0; x < W; x++) { let s = b[x] * r; for (let y = 0; y < r; y++) s += b[Math.min(y, H - 1) * W + x];
      for (let y = 0; y < H; y++) { s += b[Math.min(y + r, H - 1) * W + x]; c[y * W + x] = s / d; s -= b[Math.max(y - r, 0) * W + x]; } }
    a = c;
  }
  return a;
}
function mask(c, W, H, points, sigma) {
  c.clearRect(0, 0, W, H); c.beginPath(); points.forEach((p, k) => k ? c.lineTo(...p) : c.moveTo(...p)); c.closePath(); c.fill();
  const d = c.getImageData(0, 0, W, H).data, m = new Float32Array(W * H);
  for (let k = 0; k < m.length; k++) m[k] = d[k * 4 + 3] / 255;
  return soften(m, W, H, sigma);
}

/** Paints the given steps on the image. t: eye frame, ad: adapter, both for this canvas. */
export function simulate(ctx, recipe, steps, t, ad) {
  const { width: W, height: H } = ctx.canvas, img = ctx.getImageData(0, 0, W, H), D = img.data, N = W * H, orig = D.slice();
  const scratch = canvas(W, H), rnd = random(7), px = p => t.px(ad(p));
  const L = new Float32Array(N); for (let k = 0; k < N; k++) L[k] = .3 * D[k * 4] + .59 * D[k * 4 + 1] + .11 * D[k * 4 + 2];
  const near = soften(L.slice(), W, H, t.w * .022), wide = soften(L.slice(), W, H, t.w * .11);
  let grain = new Float32Array(N); for (let k = 0; k < N; k++) grain[k] = rnd() - .5;
  const fineGrain = soften(grain.slice(), W, H, 1), coarseGrain = soften(grain, W, H, Math.max(2, t.w * .012));
  const normalise = m => { let s = 0; for (const v of m) s += v * v; s = Math.sqrt(s / N) || 1; for (let k = 0; k < N; k++) m[k] /= s; }; normalise(fineGrain); normalise(coarseGrain);
  const lidShape = recipe.steps.flatMap(p => p.shapes).find(f => f.id === 'lid');
  const fadeOut = (m, points) => { for (const q of points.map(px)) for (let k = 0; k < N; k++) if (m[k]) m[k] *= 1 - Math.exp(-(((k % W) - q[0]) ** 2 + ((k / W | 0) - q[1]) ** 2) / (2 * (t.w * .1) ** 2)); };
  const mLid = mask(scratch, W, H, curve(lidShape.points, true).map(px), t.w * .012); fadeOut(mLid, lidShape.fade);
  const eye = mask(scratch, W, H, [...t.up, ...t.low.slice(1, -1).reverse()].map(t.px), Math.max(1.5, t.w * .012));

  for (const f of steps.flatMap(p => p.shapes)) {
    const m = mask(scratch, W, H, curve(f.points, true).map(px), Math.max(1, f.blur * t.w * .55));
    fadeOut(m, f.fade ?? []);
    let s = 0, sl = 0;
    for (let k = 0; k < N; k++) {
      if (f.cut) m[k] *= 1 - clamp(mLid[k] * 1.6 - .3, 0, 1);
      if (f.inside) m[k] *= mLid[k];
      s += m[k]; sl += m[k] * wide[k];
    }
    const ref = sl / (s || 1), black = f.finish === 'black', pearly = f.finish === 'pearl';
    for (let k = 0; k < N; k++) {
      const al = m[k] * f.opacity; if (al < .004) continue;
      const detail = clamp(L[k] / (near[k] || 1), .72, 1.4), shadow = clamp(wide[k] / ref, .72, 1.3);
      let g = black ? 1 + (detail - 1) * .5 : detail ** (pearly ? 1.3 : .75) * shadow ** (pearly ? 1 : .8) * (1 + coarseGrain[k] * .015 + fineGrain[k] * .025);
      const light = pearly ? Math.max(0, fineGrain[k] - .9) * 16 + Math.max(0, shadow - .95) * 60 : 0;
      for (let j = 0; j < 3; j++) {
        let c = f.color[j] * g + light; const i = k * 4 + j;
        if (f.mode === 'darken') c = Math.min(c, D[i]);
        D[i] += (c - D[i]) * al;
      }
    }
  }
  for (let k = 0; k < N; k++) for (let j = 0; j < 3; j++) D[k * 4 + j] += (orig[k * 4 + j] - D[k * 4 + j]) * eye[k];
  ctx.putImageData(img, 0, 0);
  for (const p of steps) if (p.lashes) lashes(ctx, p.lashes, t, ad);
}

function hair(c, a, b, d, s) { // thin tapered tuft
  const l = Math.hypot(d[0] - a[0], d[1] - a[1]) || 1, n = [-(d[1] - a[1]) / l * s, (d[0] - a[0]) / l * s];
  c.beginPath(); c.moveTo(a[0] + n[0], a[1] + n[1]); c.quadraticCurveTo(b[0] + n[0] * .7, b[1] + n[1] * .7, ...d);
  c.quadraticCurveTo(b[0] - n[0] * .7, b[1] - n[1] * .7, a[0] - n[0], a[1] - n[1]); c.closePath(); c.fill();
}
function lashes(ctx, g, t, ad) {
  const r = random(11), gr = () => (r() + r() + r() - 1.5), px = p => t.px(ad(p)), thick = t.w * .0065;
  const upper = curve(g.upper), lower = curve(g.lower); // inner to outer / outer to inner
  ctx.save(); ctx.lineJoin = 'round';
  for (let layer = 0; layer < 2; layer++) for (let q = 0; q < 24; q++) {
    const T = clamp((q + .5 + gr() * .3) / 24, 0, 1), len = (.13 + .5 * T ** 1.5) * (.85 + r() * .25) * (layer ? .75 : 1);
    const ang = (100 - 118 * T ** 1.1 + gr() * 6) * Math.PI / 180, root = upper[Math.round((.1 + .9 * T) * (upper.length - 1))];
    const tip = [root[0] + Math.cos(ang) * len, root[1] + Math.sin(ang) * len + len * .13];
    for (let h = 0; h < 6; h++) {
      const a = upper[clamp(Math.round((.1 + .9 * T + (h - 2.5) * .006) * (upper.length - 1)), 0, upper.length - 1)], k = .72 + r() * .3;
      const d = [a[0] + (tip[0] - a[0]) * k + gr() * .012, a[1] + (tip[1] - a[1]) * k + gr() * .012];
      const b = [(a[0] + d[0]) / 2 + len * .06, (a[1] + d[1]) / 2 - len * .16];
      ctx.fillStyle = `rgba(${layer ? '30,24,27' : '15,12,14'},${.72 + r() * .25})`; hair(ctx, px(a), px(b), px(d), thick * (.7 + r() * .6));
    }
  }
  for (let q = 0; q < 13; q++) {
    const T = q / 12, a0 = lower[Math.round(T * (lower.length - 1))], len = .1 + r() * .07;
    for (let h = 0; h < 3; h++) { const a = [a0[0] + gr() * .01, a0[1]], d = [a0[0] + (.07 - .07 * T) + gr() * .012, a0[1] - len * (.7 + r() * .3)];
      ctx.fillStyle = `rgba(18,14,16,${.5 + r() * .3})`; hair(ctx, px(a), px([(a[0] + d[0]) / 2 - .01, (a[1] + d[1]) / 2]), px(d), thick * .6); }
  }
  ctx.restore();
}

/** Crisp outlines: solid where the edge must be sharp, dashed where it must be blended. */
export function guide(ctx, step, t, ad, s = t.w / 300) {
  const px = p => t.px(ad(p));
  const trace = (p, closed) => { ctx.beginPath(); curve(p, closed).map(px).forEach((q, k) => k ? ctx.lineTo(...q) : ctx.moveTo(...q)); if (closed) ctx.closePath(); };
  const outline = dashed => { ctx.setLineDash(dashed ? [12 * s, 9 * s] : []); ctx.strokeStyle = '#111'; ctx.lineWidth = 7 * s; ctx.stroke(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 3 * s; ctx.stroke(); ctx.setLineDash([]); };
  ctx.save(); ctx.lineJoin = ctx.lineCap = 'round';
  for (const f of step.shapes) if (!f.inside && !f.shadow) { trace(f.points, true); ctx.fillStyle = `rgba(${f.color},.5)`; ctx.fill(); outline(f.blur > .05); }
  if (step.line) { trace(step.line); outline(false); }
  (step.dots ?? []).map(px).forEach((p, k) => {
    for (const [r, c] of [[17, '#111'], [14, '#ffe14d']]) { ctx.beginPath(); ctx.arc(...p, r * s, 0, 7); ctx.fillStyle = c; ctx.fill(); }
    ctx.fillStyle = '#111'; ctx.font = `700 ${19 * s}px system-ui`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(k + 1, p[0], p[1] + s);
  });
  ctx.restore();
}
