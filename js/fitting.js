import { Mirror } from './mirror.js';
import { upright } from './camera.js';
import { skinOf } from './tryon.js';

/** The fitting room: the whole picture, wig and clothes included, with the make-up worn live. options(): { turn, base }. Set tryon before starting. */
export class Fitting extends Mirror {
  reset() { super.reset(); if (this.tryon) this.tryon.skin = null; }
  frame() {
    const video = this.video; if (!video.videoWidth || video.currentTime === this.lastTime) return; this.lastTime = video.currentTime;
    const now = performance.now(), { turn, base } = this.options(), z = Math.min(1, 1600 / Math.max(video.videoWidth, video.videoHeight)), v = upright(video, turn, this.straight, z), W = v.width, H = v.height, c = this.ctx.canvas;
    if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
    this.ctx.drawImage(v, 0, 0); if (!this.net) return; const P = this.find(v, W, H, now);
    if (P) { this.notify(''); this.ctx.drawImage(this.tryon.draw(P, W, H, skinOf(v, P), base), 0, 0); } else if (now - this.seen > 1000) this.notify('noFaceLive');
  }
}
