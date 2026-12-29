import { EYES, ZONES, frameOf } from './geometry.js';
import { frameTo } from './crop.js';
import { guide } from './render.js';
import { Steady, faceGuide, squareOf } from './face.js';
import { videoNet } from './net.js';
import { openCamera, upright, bordered, unborder } from './camera.js';
import { Glue, Memory, WIDE, CLOSE, picture, thumbnail } from './glue.js';
import { Anchor, Confidence, firm, widthOf, THUMB, darkness } from './confidence.js';

const NEEDED = [...new Set([...firm('left'), ...firm('right'), ...Object.values(ZONES).flatMap(o => [o.e, o.i, ...o.up, ...o.low])])];
const middle = (P, o) => [0, 1].map(j => (P[o.e][j] + P[o.i][j]) / 2);
const CLOSURE = { right: 'eyeBlinkRight', left: 'eyeBlinkLeft' };

/** Live mirror. options(): { eye, step, ad(frame), temple, whole, turn, drawn }; temple comes from the photo, so the wing does not change as the head turns. notify(key) tells why the guide is hidden. */
export class Mirror {
  constructor(canvas, options, notify) {
    this.ctx = canvas.getContext('2d'); this.options = options; this.notify = notify; this.video = Object.assign(document.createElement('video'), { muted: true, playsInline: true });
    this.closest = 0; this.run = 0; this.fps = 0; this.straight = document.createElement('canvas').getContext('2d', { alpha: false }); this.border = document.createElement('canvas').getContext('2d', { alpha: false }); this.patch = new OffscreenCanvas(WIDE.W, WIDE.H).getContext('2d', { willReadFrequently: false }); this.reset(); // reading it back from the GPU is three times faster
  }
  reset() { this.steady = new Steady; if (this.drawn) this.drawn.gap = null; this.plain = false; this.glue = new Glue; this.forget(); this.usable = false; this.width = 0; this.trust = { right: new Confidence, left: new Confidence, mouth: new Confidence }; this.view = null; this.seen = 0; this.last = 0; this.sure = this.judged = 0; this.rested = false; this.state = 'lost'; this.previous = 0; this.lastTime = -1; }
  forget() { this.anchor = new Anchor; this.memory = new Memory; this.bias = this.where = null; this.recognised = this.same = 0; }
  async start(camera) {
    const run = ++this.run; this.notify('starting'); this.turnOff();
    const stream = await openCamera(camera);
    if (run !== this.run) return stream.getTracks().forEach(t => t.stop()); // stopped while opening
    this.stream = stream; this.video.srcObject = stream; await this.video.play(); this.reset(); this.notify('');
    navigator.wakeLock?.request('screen').then(b => run === this.run ? this.lock = b : b.release()).catch(() => {});
    this.net = null; videoNet().then(r => { this.net = r; }, () => this.notify('noGuide'));
    const step = () => { if (run !== this.run) return; try { this.frame(); } catch (e) { console.error(e); } requestAnimationFrame(step); }; step();
  }
  turnOff() { this.stream?.getTracks().forEach(t => t.stop()); this.stream = null; this.lock?.release().catch(() => {}); this.lock = null; }
  stop() { this.run++; this.turnOff(); }

  frame() {
    const video = this.video; if (!video.videoWidth || video.currentTime === this.lastTime) return; this.lastTime = video.currentTime;
    const now = performance.now(), { eye, step, ad, temple, whole, turn, drawn } = this.options(); this.drawn = drawn;
    const v = turn ? upright(video, turn, this.straight) : video, W = v.videoWidth ?? v.width, H = v.videoHeight ?? v.height;
    if (step.zone) return this.frameFace(v, W, H, now, step, eye, whole);
    if (eye !== this.eye) { this.eye = eye; this.forget(); this.glue.reset(); }
    // The model is slow and the skin is enough for one frame: once the eye is held, the model works every other frame.
    const rest = this.glue.settled && !this.rested; this.rested = rest; const wide = bordered(v, W, H, this.border);
    const o = ZONES[eye], lips = eye === 'mouth', own = [...o.up, ...o.low].filter(k => lips || (k !== o.e && k !== o.i)), r = rest ? null : this.net?.detectForVideo(wide, now), faces = r?.faceLandmarks ?? [], size = L => Math.hypot(L[33].x - L[263].x, L[33].y - L[263].y);
    const n = faces.length > 1 && size(faces[1]) > size(faces[0]) ? 1 : 0, L = faces[n]?.map(p => unborder(p, W, H)); // whoever is nearer is the one at the mirror
    if (this.previous) this.fps += .05 * (1000 / (now - this.previous) - this.fps); this.previous = now;
    let P, state = 'lost', held = false, G = null, w = this.width;
    if (!rest) this.usable = false;
    if (L) {
      // With most of the face out of the picture the model guesses, and does not know it.
      this.usable = firm(eye).filter(k => L[k][0] > 0 && L[k][0] < W && L[k][1] > 0 && L[k][1] < H).length > firm(eye).length / 2;
      if (this.usable) { w = widthOf(L, o); G = []; for (const k of NEEDED) { const b = this.bias ?? [0, 0]; G[k] = [L[k][0] + b[0] * w, L[k][1] + b[1] * w, L[k][2]]; } }
    }
    const from = this.glue.X ?? G ?? this.where;
    if (from) P = this.glue.follow(this.look(from[168], w, WIDE, W, H), G, eye, w, now - this.last) ?? undefined; this.last = now;
    if (G) {
      const since = now - this.judged; this.judged = now; this.seen = now; const known = P && now - this.recognised < 300;
      const gap = P && this.glue.settled ? Math.max(...(lips ? [2, 4] : [o.e, o.i]).map(k => Math.hypot(P[k][0] - G[k][0], P[k][1] - G[k][1]))) / w : 0;
      const b = Object.fromEntries(r.faceBlendshapes[n]?.categories.map(c => [c.categoryName, c.score]) ?? []);
      const dark = lips ? null : darkness(thumbnail(this.glue.pic, middle(G, o), w, THUMB));
      for (const n in this.trust) { const s = this.trust[n].next(n === eye ? gap : 0, b[CLOSURE[n]] ?? 0, n === eye ? dark : null, since); if (n === eye) state = s; }
      const open = state === 'ok' || state === 'lookingDown';
      if (known) { // Once the picture of the eye is recognised, it knows better than the model where the eye is, and shows how much the model is off.
        this.sure = now; held = !open;
        if (open) { this.bias ??= [0, 0]; for (const j of [0, 1]) this.bias[j] += .1 * ((P[o.e][j] + P[o.i][j] - G[o.e][j] - G[o.i][j]) / 2) / w; if (w / W < .25) P = this.glue.correct(G, 0, own, 2); if (this.glue.settled) this.anchor.learn(P, G, now); }
      } else if (open) {
        if (this.trust[eye].restart) this.glue.reset();
        P = this.glue.correct(G, .5, own, lips ? 10 : 2); if (this.glue.settled) this.anchor.learn(P, G, now); this.sure = now;
      } else {
        const Q = this.anchor.hold(G, eye); held = true;
        if (Q) { P = this.glue.correct(Q); this.sure = now; }
        else if (!P || now - this.sure > 700) { this.glue.reset(); P = G; held = false; } // otherwise the skin alone is enough for a moment
      }
    } else if (from) {
      // Between two looks of the model, or when it loses the face: the skin, and the picture of the eye.
      if (rest && P) { state = this.state; held = this.held; }
      const at = P ?? from, u = widthOf(at, o), c = middle(at, o), close = this.look(c, u, CLOSE, W, H), m = this.memory.find(close, at, [o.e, o.i]);
      // A picture taken with the head straight is misleading once it turns: as long as the model sees the whole face, it knows better.
      const same = Math.abs(this.glue.side - this.memory.key?.side) < .02 && Math.abs(this.glue.turn) < .1;
      if (m?.score > .6 && (!this.usable || (!lips && (same || u / W > .25)))) {
        P = this.glue.correct(m.X, 2, this.usable && u / W < .25 ? own : []); this.recognised = this.sure = this.seen = now; w = m.w; if (state === 'lost') state = 'ok';
      } else if (state === 'lost') { if (P && now - this.sure < 1000) held = true; else { this.glue.reset(); P = undefined; } }
      // The first picture is taken with the whole face in view; later ones only when the make-up has changed it, or a small error would add up.
      if (this.memory.key?.rough && state === 'ok' && !held && this.usable && u / W < .2) { this.memory = new Memory; this.bias = null; } // taken from too close, where the model is less precise
      const key = this.memory.key; if (m?.score > .85 || !key) this.same = now;
      if (P && state === 'ok' && !held && this.glue.settled && (key ? m?.score > .6 && now - this.same > 2000 : this.usable)) { this.memory.keep(close, P, c, u, now, this.glue.side); this.memory.key.rough = key ? key.rough : u / W > .25; }
    }
    this.width = w; if (P) this.where = P;
    if (P && [o.e, o.i].some(k => P[k][0] < 0 || P[k][0] > W || P[k][1] < 0 || P[k][1] > H)) { state = 'outside'; held = false; }
    if (P && state === 'ok') this.closest = Math.max(this.closest, widthOf(P, o) / W);
    this.state = state; this.held = held;
    const visible = held || state === 'ok' || state === 'lookingDown';

    const area = this.ctx.canvas.parentElement.getBoundingClientRect(), ratio = area.height / area.width || 1;
    const px = this.ctx, crop = this.framing(P, visible || state !== 'covered', o, W, H, ratio, whole, eye), q = frameTo(px, v, crop, Math.round(Math.min(1600, Math.max(1080, area.width * devicePixelRatio))));
    if (visible) { const Q = []; for (const k of NEEDED) Q[k] = q(P[k]); const t = { ...frameOf(Q, eye), temple }; guide(px, step, t, ad(t), Math.max(t.w / 300, .9)); }
    if (this.net) this.notify({ ok: '', lookingDown: 'lookingDown', covered: held ? 'held' : 'covered', closed: held ? 'closed' : 'covered', outside: 'outside',
      lost: now - this.seen > 700 ? 'tooClose' : null }[state]);
  }
  /** The whole mesh of the nearest face, in pixels, or nothing. */
  find(v, W, H, now) {
    if (this.previous) this.fps += .05 * (1000 / (now - this.previous) - this.fps); this.previous = now; if (!this.net) return;
    // Near the camera the face needs a border around it, far away the border makes it too small to find: when one way loses it, try the other.
    const faces = this.net.detectForVideo(this.plain ? v : bordered(v, W, H, this.border), now).faceLandmarks, size = L => Math.hypot(L[33].x - L[263].x, L[33].y - L[263].y), L = faces.length > 1 && size(faces[1]) > size(faces[0]) ? faces[1] : faces[0];
    if (!L) { this.plain = !this.plain; this.steady = new Steady; return; }
    this.seen = now; return this.steady.next(L.map(p => (this.plain ? [p.x * W, p.y * H] : unborder(p, W, H)).slice(0, 2)));
  }
  // Contour, nose, brows, blush and lips: larger shapes, so the mesh is enough and the close-up tracking of the eye is not needed.
  frameFace(v, W, H, now, step, eye, whole) {
    this.eye = null; const P = this.find(v, W, H, now), mode = `${step.zone}${eye}${whole}`, side = Math.min(W, H);
    const m = whole || (!P && !this.view) ? { cx: W / 2, top: (H - side) * .4, width: side } : P ? squareOf(P, step.zone, eye) : this.view; if (m.width > side) { m.top += (m.width - side) / 2; m.width = side; }
    if (!this.view || this.mode !== mode) this.view = { cx: m.cx, top: m.top, width: m.width }; else for (const k in this.view) this.view[k] += .12 * (m[k] - this.view[k]); this.mode = mode;
    const area = this.ctx.canvas.parentElement.getBoundingClientRect(), q = frameTo(this.ctx, v, { ...this.view, height: this.view.width }, Math.round(Math.min(1600, Math.max(1080, area.width * devicePixelRatio))));
    if (P) faceGuide(this.ctx, step, (this.drawn?.of(P) ?? P).map(q), 1.2, eye);
    if (this.net) this.notify(P ? '' : now - this.seen > 700 ? 'tooClose' : null);
  }
  // Small grey picture of the frame around c.
  look(c, w, size, W, H) {
    const b = this.border.canvas, z = size.W / (2 * size.reach * w), left = c[0] - size.reach * w, top = c[1] - size.H / 2 / z, k = b.width / 2 / W;
    this.patch.fillStyle = '#777'; this.patch.fillRect(0, 0, size.W, size.H); this.patch.drawImage(b, left * k + b.width / 4, top * k + b.height / 4, size.W / z * k, size.H / z * k, 0, 0, size.W, size.H);
    return picture(this.patch.getImageData(0, 0, size.W, size.H).data, size.W, size.H, left, top, z, { W, H });
  }
  // Follows the eye gently; when tracking is in doubt it stays where it was, so the mirror is still useful.
  framing(P, sure, o, W, H, ratio, whole, eye) {
    let m;
    if (whole || (!P && (!this.view || performance.now() - this.seen > 1500))) { const width = Math.min(W, H / ratio); m = { cx: W / 2, top: (H - width * ratio) * .4, width }; }
    else if (P && sure) {
      const w = Math.hypot(P[o.e][0] - P[o.i][0], P[o.e][1] - P[o.i][1]), dir = Math.sign(P[o.e][0] - P[o.i][0]), width = Math.min(W, w * 2.65);
      m = { cx: P[o.i][0] + dir * w * .76, top: (P[o.e][1] + P[o.i][1]) / 2 - width * ratio * .52, width };
    } else m = this.view;
    const changed = this.mode !== `${whole}${eye}`; this.mode = `${whole}${eye}`;
    if (!this.view || changed) this.view = m; else for (const k in m) this.view[k] += .12 * (m[k] - this.view[k]);
    return { ...this.view, height: this.view.width * ratio };
  }
}
