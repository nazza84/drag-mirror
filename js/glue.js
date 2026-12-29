// The model says where the eye is, but trembles, and from very close it is wrong without knowing it.
// Here the guide moves with the skin itself, by comparing pictures; the model only corrects it slowly.
import { similarity } from './align.js';
import { firm } from './confidence.js';

export const WIDE = { W: 192, H: 176, reach: 3 }, CLOSE = { W: 192, H: 160, reach: 1.5 }; // reach: half width in eye widths
/** Grey picture of a part of the frame: the frame point (x, y) lies at ((x - left) * z, (y - top) * z). frame: its size; outside it there is nothing to compare. */
export function picture(data, W, H, left, top, z, frame = { W: Infinity, H: Infinity }) {
  const g = new Float32Array(W * H); for (let k = 0; k < g.length; k++) g[k] = .3 * data[k * 4] + .59 * data[k * 4 + 1] + .11 * data[k * 4 + 2];
  return { g, W, H, left, top, z, frame };
}
/** The same picture at half size: small details disappear and larger shifts can be found. */
export function half(p) {
  const W = p.W >> 1, H = p.H >> 1, g = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const k = 2 * y * p.W + 2 * x; g[y * W + x] = (p.g[k] + p.g[k + 1] + p.g[k + p.W] + p.g[k + p.W + 1]) / 4; }
  return { ...p, g, W, H, z: p.z / 2 };
}
function at(p, X, Y) { // brightness at a frame point, NaN where there is no picture
  if (!(X > 1 && Y > 1 && X < p.frame.W - 1 && Y < p.frame.H - 1)) if (p.frame.W < Infinity) return NaN;
  const x = (X - p.left) * p.z - .5, y = (Y - p.top) * p.z - .5, i = Math.floor(x), j = Math.floor(y); if (!(i >= 0 && j >= 0 && i < p.W - 1 && j < p.H - 1)) return NaN;
  const s = x - i, t = y - j, k = j * p.W + i, g = p.g; return (g[k] * (1 - s) + g[k + 1] * s) * (1 - t) + (g[k + p.W] * (1 - s) + g[k + p.W + 1] * s) * t;
}
/** Grey thumbnail of the area around an eye, for darkness(). */
export function thumbnail(p, c, w, { W, H, width }) {
  const z = width * w / W, out = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let s = 255; for (const a of [-.33, 0, .33]) for (const b of [-.33, 0, .33]) s = Math.min(s, at(p, c[0] + (x + .5 + a - W / 2) * z, c[1] + (y + .5 + b - H / 2) * z) || 119); out[y * W + x] = s; } // the darkest, not the mean: a pupil must stay dark
  return out;
}
/**
 * Shift, zoom and rotation that bring picture A onto B around centre c (Gauss-Newton; what moves on its own, like a hand, weighs little).
 * w: eye width in A; start: first guess [shift x, shift y, zoom - 1, rotation], in eye widths and radians; reach: half width of the area compared.
 * Returns the function point -> point, with p (the result) and score (1 = identical pictures).
 */
export function motion(A, B, c, w, start, reach = 2.6, skip) {
  const e = 1 / A.z, R = reach * w, step = R / 26, pts = [];
  for (let y = -.9 * R; y < .9 * R; y += step) for (let x = -R; x < R; x += step) {
    if (skip?.(x / w, y / w)) continue;
    const X = c[0] + x, Y = c[1] + y, v = at(A, X, Y), gx = (at(A, X + e, Y) - at(A, X - e, Y)) / 2 * A.z * w, gy = (at(A, X, Y + e) - at(A, X, Y - e)) / 2 * A.z * w, u = x / w, n = y / w;
    if (isFinite(v + gx + gy)) pts.push({ x, y, v, J: [gx, gy, gx * u + gy * n, gy * u - gx * n] });
  }
  if (pts.length < 300) return null;
  const p = [...start], move = ([x, y]) => { const a = x - c[0], b = y - c[1]; return [c[0] + p[0] * w + (1 + p[2]) * a - p[3] * b, c[1] + p[1] * w + p[3] * a + (1 + p[2]) * b]; };
  const mean = pts.reduce((s, q) => s + q.v, 0) / pts.length, spread = Math.sqrt(pts.reduce((s, q) => s + (q.v - mean) ** 2, 0) / pts.length) || 1;
  // Exposure changes between pictures: brightness and contrast of B are brought to those of A before comparing.
  const compare = () => { const b = pts.map(q => { const [X, Y] = move([c[0] + q.x, c[1] + q.y]); return at(B, X, Y); }); let n = 0, s = 0, ss = 0; for (const v of b) if (isFinite(v)) { n++; s += v; ss += v * v; } const m = s / n, k = spread / (Math.sqrt(ss / n - m * m) || 1); return n < 300 ? null : { gain: Math.min(2, Math.max(.5, k)), r: b.map((v, i) => (v - m) * Math.min(2, Math.max(.5, k)) + mean - pts[i].v) }; };
  for (let n = 0; n < 10; n++) {
    const now = compare(); if (!now) return null; const M = Array.from({ length: 4 }, () => new Float64Array(5));
    pts.forEach((q, k) => { const d = now.r[k]; if (!isFinite(d)) return; const weight = 1 / (1 + (d / 8) ** 2); for (let i = 0; i < 4; i++) { for (let j = 0; j < 4; j++) M[i][j] += weight * q.J[i] * q.J[j]; M[i][4] -= weight * q.J[i] * d; } });
    for (let i = 0; i < 4; i++) { const d = M[i][i]; if (!(Math.abs(d) > 1e-6)) return null; for (let j = i; j < 5; j++) M[i][j] /= d; for (let k = 0; k < 4; k++) if (k !== i) { const f = M[k][i]; for (let j = i; j < 5; j++) M[k][j] -= f * M[i][j]; } }
    // The slopes are those of A: seen from A, the correction applies before the zoom and rotation found so far.
    const [a, b, z, r] = M.map(m => m[4]), k = 1 + p[2], q = p[3]; p[0] += k * a - q * b; p[1] += q * a + k * b; p[2] += k * z - q * r; p[3] += k * r + q * z;
    if (Math.hypot(a, b) < .0005 && Math.hypot(z, r) < .001) break;
  }
  // The score counts the tiles that look the same: a brush or a finger spoils some of them, a wrong place almost all.
  const end = compare(); if (!end) return null; const tiles = new Map;
  pts.forEach((q, k) => { const y = end.r[k] + q.v; if (!isFinite(y)) return; const id = Math.floor((q.x / R + 1) * 3) * 9 + Math.floor((q.y / R + .9) * 3); let t = tiles.get(id); if (!t) tiles.set(id, t = [0, 0, 0, 0, 0, 0]); t[0]++; t[1] += q.v; t[2] += y; t[3] += q.v * q.v; t[4] += y * y; t[5] += q.v * y; });
  let good = 0, all = 0; for (const [n, a, b, aa, bb, ab] of tiles.values()) { const u = aa - a * a / n, v = bb - b * b / n; if (n < 25 || u / n < 16) continue; all++; if ((ab - a * b / n) / Math.sqrt(u * v || 1) > .7) good++; } // tiles without detail say nothing
  return Object.assign(move, { p, score: all < 6 ? 0 : good / all });
}
/** Rough search of a shift when the place is lost: tries them all on a tiny picture. Returns the best start for motion(). */
function search(A, B, c, w, start) {
  const pts = []; for (let y = -.8; y <= .8; y += .13) for (let x = -1; x <= 1; x += .13) { const v = at(A, c[0] + x * w, c[1] + y * w); if (isFinite(v)) pts.push([x, y, v]); }
  let best = -1, found = start;
  for (let dy = -.64; dy <= .65; dy += .08) for (let dx = -.8; dx <= .81; dx += .08) {
    const p = [start[0] + dx, start[1] + dy, start[2], start[3]]; let n = 0, a = 0, b = 0, aa = 0, bb = 0, ab = 0;
    for (const [x, y, v] of pts) { const u = at(B, c[0] + (p[0] + (1 + p[2]) * x - p[3] * y) * w, c[1] + (p[1] + p[3] * x + (1 + p[2]) * y) * w); if (!isFinite(u)) continue; n++; a += v; b += u; aa += v * v; bb += u * u; ab += u * v; }
    const z = n < pts.length / 2 ? -1 : (ab - a * b / n) / Math.sqrt((aa - a * a / n) * (bb - b * b / n) || 1); if (z > best) { best = z; found = p; }
  }
  return found;
}
// Where the tip of the nose falls between the eyes: it changes when the head turns, not when it only shifts.
export const facing = G => { const a = G[33], b = G[263], d = Math.hypot(b[0] - a[0], b[1] - a[1]); return ((G[4][0] - (a[0] + b[0]) / 2) * (b[0] - a[0]) + (G[4][1] - (a[1] + b[1]) / 2) * (b[1] - a[1])) / d ** 2; };

export class Glue {
  constructor() { this.reset(); }
  reset() { this.X = this.G = this.pic = this.side = this.guess = null; this.turn = this.age = this.since = this.dt = 0; }
  /** The first points of a new face are rough: for half a second the model is followed closely. */
  get settled() { return this.age > 500; }
  /** Moves the points with the skin. pic: current picture; G: points seen by the model, or null; w: eye width; ms since the last frame. Returns null when it has nothing to follow. */
  follow(pic, G, eye, w, ms) {
    const f = firm(eye); this.since += ms; this.dt += Math.min(ms, 200) / 1000;
    if (G) { const s = facing(G); if (this.side !== null) this.turn += .4 * ((s - this.side) / (this.since / 1000) - this.turn); this.side = s; this.since = 0; }
    if (this.X && ms < 300) {
      const F = pic.frame, b = this.X[168], c = F.W < Infinity ? [Math.min(F.W * .75, Math.max(F.W * .25, b[0])), Math.min(F.H * .75, Math.max(F.H * .25, b[1]))] : b; // from very close the nose leaves the picture
      const model = G && this.G ? similarity(f.map(k => this.G[k]), f.map(k => G[k])) : null, g = model ? model(c) : [c[0] + (this.guess?.[0] ?? 0), c[1] + (this.guess?.[1] ?? 0)], start = [(g[0] - c[0]) / w, (g[1] - c[1]) / w, 0, 0];
      let move = motion(this.pic, pic, c, w, start);
      // Between two frames the face cannot jump: a larger change means the comparison failed.
      if (move && !(Math.hypot(move.p[0] - start[0], move.p[1] - start[1]) < .25 && Math.abs(move.p[2]) < .15 && Math.abs(move.p[3]) < .2)) move = null;
      move ??= model; if (move) { const d = move(c); this.guess = [d[0] - c[0], d[1] - c[1]]; } // without the model, the face is expected to go on as it was going
      this.X = move ? this.X.map(q => move(q)) : null;
    } else this.X = null;
    this.age = this.X ? this.age + ms : 0;
    this.G = G; this.pic = pic; return this.X;
  }
  /** Brings the points slowly to where they should be; pace: how fast, per second; own: points that also move on their own (lids, lips), and their pace. */
  correct(target, pace = .5, own = [], quick = 0) {
    if (!this.X) { this.dt = 0; return this.X = target.map(p => [p[0], p[1]]); }
    // A turning head changes perspective, which pixels alone cannot follow: then the correction is faster.
    const cut = pace + 30 * Math.max(0, Math.abs(this.turn) - .1), share = f => 1 / (1 + 1 / (2 * Math.PI * f * this.dt)), slow = Math.max(this.settled ? 0 : .4, share(cut)), fast = quick ? share(quick) : 0; this.dt = 0;
    return this.X = this.X.map((x, k) => { const a = own.includes(k) ? fast : slow; return [x[0] + a * (target[k][0] - x[0]), x[1] + a * (target[k][1] - x[1])]; });
  }
}

/** Remembers how the area being made up looks, to find it again when the rest of the face is out of the picture. */
export class Memory {
  constructor() { this.key = null; }
  keep(pic, X, c, w, t, side) { this.key = { pic, half: half(pic), X: X.map(p => [p[0], p[1]]), c, w, t, side }; }
  /** Looks for it near where the points X are now. Returns the points where the picture says they are, and the score. */
  find(pic, X, ends) {
    const m = this.key; if (!m) return null; const [a, b] = ends, u = [m.X[b][0] - m.X[a][0], m.X[b][1] - m.X[a][1]], v = [X[b][0] - X[a][0], X[b][1] - X[a][1]], l = u[0] ** 2 + u[1] ** 2, r = (u[0] * v[0] + u[1] * v[1]) / l, i = (u[0] * v[1] - u[1] * v[0]) / l;
    const d = [m.c[0] - m.X[a][0], m.c[1] - m.X[a][1]], n = [X[a][0] + r * d[0] - i * d[1], X[a][1] + i * d[0] + r * d[1]], start = [(n[0] - m.c[0]) / m.w, (n[1] - m.c[1]) / m.w, r - 1, i];
    const small = half(pic); let rough = motion(m.half, small, m.c, m.w, start, 1.3);
    if (!(rough?.score > .5)) rough = motion(m.half, small, m.c, m.w, search(half(m.half), half(small), m.c, m.w, start), 1.3);
    const f = rough && motion(m.pic, pic, m.c, m.w, rough.p, 1.3); if (!f) return null;
    return { X: m.X.map(p => f(p)), score: f.score, w: m.w * Math.hypot(1 + f.p[2], f.p[3]) };
  }
}
