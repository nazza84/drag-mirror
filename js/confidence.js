import { EYES } from './geometry.js';
import { similarity } from './align.js';
// Tracking reports a face even behind a hand, so doubt has to be recognised here.
const mean = p => [0, 1].map(j => p.reduce((s, q) => s + q[j], 0) / p.length);
const BRIDGE = [168, 6, 197]; // nose bridge: rarely covered while making up an eye

export const THUMB = { W: 24, H: 16, width: 2.2, height: 1.4 }; // thumbnail centred on the eye, in eye widths
// An eye always has a very dark spot (iris, lashes); a hand does not. About 0.06 on an eye, 0.63 on a hand.
export function darkness(rgba) {
  const { W, H } = THUMB, g = Array.from({ length: W * H }, (_, k) => .3 * rgba[k * 4] + .59 * rgba[k * 4 + 1] + .11 * rgba[k * 4 + 2]), c = [];
  for (let y = 6; y < 10; y++) for (let x = 7; x < 17; x++) c.push(g[y * W + x]);
  const darkest = c.sort((a, b) => a - b).slice(0, 4).reduce((a, b) => a + b) / 4;
  return darkest / (g.sort((a, b) => a - b)[W * H / 2] || 1);
}

// Measures how much the eye jumps relative to the nose. Moving or turning the head is smooth and does not count.
export class Confidence {
  // shortcut: thresholds come from one person and one phone, retune when more people use it
  constructor(hide = 1.3, show = 1) { Object.assign(this, { hide, show, jump: 0, ok: true, hand: 0, under: false, base: null }); }
  next(P, eye, closure = 0, ms = 33, dark = 0) { // ms: time since the previous frame
    if (ms > 150) this.lost(); // after a stall the comparison is meaningless
    const w = Math.hypot(P[eye.e][0] - P[eye.i][0], P[eye.e][1] - P[eye.i][1]);
    const a = mean([P[eye.e], P[eye.i]]), b = mean(BRIDGE.map(k => P[k])), d = [(a[0] - b[0]) / w, (a[1] - b[1]) / w];
    if (this.d) {
      const k = 33 / Math.max(ms, 16), v = [(d[0] - this.d[0]) * k, (d[1] - this.d[1]) * k];
      // Hand-held points shake in proportion to head speed: measured, about +25% per hundredth of an eye width.
      const head = Math.hypot(b[0] - this.b[0], b[1] - this.b[1]) / w * k * 100;
      if (this.v) this.jump += .15 * (Math.min(Math.hypot(v[0] - this.v[0], v[1] - this.v[1]) * 100 / (1 + .25 * head), 8) - this.jump);
      this.v = v;
    }
    this.d = d; this.b = b;
    if (this.jump > this.hide) this.ok = false; else if (this.jump < this.show) this.ok = true;
    this.hand += .5 * (dark - this.hand); this.under = this.hand > (this.under ? .28 : .35);
    if (this.under) return 'covered';
    // Normal closure differs between people, so it is compared with the person's own open eye.
    this.base = this.base === null ? closure : this.base + (closure < this.base ? .3 : .0005) * (closure - this.base);
    // Looking at a screen below the camera gives 0.3-0.5, a blink over 0.55: only the blink hides the guide.
    return !this.ok ? 'covered' : closure > this.base + .5 ? 'closed' : closure > this.base + .22 ? 'lookingDown' : 'ok';
  }
  lost() { this.d = this.v = null; }
}

// Points a hand at one eye rarely covers: nose, forehead, the other eye.
export const firm = eye => [168, 6, 197, 195, 5, 4, 1, 2, 9, 8, 151, 10, EYES[eye === 'left' ? 'right' : 'left'].e, EYES[eye === 'left' ? 'right' : 'left'].i];

/** While the eye is covered, places it from the rest of the face, as it was before the hand arrived. */
export class Anchor {
  constructor() { this.past = []; }
  // The last instants before a cover are already disturbed by the hand, so the snapshot used is at least 0.7 s old.
  learn(P, t) { this.past.push({ P, t }); while (this.past.length > 1 && t - this.past[1].t > 700) this.past.shift(); }
  /** Returns the points moved with the face, or null when the face has turned too much or is not reliable either. */
  hold(P, eye) {
    const old = this.past[0]?.P, o = EYES[eye]; if (!old) return null;
    const f = firm(eye), move = similarity(f.map(k => old[k]), f.map(k => P[k])), Q = old.map(move), w = Math.hypot(Q[o.e][0] - Q[o.i][0], Q[o.e][1] - Q[o.i][1]);
    // shortcut: 0.12 eye widths (about 3-4 mm) measured on one face, retune when more people use it
    return f.every(k => Math.hypot(Q[k][0] - P[k][0], Q[k][1] - P[k][1]) < .12 * w) ? Q : null;
  }
}

// One Euro filter: steady when you are still, quick when you move.
export class Smoother {
  next(z, t, w) {
    if (!this.x || t - this.t > .3) { this.x = [...z]; this.d = [0, 0]; this.t = t; return this.x; }
    const dt = Math.max(t - this.t, 1e-3), al = f => 1 / (1 + 1 / (2 * Math.PI * f * dt)); this.t = t;
    for (const k of [0, 1]) { const d = (z[k] - this.x[k]) / dt / w; this.d[k] += al(1) * (d - this.d[k]); this.x[k] += al(1.2 + 4 * Math.abs(this.d[k])) * (z[k] - this.x[k]); }
    return this.x;
  }
}
