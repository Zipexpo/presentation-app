import { FLAT_SCALE } from '@/lib/paper/reader';

// Photos in the browser, for the paper scoring page: opening one, its pixels at a given size,
// and the read page drawn back with the bubbles that were taken.

/** The photo in a file, turned the way the camera held it (browsers apply its orientation). */
export async function loadPhoto(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    return img;
  } finally {
    // The decoded image stays usable for drawing.
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}

/** The photo's RGBA pixels, scaled down so its longer side is at most `longSide`. */
export function pixelsAt(img, longSide) {
  const w0 = img.naturalWidth;
  const h0 = img.naturalHeight;
  const k = Math.min(1, longSide / Math.max(w0, h0));
  const w = Math.max(1, Math.round(w0 * k));
  const h = Math.max(1, Math.round(h0 * k));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h);
  canvas.width = 0; // let the memory go at once (Safari keeps canvases around)
  return data;
}

const COLORS = { ok: '#16a34a', weak: '#d97706', multi: '#dc2626' };

/**
 * The page as it was read, flat, with a ring around each bubble taken (green: clear, amber: faint)
 * and around each of the bubbles filled together (red). A JPEG data URL.
 */
export function pagePreview(flat, readSets) {
  const canvas = document.createElement('canvas');
  canvas.width = flat.width;
  canvas.height = flat.height;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(flat.width, flat.height);
  for (let i = 0, j = 0; i < flat.data.length; i++, j += 4) {
    const v = flat.data[i];
    img.data[j] = v;
    img.data[j + 1] = v;
    img.data[j + 2] = v;
    img.data[j + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  ctx.lineWidth = 3;
  for (const set of readSets) {
    set.bubbles.forEach((b, i) => {
      const picked = set.chosen === i;
      const together = set.status === 'multi' && set.candidates.includes(i);
      if (!picked && !together) return;
      ctx.strokeStyle = together ? COLORS.multi : set.status === 'ok' ? COLORS.ok : COLORS.weak;
      ctx.beginPath();
      ctx.arc(b.x * FLAT_SCALE, b.y * FLAT_SCALE, (b.r + 1) * FLAT_SCALE, 0, Math.PI * 2);
      ctx.stroke();
    });
  }
  const url = canvas.toDataURL('image/jpeg', 0.8);
  canvas.width = 0;
  return url;
}
