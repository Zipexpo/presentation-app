import { FIDUCIALS, FIDUCIAL_SIZE, PAGE, QR_BOX } from '@/lib/paper/sheet';

// Reads one page of a paper scoring sheet (src/lib/paper/sheet.js) from a photo. Pure JavaScript
// on a grey image, so it runs the same in the browser and in tests:
//
// 1. The QR code (found by the caller, which has the decoder) says which sheet and page this is,
//    and its corners give a first, rough idea of where the page lies in the photo.
// 2. The four black corner squares are found among the solid dark blobs of the photo, and with the
//    QR code they fix exactly how the page lies: tilted, turned or seen at an angle.
// 3. The page is redrawn flat, at a fixed scale, its paper evened out to white so shadows and dim
//    light do not count as ink.
// 4. Each group of bubbles is matched to its printed rings (the paper may bend a little), and each
//    bubble's inside is measured. One clearly filled bubble is the answer; two, a faint one or
//    none are reported as such, for the grader to settle on the screen before anything is saved.

/** Scale of the flattened page, in pixels per millimetre. */
export const FLAT_SCALE = 5;

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

// ---------------------------------------------------------------------------------------------
// Images.

/** Grey levels (0 black … 255 white) of an RGBA image { width, height, data }. */
export function toGray({ width, height, data }) {
  const out = new Uint8ClampedArray(width * height);
  for (let i = 0, j = 0; j < out.length; i += 4, j++) {
    out[j] = (data[i] * 77 + data[i + 1] * 150 + data[i + 2] * 29) >> 8;
  }
  return { width, height, data: out };
}

function sampleGray(img, x, y) {
  const { width, height, data } = img;
  if (x < 0 || y < 0 || x > width - 1 || y > height - 1) return 255;
  const x0 = x | 0;
  const y0 = y | 0;
  const x1 = x0 + 1 < width ? x0 + 1 : x0;
  const y1 = y0 + 1 < height ? y0 + 1 : y0;
  const fx = x - x0;
  const fy = y - y0;
  const a = data[y0 * width + x0];
  const b = data[y0 * width + x1];
  const c = data[y1 * width + x0];
  const d = data[y1 * width + x1];
  return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
}

/**
 * The paper's own brightness around every point, from the brightest part of each block and its
 * neighbours, so ink is measured against the paper next to it and not against the whole photo.
 * Returns a function (x, y) → grey level of white paper there.
 */
function whiteMap(img, block, reach) {
  const { width, height, data } = img;
  const gw = Math.ceil(width / block);
  const gh = Math.ceil(height / block);
  const level = new Float32Array(gw * gh);
  const hist = new Uint32Array(256);
  for (let by = 0; by < gh; by++) {
    for (let bx = 0; bx < gw; bx++) {
      hist.fill(0);
      let count = 0;
      const xe = Math.min(width, (bx + 1) * block);
      const ye = Math.min(height, (by + 1) * block);
      for (let y = by * block; y < ye; y++) {
        let i = y * width + bx * block;
        for (let x = bx * block; x < xe; x++, i++) {
          hist[data[i]]++;
          count++;
        }
      }
      // The 90th percentile: the paper, not a stray bright speck.
      let need = count * 0.1;
      let v = 255;
      for (; v > 0; v--) {
        need -= hist[v];
        if (need <= 0) break;
      }
      level[by * gw + bx] = v;
    }
  }
  const white = new Float32Array(gw * gh);
  for (let by = 0; by < gh; by++) {
    for (let bx = 0; bx < gw; bx++) {
      let m = 0;
      for (let y = Math.max(0, by - reach); y <= Math.min(gh - 1, by + reach); y++) {
        for (let x = Math.max(0, bx - reach); x <= Math.min(gw - 1, bx + reach); x++) {
          if (level[y * gw + x] > m) m = level[y * gw + x];
        }
      }
      white[by * gw + bx] = Math.max(m, 24);
    }
  }
  return (x, y) => {
    const gx = Math.min(gw - 1, Math.max(0, x / block - 0.5));
    const gy = Math.min(gh - 1, Math.max(0, y / block - 0.5));
    const x0 = gx | 0;
    const y0 = gy | 0;
    const x1 = Math.min(gw - 1, x0 + 1);
    const y1 = Math.min(gh - 1, y0 + 1);
    const fx = gx - x0;
    const fy = gy - y0;
    return (white[y0 * gw + x0] * (1 - fx) + white[y0 * gw + x1] * fx) * (1 - fy) +
      (white[y1 * gw + x0] * (1 - fx) + white[y1 * gw + x1] * fx) * fy;
  };
}

// ---------------------------------------------------------------------------------------------
// Homographies: sheet millimetres → photo pixels.

function solve(A, b) {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-12) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r][c] / M[c][c];
      if (!f) continue;
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  return M.map((row, i) => row[n] / row[i]);
}

function normalizer(points) {
  const cx = points.reduce((s, p) => s + p[0], 0) / points.length;
  const cy = points.reduce((s, p) => s + p[1], 0) / points.length;
  const d = points.reduce((s, p) => s + Math.hypot(p[0] - cx, p[1] - cy), 0) / points.length || 1;
  const s = Math.SQRT2 / d;
  return { T: [s, 0, -s * cx, 0, s, -s * cy, 0, 0, 1], Tinv: [1 / s, 0, cx, 0, 1 / s, cy, 0, 0, 1] };
}

const mul3 = (A, B) => [
  A[0] * B[0] + A[1] * B[3] + A[2] * B[6], A[0] * B[1] + A[1] * B[4] + A[2] * B[7], A[0] * B[2] + A[1] * B[5] + A[2] * B[8],
  A[3] * B[0] + A[4] * B[3] + A[5] * B[6], A[3] * B[1] + A[4] * B[4] + A[5] * B[7], A[3] * B[2] + A[4] * B[5] + A[5] * B[8],
  A[6] * B[0] + A[7] * B[3] + A[8] * B[6], A[6] * B[1] + A[7] * B[4] + A[8] * B[7], A[6] * B[2] + A[7] * B[5] + A[8] * B[8],
];

export function applyH(H, x, y) {
  const w = H[6] * x + H[7] * y + H[8];
  return [(H[0] * x + H[1] * y + H[2]) / w, (H[3] * x + H[4] * y + H[5]) / w];
}

export function invertH(H) {
  const [a, b, c, d, e, f, g, h, i] = H;
  const A = e * i - f * h;
  const B = -(d * i - f * g);
  const C = d * h - e * g;
  const det = a * A + b * B + c * C;
  if (Math.abs(det) < 1e-18) return null;
  const inv = [A, -(b * i - c * h), b * f - c * e, B, a * i - c * g, -(a * f - c * d), C, -(a * h - b * g), a * e - b * d].map((v) => v / det);
  return inv.map((v) => v / inv[8]);
}

/**
 * The homography that best takes each `from` point to its `to` point (least squares, each pair
 * counted `weight` times; at least four pairs, not all on one line).
 */
export function fitHomography(pairs) {
  if (pairs.length < 4) return null;
  const nf = normalizer(pairs.map((p) => p.from));
  const nt = normalizer(pairs.map((p) => p.to));
  const AtA = Array.from({ length: 8 }, () => new Array(8).fill(0));
  const Atb = new Array(8).fill(0);
  for (const { from, to, weight = 1 } of pairs) {
    const [x, y] = applyH(nf.T, from[0], from[1]);
    const [u, v] = applyH(nt.T, to[0], to[1]);
    const rows = [
      [[x, y, 1, 0, 0, 0, -x * u, -y * u], u],
      [[0, 0, 0, x, y, 1, -x * v, -y * v], v],
    ];
    for (const [r, rhs] of rows) {
      for (let i = 0; i < 8; i++) {
        Atb[i] += weight * r[i] * rhs;
        for (let j = 0; j < 8; j++) AtA[i][j] += weight * r[i] * r[j];
      }
    }
  }
  const h = solve(AtA, Atb);
  if (!h) return null;
  const Hn = [...h, 1];
  const H = mul3(nt.Tinv, mul3(Hn, nf.T));
  return H.map((v) => v / H[8]);
}

/** The affine map that best takes each `from` point to its `to` point, as a homography. */
function fitAffine(pairs) {
  const AtA = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  const bu = [0, 0, 0];
  const bv = [0, 0, 0];
  for (const { from, to } of pairs) {
    const r = [from[0], from[1], 1];
    for (let i = 0; i < 3; i++) {
      bu[i] += r[i] * to[0];
      bv[i] += r[i] * to[1];
      for (let j = 0; j < 3; j++) AtA[i][j] += r[i] * r[j];
    }
  }
  const a = solve(AtA, bu);
  const b = solve(AtA, bv);
  return a && b ? [a[0], a[1], a[2], b[0], b[1], b[2], 0, 0, 1] : null;
}

/** Pixels per millimetre around a point of the sheet. */
function localScale(H, x, y) {
  const [px, py] = applyH(H, x, y);
  const [ax, ay] = applyH(H, x + 1, y);
  const [bx, by] = applyH(H, x, y + 1);
  return { sx: Math.hypot(ax - px, ay - py), sy: Math.hypot(bx - px, by - py), area: Math.abs((ax - px) * (by - py) - (ay - py) * (bx - px)) };
}

// ---------------------------------------------------------------------------------------------
// The corner squares.

/** Solid dark blobs of the photo: { x, y (centroid), area, solidity, elongation }. */
function darkBlobs(img, white, minArea, maxArea) {
  const { width, height, data } = img;
  const dark = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      dark[i] = 1 - data[i] / white(x, y) > 0.42 ? 1 : 0;
    }
  }
  const seen = new Uint8Array(width * height);
  const stack = new Int32Array(width * height);
  const blobs = [];
  for (let start = 0; start < dark.length; start++) {
    if (!dark[start] || seen[start]) continue;
    let top = 0;
    stack[top++] = start;
    seen[start] = 1;
    let area = 0;
    let sx = 0;
    let sy = 0;
    let sxx = 0;
    let syy = 0;
    let sxy = 0;
    let edge = false;
    while (top) {
      const i = stack[--top];
      const x = i % width;
      const y = (i - x) / width;
      area++;
      sx += x;
      sy += y;
      sxx += x * x;
      syy += y * y;
      sxy += x * y;
      if (x === 0 || y === 0 || x === width - 1 || y === height - 1) edge = true;
      if (area > maxArea * 1.5) continue; // too big to matter: finish marking it, cheaply
      if (x > 0 && dark[i - 1] && !seen[i - 1]) { seen[i - 1] = 1; stack[top++] = i - 1; }
      if (x < width - 1 && dark[i + 1] && !seen[i + 1]) { seen[i + 1] = 1; stack[top++] = i + 1; }
      if (y > 0 && dark[i - width] && !seen[i - width]) { seen[i - width] = 1; stack[top++] = i - width; }
      if (y < height - 1 && dark[i + width] && !seen[i + width]) { seen[i + width] = 1; stack[top++] = i + width; }
    }
    if (edge || area < minArea || area > maxArea) continue;
    const cx = sx / area;
    const cy = sy / area;
    const mxx = sxx / area - cx * cx;
    const myy = syy / area - cy * cy;
    const mxy = sxy / area - cx * cy;
    const tr = mxx + myy;
    const det = Math.max(mxx * myy - mxy * mxy, 1e-9);
    const disc = Math.sqrt(Math.max(tr * tr / 4 - det, 0));
    const l1 = tr / 2 + disc;
    const l2 = Math.max(tr / 2 - disc, 1e-9);
    // A filled square or disc fills its equivalent ellipse almost exactly; rings, letters and
    // lines fill a small part of theirs.
    const solidity = area / (4 * Math.PI * Math.sqrt(det));
    blobs.push({ x: cx + 0.5, y: cy + 0.5, area, solidity, elongation: Math.sqrt(l1 / l2) });
  }
  return blobs;
}

/** Whether (x, y) lies inside the quadrilateral `q` (four points in order). */
function insideQuad(q, x, y) {
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const [ax, ay] = q[i];
    const [bx, by] = q[(i + 1) % 4];
    const c = (bx - ax) * (y - ay) - (by - ay) * (x - ax);
    if (c === 0) continue;
    if (sign === 0) sign = Math.sign(c);
    else if (Math.sign(c) !== sign) return false;
  }
  return true;
}

const QR_SHEET = [
  [QR_BOX.x, QR_BOX.y],
  [QR_BOX.x + QR_BOX.size, QR_BOX.y],
  [QR_BOX.x + QR_BOX.size, QR_BOX.y + QR_BOX.size],
  [QR_BOX.x, QR_BOX.y + QR_BOX.size],
];
const QR_CENTER = [QR_BOX.x + QR_BOX.size / 2, QR_BOX.y + QR_BOX.size / 2];

/**
 * Where the page lies in the photo: { H, found (corner squares found, of 4), residual (mm) } or
 * { error }. `qrCorners` are the QR code's corners in the photo, in the code's own order: top left,
 * top right, bottom right, bottom left.
 */
export function locatePage(img, qrCorners) {
  // Two first guesses from the QR code's corners. A few pixels off in those corners can throw the
  // perspective far out at the other end of the page, so a plain affine guess, which cannot, is
  // tried as well; the corner squares then settle it.
  const qrPairs = QR_SHEET.map((from, i) => ({ from, to: qrCorners[i] }));
  const guesses = [fitHomography(qrPairs), fitAffine(qrPairs)]
    .filter(Boolean)
    .map((H) => ({ H, inv: invertH(H) }))
    .filter((g) => g.inv);
  if (!guesses.length) return { error: 'qr' };
  const longSide = Math.max(img.width, img.height);
  const white = whiteMap(img, Math.max(10, Math.round(longSide / 70)), 2);

  // How big a corner square can look, from the QR code's size: the page may be tilted, so allow
  // a lot either way.
  const qrSide = (Math.hypot(qrCorners[1][0] - qrCorners[0][0], qrCorners[1][1] - qrCorners[0][1]) +
    Math.hypot(qrCorners[3][0] - qrCorners[0][0], qrCorners[3][1] - qrCorners[0][1])) / 2;
  const expected = (qrSide * FIDUCIAL_SIZE / QR_BOX.size) ** 2;
  const blobs = darkBlobs(img, white, expected * 0.18, expected * 4.5)
    .filter((b) => b.solidity > 0.72 && b.solidity < 1.25 && b.elongation < 2.6 && !insideQuad(qrCorners, b.x, b.y));

  // Candidates for each corner: near where a guess says it should be, of the size a square there
  // should have.
  const roles = FIDUCIALS.map(([fx, fy]) => {
    const reach = 14 + 0.22 * Math.hypot(fx - QR_CENTER[0], fy - QR_CENTER[1]);
    const near = new Map();
    for (const { H, inv } of guesses) {
      for (const b of blobs) {
        const [sx, sy] = applyH(inv, b.x, b.y);
        const dist = Math.hypot(sx - fx, sy - fy);
        const size = Math.abs(Math.log(b.area / (FIDUCIAL_SIZE ** 2 * localScale(H, sx, sy).area)));
        if (!(dist < reach && size < 1.1)) continue;
        const rank = dist / reach + size;
        if (!near.has(b) || rank < near.get(b).rank) near.set(b, { ...b, size, rank });
      }
    }
    return [...near.values()].sort((a, b) => a.rank - b.rank).slice(0, 3);
  });

  // The best set of corners: the one the page's shape fits best, using as many corners as found.
  let best = null;
  const choose = (i, picked) => {
    if (i === 4) {
      const used = picked.filter(Boolean).length;
      if (used < 3) return;
      const pairs = [
        ...QR_SHEET.map((from, k) => ({ from, to: qrCorners[k], weight: 0.5 })),
        ...picked.flatMap((b, k) => (b ? [{ from: FIDUCIALS[k], to: [b.x, b.y], weight: 4 }] : [])),
      ];
      const H = fitHomography(pairs);
      const Hinv = H && invertH(H);
      if (!Hinv) return;
      let worst = 0;
      picked.forEach((b, k) => {
        if (!b) return;
        const [sx, sy] = applyH(Hinv, b.x, b.y);
        worst = Math.max(worst, Math.hypot(sx - FIDUCIALS[k][0], sy - FIDUCIALS[k][1]));
      });
      let qrWorst = 0;
      QR_SHEET.forEach((p, k) => {
        const [sx, sy] = applyH(Hinv, qrCorners[k][0], qrCorners[k][1]);
        qrWorst = Math.max(qrWorst, Math.hypot(sx - p[0], sy - p[1]));
      });
      const score = (4 - used) * 3 + worst + qrWorst * 0.5 + picked.reduce((s, b) => s + (b ? b.size : 0), 0);
      if (!best || score < best.score) best = { score, H, found: used, residual: Math.max(worst, qrWorst), picked: [...picked] };
      return;
    }
    for (const b of roles[i]) {
      picked[i] = b;
      choose(i + 1, picked);
    }
    picked[i] = null;
    choose(i + 1, picked);
  };
  choose(0, [null, null, null, null]);
  if (!best) return { error: 'corners', found: roles.filter((r) => r.length).length };

  // With all four corners, the corners alone decide; the QR code only helped to find them.
  if (best.found === 4) {
    const H = fitHomography(best.picked.map((b, k) => ({ from: FIDUCIALS[k], to: [b.x, b.y] })));
    if (H) best.H = H;
  }
  if (best.residual > 6) return { error: 'shape', found: best.found };
  return { H: best.H, found: best.found, residual: best.residual };
}

// ---------------------------------------------------------------------------------------------
// The flattened page.

/** The page redrawn flat at FLAT_SCALE pixels per millimetre: { width, height, data (grey) }. */
export function flatten(img, H, scale = FLAT_SCALE) {
  const width = Math.round(PAGE.width * scale);
  const height = Math.round(PAGE.height * scale);
  const data = new Uint8ClampedArray(width * height);
  for (let v = 0; v < height; v++) {
    const sy = (v + 0.5) / scale;
    for (let u = 0; u < width; u++) {
      const sx = (u + 0.5) / scale;
      const w = H[6] * sx + H[7] * sy + H[8];
      const x = (H[0] * sx + H[1] * sy + H[2]) / w - 0.5;
      const y = (H[3] * sx + H[4] * sy + H[5]) / w - 0.5;
      data[v * width + u] = sampleGray(img, x, y);
    }
  }
  return { width, height, data };
}

/**
 * How dark each point of the flattened page is: 0 for its paper, 1 for black ink. The paper's
 * brightness is taken within about 7 mm, just more than a bubble: wide enough that a filled bubble
 * still has paper around it, narrow enough that the edge of a shadow only misleads near itself.
 */
function inkMap(flat) {
  const white = whiteMap(flat, Math.max(2, Math.round(1.4 * FLAT_SCALE)), 2);
  const { width, height, data } = flat;
  const ink = new Float32Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      ink[i] = clamp01(1 - data[i] / white(x, y));
    }
  }
  return { width, height, data: ink };
}

function inkAt(ink, xmm, ymm) {
  const x = xmm * FLAT_SCALE - 0.5;
  const y = ymm * FLAT_SCALE - 0.5;
  const { width, height, data } = ink;
  if (x < 0 || y < 0 || x > width - 1 || y > height - 1) return 0;
  const x0 = x | 0;
  const y0 = y | 0;
  const x1 = x0 + 1 < width ? x0 + 1 : x0;
  const y1 = y0 + 1 < height ? y0 + 1 : y0;
  const fx = x - x0;
  const fy = y - y0;
  return (data[y0 * width + x0] * (1 - fx) + data[y0 * width + x1] * fx) * (1 - fy) +
    (data[y1 * width + x0] * (1 - fx) + data[y1 * width + x1] * fx) * fy;
}

const ANGLES = Array.from({ length: 24 }, (_, i) => [Math.cos((i * Math.PI) / 12), Math.sin((i * Math.PI) / 12)]);
const INSIDE = [[0, 0], ...[0.22, 0.42, 0.62].flatMap((f, k) => Array.from({ length: 6 * (k + 1) }, (_, i) => {
  const a = (i * 2 * Math.PI) / (6 * (k + 1)) + k * 0.3;
  return [f * Math.cos(a), f * Math.sin(a)];
}))];

/** How well a printed ring sits at (x, y): ink on the ring, none just outside it. */
function ringScore(ink, x, y, r) {
  let on = 0;
  let off = 0;
  const out = r + 0.7;
  for (const [c, s] of ANGLES) {
    on += inkAt(ink, x + c * (r - 0.22), y + s * (r - 0.22)) + inkAt(ink, x + c * r, y + s * r) + inkAt(ink, x + c * (r + 0.22), y + s * (r + 0.22));
    off += inkAt(ink, x + c * out, y + s * out);
  }
  return on / (3 * ANGLES.length) - off / ANGLES.length;
}

/** Least-squares plane v = a + b·x + c·y through points [x, y, v]. */
function fitPlane(points) {
  let n = 0, sx = 0, sy = 0, sv = 0, sxx = 0, syy = 0, sxy = 0, sxv = 0, syv = 0;
  for (const [x, y, v] of points) {
    n++; sx += x; sy += y; sv += v; sxx += x * x; syy += y * y; sxy += x * y; sxv += x * v; syv += y * v;
  }
  const p = solve([[n, sx, sy], [sx, sxx, sxy], [sy, sxy, syy]], [sv, sxv, syv]);
  return p || [sv / Math.max(n, 1), 0, 0];
}

const AROUND = [0.55, 0.95].flatMap((d) => ANGLES.map(([c, s]) => [c, s, d]));

/**
 * How filled a bubble is, 0 to about 1: the mean ink inside it and how much of it is inked,
 * relative to the black of the corner squares. The paper under the bubble is judged from the paper
 * just around it, as a slope rather than one level, so the edge of a shadow crossing the bubble is
 * not taken for ink; ink spilling around the bubble is left out of that judgement.
 */
function fillOf(flat, ink, x, y, r, black) {
  const grey = (sx, sy) => sampleGray(flat, sx * FLAT_SCALE - 0.5, sy * FLAT_SCALE - 0.5);
  const around = AROUND.map(([c, s, d]) => [c * (r + d), s * (r + d), grey(x + c * (r + d), y + s * (r + d))]);
  const levels = around.map((p) => p[2]).sort((a, b) => a - b);
  let plane = [levels[Math.floor(levels.length * 0.75)], 0, 0];
  for (let pass = 0; pass < 3 && plane; pass++) {
    const paper = around.filter(([px, py, v]) => v >= 0.88 * (plane[0] + plane[1] * px + plane[2] * py));
    plane = paper.length >= 16 ? fitPlane(paper) : null;
  }
  let sum = 0;
  let inked = 0;
  for (const [dx, dy] of INSIDE) {
    const ox = dx * r;
    const oy = dy * r;
    const raw = plane
      ? clamp01(1 - grey(x + ox, y + oy) / Math.max(24, plane[0] + plane[1] * ox + plane[2] * oy))
      : inkAt(ink, x + ox, y + oy); // no paper left around it: the page's own paper level
    const v = Math.min(1.2, raw / black);
    sum += v;
    if (v > 0.5) inked++;
  }
  return 0.5 * (sum / INSIDE.length) + 0.5 * (inked / INSIDE.length);
}

function bestOffset(ink, bubbles, cx, cy, reach, step) {
  let best = { dx: cx, dy: cy, score: -Infinity };
  for (let dy = cy - reach; dy <= cy + reach + 1e-9; dy += step) {
    for (let dx = cx - reach; dx <= cx + reach + 1e-9; dx += step) {
      let s = 0;
      for (const b of bubbles) s += ringScore(ink, b.x + dx, b.y + dy, b.r);
      if (s > best.score) best = { dx, dy, score: s };
    }
  }
  return best;
}

// Thresholds on a bubble's fill (see fillOf): tuned on test photos (scripts in the PR).
export const MARK = { least: 0.16, aboveRest: 0.1, strong: 0.4, clearGap: 0.22, twoStrong: 0.42, faintGap: 0.05 };

/**
 * One set of bubbles: { fills, chosen (index or null), status, candidates }.
 * status 'ok' one bubble clearly filled · 'weak' one bubble filled but faintly, or not far ahead of
 * another · 'multi' more than one filled · 'blank' none filled.
 */
export function judge(fills) {
  const order = fills.map((f, i) => [f, i]).sort((a, b) => b[0] - a[0]);
  const [f1, i1] = order[0] || [0, -1];
  const f2 = order[1]?.[0] ?? 0;
  // What an empty bubble of this set looks like: its emptiest one, unless every one is inked.
  const rest = Math.min(Math.min(...fills), 0.15);
  if (f1 < MARK.least || f1 - rest < MARK.aboveRest) return { chosen: null, status: 'blank', candidates: [] };
  const second = order[1];
  if (second && (f2 >= MARK.twoStrong && f2 >= 0.6 * f1)) {
    return { chosen: null, status: 'multi', candidates: order.filter(([f]) => f >= Math.max(MARK.least, 0.6 * f1)).map(([, i]) => i) };
  }
  if (second && f2 >= MARK.least && f1 - f2 < 0.12) {
    return { chosen: null, status: 'multi', candidates: [i1, second[1]] };
  }
  const clear = f1 >= MARK.strong && f1 - f2 >= MARK.clearGap;
  // A faint mark has to stand out from the bubble next in line: shading across a row is not ink.
  if (!clear && f1 < MARK.strong && f1 - f2 < MARK.faintGap) return { chosen: null, status: 'blank', candidates: [] };
  return { chosen: i1, status: clear ? 'ok' : 'weak', candidates: [i1] };
}

/**
 * Reads the bubbles of one page. `sets` are the layout's sets on this page (src/lib/paper/sheet.js).
 * Returns { sets: [{ id, fills, chosen, status, candidates, bubbles (where they were found, mm) }],
 * black, paper } where `black` is how dark the corner squares came out (0–1).
 */
export function readBubbles(flat, sets) {
  const ink = inkMap(flat);
  // The corner squares are the blackest print on the page: the scale for "filled". Each is
  // measured against the paper just around it (the ink map's paper does not reach its middle).
  const grey = (x, y) => sampleGray(flat, x * FLAT_SCALE - 0.5, y * FLAT_SCALE - 0.5);
  let black = 0;
  for (const [fx, fy] of FIDUCIALS) {
    let inner = 0;
    let k = 0;
    for (let y = fy - 2.2; y <= fy + 2.2; y += 0.55) {
      for (let x = fx - 2.2; x <= fx + 2.2; x += 0.55) {
        inner += grey(x, y);
        k++;
      }
    }
    const around = [];
    for (const [c, s] of ANGLES) {
      for (const d of [6, 7]) around.push(grey(fx + c * d, fy + s * d));
    }
    around.sort((a, b) => a - b);
    const paper = around[Math.floor(around.length * 0.8)] || 255;
    black += clamp01(1 - inner / k / paper) / FIDUCIALS.length;
  }
  black = Math.max(black, 0.25);

  // First the whole page's small shift (printer margins, a corner found a little off), then each
  // set's own, then each bubble's, as a bent page moves them.
  const all = sets.flatMap((s) => s.bubbles);
  const sample = all.filter((_, i) => i % Math.max(1, Math.floor(all.length / 80)) === 0);
  const coarse = sample.length ? bestOffset(ink, sample, 0, 0, 3, 0.5) : { dx: 0, dy: 0 };
  const page = sample.length ? bestOffset(ink, sample, coarse.dx, coarse.dy, 0.5, 0.25) : coarse;

  const out = sets.map((set) => {
    const rough = bestOffset(ink, set.bubbles, page.dx, page.dy, 1.4, 0.35);
    const fine = bestOffset(ink, set.bubbles, rough.dx, rough.dy, 0.35, 0.1);
    const placed = set.bubbles.map((b) => {
      const own = bestOffset(ink, [b], fine.dx, fine.dy, 0.5, 0.25);
      const atSet = ringScore(ink, b.x + fine.dx, b.y + fine.dy, b.r);
      // A bubble only moves on its own when its ring is clearly better found there.
      const move = own.score > atSet + 0.04;
      return { x: b.x + (move ? own.dx : fine.dx), y: b.y + (move ? own.dy : fine.dy), r: b.r };
    });
    const fills = placed.map((p) => fillOf(flat, ink, p.x, p.y, p.r, black));
    return { id: set.id, fills, ...judge(fills), bubbles: placed, ring: fine.score / Math.max(1, set.bubbles.length) };
  });
  return { sets: out, black, shift: [page.dx, page.dy] };
}

/**
 * Reads one page of a sheet from a grey photo, given where its QR code is.
 * Returns { ok: true, flat, sets, found, residual, black } or { ok: false, error }:
 * 'corners' (the corner squares were not found), 'shape' (they do not fit a flat page), 'qr'.
 */
export function readPage(gray, qrCorners, sets) {
  let where = locatePage(gray, qrCorners);
  if (where.error) {
    // A mirrored photo (a front camera may save one so): the decoder still reads the code, but
    // gives its corners as they lie in the picture, two of them swapped.
    const mirrored = locatePage(gray, [qrCorners[0], qrCorners[3], qrCorners[2], qrCorners[1]]);
    if (!mirrored.error) where = mirrored;
  }
  if (where.error) return { ok: false, error: where.error, found: where.found ?? 0 };
  const flat = flatten(gray, where.H);
  const read = readBubbles(flat, sets);
  return { ok: true, flat, H: where.H, found: where.found, residual: where.residual, ...read };
}
