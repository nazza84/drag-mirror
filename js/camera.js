// If the chosen camera is unplugged, use whichever there is.
export async function openCamera(id) {
  const video = { width: { ideal: 3840 }, height: { ideal: 2160 }, frameRate: { ideal: 30, min: 20 } };
  const ask = v => navigator.mediaDevices.getUserMedia({ audio: false, video: v });
  if (id) try { return await ask({ ...video, deviceId: { exact: id } }); } catch (e) { if (!['OverconstrainedError', 'NotFoundError'].includes(e.name)) throw e; }
  return ask({ width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 }, facingMode: 'user' });
}
// Camera names are visible only after permission is given.
export const listCameras = async () => (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput' && d.deviceId);
/** Turns the video of a camera mounted on its side. degrees: 0, 90, 180, 270 clockwise; scale shrinks the canvas. */
export function upright(video, degrees, ctx, scale = 1) {
  const { videoWidth: w, videoHeight: h } = video, c = ctx.canvas, sideways = degrees % 180 !== 0;
  const W = Math.round((sideways ? h : w) * scale), H = Math.round((sideways ? w : h) * scale);
  if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
  ctx.setTransform(1, 0, 0, 1, W / 2, H / 2); ctx.rotate(degrees * Math.PI / 180); ctx.drawImage(video, -w * scale / 2, -h * scale / 2, w * scale, h * scale); ctx.setTransform(1, 0, 0, 1, 0, 0);
  return c;
}
