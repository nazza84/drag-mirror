// Black liner drags the tracked eye corner by up to 0.25 eye widths, so the photo taken after the stroke
// is lined up with the one before it by comparing what the liner does not touch: skin, iris, brow, inner corner.
export const PATCH = { x0: -1.6, x1: 1.1, y0: -.8, y1: 1.1, S: 80 };
const W = Math.round((PATCH.x1 - PATCH.x0) * PATCH.S), H = Math.round((PATCH.y1 - PATCH.y0) * PATCH.S);

/** Luminance of a photo resampled in the units of an eye frame. */
export function sample(photo, frame, { x0, x1, y0, y1, S }) {
  const W = Math.round((x1 - x0) * S), H = Math.round((y1 - y0) * S), g = new OffscreenCanvas(W, H).getContext('2d', { willReadFrequently: true });
  const O = frame.px([0, 0]), U = frame.px([1, 0]), V = frame.px([0, 1]), l = Math.hypot(U[0] - O[0], U[1] - O[1]) ** 2;
  const u = [(U[0] - O[0]) / l, (U[1] - O[1]) / l], n = [(V[0] - O[0]) / l, (V[1] - O[1]) / l];
  g.imageSmoothingQuality = 'high';
  g.setTransform(u[0] * S, -n[0] * S, u[1] * S, -n[1] * S, (-(O[0] * u[0] + O[1] * u[1]) - x0) * S, (y1 + O[0] * n[0] + O[1] * n[1]) * S); g.drawImage(photo, 0, 0);
  const d = g.getImageData(0, 0, W, H).data, out = new Float32Array(W * H); for (let k = 0; k < out.length; k++) out[k] = .3 * d[k * 4] + .59 * d[k * 4 + 1] + .11 * d[k * 4 + 2];
  return out;
}
/** Least-squares similarity between two lists of points. */
export function similarity(A, B) {
  const m = P => [0, 1].map(j => P.reduce((s, p) => s + p[j], 0) / P.length), a = m(A), b = m(B); let r = 0, i = 0, d = 0;
  A.forEach((p, k) => { const [x, y] = [p[0] - a[0], p[1] - a[1]], [X, Y] = [B[k][0] - b[0], B[k][1] - b[1]]; r += x * X + y * Y; i += x * Y - y * X; d += x * x + y * y; }); r /= d; i /= d;
  return p => [b[0] + r * (p[0] - a[0]) - i * (p[1] - a[1]), b[1] + i * (p[0] - a[0]) + r * (p[1] - a[1])];
}
/** Least-squares rotation, zoom and shift between two lists of 3D points (Horn's quaternion method). */
export function rigid(A, B) {
  const mean = P => [0, 1, 2].map(j => P.reduce((s, p) => s + p[j], 0) / P.length), a = mean(A), b = mean(B), S = [0, 1, 2].map(i => [0, 1, 2].map(j => A.reduce((s, p, k) => s + (p[i] - a[i]) * (B[k][j] - b[j]), 0)));
  const spread = (P, m) => P.reduce((s, p) => s + p.reduce((t, v, j) => t + (v - m[j]) ** 2, 0), 0), size = Math.sqrt(spread(A, a) * spread(B, b)), zoom = Math.sqrt(spread(B, b) / spread(A, a));
  const [[xx, xy, xz], [yx, yy, yz], [zx, zy, zz]] = S, N = [[xx + yy + zz, yz - zy, zx - xz, xy - yx], [yz - zy, xx - yy - zz, xy + yx, zx + xz], [zx - xz, xy + yx, yy - xx - zz, yz + zy], [xy - yx, zx + xz, yz + zy, zz - xx - yy]];
  let q = [1, 0, 0, 0]; for (let n = 0; n < 60; n++) { q = N.map((r, i) => r.reduce((s, v, j) => s + v * q[j], size * q[i])); const l = Math.hypot(...q); q = q.map(v => v / l); } // largest eigenvector; the shift by size keeps the others smaller
  const [w, x, y, z] = q, R = [[1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y)], [2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x)], [2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)]];
  return p => R.map((r, i) => b[i] + zoom * (r[0] * (p[0] - a[0]) + r[1] * (p[1] - a[1]) + r[2] * (p[2] - a[2])));
}
function detail(g) { // removes slow light changes: value minus the mean of its surroundings
  const R = Math.round(.12 * PATCH.S), I = new Float64Array((W + 1) * (H + 1)), o = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0, s = 0; x < W; x++) { s += g[y * W + x]; I[(y + 1) * (W + 1) + x + 1] = I[y * (W + 1) + x + 1] + s; }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const a = Math.max(0, x - R), b = Math.min(W, x + R + 1), c = Math.max(0, y - R), d = Math.min(H, y + R + 1), m = (I[d * (W + 1) + b] - I[c * (W + 1) + b] - I[d * (W + 1) + a] + I[c * (W + 1) + a]) / ((b - a) * (d - c)); o[y * W + x] = (g[y * W + x] - m) / (m + 10); }
  return o;
}
/** Finds the similarity that best overlaps two patches. skip(x, y) marks what the make-up step changes. Returns { map, score }. */
export function align(before, after, skip) {
  const A = detail(before), B = detail(after), pts = [];
  for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) { const u = PATCH.x0 + (x + .5) / PATCH.S, v = PATCH.y1 - (y + .5) / PATCH.S; if (u > -1.4 && u < .9 && v > -.6 && v < .95 && !skip(u, v)) pts.push([u, v, A[y * W + x]]); }
  const place = ([dx, dy, rot, zoom]) => { const c = Math.cos(rot) * (1 + zoom), s = Math.sin(rot) * (1 + zoom); return (u, v) => [-.5 + dx + c * (u + .5) - s * v, dy + s * (u + .5) + c * v]; }; // turns around the eye centre
  const score = q => {
    const f = place(q); let n = 0, a = 0, b = 0, aa = 0, bb = 0, ab = 0;
    for (const [u, v, p] of pts) { const [X, Y] = f(u, v), x = (X - PATCH.x0) * PATCH.S - .5, y = (PATCH.y1 - Y) * PATCH.S - .5, i = Math.floor(x), j = Math.floor(y); if (i < 0 || j < 0 || i >= W - 1 || j >= H - 1) continue;
      const s = x - i, t = y - j, k = j * W + i, z = (B[k] * (1 - s) + B[k + 1] * s) * (1 - t) + (B[k + W] * (1 - s) + B[k + W + 1] * s) * t; n++; a += p; b += z; aa += p * p; bb += z * z; ab += p * z; }
    return n < pts.length * .6 ? -1 : (ab - a * b / n) / Math.sqrt((aa - a * a / n) * (bb - b * b / n) || 1);
  };
  let best = [0, 0, 0, 0], s = score(best);
  const start = []; for (let x = -4; x <= 4; x++) for (let y = -4; y <= 4; y++) start.push([x * .04, y * .04, 0, 0]);
  for (const q of start) { const v = score(q); if (v > s) { s = v; best = q; } }
  for (let step = .04; step > .002; step /= 2) for (let again = 0, moved = true; moved && again < 8; again++) { moved = false; for (let i = 0; i < 4; i++) for (const d of [step, -step]) { const q = [...best]; q[i] += d; const v = score(q); if (v > s) { s = v; best = q; moved = true; } } }
  const f = place(best); return { map: p => f(p[0], p[1]), score: s, moved: best };
}
