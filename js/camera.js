// If the chosen camera is unplugged, use whichever there is. sharp: for a photo, as many pixels as there are.
export async function openCamera(id, sharp) {
  const video = { width: { ideal: 3840 }, height: { ideal: 2160 }, frameRate: { ideal: 30, min: 20 } };
  const ask = v => navigator.mediaDevices.getUserMedia({ audio: false, video: v });
  if (id) try { return await ask({ ...video, deviceId: { exact: id } }); } catch (e) { if (!['OverconstrainedError', 'NotFoundError'].includes(e.name)) throw e; }
  return ask({ width: { ideal: sharp ? 3840 : 1920 }, height: { ideal: sharp ? 2160 : 1080 }, frameRate: { ideal: 30 }, facingMode: 'user' });
}
// Camera names are visible only after permission is given.
export const listCameras = async () => (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput' && d.deviceId);
// The model needs to see the edges of the face: with a grey border around the picture it still finds a face that overflows it.
// Measured: it holds until the eye is about 0.4 of the picture width instead of 0.26.
export function bordered(v, W, H, ctx) {
  const z = Math.min(1, 1280 / Math.max(W, H)), w = Math.round(W * z), h = Math.round(H * z), c = ctx.canvas;
  if (c.width !== w * 2 || c.height !== h * 2) { c.width = w * 2; c.height = h * 2; }
  ctx.fillStyle = '#777'; ctx.fillRect(0, 0, w * 2, h * 2); ctx.drawImage(v, w / 2, h / 2, w, h);
  return c;
}
/** From a point on the bordered picture (0-1) to pixels of the original; the third number is depth, on the same scale. */
export const unborder = (p, W, H) => [(p.x * 2 - .5) * W, (p.y * 2 - .5) * H, p.z * 2 * W];
/** Turns the video of a camera mounted on its side. degrees: 0, 90, 180, 270 clockwise; scale shrinks the canvas. */
export function upright(video, degrees, ctx, scale = 1) {
  const { videoWidth: w, videoHeight: h } = video, c = ctx.canvas, sideways = degrees % 180 !== 0;
  const W = Math.round((sideways ? h : w) * scale), H = Math.round((sideways ? w : h) * scale);
  if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
  ctx.setTransform(1, 0, 0, 1, W / 2, H / 2); ctx.rotate(degrees * Math.PI / 180); ctx.drawImage(video, -w * scale / 2, -h * scale / 2, w * scale, h * scale); ctx.setTransform(1, 0, 0, 1, 0, 0);
  return c;
}
