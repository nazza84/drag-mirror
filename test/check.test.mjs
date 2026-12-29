// node test/check.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { curve } from '../js/geometry.js';
import { GRID, gridSize, fill, measure, judge } from '../js/check.js';
for (const id of ['copper', 'navy', 'sage', 'purple', 'rose']) {
const recipe = JSON.parse(readFileSync(new URL(`../recipes/${id}.json`, import.meta.url)));
const step = recipe.steps.find(s => s.id === 'liner'), stroke = step.shapes[1].points, [W, H] = gridSize;
const outline = (p, f = q => q) => curve(p, true).map(f), opening = [...recipe.lid.up, ...recipe.lid.low.slice(1, -1).reverse()];
const at = k => [GRID.x0 + (k % W + .5) / GRID.S, GRID.y1 - ((k / W | 0) + .5) / GRID.S];
// A flat skin grid with the stroke painted on it; warp moves the stroke, spot(x, y) returns a brightness or nothing.
function eye(warp, spot = () => {}, painted = true, light = 1) {
  const before = new Float32Array(W * H).fill(150), m = fill(outline(stroke, warp));
  const after = before.map((v, k) => (spot(...at(k)) ?? (painted && m[k] ? 20 : v)) * light);
  return { score: 1, ...measure({ before, after, target: outline(stroke), soft: outline(step.shapes[0].points), tip: step.dots[1], edge: 1, opening }) };
}
const round = (cx, cy, r, v) => (x, y) => Math.hypot(x - cx, y - cy) < r ? v : undefined, good = eye();
const kinds = r => judge({ right: r, left: good }).fixes.map(f => `${f.kind} ${f.eye}`);
assert.deepEqual(judge({ right: good, left: good }).fixes, []);
assert.deepEqual(judge({ right: eye(undefined, undefined, true, .7), left: good }).fixes, [], 'dimmer light');
assert.equal(judge({ right: eye(undefined, undefined, false), left: good }).unsure, 'missing');
assert.equal(judge({ right: { ...good, score: .3 }, left: good }).unsure, 'different');
assert.equal(kinds(eye(p => [p[0], p[1] - .25 * Math.max(0, p[0]) / .75]))[0], 'tipLow right');
assert.equal(kinds(eye(p => p[0] > 0 ? [p[0] * .65, p[1]] : p))[0], 'tipShort right');
assert.deepEqual(kinds(eye(undefined, round(.3, -.2, .05, 20))), ['smudge right']);
assert.deepEqual(kinds(eye(undefined, round(.35, -.22, .09, 85))), ['smudge right'], 'faint smudge');
assert.deepEqual(kinds(eye(undefined, round(.05, .13, .05, 150))), ['gap right']);
assert.deepEqual(kinds(eye(p => p[0] > .05 ? [p[0], p[1] + .04 * Math.sin(p[0] * 45)] : p)), ['wobble right']);
}
console.log('liner check: ok');
