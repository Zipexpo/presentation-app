import { CONTENT, FIDUCIALS, FIDUCIAL_SIZE, FONT, PAGE, QR_BOX, fitText, textWidth } from '@/lib/paper/sheet';

// Draws one page of a paper scoring sheet (src/lib/paper/sheet.js) as an SVG document in
// millimetres, for printing on A4. Only plain strings come out, so the same drawing serves the
// teacher's print page and the tests that read photos of it.

const FONTS = 'Arial, Helvetica, sans-serif';
const INK = '#111';
const GREY = '#555';
const LIGHT = '#9a9a9a';
const RING = '#4a4a4a';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const n = (x) => (Math.round(x * 100) / 100).toString();

function text(x, y, value, { size, bold = false, fill = INK, anchor = 'start' } = {}) {
  return `<text x="${n(x)}" y="${n(y)}" font-size="${n(size)}"${bold ? ' font-weight="700"' : ''} fill="${fill}"${anchor !== 'start' ? ` text-anchor="${anchor}"` : ''}>${esc(value)}</text>`;
}

/** The QR code's dark modules as one path, row by row, runs merged. */
function qrPath(qr) {
  const size = qr.size;
  const m = QR_BOX.size / size;
  let d = '';
  for (let r = 0; r < size; r++) {
    let c = 0;
    while (c < size) {
      if (!qr.data[r * size + c]) {
        c++;
        continue;
      }
      const start = c;
      while (c < size && qr.data[r * size + c]) c++;
      d += `M${n(QR_BOX.x + start * m)} ${n(QR_BOX.y + r * m)}h${n((c - start) * m)}v${n(m)}h${n(-(c - start) * m)}z`;
    }
  }
  return `<path d="${d}" fill="#000" shape-rendering="crispEdges"/>`;
}

function bubble(b, { label = true } = {}) {
  const parts = [`<circle cx="${n(b.x)}" cy="${n(b.y)}" r="${n(b.r)}" fill="#fff" stroke="${RING}" stroke-width="0.4"/>`];
  if (label && b.text !== undefined) {
    const size = b.text.length > 3 ? FONT.value * 0.88 : FONT.value;
    parts.push(text(b.x, b.y + size * 0.36, b.text, { size, fill: LIGHT, anchor: 'middle' }));
  }
  return parts.join('');
}

function labelLines(lines, y) {
  return lines.map((line, i) => text(CONTENT.left, y + FONT.label + i * FONT.labelLine - 0.4, line, { size: FONT.label, bold: true })).join('');
}

function blockSvg(block) {
  switch (block.type) {
    case 'section':
      return [
        `<line x1="${CONTENT.left}" y1="${n(block.y + 1.2)}" x2="${CONTENT.right}" y2="${n(block.y + 1.2)}" stroke="${INK}" stroke-width="0.35"/>`,
        ...block.lines.map((line, i) => text(CONTENT.left, block.y + 5.4 + i * 4.6, line.toUpperCase(), { size: FONT.section, bold: true })),
      ].join('');
    case 'title':
      return block.lines.map((line, i) => text(CONTENT.left, block.y + 4.8 + i * 4.3, line, { size: FONT.title, bold: true, fill: '#1e3a8a' })).join('');
    case 'text':
      return [
        labelLines(block.labelLines, block.y),
        `<rect x="${CONTENT.left}" y="${n(block.boxY)}" width="${CONTENT.right - CONTENT.left}" height="${block.boxH}" rx="1.2" fill="none" stroke="#bbb" stroke-width="0.3"/>`,
        text(CONTENT.right - 1.5, block.boxY + 3.2, 'Viết tay (không đọc tự động, gõ lại trên điện thoại nếu cần)', { size: 2.2, fill: LIGHT, anchor: 'end' }),
      ].join('');
    case 'number':
      return [
        labelLines(block.labelLines, block.y),
        ...block.rows.map((row) => [
          text(CONTENT.left + 1, row.cy + 0.9, row.name, { size: 2.5, fill: GREY }),
          ...row.bubbles.map((b) => bubble(b)),
        ].join('')),
      ].join('');
    case 'choices':
      return [
        labelLines(block.labelLines, block.y),
        ...block.bubbles.map((b) => bubble(b, { label: false }) + text(b.x + b.r + 1.3, b.y + FONT.option * 0.36, b.text, { size: FONT.option })),
      ].join('');
    case 'pick':
      return [
        labelLines(block.labelLines, block.y),
        ...(block.levelLabels || []).map((l) => text(l.x, l.y, l.text, { size: l.size || FONT.level, fill: GREY, anchor: 'middle' })),
        ...block.bubbles.map((b) => bubble(b)),
      ].join('');
    default:
      return '';
  }
}

const GRADER_SIZE = 3.3;

/**
 * The "Người chấm" line of a named sheet: the account's name, and its faculty when that fits, before
 * the email. The email always stays whole, since only that account may save the sheet; a long name
 * is cut instead.
 */
function graderLine(header, width) {
  const email = String(header.grader).trim();
  const name = String(header.graderName ?? '').replace(/\s+/g, ' ').trim();
  if (!name) return fitText(`Người chấm: ${email}`, GRADER_SIZE, width);
  const faculty = String(header.graderFaculty ?? '').replace(/\s+/g, ' ').trim();
  const tail = ` · ${email}`;
  const room = width - textWidth(tail, GRADER_SIZE);
  const withFaculty = faculty ? `Người chấm: ${name} (${faculty})` : '';
  const lead = withFaculty && textWidth(withFaculty, GRADER_SIZE) <= room ? withFaculty : fitText(`Người chấm: ${name}`, GRADER_SIZE, room);
  return lead + tail;
}

/**
 * One page as an SVG document, 210 × 297 mm.
 * `header`: { title, topic, session, group, grader (an email, or empty for a line to write on),
 * graderName and graderFaculty (from the grader's account, optional), footer }.
 * `qr`: the QR code's modules, { size, data } with data[row * size + col] truthy for a dark module.
 */
export function renderPageSvg(layout, pageIndex, header, qr) {
  const page = layout.pages[pageIndex];
  const pages = layout.pages.length;
  const half = FIDUCIAL_SIZE / 2;
  const headWidth = QR_BOX.x - 4 - 21;
  const out = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${PAGE.width} ${PAGE.height}" width="${PAGE.width}mm" height="${PAGE.height}mm" font-family="${FONTS}">`,
    `<rect width="${PAGE.width}" height="${PAGE.height}" fill="#fff"/>`,
    ...FIDUCIALS.map(([x, y]) => `<rect x="${x - half}" y="${y - half}" width="${FIDUCIAL_SIZE}" height="${FIDUCIAL_SIZE}" fill="#000"/>`),
    qrPath(qr),
    text(21, 14.6, fitText(header.title || 'PHIẾU CHẤM ĐIỂM', 4.2, headWidth, true), { size: 4.2, bold: true }),
    text(21, 21, fitText(header.topic || '', 3.5, headWidth, true), { size: 3.5, bold: true, fill: '#1e3a8a' }),
    text(21, 26.4, fitText(header.session || '', 3, headWidth), { size: 3, fill: GREY }),
    text(21, 34, fitText(header.group || '', 4.2, headWidth, true), { size: 4.2, bold: true }),
    header.grader
      ? text(21, 40.8, graderLine(header, headWidth), { size: GRADER_SIZE })
      : `${text(21, 40.8, 'Người chấm:', { size: GRADER_SIZE })}<line x1="42" y1="41.4" x2="${QR_BOX.x - 6}" y2="41.4" stroke="#999" stroke-width="0.25" stroke-dasharray="0.6 0.9"/>`,
    text(21, 46.8, 'Tô kín một ô cho mỗi mục. Khi chụp, để thấy cả trang và đủ 4 ô vuông đen ở góc.', { size: 2.55, fill: GREY }),
    text(QR_BOX.x + QR_BOX.size / 2, QR_BOX.y + QR_BOX.size + 3.4, `Trang ${pageIndex + 1}/${pages}`, { size: 2.6, bold: true, fill: GREY, anchor: 'middle' }),
    `<line x1="${CONTENT.left}" y1="53.6" x2="${CONTENT.right}" y2="53.6" stroke="#222" stroke-width="0.3"/>`,
    ...page.blocks.map(blockSvg),
    text(PAGE.width / 2, 285.2, fitText(header.footer || '', 2.4, 160), { size: 2.4, fill: LIGHT, anchor: 'middle' }),
    '</svg>',
  ];
  return out.join('');
}

