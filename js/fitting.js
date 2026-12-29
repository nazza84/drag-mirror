import { Mirror } from './mirror.js';
import { upright, bordered, unborder } from './camera.js';
import { SKIN, Steady, onlySkin } from './tryon.js';

/** The fitting room: the whole picture, wig and clothes included, with the make-up worn live. options(): { turn, base }. Set tryon before starting. */
export class Fitting extends Mirror {
  reset() { super.reset(); this.steady = new Steady; this.plain = false; this.spots ??= new OffscreenCanvas(SKIN.length * 4, 4).getContext('2d'); if (this.tryon) this.tryon.skin = null; }
  frame() {
    const video = this.video; if (!video.videoWidth || video.currentTime === this.lastTime) return; this.lastTime = video.currentTime;
    const now = performance.now(), { turn, base } = this.options(), z = Math.min(1, 1600 / Math.max(video.videoWidth, video.videoHeight)), v = upright(video, turn, this.straight, z), W = v.width, H = v.height, c = this.ctx.canvas;
    if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
    this.ctx.drawImage(v, 0, 0); if (!this.net) return;
    // Near the camera the face needs a border around it, far away the border makes it too small to find: when one way loses it, try the other.
    const faces = this.net.detectForVideo(this.plain ? v : bordered(v, W, H, this.border), now).faceLandmarks, size = L => Math.hypot(L[33].x - L[263].x, L[33].y - L[263].y), L = faces.length > 1 && size(faces[1]) > size(faces[0]) ? faces[1] : faces[0];
    if (!L) { this.plain = !this.plain; this.steady = new Steady; if (now - this.seen > 1000) this.notify('noFaceLive'); return; }
    this.seen = now; this.notify(''); const P = this.steady.next(L.map(p => (this.plain ? [p.x * W, p.y * H] : unborder(p, W, H)).slice(0, 2)));
    const s = Math.max(2, Math.hypot(P[33][0] - P[263][0], P[33][1] - P[263][1]) * .06); SKIN.forEach((k, i) => this.spots.drawImage(v, P[k][0] - s, P[k][1] - s, 2 * s, 2 * s, 4 * i, 0, 4, 4));
    const d = this.spots.getImageData(0, 0, SKIN.length * 4, 4).data, colours = onlySkin(SKIN.map((_, i) => [0, 1, 2].map(j => { let sum = 0; for (let k = 0; k < 16; k++) sum += d[4 * ((k >> 2) * SKIN.length * 4 + 4 * i + (k & 3)) + j]; return sum / 4080; })));
    this.ctx.drawImage(this.tryon.draw(P, W, H, colours, base), 0, 0);
  }
}
