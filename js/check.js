// Judges a black liner stroke. All lengths are in eye widths (1 is about 3 cm).
// Landmarks move by 0.03-0.06 between two photos of the same face, so anything below 0.08 is never reported.
export const GRID = { x0: -1.15, x1: 1.05, y0: -.35, y1: .75, S: 200 };
const W = Math.round((GRID.x1 - GRID.x0) * GRID.S), H = Math.round((GRID.y1 - GRID.y0) * GRID.S), N = W * H;
const at = k => [GRID.x0 + (k % W + .5) / GRID.S, GRID.y1 - ((k / W | 0) + .5) / GRID.S];
const SAME = .55; // overlap below which the two photos are too different to compare
export const gridSize = [W, H];

export function fill(points) { // polygon -> mask
  const m = new Uint8Array(N);
  for (let r = 0; r < H; r++) {
    const y = GRID.y1 - (r + .5) / GRID.S, xs = [];
    points.forEach((a, i) => { const b = points[(i + 1) % points.length]; if (a[1] > y !== b[1] > y) xs.push(a[0] + (y - a[1]) * (b[0] - a[0]) / (b[1] - a[1])); });
    xs.sort((a, b) => a - b);
    for (let i = 0; i + 1 < xs.length; i += 2) for (let c = Math.max(0, Math.ceil((xs[i] - GRID.x0) * GRID.S - .5)); c < W && GRID.x0 + (c + .5) / GRID.S < xs[i + 1]; c++) m[r * W + c] = 1;
  }
  return m;
}
function distance(m) { // distance of every cell from the mask
  const d = Float32Array.from(m, v => v ? 0 : 1e6), D = Math.SQRT2;
  for (let k = 0; k < N; k++) { const c = k % W; if (c) d[k] = Math.min(d[k], d[k - 1] + 1); if (k >= W) { d[k] = Math.min(d[k], d[k - W] + 1); if (c) d[k] = Math.min(d[k], d[k - W - 1] + D); if (c < W - 1) d[k] = Math.min(d[k], d[k - W + 1] + D); } }
  for (let k = N - 1; k >= 0; k--) { const c = k % W; if (c < W - 1) d[k] = Math.min(d[k], d[k + 1] + 1); if (k < N - W) { d[k] = Math.min(d[k], d[k + W] + 1); if (c < W - 1) d[k] = Math.min(d[k], d[k + W + 1] + D); if (c) d[k] = Math.min(d[k], d[k + W - 1] + D); } }
  return d.map(v => v / GRID.S);
}
function blobs(m, minArea) { // connected areas, largest first
  const seen = new Uint8Array(N), out = [];
  for (let s = 0; s < N; s++) if (m[s] && !seen[s]) {
    const cells = [s]; seen[s] = 1;
    for (let i = 0; i < cells.length; i++) { const k = cells[i], c = k % W; for (const q of [c && k - 1, c < W - 1 && k + 1, k - W, k + W]) if (q > 0 && q < N && m[q] && !seen[q]) { seen[q] = 1; cells.push(q); } }
    const area = cells.length / GRID.S ** 2; if (area >= minArea) out.push({ cells, area });
  }
  return out.sort((a, b) => b.area - a.area);
}
const centre = cells => { const s = [0, 0]; for (const k of cells) { const p = at(k); s[0] += p[0]; s[1] += p[1]; } const c = s.map(v => v / cells.length); return cells.map(at).reduce((a, p) => Math.hypot(p[0] - c[0], p[1] - c[1]) < Math.hypot(a[0] - c[0], a[1] - c[1]) ? p : a); };
const quantile = (a, q) => a.sort((x, y) => x - y)[Math.floor(a.length * q)] ?? 1;
// Furthest point of the stroke along the wing, averaged over a few cells.
function tipOf(cells, dir) {
  const l = Math.hypot(...dir), far = cells.map(k => { const p = at(k); return [(p[0] * dir[0] + p[1] * dir[1]) / l, p]; }).filter(q => q[1][0] > .1).sort((p, q) => q[0] - p[0]).slice(0, 12);
  return far.length ? [0, 1].map(j => far.reduce((s, q) => s + q[1][j], 0) / far.length) : null;
}

/** before/after: luminance grids; target/soft: polygons; tip: wing tip; edge: x where the face ends; opening: eye opening polygon. */
export function measure({ before, after, target, soft, tip, edge, opening }) {
  const T = fill(target), inside = distance(T.map(v => 1 - v)), outside = distance(T), S = distance(soft ? fill(soft) : T), eye = distance(fill(opening));
  // Light change between the photos, from the cells the step leaves alone: a smudge covers few of them.
  const free0 = [], skin = []; for (let k = 0; k < N; k += 7) if (at(k)[0] < edge && S[k] > .1 && eye[k] > .05) { free0.push(after[k] / (before[k] || 1)); skin.push(before[k]); }
  const b = quantile(skin, .5), a = b * quantile(free0, .5), wasDark = distance(Uint8Array.from(before, v => v / b < .6 ? 1 : 0));
  const black = new Uint8Array(N), odd = new Uint8Array(N), grey = new Uint8Array(N), gap = new Uint8Array(N); let core = 0, done = 0;
  for (let k = 0; k < N; k++) {
    const r = after[k] / a, change = after[k] * b / (a * (before[k] || 1)), [x] = at(k); if (x > edge) continue;
    black[k] = r < .42 && eye[k] > 0 ? 1 : 0;
    const free = wasDark[k] > .06 && eye[k] > .05;
    if (black[k] && outside[k] > .08 && free) odd[k] = 1;
    if (change < .72 && r < .8 && before[k] / b > .6 && outside[k] > .1 && S[k] > .1 && free) grey[k] = 1;
    if (inside[k] > .03 && eye[k] > .04) { core++; if (r < .6) done++; else if (inside[k] > .035) gap[k] = 1; }
  }
  const coverage = done / (core || 1), found = [];
  const main = blobs(black, .004).find(q => q.cells.some(k => T[k] && at(k)[0] > .05)), mine = new Uint8Array(N); main?.cells.forEach(k => mine[k] = 1);
  for (const q of blobs(odd, .003)) found.push({ kind: q.cells.some(k => mine[k]) ? 'edge' : 'smudge', at: centre(q.cells), size: q.area });
  if (!found.some(f => f.kind === 'smudge')) for (const q of blobs(grey, .012).slice(0, 1)) found.push({ kind: 'smudge', at: centre(q.cells), size: q.area });
  for (const q of blobs(gap, .003)) found.push({ kind: 'gap', at: centre(q.cells), size: q.area });
  const T0 = []; T.forEach((v, k) => { if (v && at(k)[0] <= edge) T0.push(k); }); const goal = tipOf(T0, tip) ?? tip; let end = null, wobble = 0;
  if (main) {
    end = tipOf(main.cells, tip);
    // Hand tremor: how far each wing border strays from its own smooth curve.
    const top = [], low = [], c0 = Math.round((.12 - GRID.x0) * GRID.S), c1 = Math.round(((end?.[0] ?? 0) - .1 - GRID.x0) * GRID.S);
    for (let c = c0; c < c1; c++) { let hi = -1, lo = -1; for (let r = 0; r < H; r++) if (mine[r * W + c]) { if (hi < 0) hi = r; lo = r; } if (hi >= 0) { top.push(hi); low.push(lo); } }
    for (const line of [top, low]) if (line.length > 50) wobble = Math.max(wobble, stray(line) / GRID.S);
  }
  return { coverage, end, tip: goal, wobble, found };
}
function stray(y) { // rms distance from the least-squares cubic
  const n = y.length, X = y.map((_, i) => { const t = 2 * i / (n - 1) - 1; return [1, t, t * t, t ** 3]; }), A = [0, 1, 2, 3].map(i => [...[0, 1, 2, 3].map(j => X.reduce((s, r) => s + r[i] * r[j], 0)), X.reduce((s, r, k) => s + r[i] * y[k], 0)]);
  for (let i = 0; i < 4; i++) { const p = A[i][i]; for (let j = i; j < 5; j++) A[i][j] /= p; for (let k = 0; k < 4; k++) if (k !== i) { const f = A[k][i]; for (let j = i; j < 5; j++) A[k][j] -= f * A[i][j]; } }
  return Math.sqrt(X.reduce((s, r, k) => s + (y[k] - r.reduce((q, v, i) => q + v * A[i][4], 0)) ** 2, 0) / n);
}

/** eyes: { name: measure(...) } for both eyes. Returns at most two corrections, most visible first, or why it cannot judge. */
export function judge(eyes) {
  const names = Object.keys(eyes);
  if (names.some(n => eyes[n].score < SAME)) return { unsure: 'different', fixes: [] };
  const missing = names.filter(n => eyes[n].coverage < .3 || !eyes[n].end);
  if (missing.length) return { unsure: 'missing', eyes: missing, fixes: [] };
  const off = names.map(n => eyes[n].end.map((v, j) => v - eyes[n].tip[j])), fixes = [], [p, q] = off;
  const worse = j => Math.abs(p[j]) > Math.abs(q[j]) ? 0 : 1;
  if (Math.abs(p[1] - q[1]) > .1) { const i = worse(1); fixes.push({ kind: off[i][1] < off[1 - i][1] ? 'tipLow' : 'tipHigh', eye: names[i], at: eyes[names[i]].end, weight: 3 + Math.abs(p[1] - q[1]) }); }
  if (Math.abs(p[0] - q[0]) > .12) { const i = worse(0); fixes.push({ kind: off[i][0] < off[1 - i][0] ? 'tipShort' : 'tipLong', eye: names[i], at: eyes[names[i]].end, weight: 2.9 + Math.abs(p[0] - q[0]) }); }
  if (!fixes.length) names.forEach((n, i) => { if (Math.abs(off[i][0]) > .22) fixes.push({ kind: off[i][0] < 0 ? 'tipShort' : 'tipLong', eye: n, at: eyes[n].end, weight: 1.5 }); });
  for (const n of names) {
    const tipWrong = fixes.some(f => f.eye === n && f.kind.startsWith('tip'));
    for (const f of eyes[n].found) if (f.kind !== 'gap' || !tipWrong) fixes.push({ ...f, eye: n, weight: ({ smudge: 2, edge: 1.8, gap: 1.6 })[f.kind] + Math.min(1, f.size * 10) });
    if (eyes[n].wobble > .02) fixes.push({ kind: 'wobble', eye: n, at: eyes[n].tip.map(v => v * .55), weight: 1 + eyes[n].wobble });
  }
  return { fixes: fixes.sort((a, b) => b.weight - a.weight).slice(0, 2) };
}
