/** Draws part of a photo or video on ctx, flipped like a mirror. Returns the function source point -> canvas point. */
export function frameTo(ctx, source, { cx, top, width, height }, W) {
  const z = W / width, H = Math.round(height * z), v = ctx.canvas;
  if (v.width !== W || v.height !== H) { v.width = W; v.height = H; }
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#777'; ctx.fillRect(0, 0, W, H);
  ctx.setTransform(-z, 0, 0, z, W / 2 + cx * z, -top * z); ctx.imageSmoothingQuality = 'high'; ctx.drawImage(source, 0, 0); ctx.setTransform(1, 0, 0, 1, 0, 0);
  return p => [W / 2 + (cx - p[0]) * z, (p[1] - top) * z];
}
