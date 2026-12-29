// The model says where the eye is, but trembles; smoothing it makes the guide lag behind a moving head.
// Here the guide moves with the skin itself, by comparing two consecutive frames, and the model only corrects it slowly.
import { similarity } from './align.js';
import { firm } from './confidence.js';

export const VIEW = { W: 192, H: 176, reach: 3 }; // grey picture around the nose bridge; reach: half width in eye widths
const grey = d => { const g = new Float32Array(d.length / 4); for (let k = 0; k < g.length; k++) g[k] = .3 * d[k * 4] + .59 * d[k * 4 + 1] + .11 * d[k * 4 + 2]; return g; };
/** Grey picture of size W x H, in which the frame point (x, y) lies at ((x - left) * z, (y - top) * z). */
export const picture = (data, W, H, left, top, z) => ({ g: grey(data), W, H, left, top, z });

function at(p, X, Y) { // brightness at a frame point, NaN outside
  const x = (X - p.left) * p.z - .5, y = (Y - p.top) * p.z - .5, i = Math.floor(x), j = Math.floor(y); if (!(i >= 0 && j >= 0 && i < p.W - 1 && j < p.H - 1)) return NaN;
  const s = x - i, t = y - j, k = j * p.W + i, g = p.g; return (g[k] * (1 - s) + g[k + 1] * s) * (1 - t) + (g[k + p.W] * (1 - s) + g[k + p.W + 1] * s) * t;
}
/** Grey thumbnail of the area around an eye, for darkness(). */
export function thumbnail(p, c, w, { W, H, width }) {
  const z = width * w / W, out = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let s = 255; for (const a of [-.33, 0, .33]) for (const b of [-.33, 0, .33]) s = Math.min(s, at(p, c[0] + (x + .5 + a - W / 2) * z, c[1] + (y + .5 + b - H / 2) * z) || 119); out[y * W + x] = s; } // the darkest, not the mean: a pupil must stay dark
  return out;
}
/** Shift, zoom and rotation that bring picture A onto B around centre c (Gauss-Newton; what moves on its own, like a hand, weighs little). */
export function motion(A, B, c, w, guess) {
  const e = 1 / A.z, R = 2.6 * w, step = R / 26, pts = [];
  for (let y = -.9 * R; y < .9 * R; y += step) for (let x = -R; x < R; x += step) {
    const X = c[0] + x, Y = c[1] + y, v = at(A, X, Y), gx = (at(A, X + e, Y) - at(A, X - e, Y)) / 2 * A.z * w, gy = (at(A, X, Y + e) - at(A, X, Y - e)) / 2 * A.z * w, u = x / w, n = y / w;
    if (isFinite(v + gx + gy)) pts.push({ x, y, v, J: [gx, gy, gx * u + gy * n, gy * u - gx * n] });
  }
  if (pts.length < 300) return null;
  const p = [(guess[0] - c[0]) / w, (guess[1] - c[1]) / w, 0, 0], start = [...p];
  const move = ([x, y]) => { const a = x - c[0], b = y - c[1]; return [c[0] + p[0] * w + (1 + p[2]) * a - p[3] * b, c[1] + p[1] * w + p[3] * a + (1 + p[2]) * b]; };
  for (let n = 0; n < 8; n++) {
    const r = pts.map(q => { const [X, Y] = move([c[0] + q.x, c[1] + q.y]); return at(B, X, Y) - q.v; }), ok = r.filter(isFinite).sort((a, b) => a - b); if (ok.length < 300) return null;
    const light = ok[ok.length >> 1], M = Array.from({ length: 4 }, () => new Float64Array(5));
    pts.forEach((q, k) => { const d = r[k] - light; if (!isFinite(d)) return; const weight = 1 / (1 + (d / 8) ** 2); for (let i = 0; i < 4; i++) { for (let j = 0; j < 4; j++) M[i][j] += weight * q.J[i] * q.J[j]; M[i][4] -= weight * q.J[i] * d; } });
    for (let i = 0; i < 4; i++) { const d = M[i][i]; if (!(Math.abs(d) > 1e-6)) return null; for (let j = i; j < 5; j++) M[i][j] /= d; for (let k = 0; k < 4; k++) if (k !== i) { const f = M[k][i]; for (let j = i; j < 5; j++) M[k][j] -= f * M[i][j]; } }
    for (let i = 0; i < 4; i++) p[i] += M[i][4]; if (Math.hypot(M[0][4], M[1][4]) < .0005) break;
  }
  // The model is never this wrong about the whole face: a larger disagreement means the comparison failed.
  return Math.hypot(p[0] - start[0], p[1] - start[1]) < .25 && Math.abs(p[2]) < .15 && Math.abs(p[3]) < .2 ? move : null;
}
// Where the tip of the nose falls between the eyes: it changes when the head turns, not when it only shifts.
const facing = G => { const a = G[33], b = G[263], d = Math.hypot(b[0] - a[0], b[1] - a[1]); return ((G[4][0] - (a[0] + b[0]) / 2) * (b[0] - a[0]) + (G[4][1] - (a[1] + b[1]) / 2) * (b[1] - a[1])) / d ** 2; };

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
      const c = this.X[168], model = G && this.G ? similarity(f.map(k => this.G[k]), f.map(k => G[k])) : null;
      const move = motion(this.pic, pic, c, w, model ? model(c) : [c[0] + (this.guess?.[0] ?? 0), c[1] + (this.guess?.[1] ?? 0)]) ?? model;
      if (move) { const d = move(c); this.guess = [d[0] - c[0], d[1] - c[1]]; } // without the model, the face is expected to go on as it was going
      this.X = move ? this.X.map(move) : null;
    } else this.X = null;
    this.age = this.X ? this.age + ms : 0;
    this.G = G; this.pic = pic; return this.X;
  }
  /** Brings the points slowly to where they should be. */
  correct(target) {
    if (!this.X) { this.dt = 0; return this.X = target.map(p => [...p]); }
    // A turning head changes perspective, which pixels alone cannot follow: then the model corrects faster.
    const cut = .5 + 30 * Math.max(0, Math.abs(this.turn) - .1), a = Math.max(this.settled ? 0 : .4, 1 / (1 + 1 / (2 * Math.PI * cut * this.dt))); this.dt = 0;
    return this.X = this.X.map((x, k) => [x[0] + a * (target[k][0] - x[0]), x[1] + a * (target[k][1] - x[1])]);
  }
}
