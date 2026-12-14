import QRCode from 'qrcode';

/**
 * The QR code of a web address as one SVG path: each run of dark modules in a row is one rectangle,
 * inside a quiet zone of `quiet` modules. `size` is the side of the whole code, in modules.
 * (A sheet's own code, which holds the sheet's data and not a link, is drawn by render.js.)
 */
export function linkQr(text, quiet = 4) {
  const { modules } = QRCode.create(text, { errorCorrectionLevel: 'M' });
  const n = modules.size;
  let path = '';
  for (let y = 0; y < n; y++) {
    let x = 0;
    while (x < n) {
      if (!modules.data[y * n + x]) {
        x++;
        continue;
      }
      let run = 1;
      while (x + run < n && modules.data[y * n + x + run]) run++;
      path += `M${x + quiet} ${y + quiet}h${run}v1h-${run}z`;
      x += run;
    }
  }
  return { size: n + 2 * quiet, path };
}
