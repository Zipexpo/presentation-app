import { decodePayload } from '@/lib/paper/sheet';

// Finding a sheet's QR code in a photo. The decoder (jsQR) is passed in, so the page loads it only
// when a photo is read and the tests can pass the same one.

/** The photo halved, each pixel the mean of four: grain and JPEG noise even out. */
function halve({ width, height, data }) {
  const w = width >> 1;
  const h = height >> 1;
  const out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const a = ((2 * y) * width + 2 * x) * 4;
      const b = a + width * 4;
      const o = (y * w + x) * 4;
      for (let c = 0; c < 3; c++) out[o + c] = (data[a + c] + data[a + 4 + c] + data[b + c] + data[b + 4 + c] + 2) >> 2;
      out[o + 3] = 255;
    }
  }
  return { width: w, height: h, data: out };
}

/** The photo smoothed over 3 × 3 pixels, for a grainy photo too small to halve. */
function smooth({ width, height, data }) {
  const out = new Uint8ClampedArray(data.length);
  for (let y = 0; y < height; y++) {
    const y0 = y > 0 ? y - 1 : y;
    const y1 = y < height - 1 ? y + 1 : y;
    for (let x = 0; x < width; x++) {
      const x0 = x > 0 ? x - 1 : x;
      const x1 = x < width - 1 ? x + 1 : x;
      const o = (y * width + x) * 4;
      for (let c = 0; c < 3; c++) {
        let s = 0;
        for (const yy of [y0, y, y1]) for (const xx of [x0, x, x1]) s += data[(yy * width + xx) * 4 + c];
        out[o + c] = s / 9;
      }
      out[o + 3] = 255;
    }
  }
  return { width, height, data: out };
}

/**
 * The sheet's QR code in an RGBA photo { width, height, data }: { payload, corners } with the
 * code's corners in the photo (top left, top right, bottom right, bottom left of the code), or
 * null. Tries the photo as it is, then halved, then smoothed. A QR code that is not one of these
 * sheets' is passed over.
 */
export function findSheetQr(jsQR, image) {
  const tries = [
    () => [image, 1],
    () => (Math.min(image.width, image.height) >= 900 ? [halve(image), 0.5] : null),
    () => [smooth(image), 1],
  ];
  for (const next of tries) {
    const got = next();
    if (!got) continue;
    const [img, scale] = got;
    const found = jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' });
    if (!found) continue;
    const payload = decodePayload(found.binaryData);
    if (!payload) continue;
    const l = found.location;
    const corners = [l.topLeftCorner, l.topRightCorner, l.bottomRightCorner, l.bottomLeftCorner].map((p) => [p.x / scale, p.y / scale]);
    return { payload, corners };
  }
  return null;
}
