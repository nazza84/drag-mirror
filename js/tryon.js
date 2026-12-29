// Live try-on: a make-up layer stretched over the 3D mesh the tracker finds, so it turns, blinks and smiles with the face.
// Each look has a picture that holds only the pigment (transparent where there is bare skin), and the place of the 468 mesh points on it.
import { FaceLandmarker } from '../vendor/vision_bundle.mjs';
import { COLUMNS, Drawn, OVAL, PARTS, SKIN } from './face.js';

const EDGES = FaceLandmarker.FACE_LANDMARKS_TESSELATION; // three consecutive edges make a triangle; open eyes and mouth are holes
export const TRIANGLES = Uint16Array.from({ length: EDGES.length }, (_, k) => EDGES[k].start);
const BEARD = [132, 58, 172, 136, 150, 149, 176, 148, 152, 377, 400, 378, 379, 365, 397, 288, 361, 411, 426, 327, 2, 98, 206, 187];
const NOSTRILS = [49, 129, 98, 97, 2, 326, 327, 358, 279, 5]; // the cover for the moustache must not wipe out the base of the nose
const JAW = [172, 136, 150, 149, 176, 148, 152, 377, 400, 378, 379, 365, 397]; // the mesh ends here, the beard does not: two more rows of points carry the foundation under the chin
const EDGE = new Set(OVAL.filter(k => ![...JAW, 58, 132, 288, 361].includes(k))); // towards the hair the foundation fades out
const ROWS = [[.03, .9, .8], [.095, 0, .7]]; // how far down (in face heights), how thick, how much in the shade of the chin

const VERTEX = `attribute vec2 at, uv; attribute vec4 tone; varying vec2 t; varying vec4 skin; uniform vec2 size; void main() { t = uv; skin = tone; gl_Position = vec4(at / size * vec2(2., -2.) + vec2(-1., 1.), 0., 1.); }`;
// First the foundation, in the person's own skin colour as lit at that point: always over the brows, over the beard too if asked. Then contouring, dark and pale. Then the pigment, as bright as the room.
const FRAGMENT = `precision mediump float; varying vec2 t; varying vec4 skin; uniform sampler2D paint, cover, relief; uniform float light, amount, base, drawn; // drawn: 0 for what covers the natural features, 1 for what is painted over them
void main() { vec4 p = texture2D(paint, t); vec4 q = texture2D(cover, t); float c = max(q.r * .85, q.a * base) * skin.a * amount * (1. - drawn), a = p.a * amount * drawn; vec3 s = min(skin.rgb * mix(1., texture2D(relief, t).r * 2., .5), 1.); float d = q.g * .8 * skin.a * amount * drawn, l = q.b * .82 * skin.a * amount * drawn;
  vec4 o = vec4(s * c, c); o = o * (1. - d) + vec4(skin.rgb * vec3(.6, .45, .37), 1.) * d; o = o * (1. - l) + vec4(min(skin.rgb * 1.32 + .04, 1.), 1.) * l;
  gl_FragColor = o * (1. - a) + vec4(min(p.rgb * light, 1.) * amount * drawn, a); }`;

export class TryOn {
  constructor() {
    this.canvas = document.createElement('canvas'); const g = this.g = this.canvas.getContext('webgl', { premultipliedAlpha: true, antialias: true }); if (!g) throw new Error('webgl');
    const p = this.program = g.createProgram(); for (const [k, s] of [[g.VERTEX_SHADER, VERTEX], [g.FRAGMENT_SHADER, FRAGMENT]]) { const h = g.createShader(k); g.shaderSource(h, s); g.compileShader(h); g.attachShader(p, h); }
    g.linkProgram(p); if (!g.getProgramParameter(p, g.LINK_STATUS)) throw new Error(g.getProgramInfoLog(p)); g.useProgram(p);
    this.at = g.createBuffer(); this.uv = g.createBuffer(); this.index = g.createBuffer(); this.tone = g.createBuffer(); this.u = k => g.getUniformLocation(p, k); g.uniform1i(this.u('cover'), 1); g.uniform1i(this.u('relief'), 2);
    this.skin = null; this.look = null;
  }
  texture(slot, source) {
    const g = this.g; g.activeTexture(g.TEXTURE0 + slot); g.deleteTexture(this['t' + slot]); g.bindTexture(g.TEXTURE_2D, this['t' + slot] = g.createTexture());
    g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL, slot === 0); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, source);
    for (const [k, v] of [[g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE], [g.TEXTURE_MIN_FILTER, g.LINEAR], [g.TEXTURE_MAG_FILTER, g.LINEAR]]) g.texParameteri(g.TEXTURE_2D, k, v);
  }
  /** look: { picture, relief, points, light } from loadLook. parts: names from PARTS, plus 'base' for the foundation and 'cover' for the natural brows; without them, everything. */
  wear(look, parts) {
    const key = parts && [...parts].sort().join(); if (this.look === look && this.key === key) return; if (this.look !== look) this.drawn = new Drawn(look, look.picture.width / look.picture.height); this.look = look; this.key = key; const g = this.g, { width: W, height: H } = look.picture, at = k => [look.points[2 * k] * W, look.points[2 * k + 1] * H]; learnWinding(Array.from({ length: 468 }, (_, k) => at(k)));
    // Four masks in one picture: brows (red), dark and pale contouring (green, blue), foundation, thick on the beard and thin elsewhere (alpha).
    const M = Math.round(W * .1), layer = draw => { const c = Object.assign(document.createElement('canvas'), { width: W + 2 * M, height: H + 2 * M }).getContext('2d'); c.translate(M, M); c.lineJoin = 'round'; draw(c); return c.getImageData(M, M, W, H); }; // with a margin, or the blur would thin out the jaw
    const area = (c, list, grow) => { c.lineWidth = W * grow; c.beginPath(); list.forEach((k, i) => i ? c.lineTo(...at(k)) : c.moveTo(...at(k))); c.closePath(); c.fill(); if (grow) c.stroke(); };
    const paint = (c, name, force) => { const f = PARTS[name]; c.lineCap = 'round'; c.filter = `blur(${W * (name === 'noseBridge' || name === 'noseTip' ? .006 : f.line && f.line < .045 ? .013 : f.tone === 'paint' ? .015 : f.tone === 'dark' ? .042 : .028)}px)`; c.globalAlpha = force; // without filter (Safari) the edges are just harder
      for (const side of f.on) if (side[0] === side[1]) { c.beginPath(); c.arc(...at(side[0]), W * f.line / 2, 0, 7); c.fill(); } else if (f.line) { c.lineWidth = W * f.line; c.beginPath(); side.forEach(k => c.lineTo(...at(k))); c.stroke(); } else area(c, side, f.grow ?? 0); };
    const has = name => !parts || parts.includes(name), chosen = tone => Object.keys(PARTS).filter(k => PARTS[k].tone === tone && has(k));
    const brows = layer(c => has('cover') ? paint(c, 'brows', 1) : 0), [dark, pale] = ['dark', 'pale'].map(tone => layer(c => chosen(tone).forEach(k => paint(c, k, PARTS[k].force))));
    const base = layer(c => { c.filter = `blur(${W * .02}px)`; c.globalAlpha = .9; area(c, BEARD, .07); const cut = () => { c.globalCompositeOperation = 'destination-out'; c.globalAlpha = 1; c.filter = `blur(${W * .006}px)`; };
      cut(); area(c, NOSTRILS, 0); c.globalCompositeOperation = 'source-over'; c.globalAlpha = .4; c.filter = `blur(${W * .02}px)`; area(c, OVAL, 0); cut(); area(c, PARTS.lips.on[0], 0); }); // no foundation on the lips
    for (let k = 0; k < brows.data.length; k += 4) [brows, dark, pale].forEach((m, j) => { base.data[k + j] = m.data[k + 3]; });
    let picture = look.picture; if (parts) { const c = Object.assign(document.createElement('canvas'), { width: W, height: H }).getContext('2d'); c.lineJoin = 'round'; chosen('paint').forEach(k => paint(c, k, 1)); c.filter = 'none'; c.globalAlpha = 1; c.globalCompositeOperation = 'source-in'; c.drawImage(look.picture, 0, 0); picture = c.canvas;
      if (has('brows') && !has('eyes')) { // around the brow the pigment is pale eyeshadow: that belongs to a later step
        const inside = layer(c => paint(c, 'brows', 1)).data, d = c.getImageData(0, 0, W, H), D = d.data, bright = k => .3 * D[k] + .59 * D[k + 1] + .11 * D[k + 2], all = []; for (let k = 0; k < D.length; k += 4) if (inside[k + 3] > 200 && D[k + 3] > 200) all.push(bright(k));
        const hair = all.sort((a, b) => a - b)[all.length * .3 | 0] || 1; for (let k = 0; k < D.length; k += 4) if (inside[k + 3]) D[k + 3] *= Math.min(1, Math.max(0, (1.9 - bright(k) / hair) / .5)); picture = d; } }
    this.texture(1, base); this.texture(2, look.relief); this.texture(0, picture);
    // How much each point of the mesh takes from each spot where the skin is read: the nearer the more.
    this.near = Array.from({ length: 468 }, (_, k) => { const p = at(k), w = SKIN.map(s => 1 / (Math.hypot(at(s)[0] - p[0], at(s)[1] - p[1]) / W + .08) ** 2), sum = w.reduce((a, b) => a + b); return w.map(v => v / sum); }); for (const _ of ROWS) this.near.push(...JAW.map(k => this.near[k]));
    g.bindBuffer(g.ARRAY_BUFFER, this.uv); g.bufferData(g.ARRAY_BUFFER, new Float32Array([...look.points, ...ROWS.flatMap(() => JAW.flatMap(k => look.points.slice(2 * k, 2 * k + 2)))]), g.STATIC_DRAW);
    const uv = g.getAttribLocation(this.program, 'uv'); g.enableVertexAttribArray(uv); g.vertexAttribPointer(uv, 2, g.FLOAT, false, 0, 0);
  }
  /** P: mesh points in canvas pixels; colours: skin colour now at each SKIN point (0-1); base: cover beard and moustache. Returns a transparent picture to lay over the video. */
  draw(P, W, H, colours, base, amount = 1) {
    const g = this.g, c = this.canvas; if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
    g.viewport(0, 0, W, H); g.clearColor(0, 0, 0, 0); g.clear(g.COLOR_BUFFER_BIT); if (!this.look) return c;
    if (!this.skin) this.drawn.gap = null; // a new face or picture
    this.skin = this.skin ? this.skin.map((q, i) => q.map((v, j) => v + .08 * (colours[i][j] - v))) : colours; // slowly, so the make-up does not flicker
    const bright = q => .3 * q[0] + .59 * q[1] + .11 * q[2], light = Math.min(1.12, Math.max(.35, (this.skin.reduce((s, q) => s + bright(q), 0) / this.skin.length / this.look.light) ** .8));
    g.uniform2f(this.u('size'), W, H); g.uniform1f(this.u('base'), base ? 1 : 0); g.uniform1f(this.u('light'), light); g.uniform1f(this.u('amount'), amount);
    g.bindBuffer(g.ARRAY_BUFFER, this.tone); g.bufferData(g.ARRAY_BUFFER, new Float32Array(this.near.flatMap((near, k) => { const [, thick, shade] = k < 468 ? [0, EDGE.has(k) ? 0 : 1, 1] : ROWS[(k - 468) / JAW.length | 0]; return [...[0, 1, 2].map(j => shade * near.reduce((s, w, i) => s + w * this.skin[i][j], 0)), thick]; })), g.DYNAMIC_DRAW);
    const tone = g.getAttribLocation(this.program, 'tone'); g.enableVertexAttribArray(tone); g.vertexAttribPointer(tone, 4, g.FLOAT, false, 0, 0);
    const front = Uint16Array.from([...facing(P), ...(base ? SKIRT : [])]); g.bindBuffer(g.ELEMENT_ARRAY_BUFFER, this.index); g.bufferData(g.ELEMENT_ARRAY_BUFFER, front, g.DYNAMIC_DRAW); const at = g.getAttribLocation(this.program, 'at'); g.enableVertexAttribArray(at); g.blendFunc(g.ONE, g.ONE_MINUS_SRC_ALPHA);
    const size = this.drawn.of(P), slit = Math.hypot(P[33][0] - P[263][0], P[33][1] - P[263][1]) * .008, down = [0, 1].map(j => (P[152][j] - P[10][j]) / Math.hypot(P[152][0] - P[10][0], P[152][1] - P[10][1]) * slit);
    COLUMNS.forEach((c, i) => { const k = c[3], s = i < 9 ? 1 : -1; size[k] = [size[k][0] + s * down[0], size[k][1] + s * down[1]]; }); // the lips overlap a little, or a line of bare skin shows in a closed mouth
    [P, size].forEach((points, pass) => { // first the cover on the natural features, then the make-up at its own size
      g.bindBuffer(g.ARRAY_BUFFER, this.at); g.bufferData(g.ARRAY_BUFFER, new Float32Array([...points.slice(0, 468), ...under(P)].flatMap(p => [p[0], p[1]])), g.DYNAMIC_DRAW); g.vertexAttribPointer(at, 2, g.FLOAT, false, 0, 0);
      g.uniform1f(this.u('drawn'), pass); pass ? g.enable(g.BLEND) : g.disable(g.BLEND); g.drawElements(g.TRIANGLES, front.length, g.UNSIGNED_SHORT, 0); });
    return c;
  }
}

const under = P => { const d = [0, 1].map(j => P[152][j] - P[10][j]); return ROWS.flatMap(([far]) => JAW.map((k, i) => { const s = far * (.15 + .85 * Math.sin(Math.PI * i / (JAW.length - 1))); return [P[k][0] + d[0] * s, P[k][1] + d[1] * s]; })); };
const SKIRT = ROWS.flatMap((_, r) => JAW.slice(1).flatMap((_, i) => { const up = q => r ? 468 + (r - 1) * JAW.length + q : JAW[q], down = q => 468 + r * JAW.length + q; return [up(i), up(i + 1), down(i), up(i + 1), down(i + 1), down(i)]; }));

/** Hair or a wig over the forehead must not pass for skin: a spot much darker than the others takes their colour. */
export function onlySkin(colours) {
  const bright = q => .3 * q[0] + .59 * q[1] + .11 * q[2], sorted = [...colours].sort((a, b) => bright(a) - bright(b)), usual = sorted[Math.ceil(sorted.length / 2)];
  return colours.map(q => bright(q) < .6 * bright(usual) ? usual : q);
}

/** The colour of the skin at each SKIN point of a picture, 0-1. */
let spots;
export function skinOf(source, P) {
  spots ??= new OffscreenCanvas(SKIN.length * 4, 4).getContext('2d'); const s = Math.max(2, Math.hypot(P[33][0] - P[263][0], P[33][1] - P[263][1]) * .06), n = SKIN.length * 4;
  SKIN.forEach((k, i) => spots.drawImage(source, P[k][0] - s, P[k][1] - s, 2 * s, 2 * s, 4 * i, 0, 4, 4)); const d = spots.getImageData(0, 0, n, 4).data;
  return onlySkin(SKIN.map((_, i) => [0, 1, 2].map(j => { let sum = 0; for (let k = 0; k < 16; k++) sum += d[4 * ((k >> 2) * n + 4 * i + (k & 3)) + j]; return sum / 4080; })));
}

const turn = (P, k) => { const [a, b, c] = [0, 1, 2].map(i => P[TRIANGLES[k + i]]); return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); };
/** The triangles turned towards the camera: the far side of a turned head must not show through. */
export function facing(P) {
  const side = Math.sign(P[263][0] - P[33][0]) || 1, out = []; // mirrored pictures reverse every triangle
  for (let k = 0; k < TRIANGLES.length; k += 3) if (turn(P, k) * side * WINDING[k / 3] > 0) out.push(TRIANGLES[k], TRIANGLES[k + 1], TRIANGLES[k + 2]);
  return Uint16Array.from(out);
}
let WINDING = new Int8Array(TRIANGLES.length / 3).fill(1);
/** The list does not give all triangles the same direction: a face seen from the front says which way each one goes. */
function learnWinding(P) { const side = Math.sign(P[263][0] - P[33][0]); WINDING = Int8Array.from(WINDING, (_, k) => Math.sign(turn(P, 3 * k)) * side || 1); }

const loaded = {};
export const loadLook = id => loaded[id] ??= (async () => {
  const image = async f => { const r = await fetch(`./looks/${f}.webp`); if (!r.ok) throw new Error(f); return createImageBitmap(await r.blob()); };
  const [j, picture, relief] = await Promise.all([fetch(`./looks/${id}.json`).then(r => r.json()), image(id), image(`${id}-base`)]);
  return { ...j, picture, relief };
})().catch(e => { delete loaded[id]; throw e; });
