import { curve } from './geometry.js';

// The few gestures make-up is made of. A recipe says which one, along which points and how wide the brush is.
// Each gets the time s (0 to 1) and the number of repetitions n, and returns where the tool is along the path (0 to 1),
// how far it is lifted (0 to 1) and, for circles, the angle.
const hop = (s, n, place) => { const i = Math.min(n - 1, Math.floor(s * n)), f = s * n - i, go = Math.min(1, f / .4); return { at: place(Math.max(0, i - 1)) + (place(i) - place(Math.max(0, i - 1))) * go, lift: f < .4 ? Math.sin(Math.PI * Math.max(go, i ? 0 : .5)) : f > .85 ? (f - .85) : 0 }; };
export const GESTURES = {
  dots: { beat: .85, count: m => m.along.length, pose: (s, n) => hop(s, n, i => n > 1 ? i / (n - 1) : 0) },
  pats: { beat: .42, count: () => 9, pose: (s, n) => hop(s, n, i => (i + .5) / n) },
  strokes: { beat: .5, count: () => 8, pose: (s, n) => { const i = Math.min(n - 1, Math.floor(s * n)), f = s * n - i; return f < .75 ? { at: Math.min(1, (i + f / .75 * 1.15) / n), lift: 0 } : { at: Math.min(1, (i + 1.15 - (f - .75) * .6) / n), lift: Math.sin(Math.PI * (f - .75) / .25) * .6 }; } },
  circles: { beat: .6, count: () => 7, pose: (s, n) => ({ at: s, lift: 0, angle: s * n * 2 * Math.PI }) },
};

/** What is on the face once the first n moves of a step are done: areas of colour, lashes, and marks not yet covered by colour. */
export function after(step, n) {
  const done = step.moves.slice(0, n).filter(Boolean), last = done.findLastIndex(m => m.paints || m.lashes), painted = new Set(done.flatMap(m => m.paints ?? []));
  return { shapes: step.shapes.filter((_, k) => painted.has(k)), lashes: done.some(m => m.lashes) ? step.lashes : undefined, marks: done.slice(last + 1).filter(m => m.mark) };
}

const points = (m, t, ad) => (m.kind === 'dots' ? m.along : curve(m.along)).map(p => t.px(ad(p)));
function along(p, s, dots) {
  if (dots) { const x = s * (p.length - 1), i = Math.min(p.length - 2, Math.floor(x)), f = x - i; return p.length < 2 ? p[0] : [0, 1].map(j => p[i][j] + (p[i + 1][j] - p[i][j]) * f); }
  const l = [0]; for (let k = 1; k < p.length; k++) l.push(l[k - 1] + Math.hypot(p[k][0] - p[k - 1][0], p[k][1] - p[k - 1][1]));
  const d = s * l.at(-1), k = Math.max(1, l.findIndex(x => x >= d)), f = (d - l[k - 1]) / (l[k] - l[k - 1] || 1); return [0, 1].map(j => p[k - 1][j] + (p[k][j] - p[k - 1][j]) * f);
}
/** Dots or line left on the skin by a move that does not lay colour, up to time s. */
export function mark(c, m, t, ad, s = 1) {
  const p = points(m, t, ad), g = GESTURES[m.kind], n = g.count(m); c.save(); c.fillStyle = c.strokeStyle = `rgb(${m.mark})`; c.lineCap = c.lineJoin = 'round';
  if (m.kind === 'dots') p.forEach((q, k) => { if (s * n > k + .4) { c.beginPath(); c.arc(...q, t.w * .024, 0, 7); c.fill(); } });
  else { const end = s < 1 ? g.pose(s, n).at : 1; c.lineWidth = t.w * .022; c.beginPath(); c.moveTo(...p[0]); for (let x = .02; x < end; x += .02) c.lineTo(...along(p, x)); c.lineTo(...along(p, end)); c.stroke(); }
  c.restore();
}

// The tool comes from below, on the temple side, so it never hides what is being painted.
function tool(c, [x, y], lift, m, t) {
  const side = Math.sign(t.px([1, 0])[0] - t.px([0, 0])[0]), u = t.w, wide = Math.min(.075, Math.max(.022, (m.size ?? .06) * .5)) * u;
  c.save(); c.translate(x, y);
  if (!lift && m.kind !== 'strokes') { c.beginPath(); c.arc(0, 0, wide * 1.7, 0, 7); c.lineWidth = u * .03; c.strokeStyle = '#111'; c.stroke(); c.lineWidth = u * .016; c.strokeStyle = '#ffe14d'; c.stroke(); }
  c.rotate(side > 0 ? -.85 : .85); c.translate(0, lift * u * .13); c.lineJoin = c.lineCap = 'round'; // now the handle runs downwards
  const shape = (fill, ...p) => { c.beginPath(); p.forEach((q, k) => k ? c.lineTo(...q) : c.moveTo(...q)); c.closePath(); c.strokeStyle = '#f6f4f1'; c.lineWidth = u * .012; c.stroke(); c.fillStyle = fill; c.fill(); };
  if (m.tool === 'tweezers') for (const k of [-1, 1]) shape('#b9bcc2', [k * u * .012, 0], [k * u * .09, u * .55], [k * u * .03, u * 1.5], [0, u * 1.5], [k * u * .055, u * .55]);
  else {
    const h = u * .13 + wide, f = Math.max(wide * .62, u * .022);
    shape('#2b2527', [-f, h + u * .2], [f, h + u * .2], [f * .75, u * 2.2], [-f * .75, u * 2.2]);
    shape('#c9ccd1', [-f, h], [f, h], [f, h + u * .22], [-f, h + u * .22]);
    c.beginPath(); c.moveTo(-f, h); c.quadraticCurveTo(-wide * 1.25, h * .45, 0, 0); c.quadraticCurveTo(wide * 1.25, h * .45, f, h); c.closePath(); c.strokeStyle = '#f6f4f1'; c.lineWidth = u * .012; c.stroke(); c.fillStyle = '#5a3a2c'; c.fill();
  }
  c.restore();
}

/** Plays a move over a still picture. from and to are same-size pictures, before and after it. Returns the function that stops it. */
export function play(c, { from, to, move: m, t, ad }, end) {
  const { width: W, height: H } = c.canvas, g = GESTURES[m.kind], n = m.times ?? g.count(m), p = points(m, t, ad), time = g.beat * n * 1000, r = (m.size ?? .06) * t.w;
  const make = () => Object.assign(document.createElement('canvas'), { width: W, height: H }).getContext('2d'), mask = make(), layer = make();
  const pose = s => { const q = g.pose(s, n), [x, y] = along(p, q.at, m.kind === 'dots'), a = q.angle, k = t.w * .06; return { ...q, x: x + (a === undefined ? 0 : Math.cos(a) * k), y: y + (a === undefined ? 0 : Math.sin(a) * k) }; };
  const dab = (x, y) => { const s = mask.createRadialGradient(x, y, r * .55, x, y, r * 1.35); s.addColorStop(0, '#000'); s.addColorStop(1, '#0000'); mask.fillStyle = s; mask.fillRect(x - r * 1.4, y - r * 1.4, r * 2.8, r * 2.8); };
  let id, start, last = 0; const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const draw = now => {
    start ??= now; const s = still ? 1 : Math.min(1, (now - start) / time), rest = Math.max(0, now - start - (still ? 0 : time));
    c.drawImage(from, 0, 0);
    if (to) {
      for (; last < s; last += .004) { const q = pose(last); if (!q.lift) dab(q.x, q.y); }
      layer.globalCompositeOperation = 'copy'; layer.drawImage(mask.canvas, 0, 0); layer.globalCompositeOperation = 'source-in'; layer.drawImage(to, 0, 0); c.drawImage(layer.canvas, 0, 0);
      if (rest) { c.globalAlpha = Math.min(1, rest / 350); c.drawImage(to, 0, 0); c.globalAlpha = 1; }
    }
    if (m.mark) mark(c, m, t, ad, s);
    if (s < 1) { const q = pose(s); tool(c, [q.x, q.y], q.lift, m, t); }
    if (rest > (still ? 2500 : 1100)) return end();
    id = requestAnimationFrame(draw);
  };
  id = requestAnimationFrame(draw);
  return () => cancelAnimationFrame(id);
}
