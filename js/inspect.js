import { EYES, frameOf, adapter, faceEdge, curve } from './geometry.js';
import { PATCH, sample, align, similarity } from './align.js';
import { GRID, measure, judge } from './check.js';
const FIRM = [133, 362, 168, 6, 468, 473]; // inner corners, nose bridge, irises: liner barely moves these

/** Compares the photo taken before the liner with the one after it. P0/P1: face points in pixels. Each fix carries px, its place in the after photo. */
export function inspectLiner(recipe, step, before, P0, after, P1, moves) {
  const start = similarity(FIRM.map(k => P0[k]), FIRM.map(k => P1[k])), eyes = {}, frames = {};
  const stroke = step.shapes.find(f => f.finish === 'black'), halo = step.shapes.find(f => f.shadow);
  for (const n in EYES) {
    const a = frameOf(P0, n), rough = { px: p => start(a.px(p)) }, ad = adapter(recipe, a, moves[n]), outline = f => curve(f.points, true).map(ad);
    // Wing and lash area change on purpose, so they do not take part in the alignment.
    const painted = (x, y) => x > -.02 ? y > -.3 && y < .62 : x > -1.1 && y > .12 && y < .42;
    const { map, score } = align(sample(before, a, PATCH), sample(after, rough, PATCH), painted), b = frames[n] = { px: p => rough.px(map(p)) };
    eyes[n] = { score, ...measure({ before: sample(before, a, GRID), after: sample(after, b, GRID), target: outline(stroke), soft: halo && outline(halo), tip: ad(step.dots[1]), edge: .97 * faceEdge(a.temple, .3), opening: [...a.up, ...a.low.slice(1, -1).reverse()] }) };
  }
  const out = judge(eyes); for (const f of out.fixes) f.px = frames[f.eye].px(f.at);
  return out;
}
