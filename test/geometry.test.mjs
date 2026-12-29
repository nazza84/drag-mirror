// node test/geometry.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { EYES, frameOf, adapter, displace, drag, curve } from '../js/geometry.js';
const LOOKS = ['copper', 'navy', 'sage', 'purple', 'rose'], recipes = LOOKS.map(id => JSON.parse(readFileSync(new URL(`../recipes/${id}.json`, import.meta.url)))), recipe = recipes[3];
const close = (a, b, e = 1e-6) => assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) < e, `${a} != ${b}`);

// A fake face with the recipe's own eyelid; dir = -1 temple on the left, 1 on the right.
function face(eye, dir, w = 200, ang = 0, swell = 0, temple = 0) {
  const P = [], o = EYES[eye], c = Math.cos(ang), s = Math.sin(ang);
  const put = (k, [x, y]) => { const X = dir * x * w, Y = -y * w; P[k] = [500 + X * c - Y * s, 400 + X * s + Y * c]; };
  o.up.forEach((k, i) => put(k, [recipe.lid.up[i][0], recipe.lid.up[i][1] + (i && i < 8 ? swell : 0)]));
  o.low.forEach((k, i) => put(k, recipe.lid.low[i]));
  if (temple) o.temple.forEach((k, i) => put(k, [temple, -.3 + i * .3]));
  return frameOf(P, eye);
}
for (const [eye, dir] of [['right', -1], ['left', 1], ['right', 1], ['left', -1]]) for (const ang of [0, .3, -.3]) {
  const t = face(eye, dir, 200, ang);
  close(t.units(t.px([.7, .4])), [.7, .4]);                              // round trip
  close(t.up[4], recipe.lid.up[4]);                                 // up is always up
  close(adapter(recipe, t)([.754, .458]), [.754, .458]);              // same eyelid: no change
}
const d = face('right', -1), s = face('left', 1);                    // mirrored around x=500
{ const a = d.px([.7, .4]), b = s.px([.7, .4]); close([1000 - a[0], a[1]], b); }
{ const ad = adapter(recipe, face('right', -1, 200, 0, .05));         // higher lid: the lash line follows, the wing does not
  const lash = recipe.lid.up[4]; close(ad(lash), [lash[0], lash[1] + .05 + .03]); close(ad([.754, .458]), [.754, .458]);
  assert.ok(ad([-.401, .45])[1] - .45 < .05 && ad([-.401, .45])[1] > .45); }
{ const h = [.754, .458], target = [.9, .5]; let sp = drag([], h, h, target);
  close(displace(h, sp), target);                                           // the handle lands where you take it
  close(displace([-1.3, 0], sp), [-1.3, 0], 1e-3);                          // the far side stays put
  sp = drag(sp, h, displace(h, sp), h); close(displace(h, sp), h); }      // and goes back
{ const ad = adapter(recipe, face('right', -1, 200, 0, 0, .6));       // narrow face: no tip past the edge
  for (const q of recipe.steps.flatMap(p => p.shapes).flatMap(f => f.points)) assert.ok(ad(q)[0] < .6);
  close(ad([-1, 0]), [-1, 0]);
  const h = [.754, .458], sp = drag([], h, ad(h), [.4, .3]);              // exact dragging even when shortened
  close(adapter(recipe, face('right', -1, 200, 0, 0, .6), sp)(h), [.4, .3]); }
for (const recipe of recipes) { assert.equal(recipe.steps.length, 8); assert.ok(recipe.steps.find(p => p.id === 'liner').shapes.some(f => f.shadow)); }
for (const p of recipes.flatMap(r => r.steps)) {
  for (const l of ['en', 'it']) { assert.ok(p.text[l].how.length, p.id); for (const k of ['title', 'tool', 'product', 'stop', 'mistake']) assert.ok(p.text[l][k], `${p.id}.${l}.${k}`); }
  for (const f of p.shapes) assert.ok(f.points.length > 2 && f.color.length === 3 && f.finish && f.opacity <= 1, p.id);
}
{ // every move has its gesture, and by the end of a step all its colour is on the face
  const { GESTURES, after } = await import('../js/moves.js');
  for (const p of recipes.flatMap(r => r.steps)) {
    for (const l of ['en', 'it']) assert.equal(p.moves.length, p.text[l].how.length, p.id);
    for (const m of p.moves.filter(Boolean)) {
      const g = GESTURES[m.kind], n = m.times ?? g?.count(m); assert.ok(g && m.along.length > 1, `${p.id} ${m.kind}`);
      for (let s = 0; s <= 1; s += .01) { const q = g.pose(s, n); assert.ok(q.at >= 0 && q.at <= 1 && q.lift >= 0 && q.lift <= 1, `${m.kind} ${s}`); }
      for (const k of m.paints ?? []) assert.ok(p.shapes[k], p.id);
    }
    const end = after(p, p.moves.length); assert.deepEqual(end.shapes, p.shapes, p.id); assert.equal(end.lashes, p.lashes); assert.equal(after(p, 0).shapes.length, 0);
  }
  const lower = recipe.steps.find(p => p.id === 'lower'); assert.deepEqual([1, 2, 3].map(n => after(lower, n).marks.length), [1, 2, 0], 'marks stay until colour covers them'); }
console.log('geometry and recipe: ok');

for (const recipe of recipes) { // no line or area ever enters the open eye, whatever the lids and the hand-made changes
  for (const [name, tall, tilt] of [['usual', 1, 0], ['narrow', .55, 0], ['round', 1.5, 0], ['slanted', 1, .06], ['drooping', .8, -.06]]) for (const moves of [[], [{ x: -.568, y: .463, dx: .1, dy: -.5 }, { x: -.197, y: -.163, dx: 0, dy: .4 }]]) {
    const bend = q => q.map(([x, y]) => [x, y * tall + tilt * Math.sin(Math.PI * x) * -1]), t = { w: 200, temple: [], up: bend(recipe.lid.up), low: bend(recipe.lid.low) }, ad = adapter(recipe, t, moves);
    const level = (c, x) => { for (let k = 1; k < c.length; k++) if (x <= c[k - 1][0] && x >= c[k][0]) return c[k - 1][1] + (c[k][1] - c[k - 1][1]) * (x - c[k - 1][0]) / (c[k][0] - c[k - 1][0]); };
    for (const p of recipe.steps) for (const q of [...p.shapes.flatMap(f => curve(f.points, true)), ...curve(p.line ?? [[2, 2], [2, 2]]), ...(p.dots ?? [])].map(ad)) if (q[0] < 0 && q[0] > -1) assert.ok(q[1] >= level(t.up, q[0]) || q[1] <= level(t.low, q[0]), `${recipe.name} ${name} ${p.id} ${q}`);
  } }
{ // a handle dragged into the eye stops at the edge and comes straight back out
  const t = { w: 200, temple: [], ...recipe.lid }, h = [-.568, .463]; let m = [];
  for (const y of [.3, .1, 0, -.1, 0, .3, .4]) { const ad = adapter(recipe, t, m); m = drag(m, h, ad(h), ad.allowed(h, [-.568, y])); }
  close(adapter(recipe, t, m)(h), [-.568, .4]); }
console.log('off the eye: ok');

// Confidence: covered, closed, looking down.
import { Anchor, Confidence, darkness, firm } from '../js/confidence.js';
const run = (gap, closure = () => .08, dark = () => 0, n = 90) => { const F = new Confidence; return Array.from({ length: n }, (_, k) => F.next(gap(k), closure(k), dark(k))); };
assert.ok(run(k => k % 9 ? .03 : .15).every(s => s === 'ok'), 'one bad frame is not a hand');
{ const v = run(k => k > 30 && k < 60 ? .18 : .02); assert.equal(v[29], 'ok'); assert.equal(v[40], 'covered'); assert.equal(v[70], 'ok'); }
assert.ok(run(() => .2, undefined, undefined, 60).slice(5).every(s => s === 'covered') && run(() => .2, undefined, undefined, 100).slice(60).includes('ok'), 'the model is believed again after a while');
{ const v = run(() => 0, k => k > 60 ? .65 : k > 40 ? .44 : .07); assert.equal(v[40], 'ok'); assert.equal(v[59], 'lookingDown'); assert.equal(v[80], 'closed'); }
{ const v = run(() => 0, k => k > 40 ? .25 : .09); assert.equal(v[60], 'ok', 'the other eye stays open'); }
{ const img = f => Float32Array.from({ length: 24 * 16 }, (_, p) => f(p % 24, p / 24 | 0));
  const eye = img((x, y) => (x - 12) ** 2 + (y - 8) ** 2 < 9 ? 12 : 130), hand = img(x => x % 8 ? 130 : 95), s = run(() => 0, undefined, k => darkness(k > 9 && k < 25 ? hand : eye));
  assert.ok(darkness(eye) < .2 && darkness(hand) > .5);
  assert.equal(s[9], 'ok'); assert.equal(s[14], 'covered'); assert.equal(s[30], 'ok'); }
{ // the guide follows the skin even when the model says nothing
  const { Glue } = await import('../js/glue.js'), W = 192, H = 176, shot = (dx, dy) => { const g = new Float32Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const a = x - dx, b = y - dy; g[y * W + x] = 120 + 30 * Math.sin(a / 7) * Math.cos(b / 9) + 20 * Math.sin((a + 2 * b) / 13); } return { g, W, H, left: 0, top: 0, z: 1, frame: { W: Infinity, H: Infinity } }; };
  const P = []; for (const k of [...firm('left'), 263, 362]) P[k] = [96, 88]; P[33] = [40, 80]; P[263] = [150, 80]; P[362] = [118, 80];
  const G = new Glue; G.follow(shot(0, 0), P, 'left', 32, 33); G.correct(P); let X;
  for (let k = 1; k < 9; k++) X = G.follow(shot(k * 1.5, -k), null, 'left', 32, 33);
  assert.ok(Math.hypot(X[263][0] - 162, X[263][1] - 72) < .5, `skin: ${X[263]}`); }
{ // covered eye: follows the face even when the head turns, ignores the disturbed eye points, gives up when the face is not reliable
  const A = new Anchor, still = []; firm('left').forEach((k, i) => { still[k] = [300 + 37 * (i * 5 % 11), 200 + 29 * (i * 7 % 13), 20 * (i * 3 % 8)]; }); still[263] = [640, 300, 60]; still[362] = [500, 300, 20];
  assert.equal(A.hold(still, 'left'), null, 'nothing learnt yet');
  const bad = still.map(p => [...p]); bad[263] = [600, 340, 60]; for (let t = 0; t <= 3000; t += 33) A.learn(t > 2700 ? bad : still, still, t);
  const c = Math.cos(.3), s = Math.sin(.3), moved = still.map(([x, y, z]) => [1.1 * (c * x + s * z) + 20, 1.1 * y - 9, 1.1 * (c * z - s * x)]), seen = moved.map(p => [...p]); seen[263] = [0, 0, 0]; seen[362] = [9, 9, 9];
  const Q = A.hold(seen, 'left'); for (const k of [263, 362]) for (const j of [0, 1]) assert.ok(Math.abs(Q[k][j] - moved[k][j]) < .01, 'follows the face');
  assert.equal(A.hold(seen.map(([x, y, z], k) => [k === 10 ? x + 90 : x, y, z]), 'left'), null, 'unreliable face'); }
{ // the remembered eye is found again after a jump, even with a brush in front, and not where there is something else
  const { Memory, picture } = await import('../js/glue.js'), X = [[64, 80], [128, 80]], M = new Memory;
  const scene = (dx, dy, k, brush) => { const W = 192, H = 160, d = new Uint8Array(W * H * 4); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const a = (x - 96 - dx) / k, b = (y - 80 - dy) / k, v = brush && x > 110 && x < 135 ? 30 : 128 + 40 * Math.sin(a / 7 + Math.cos(b / 11)) + 35 * Math.sin(b / 6 + a / 19) + 25 * Math.cos((a * a + b * b) / 900); d.fill(v, 4 * (y * W + x), 4 * (y * W + x) + 3); } return picture(d, W, H, 0, 0, 1); };
  assert.equal(M.find(scene(0, 0, 1), X, [0, 1]), null, 'nothing remembered yet'); M.keep(scene(0, 0, 1), X, [96, 80], 64, 0, 0);
  for (const brush of [false, true]) { const m = M.find(scene(24, -10, 1.05, brush), X, [0, 1]); assert.ok(m.score > .6, 'recognised, brush ' + brush + ': ' + m.score); X.forEach(([x, y], k) => assert.ok(Math.hypot(m.X[k][0] - (120 + (x - 96) * 1.05), m.X[k][1] - 70) < 2, 'found again')); }
  const other = Uint8Array.from({ length: 192 * 160 * 4 }, (_, k) => 128 + 60 * Math.sin((k >> 2) % 192 / 3) * Math.cos(((k >> 2) / 192 | 0) / 4)); assert.ok(!(M.find(picture(other, 192, 160, 0, 0, 1), X, [0, 1])?.score > .6), 'something else'); }
console.log('confidence: ok');
{ // the try-on: every look has its picture and a full set of points; nothing of the far side shows; hair is not skin
  const { facing, onlySkin, TRIANGLES } = await import('../js/tryon.js'), { existsSync } = await import('node:fs');
  for (const id of LOOKS) { const l = JSON.parse(readFileSync(new URL(`../looks/${id}.json`, import.meta.url))); assert.equal(l.points.length, 936); assert.ok(l.light > .3 && l.light < 1); for (const f of ['', '-base', '-photo', '-chart']) assert.ok(existsSync(new URL(`../looks/${id}${f}.webp`, import.meta.url)), id); }
  const P = (z => Array.from({ length: 468 }, (_, k) => [z.points[2 * k], z.points[2 * k + 1]]))(JSON.parse(readFileSync(new URL('../looks/sage.json', import.meta.url))));
  assert.equal(TRIANGLES.length % 3, 0); assert.equal(TRIANGLES.length / 3, 852);
  assert.deepEqual(facing(P.map(([x, y]) => [1 - x, y])), facing(P), 'a mirrored picture shows the same side');
  const skin = [[.8, .6, .5], [.7, .5, .4], [.75, .55, .45], [.8, .6, .5]], hair = [.1, .08, .06], out = onlySkin([hair, ...skin, hair]); assert.ok(out.every(q => q[0] > .6)); assert.deepEqual(out.slice(1, 5), skin); }
console.log('try-on: ok');
{ // the steps outside the eyes: every look, both languages, every point on the mesh, nothing left to fill in
  const { PARTS, fullLook, onFace, outlines, squareOf } = await import('../js/face.js'), face = JSON.parse(readFileSync(new URL('../recipes/face.json', import.meta.url)));
  const l = JSON.parse(readFileSync(new URL('../looks/sage.json', import.meta.url))), P = Array.from({ length: 468 }, (_, k) => [l.points[2 * k] * 900, l.points[2 * k + 1] * 1200]);
  const { Drawn } = await import('../js/face.js'), D = () => new Drawn(l, .75), near = (a, b, m) => a.forEach((q, k) => q.forEach((v, j) => assert.ok(Math.abs(v - b[k][j]) < 1e-6, m + k)));
  near(D().of(P), P, 'the model of the look is left as it is '); // the same face: nothing to enlarge
  const thin = P.map(q => [...q]), w = Math.hypot(P[33][0] - P[133][0], P[33][1] - P[133][1]); for (const k of [105, 334]) thin[k][1] += .3 * w; thin[0][1] += .1 * w; thin[17][1] -= .2 * w; // low brows, thin lips
  const big = D().of(thin); for (const k of [105, 334, 0, 17]) assert.ok(Math.hypot(big[k][0] - P[k][0], big[k][1] - P[k][1]) < .02 * w, 'back to the size of the look ' + k); for (const k of [33, 159, 13, 14, 152]) assert.deepEqual(big[k], thin[k]);
  const live = D(); live.of(thin); const raised = thin.map(q => [...q]); raised[105][1] -= .2 * w; assert.ok(live.of(thin)[105][1] - live.of(raised)[105][1] > .15 * w, 'raising the brows moves the make-up');
  for (const r of recipes) for (const lang of ['en', 'it']) { const steps = fullLook(structuredClone(r), face, lang), own = steps.filter(p => p.zone); assert.equal(steps.length, 15); assert.equal(own.length, 7);
    for (const p of own) { assert.ok(!/[{}]|undefined/.test(JSON.stringify([p.title, p.tool, p.product, p.how, p.stop, p.mistake])), p.id); assert.equal(p.moves.length, p.how.length, p.id); assert.ok(squareOf(P, p.zone, 'left').width > 0);
      assert.deepEqual([...new Set(p.moves.flatMap(m => m?.paints ?? []))].sort(), p.shapes.map((_, k) => k), p.id + ': every area gets painted');
      for (const f of p.shapes) { assert.ok(PARTS[f.part] && f.color.length === 3, f.part); for (const o of outlines(f.part, P)) assert.ok(o.length > 8 && o.flat().every(Number.isFinite), f.part); }
      for (const m of p.moves.filter(Boolean)) for (const eye of ['left', 'right']) for (const Q of [P, P.map(([x, y]) => [900 - x, y])]) { const f = onFace(m, Q, eye), k = m.on[eye === 'right' || m.on.length < 2 ? 0 : 1][0]; f.t.px(f.ad(f.move.along[0])).forEach((v, j) => assert.ok(Math.abs(v - Q[k][j]) < 1e-6, p.id)); } } } }
console.log('face: ok');
{ // every text exists in both languages, and every key used by the page exists
  const { texts } = await import('../js/strings.js'), html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.deepEqual(Object.keys(texts.en), Object.keys(texts.it));
  const js = ['app', 'mirror', 'fitting'].map(f => readFileSync(new URL(`../js/${f}.js`, import.meta.url), 'utf8')).join('');
  for (const [, k] of [...html.matchAll(/data-[tl]="(\w+)"/g), ...js.matchAll(/say\('(\w+)'/g), ...js.matchAll(/notify\('(\w+)'/g)]) assert.ok(texts.en[k], k);
  for (const [, k] of js.matchAll(/\$\('(\w+)'\)/g)) assert.ok(html.includes(`id="${k}"`), `#${k}`);
}
console.log('texts: ok');
