// Shapes are in eye widths: origin at the outer corner, x towards the temple, y up.
export const EYES = {
  right: { e: 33, i: 133, up: [33, 246, 161, 160, 159, 158, 157, 173, 133], low: [33, 7, 163, 144, 145, 153, 154, 155, 133], temple: [234, 127, 162, 21, 54] },
  left: { e: 263, i: 362, up: [263, 466, 388, 387, 386, 385, 384, 398, 362], low: [263, 249, 390, 373, 374, 380, 381, 382, 362], temple: [454, 356, 389, 251, 284] },
};

// Areas the mirror can follow. Lips move on their own much more than eyelids.
export const ZONES = { ...EYES, mouth: { e: 291, i: 61, up: [291, 409, 270, 269, 267, 0, 37, 39, 40, 185, 61], low: [291, 375, 321, 405, 314, 17, 84, 181, 91, 146, 61], temple: [] } };

// P: face points in pixels. Works for both eyes, mirrored images included.
export function frameOf(P, eye) {
  const o = ZONES[eye], E = P[o.e], I = P[o.i], w = Math.hypot(E[0] - I[0], E[1] - I[1]);
  const u = [(E[0] - I[0]) / w, (E[1] - I[1]) / w];
  const n = u[0] > 0 ? [u[1], -u[0]] : [-u[1], u[0]]; // perpendicular pointing up (screen y grows downwards)
  const px = ([x, y]) => [E[0] + (u[0] * x + n[0] * y) * w, E[1] + (u[1] * x + n[1] * y) * w];
  const units = ([X, Y]) => { const a = (X - E[0]) / w, b = (Y - E[1]) / w; return [a * u[0] + b * u[1], a * n[0] + b * n[1]]; };
  const temple = o.temple.filter(k => P[k]).map(k => units(P[k])).sort((a, b) => a[1] - b[1]);
  return { w, px, units, temple, up: o.up.map(k => units(P[k])), low: o.low.map(k => units(P[k])) };
}

function heightAt(curve, x) { // line sorted from x=0 to x=-1
  for (let k = 1; k < curve.length; k++) {
    const [a, b] = [curve[k - 1], curve[k]];
    if (x <= a[0] && x >= b[0]) return a[0] === b[0] ? a[1] : a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]);
  }
  return 0;
}

// Nothing is ever drawn on the open eye: what would fall there moves to the lash line, just outside the lid edge.
export function offEye(t, [x, y], upper) {
  if (x <= -1 || x >= 0) return [x, y];
  const near = Math.min(1, -12 * x, 12 * (1 + x)); // the margin fades out at the corners
  return [x, upper ? Math.max(y, heightAt(t.up, x) + .03 * near) : Math.min(y, heightAt(t.low, x) - .02 * near)];
}

const RADIUS = 0.25;
export function displace(p, moves) {
  let [x, y] = p;
  for (const s of moves) {
    const k = Math.exp(-((p[0] - s.x) ** 2 + (p[1] - s.y) ** 2) / (2 * RADIUS ** 2));
    x += s.dx * k; y += s.dy * k;
  }
  return [x, y];
}

// Distance to the edge of the face at the same height; no limit without temple points.
export function faceEdge(temple, y) {
  if (temple.length < 2) return Infinity;
  const k = Math.max(1, temple.findIndex((q, i) => i && q[1] >= y)), a = temple[k - 1], b = temple[k];
  const f = Math.min(1, Math.max(0, (y - a[1]) / (b[1] - a[1] || 1)));
  return a[0] + (b[0] - a[0]) * f;
}

// From the recipe's eyelid to the person's, then the corrections made by hand.
export function adapter(recipe, t, moves = []) {
  const { up, low } = recipe.lid;
  // The outermost tip stays on the face: whatever lies past the eye corner shrinks in proportion.
  const tips = recipe.steps.flatMap(q => q.shapes).flatMap(f => f.points).filter(q => q[0] > 0.3);
  const squeeze = Math.min(1, ...tips.map(q => 0.93 * faceEdge(t.temple, q[1]) / q[0]).filter(k => k > 0.4));
  const isUpper = ([x, y]) => y >= (heightAt(up, x) + heightAt(low, x)) / 2;
  const place = p => {
    let [x, y] = p;
    if (x > 0) x *= squeeze;
    if (x < 0 && x > -1) {
      const s = heightAt(up, x), g = heightAt(low, x), upper = isUpper(p);
      const [mine, theirs] = upper ? [heightAt(t.up, x), s] : [heightAt(t.low, x), g];
      y += (mine - theirs) * Math.exp(-Math.max(0, upper ? y - s : g - y) / 0.3);
    }
    const q = displace(p, moves); // influence is measured on the recipe, so the handle follows the finger exactly
    return offEye(t, [x + q[0] - p[0], y + q[1] - p[1]], isUpper(p));
  };
  return Object.assign(place, { allowed: (p, target) => offEye(t, target, isUpper(p)) }); // where a dragged handle may go
}

// Updates the moves so that the handle at anchor (recipe coordinates) lands on target.
export function drag(moves, anchor, current, target) {
  const next = moves.map(s => ({ ...s }));
  let s = next.find(s => s.x === anchor[0] && s.y === anchor[1]);
  if (!s) next.push(s = { x: anchor[0], y: anchor[1], dx: 0, dy: 0 });
  s.dx += target[0] - current[0]; s.dy += target[1] - current[1];
  return next;
}

export function curve(p, closed = false, n = 12) { // Catmull-Rom
  const q = closed ? [p.at(-1), ...p, p[0], p[1]] : [p[0], ...p, p.at(-1)], r = [];
  for (let i = 1; i < q.length - 2; i++) for (let k = 0; k < n; k++) {
    const t = k / n, [a, b, c, d] = q.slice(i - 1, i + 3);
    r.push([0, 1].map(j => .5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3)));
  }
  if (!closed) r.push(p.at(-1));
  return r;
}
