// The make-up outside the eyes. Its parts are tied to the points of the face mesh, so they need no measuring: the same list
// serves the picture of the result, the example, the live guide and the try-on.
import { EYES, curve } from './geometry.js';

const LIPS = [61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291, 375, 321, 405, 314, 17, 84, 181, 91, 146];
// tone: dark and pale are contouring, paint is the colour of the look. line: width in face widths, 0 for a filled area; grow: how far the colour goes past it.
// on: the points, first the side of the right eye, then the left.
export const PARTS = {
  cheeks: { tone: 'dark', line: .085, force: .75, on: [[93, 147, 187], [323, 376, 411]] },
  temples: { tone: 'dark', line: .07, force: .7, on: [[127, 162, 21, 54, 103], [356, 389, 251, 284, 332]] },
  jaw: { tone: 'dark', line: .05, force: .8, on: [[58, 172, 136, 150, 149], [288, 397, 365, 379, 378]] },
  noseSides: { tone: 'dark', line: .022, force: .7, on: [[193, 122, 196, 236, 134], [417, 351, 419, 456, 363]] },
  lipShade: { tone: 'dark', line: .02, force: .5, on: [[83, 18, 313]] },
  underEyes: { tone: 'pale', line: 0, force: .8, on: [[232, 231, 230, 229, 118, 101, 142], [452, 451, 450, 449, 347, 330, 371]] },
  noseBridge: { tone: 'pale', line: .03, force: 1, on: [[168, 6, 197, 195, 5]] },
  forehead: { tone: 'pale', line: 0, force: .7, on: [[9, 108, 109, 10, 338, 337]] },
  chin: { tone: 'pale', line: .09, force: .7, on: [[199, 200]] },
  brows: { tone: 'paint', line: 0, grow: .035, on: [[70, 63, 105, 66, 107, 55, 65, 52, 53, 46], [300, 293, 334, 296, 336, 285, 295, 282, 283, 276]] },
  eyes: { tone: 'paint', line: 0, grow: .06, on: [[156, 70, 63, 105, 66, 107, 193, 245, 232, 231, 230, 229, 228, 31, 143], [383, 300, 293, 334, 296, 336, 417, 465, 452, 451, 450, 449, 448, 261, 372]] },
  blush: { tone: 'paint', line: .3, on: [[50, 50], [280, 280]] },
  lipLine: { tone: 'paint', line: .045, edge: true, on: [[...LIPS, LIPS[0]]] },
  lips: { tone: 'paint', line: 0, grow: .1, on: [LIPS] },
};
export const OVAL = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109];
export const SKIN = [9, 151, 50, 280, 117, 346]; // forehead and cheekbones, where no beard grows: the colour of the skin is read there

const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), middle = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
const eyes = P => far(P[33], P[263]);

/** The square of picture to show for a step: the whole face, or closer on nose, mouth or one brow. */
export function squareOf(P, zone, eye) {
  const d = eyes(P), o = EYES[eye] ?? EYES.left, brow = PARTS.brows.on[eye === 'right' ? 0 : 1];
  const [c, width] = { face: [middle(P[10], P[152]), d * 2.45], nose: [P[195], d * 1.5], mouth: [middle(P[61], P[291]), d * 1.25],
    brow: [[(P[brow[0]][0] + P[brow[4]][0]) / 2, (P[brow[2]][1] + P[o.e][1]) / 2], far(P[o.e], P[o.i]) * 2.4] }[zone];
  return { cx: c[0], top: c[1] - width / 2, width, height: width };
}

/** The closed outlines of a part, in the pixels of P. */
export function outlines(part, P) {
  const f = PARTS[part], r = f.line * eyes(P) / .62 / 2;
  return f.on.map(list => {
    const p = list.map(k => P[k]); if (!f.line || f.edge) return curve(f.edge ? p.slice(0, -1) : p, true);
    if (far(p[0], p.at(-1)) < 1e-6) return Array.from({ length: 32 }, (_, k) => [p[0][0] + r * Math.cos(k * Math.PI / 16), p[0][1] + r * Math.sin(k * Math.PI / 16)]);
    const c = curve(p), side = s => c.map((q, k) => { const a = c[Math.max(0, k - 1)], b = c[Math.min(c.length - 1, k + 1)], l = far(a, b) || 1; return [q[0] - s * r * (b[1] - a[1]) / l, q[1] + s * r * (b[0] - a[0]) / l]; });
    return [...side(1), ...side(-1).reverse()];
  });
}

/** Live guide: tinted areas, dashed where the edge must be blended, and numbered dots. s: line thickness. */
export function faceGuide(ctx, step, P, s, eye) {
  ctx.save(); ctx.lineJoin = ctx.lineCap = 'round';
  if (step.zone === 'face') { ctx.beginPath(); OVAL.forEach(k => ctx.lineTo(...P[k])); ctx.closePath(); ctx.clip(); } // with the head turned, nothing is drawn beside the face
  for (const f of step.shapes) for (const p of outlines(f.part, P)) {
    ctx.beginPath(); p.forEach((q, k) => k ? ctx.lineTo(...q) : ctx.moveTo(...q)); ctx.closePath(); const sharp = PARTS[f.part].edge || ['brows', 'lips'].includes(f.part);
    if (!PARTS[f.part].edge) { ctx.fillStyle = `rgba(${f.color},.4)`; ctx.fill(); }
    ctx.setLineDash(sharp ? [] : [12 * s, 9 * s]); ctx.strokeStyle = '#111'; ctx.lineWidth = 6 * s; ctx.stroke(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.5 * s; ctx.stroke(); ctx.setLineDash([]);
  }
  const dots = step.dots ? step.dots[eye === 'right' || step.dots.length < 2 ? 0 : 1] : [];
  dots.forEach((k, n) => {
    for (const [r, c] of [[17, '#111'], [14, '#ffe14d']]) { ctx.beginPath(); ctx.arc(...P[k], r * s, 0, 7); ctx.fillStyle = c; ctx.fill(); }
    ctx.fillStyle = '#111'; ctx.font = `700 ${19 * s}px system-ui`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(n + 1, P[k][0], P[k][1] + s);
  });
  ctx.restore();
}

/** A move along points of the face, in the form the gestures expect: eye widths, y up. */
export function onFace(move, P, eye) {
  const w = far(P[EYES.left.e], P[EYES.left.i]), list = move.on[eye === 'right' || move.on.length < 2 ? 0 : 1], o = EYES[eye] ?? EYES.left, turn = Math.sign(P[o.e][0] - P[o.i][0]) || 1;
  return { move: { ...move, along: list.map(k => [turn * P[k][0] / w, -P[k][1] / w]) }, t: { w, px: ([x, y]) => [turn * x * w, -y * w] }, ad: p => p };
}

/** Joins the steps shared by every look with those for the eyes, and puts the look's colours and words in them. */
export function fullLook(recipe, face, lang) {
  const own = s => { const x = structuredClone(s), words = recipe.face.words[lang], fill = v => Array.isArray(v) ? v.map(fill) : v.replace(/\{(\w+)\}/g, (_, k) => words[k]);
    for (const k in x.text[lang]) x.text[lang][k] = fill(x.text[lang][k]); x.shapes.forEach(f => f.color ??= recipe.face.colors[f.part] ?? { dark: [105, 66, 46], pale: [246, 226, 205] }[PARTS[f.part].tone]); return Object.assign(x, { handles: [] }); };
  return [...face.before.map(own), ...recipe.steps, ...face.after.map(own)].map(s => Object.assign(s, s.text[lang]));
}

/** Steadies the mesh when the face is still, without falling behind when it moves. */
export class Steady {
  next(P) {
    const old = this.P; if (!old) return this.P = P; const size = eyes(P) || 1;
    const move = SKIN.reduce((s, k) => s + far(P[k], old[k]), 0) / SKIN.length / size;
    const k = Math.min(1, Math.max(.3, move / .02)); return this.P = P.map((p, i) => p.map((v, j) => old[i][j] + Math.max(k, Math.min(1, far(p, old[i]) / size / .04)) * (v - old[i][j])));
  }
}
