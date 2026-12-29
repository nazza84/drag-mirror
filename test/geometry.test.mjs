// node test/geometry.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { EYES, frameOf, adapter, displace, drag } from '../js/geometry.js';
const recipe = JSON.parse(readFileSync(new URL('../recipes/purple.json', import.meta.url)));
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
  const lash = recipe.lid.up[4]; close(ad(lash), [lash[0], lash[1] + .05]); close(ad([.754, .458]), [.754, .458]);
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
assert.equal(recipe.steps.length, 8);
for (const p of recipe.steps) {
  for (const l of ['en', 'it']) { assert.ok(p.text[l].how.length, p.id); for (const k of ['title', 'tool', 'product', 'stop', 'mistake']) assert.ok(p.text[l][k], `${p.id}.${l}.${k}`); }
  for (const f of p.shapes) assert.ok(f.points.length > 2 && f.color.length === 3 && f.finish && f.opacity <= 1, p.id);
}
console.log('geometry and recipe: ok');

// Confidence: a moving head is fine, a jumping eye is not.
import { Anchor, Confidence, darkness, firm } from '../js/confidence.js';
const points = (dx, dy, e = [0, 0]) => { const P = []; for (const k of [168, 6, 197]) P[k] = [500 + dx, 300 + dy]; P[33] = [300 + dx + e[0], 300 + dy + e[1]]; P[133] = [440 + dx + e[0], 300 + dy + e[1]]; return P; };
const noise = (() => { let s = 1; return a => ((s = s * 16807 % 2147483647) / 2147483647 - .5) * 2 * a; })();
const run = (f, closure = () => .08) => { const F = new Confidence; let r; const seen = []; for (let k = 0; k < 90; k++) seen.push(r = F.next(f(k), EYES.right, closure(k))); return seen; };
assert.ok(run(() => points(0, 0, [noise(.5), noise(.5)])).every(s => s === 'ok'), 'still');
assert.ok(run(k => points(200 * Math.sin(k / 12), 30 * Math.sin(k / 9), [12 * Math.sin(k / 12), 0])).every(s => s === 'ok'), 'moving head');
{ const v = run(k => points(0, 0, k > 30 && k < 60 ? [noise(5), noise(5)] : [0, 0])); assert.equal(v[29], 'ok'); assert.equal(v[50], 'covered'); assert.equal(v[89], 'ok'); }
{ const v = run(() => points(0, 0), k => k > 60 ? .65 : k > 40 ? .44 : .07); assert.equal(v[40], 'ok'); assert.equal(v[59], 'lookingDown'); assert.equal(v[80], 'closed'); }
{ const v = run(() => points(0, 0), k => k > 40 ? .25 : .09); assert.equal(v[60], 'ok', 'the other eye stays open'); }
{ // dropped frames while the head moves: no false alarm
  const F = new Confidence; let T = 0; const seen = [];
  for (let k = 0; k < 120; k++) { const ms = k % 17 === 0 ? 400 : k % 5 === 0 ? 66 : 33; T += ms; seen.push(F.next(points(0, 0, [25 * Math.sin(T / 400), 0]), EYES.right, .08, ms)); }
  assert.ok(seen.every(s => s === 'ok'), 'stalls'); }
{ const img = f => Uint8ClampedArray.from({ length: 24 * 16 * 4 }, (_, k) => { const p = k >> 2; return f(p % 24, p / 24 | 0); });
  const eye = img((x, y) => (x - 12) ** 2 + (y - 8) ** 2 < 9 ? 12 : 130), hand = img(x => x % 8 ? 130 : 95), F = new Confidence, s = [];
  assert.ok(darkness(eye) < .2 && darkness(hand) > .5);
  for (let k = 0; k < 40; k++) s.push(F.next(points(0, 0), EYES.right, .08, 33, darkness(k > 9 && k < 25 ? hand : eye)));
  assert.equal(s[9], 'ok'); assert.equal(s[14], 'covered'); assert.equal(s[30], 'ok'); }
{ // covered eye: follows the face, ignores the disturbed eye points, gives up when the face turns
  const A = new Anchor, all = [...firm('left'), 263, 362], still = []; all.forEach((k, i) => { still[k] = [300 + 37 * (i * 5 % 11), 200 + 29 * (i * 7 % 13)]; }); still[263] = [640, 300]; still[362] = [500, 300];
  assert.equal(A.hold(still, 'left'), null, 'nothing learnt yet');
  const bad = still.map(p => [...p]); bad[263] = [600, 340]; for (let t = 0; t <= 3000; t += 33) A.learn(t > 2700 ? bad : still, t);
  const moved = still.map(([x, y]) => [1.1 * x - .1 * y + 20, .1 * x + 1.1 * y - 9]), seen = moved.map(p => [...p]); seen[263] = [0, 0]; seen[362] = [9, 9];
  const Q = A.hold(seen, 'left'); for (const k of [263, 362]) for (const j of [0, 1]) assert.ok(Math.abs(Q[k][j] - moved[k][j]) < 1e-6, 'follows the face');
  assert.equal(A.hold(seen.map(([x, y]) => [x * .7, y]), 'left'), null, 'turned face'); }
console.log('confidence: ok');
{ // every text exists in both languages, and every key used by the page exists
  const { texts } = await import('../js/strings.js'), html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.deepEqual(Object.keys(texts.en), Object.keys(texts.it));
  const js = ['app', 'mirror'].map(f => readFileSync(new URL(`../js/${f}.js`, import.meta.url), 'utf8')).join('');
  for (const [, k] of [...html.matchAll(/data-[tl]="(\w+)"/g), ...js.matchAll(/say\('(\w+)'/g), ...js.matchAll(/notify\('(\w+)'/g)]) assert.ok(texts.en[k], k);
  for (const [, k] of js.matchAll(/\$\('(\w+)'\)/g)) assert.ok(html.includes(`id="${k}"`), `#${k}`);
}
console.log('texts: ok');
