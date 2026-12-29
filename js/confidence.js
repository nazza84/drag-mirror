import { ZONES } from './geometry.js';
import { rigid } from './align.js';
// Tracking reports a face even behind a hand, so doubt has to be recognised here.

export const THUMB = { W: 24, H: 16, width: 2.2 }; // thumbnail centred on the eye, in eye widths
// An eye always has a very dark spot (iris, lashes); a hand does not. Measured: 0.05-0.55 on an eye, 0.75-1.1 on a hand.
export function darkness(grey) {
  const { W, H } = THUMB, g = [...grey], c = [];
  for (let y = 6; y < 10; y++) for (let x = 7; x < 17; x++) c.push(g[y * W + x]);
  const darkest = c.sort((a, b) => a - b).slice(0, 4).reduce((a, b) => a + b) / 4;
  return darkest / (g.sort((a, b) => a - b)[W * H / 2] || 1);
}

// Is the eye covered, closed, looking down? gap: distance, in eye widths, between the eye corners seen by the model and the same corners followed on the skin.
export class Confidence {
  constructor() { Object.assign(this, { gap: 0, off: false, wait: 0, hand: 0, under: false, base: null, pupil: null }); }
  next(gap, closure = 0, dark = null, ms = 33) { // dark: null for the eye not being made up, whose thumbnail is not taken
    // Measured: below 0.06 on a free eye, above 0.15 under a hand. After 3 s the model is believed again, or a wrong start would last forever.
    // shortcut: thresholds come from one person, retune when more people use it
    this.gap += .4 * (gap - this.gap); this.off = this.gap > (this.off ? .07 : .11); this.wait = this.off ? this.wait + ms : 0; this.restart = this.wait > 3000;
    if (this.restart) { this.off = false; this.gap = this.wait = 0; }
    // How dark the darkest spot is depends on eyes and light, so it too is compared with the person's own eye.
    if (dark !== null) {
      this.hand += .5 * (dark - this.hand); this.pupil = this.pupil === null ? dark : this.pupil + (dark < this.pupil ? .3 : .0005) * (dark - this.pupil);
      this.under = this.hand > this.pupil + (this.under ? .14 : .22);
    }
    if (this.under || this.off) return 'covered';
    // Normal closure differs between people, so it is compared with the person's own open eye.
    this.base = this.base === null ? closure : this.base + (closure < this.base ? .3 : .0005) * (closure - this.base);
    // Looking at a screen below the camera gives 0.3-0.5, a blink over 0.55.
    return closure > this.base + .5 ? 'closed' : closure > this.base + .22 ? 'lookingDown' : 'ok';
  }
}

// Points a hand at one eye rarely covers: nose, forehead, the other eye.
export const firm = eye => eye === 'mouth' ? [168, 6, 197, 195, 5, 4, 9, 8, 33, 133, 263, 362] : [168, 6, 197, 195, 5, 4, 1, 2, 9, 8, 151, 10, ZONES[eye === 'left' ? 'right' : 'left'].e, ZONES[eye === 'left' ? 'right' : 'left'].i];

/** Eye width: the unit of every distance here, for the mouth too. */
export const widthOf = (P, o) => o === ZONES.mouth ? Math.hypot(P[33][0] - P[263][0], P[33][1] - P[263][1]) / 3 : Math.hypot(P[o.e][0] - P[o.i][0], P[o.e][1] - P[o.i][1]);

/** While the eye is covered, places it from the rest of the face, as it was before the hand arrived. */
export class Anchor {
  constructor() { this.past = []; }
  // P: points on the skin; G: the model's, which also have a depth. The last instants before a cover are already disturbed by the hand, so the snapshot used is at least 0.7 s old.
  learn(P, G, t) { this.past.push({ P: P.map((p, k) => [p[0], p[1], G[k][2]]), t }); while (this.past.length > 1 && t - this.past[1].t > 700) this.past.shift(); }
  /** Returns the points moved with the face, or null when the face has turned too much or is not reliable either. */
  hold(P, eye) {
    const old = this.past[0]?.P, o = ZONES[eye]; if (!old) return null;
    const f = firm(eye), move = rigid(f.map(k => old[k]), f.map(k => P[k])), Q = old.map(move), w = widthOf(Q, o);
    // shortcut: 0.12 eye widths (about 3-4 mm) measured on one face, retune when more people use it
    return f.every(k => Math.hypot(Q[k][0] - P[k][0], Q[k][1] - P[k][1]) < .12 * w) ? Q : null;
  }
}
