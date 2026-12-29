import { EYES, frameOf } from './geometry.js';
import { frameTo } from './crop.js';
import { guide } from './render.js';
import { videoNet } from './net.js';
import { openCamera, upright, bordered, unborder } from './camera.js';
import { Glue, VIEW, picture, thumbnail } from './glue.js';
import { Anchor, Confidence, firm, THUMB, darkness } from './confidence.js';

const NEEDED = [...new Set([...firm('left'), ...firm('right'), ...Object.values(EYES).flatMap(o => [o.e, o.i, ...o.up, ...o.low])])];
const CLOSURE = { right: 'eyeBlinkRight', left: 'eyeBlinkLeft' };

/** Live mirror. options(): { eye, step, ad(frame), temple, whole, turn }; temple comes from the photo, so the wing does not change as the head turns. notify(key) tells why the guide is hidden. */
export class Mirror {
  constructor(canvas, options, notify) {
    this.ctx = canvas.getContext('2d'); this.options = options; this.notify = notify; this.video = Object.assign(document.createElement('video'), { muted: true, playsInline: true });
    this.closest = 0; this.run = 0; this.fps = 0; this.straight = document.createElement('canvas').getContext('2d', { alpha: false }); this.border = document.createElement('canvas').getContext('2d', { alpha: false }); this.patch = new OffscreenCanvas(VIEW.W, VIEW.H).getContext('2d', { willReadFrequently: false }); this.reset(); // reading it back from the GPU is three times faster
  }
  reset() { this.glue = new Glue; this.anchor = new Anchor; this.width = 0; this.trust = { right: new Confidence, left: new Confidence }; this.view = null; this.seen = 0; this.last = 0; this.sure = this.judged = 0; this.rested = false; this.state = 'lost'; this.previous = 0; this.lastTime = -1; }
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
    const now = performance.now(), { eye, step, ad, temple, whole, turn } = this.options();
    const v = turn ? upright(video, turn, this.straight) : video, W = v.videoWidth ?? v.width, H = v.videoHeight ?? v.height;
    if (eye !== this.eye) { this.eye = eye; this.anchor = new Anchor; this.glue.reset(); }
    // The model is slow and the skin is enough for one frame: once the eye is held, the model works every other frame.
    const rest = this.glue.settled && !this.rested; this.rested = rest; const wide = bordered(v, W, H, this.border);
    const o = EYES[eye], r = rest ? null : this.net?.detectForVideo(wide, now), faces = r?.faceLandmarks ?? [], size = L => Math.hypot(L[33].x - L[263].x, L[33].y - L[263].y);
    const n = faces.length > 1 && size(faces[1]) > size(faces[0]) ? 1 : 0, L = faces[n]?.map(p => unborder(p, W, H)); // whoever is nearer is the one at the mirror
    if (this.previous) this.fps += .05 * (1000 / (now - this.previous) - this.fps); this.previous = now;
    let P, state = 'lost', held = false;
    if (L) {
      const w = Math.hypot(L[o.e][0] - L[o.i][0], L[o.e][1] - L[o.i][1]), G = []; for (const k of NEEDED) G[k] = L[k];
      this.width = w; const pic = this.look(this.glue.X?.[168] ?? G[168], w, W, H); P = this.glue.follow(pic, G, eye, w, now - this.last);
      const since = now - this.judged; this.judged = now;
      const gap = P && this.glue.settled ? Math.max(...[o.e, o.i].map(k => Math.hypot(P[k][0] - G[k][0], P[k][1] - G[k][1]))) / w : 0;
      const b = Object.fromEntries(r.faceBlendshapes[n]?.categories.map(c => [c.categoryName, c.score]) ?? []);
      const dark = darkness(thumbnail(pic, [0, 1].map(j => (G[o.e][j] + G[o.i][j]) / 2), w, THUMB));
      for (const n in EYES) { const s = this.trust[n].next(n === eye ? gap : 0, b[CLOSURE[n]], n === eye ? dark : null, since); if (n === eye) state = s; }
      if (state === 'ok' || state === 'lookingDown') { if (this.trust[eye].restart) this.glue.reset(); P = this.glue.correct(G); if (this.glue.settled) this.anchor.learn(P, G, now); this.sure = now; }
      else {
        const Q = this.anchor.hold(G, eye); held = true;
        if (Q) { P = this.glue.correct(Q); this.sure = now; }
        else if (!P || now - this.sure > 700) { this.glue.reset(); P = G; held = false; } // otherwise the skin alone is enough for a moment
      }
      if ([o.e, o.i].some(k => P[k][0] < 0 || P[k][0] > W || P[k][1] < 0 || P[k][1] > H)) { state = 'outside'; held = false; }
      this.seen = this.last = now; if (state === 'ok' || state === 'lookingDown') this.closest = Math.max(this.closest, w / W);
    } else {
      // The model lost the face: for a moment the skin alone is enough.
      if (this.glue.X && now - this.seen < 1000) P = this.glue.follow(this.look(this.glue.X[168], this.width, W, H), null, eye, this.width, now - this.last) ?? undefined;
      if (P && rest) { state = this.state; held = this.held; } else held = !!P;
      if (!P) this.glue.reset(); this.last = now;
    }
    this.state = state; this.held = held;
    const visible = held || state === 'ok' || state === 'lookingDown';

    const area = this.ctx.canvas.parentElement.getBoundingClientRect(), ratio = area.height / area.width || 1;
    const px = this.ctx, crop = this.framing(P, visible || state !== 'covered', o, W, H, ratio, whole, eye), q = frameTo(px, v, crop, Math.round(Math.min(1600, Math.max(1080, area.width * devicePixelRatio))));
    if (visible) { const Q = []; for (const k of NEEDED) Q[k] = q(P[k]); const t = { ...frameOf(Q, eye), temple }; guide(px, step, t, ad(t), Math.max(t.w / 300, .9)); }
    if (this.net) this.notify({ ok: '', lookingDown: 'lookingDown', covered: held ? 'held' : 'covered', closed: held ? 'closed' : 'covered', outside: 'outside',
      lost: now - this.seen > 700 ? 'tooClose' : null }[state]);
  }
  // Small grey picture around the nose bridge, taken from the bordered frame.
  look(c, w, W, H) {
    const b = this.border.canvas, z = VIEW.W / (2 * VIEW.reach * w), left = c[0] - VIEW.reach * w, top = c[1] - VIEW.H / 2 / z, k = b.width / 2 / W;
    this.patch.drawImage(b, left * k + b.width / 4, top * k + b.height / 4, VIEW.W / z * k, VIEW.H / z * k, 0, 0, VIEW.W, VIEW.H);
    return picture(this.patch.getImageData(0, 0, VIEW.W, VIEW.H).data, VIEW.W, VIEW.H, left, top, z);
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
