import { formatScore, notches, roundScore, rubricTable } from '@/lib/rubricScoring';

// Phiếu chấm giấy: a scoring form printed on A4, marked by hand by filling bubbles, then read back
// from a photo on the grader's phone (src/lib/paper/reader.js) and saved through the same route as
// scoring on screen.
//
// Everything about a sheet's geometry lives here, in millimetres on the page, and depends only on
// the form, the session's kind and the grain the teacher printed with. The page that prints the
// sheets and the page that reads a photo of one lay it out with this same code, so every bubble is
// looked for exactly where it was printed. The header (topic, group, grader) never moves anything.
//
// Each sheet's QR code says which session, group, form and grader it is for, how fine its bubbles
// are, which page it is, and carries a fingerprint of the layout: a sheet printed before the form
// was changed is refused instead of being read against bubbles that are no longer there.
//
// Change nothing here that moves a bubble without raising LAYOUT_VERSION: sheets already printed
// would be read wrongly.

export const LAYOUT_VERSION = 1;

export const PAGE = { width: 210, height: 297 };

/** The four black squares in the corners, by their centres: top left, top right, bottom left, bottom right. */
export const FIDUCIAL_SIZE = 8;
export const FIDUCIALS = [
  [13, 13],
  [197, 13],
  [13, 284],
  [197, 284],
];

/** The QR code's modules (without its white margin), top right below the corner square. */
export const QR_BOX = { x: 162, y: 20, size: 28 };

/** Where the scored items go, on every page under the same header. */
export const CONTENT = { left: 14, right: 196, top: 58, bottom: 274 };

const BUBBLE = { r: 2.4, pitch: 6.2, gap: 3.4 };
const BUBBLE_SMALL = { r: 2.05, pitch: 5.2, gap: 2.6 };

export const FONT = {
  label: 3.2, // a criterion or question
  labelLine: 4.1,
  level: 2.3, // a level's name above its bubbles
  levelMin: 1.8, // as small as a level's name gets before it is cut
  levelLine: 3.2,
  option: 2.8, // a choice's text beside its bubble
  value: 1.7, // the score printed inside a bubble
  section: 3.5,
  title: 3.3,
};

/** Grains the teacher can print with: how many bubbles a rubric criterion gets. */
export const GRAINS = {
  form: { code: 0, label: 'Theo bảng chấm (mức và điểm lẻ)' },
  levels: { code: 1, label: 'Chỉ các mức' },
  half: { code: 2, label: 'Mức và điểm lẻ, bước 0,5', step: 0.5 },
  one: { code: 3, label: 'Mức và điểm lẻ, bước 1', step: 1 },
};
const GRAIN_BY_CODE = Object.fromEntries(Object.entries(GRAINS).map(([name, g]) => [g.code, name]));

/** Forms a sheet can carry: the main form, the designated evaluators' form, and an old topic's criteria. */
export const FORMS = { survey: 0, special: 1, criteria: 2 };
const FORM_BY_CODE = ['survey', 'special', 'criteria'];

/** Scales with more values than this are filled in digit by digit instead. */
const MAX_ROW_VALUES = 21;

const EPS = 1e-9;
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const mm = (x) => Math.round(x * 100) / 100;

// ---------------------------------------------------------------------------------------------
// Text measured without a browser: the printing page and the reading page must agree on every
// line break, whatever fonts each device has. Widths are estimated per character, on the wide
// side, so a printed line rarely runs longer than the room it was given.

const WIDE = /[MWmw@%ĐÐ]/;
const NARROW = /[iljtfrI.,:;'|!() \-]/;

/** Estimated width in mm of `text` at `size` mm. */
export function textWidth(text, size, bold = false) {
  let em = 0;
  for (const ch of String(text ?? '')) {
    if (WIDE.test(ch)) em += 0.86;
    else if (NARROW.test(ch)) em += 0.32;
    else if (ch >= 'A' && ch <= 'Z') em += 0.68;
    else if (ch >= '0' && ch <= '9') em += 0.56;
    else em += 0.56;
  }
  return em * size * (bold ? 1.07 : 1);
}

/** `text` cut to fit `width`, with an ellipsis when cut. */
export function fitText(text, size, width, bold = false) {
  const s = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (textWidth(s, size, bold) <= width) return s;
  const chars = [...s];
  let lo = 0;
  let hi = chars.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (textWidth(chars.slice(0, mid).join('') + '…', size, bold) <= width) lo = mid;
    else hi = mid - 1;
  }
  return chars.slice(0, lo).join('').trimEnd() + '…';
}

/** `text` broken into at most `maxLines` lines of `width` mm; the last one cut with an ellipsis if needed. */
export function wrapText(text, size, width, { bold = false, maxLines = 2 } = {}) {
  const words = String(text ?? '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  if (!words.length) return [''];
  const lines = [];
  let line = '';
  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    const next = line ? `${line} ${word}` : word;
    if (textWidth(next, size, bold) <= width) {
      line = next;
      continue;
    }
    if (line) lines.push(line);
    line = word;
    if (lines.length === maxLines) break;
  }
  if (lines.length < maxLines && line) lines.push(line);
  // What did not fit goes on the last line, cut short.
  const used = lines.join(' ').split(' ').filter(Boolean).length;
  if (used < words.length) {
    lines[maxLines - 1] = fitText(`${lines[maxLines - 1] ?? ''} ${words.slice(used).join(' ')}`, size, width, bold);
  }
  return lines.map((l) => (textWidth(l, size, bold) <= width ? l : fitText(l, size, width, bold)));
}

/**
 * A level's name in `room` mm: in smaller type before it is cut, so a level with a single bubble
 * still reads "Chưa đạt" rather than "Chưa…". Returns { text, size? }, size only when smaller.
 */
function levelName(label, room) {
  const s = String(label ?? '').replace(/\s+/g, ' ').trim();
  const natural = textWidth(s, FONT.level);
  if (natural <= room) return { text: s };
  // Rounded down, so the smaller name fits the room it was sized for.
  const size = Math.max(FONT.levelMin, Math.floor((FONT.level * room * 100) / natural) / 100);
  return { text: fitText(s, size, room), size };
}

// ---------------------------------------------------------------------------------------------
// Numbering. The sheet numbers what is to be answered, 1, 2, 3…, by its place on the form, but a
// label the teacher already numbered is printed as written: "1. Giới thiệu" stays "1. Giới thiệu",
// not "1. 1. Giới thiệu".

const OWN_NUMBER = [
  /^\(\s*(?:\d+|[a-zđ]|[ivx]+)\s*\)/iu, // (1)  (a)  (iv)
  /^\d+(?:\.\d+)+\.?(?=[\s).:\-–—]|$)/u, // 1.2  1.2.3.
  /^\d+[a-zđ]?\s*(?:[.)]|[:\-–—](?=\s))/iu, // 1.  2)  3 -  4:  2a.
  /^\d{1,3}\s+(?=\p{Lu})/u, // "1 Giới thiệu", as pasted from a table's number column
  /^(?:[a-zđ]|[ivx]+)[.)](?=\s)/iu, // a)  b.  IV.
  /^(?:câu(?: hỏi)?|tiêu chí|tiêu chuẩn|mục|phần|tc|q)\s*\d+/iu, // Câu 6  Tiêu chí 7  TC8
];

/** Whether a label already starts with its own number. */
export function hasOwnNumber(label) {
  const s = String(label ?? '').normalize('NFC').trim();
  return OWN_NUMBER.some((re) => re.test(s));
}

/** An item's label as the sheet and the phone show it, `no` being its place among the items to answer. */
export function itemLabel(label, no) {
  const text = label || '(chưa đặt tên)';
  return hasOwnNumber(text) ? text : `${no}. ${text}`;
}

// ---------------------------------------------------------------------------------------------
// What a form asks, as items on paper.

/** Runs of old-style rubric questions are one rubric, as on the live page and the gallery. */
function groupQuestions(questions) {
  const out = [];
  let run = null;
  for (const q of questions || []) {
    if (!q) continue;
    if (q.type === 'rubric') {
      if (!run) {
        run = { type: 'rubric-group', questions: [] };
        out.push(run);
      }
      run.questions.push(q);
    } else {
      run = null;
      out.push(q);
    }
  }
  return out;
}

/** The values a rubric level offers on paper, lowest first. */
function levelValues(band, step, grain) {
  if (!band) return [];
  if (grain === 'levels') return [band.hi];
  if (grain === 'form') return notches(band, step);
  const s = step > 0 ? Math.max(step, GRAINS[grain].step) : 0;
  if (!(s > 0)) return [band.hi];
  // From the level's own score down, so the level's score is always there.
  const out = [];
  for (let k = 0; k < 200; k++) {
    const v = roundScore(band.hi - k * s);
    if (v < band.lo - EPS) break;
    out.push(v);
  }
  return out.reverse();
}

/** The values of a scale question, as the page that scores it on screen offers them. */
function scaleValues(q, flavor) {
  const c = q.scaleConfig || {};
  // The live page reads an unset or zero bound as the default; the gallery keeps a zero.
  const min = flavor === 'live' ? (c.min || 1) : num(c.min) ?? 1;
  const max = flavor === 'live' ? (c.max || 5) : num(c.max) ?? 5;
  if (!(max >= min)) return { min, max, values: [] };
  const count = Math.floor(max - min + EPS) + 1;
  return { min, max, values: Array.from({ length: Math.min(count, 1001) }, (_, i) => roundScore(min + i)) };
}

const optionValue = (o) => num(o?.score) ?? num(o?.baseScore) ?? 0;

/**
 * The items of a form on paper, in order:
 * - { kind: 'section' | 'title', title }
 * - { kind: 'pick', key, label, note, style: 'scale' | 'choices', groups: [{ label, options: [{ value, stored, text }] }] }:
 *   one answer, by filling one bubble. `stored` is what the answer stores, as on screen.
 * - { kind: 'number', key, label, note, min, max, places }: a big scale, filled in digit by digit.
 * - { kind: 'text', key, label }: written by hand, not read; typed in on the phone if wanted.
 *
 * `form`: { questions } for a survey-kind form, or { criteria } for an old topic's criteria form.
 * `flavor`: 'live' or 'exhibition', the page whose rules the answers follow.
 */
export function sheetItems(form, { grain = 'form', flavor = 'live' } = {}) {
  if (!GRAINS[grain]) throw new Error(`Unknown grain ${grain}`);
  const items = [];

  if (Array.isArray(form?.criteria)) {
    // An old topic's criteria: a slider from 0 to the criterion's best score, in whole points.
    for (const c of form.criteria) {
      const max = num(c?.maxScore) ?? 10;
      const values = Array.from({ length: Math.max(0, Math.floor(max + EPS)) + 1 }, (_, i) => i);
      items.push(values.length > MAX_ROW_VALUES
        ? numberItem(c?.label ?? '', c?.label || '', '', 0, max)
        : { kind: 'pick', key: c?.label ?? '', label: c?.label || '', note: `0–${formatScore(max)} điểm`, style: 'scale', groups: [{ label: '', options: values.map((v) => ({ value: v, stored: v, text: formatScore(v) })) }] });
    }
    return items;
  }

  for (const item of groupQuestions(form?.questions)) {
    if (item.type === 'section') {
      items.push({ kind: 'section', title: item.title || item.question || '' });
      continue;
    }
    if (item.type === 'matrix' || item.type === 'rubric-group') {
      const table = rubricTable(item);
      if (!table.rows.length) continue;
      if (table.title) items.push({ kind: 'title', title: table.title });
      // Levels listed best first keep their notches best first too, so a row reads one way.
      const tops = table.rows[0]?.cells.map((c) => c.top) || [];
      const descending = tops.length > 1 && tops[0] > tops[tops.length - 1];
      for (const row of table.rows) {
        const groups = row.cells.map((cell, level) => {
          let values = levelValues(row.bands[level], table.step, grain);
          if (descending) values = [...values].reverse();
          return {
            label: table.levels[level]?.label || `Mức ${level + 1}`,
            options: values.map((value) => ({ value, stored: storedValue(row, level, value), text: formatScore(value), level })),
          };
        });
        const note = row.weight === 1 ? '' : row.weight ? `hệ số ×${formatScore(row.weight)}` : 'không tính điểm';
        items.push({ kind: 'pick', key: row.key ?? '', label: row.text, note, style: 'levels', groups });
      }
      continue;
    }
    const type = item.type || 'choice';
    const key = item.question ?? '';
    if (type === 'text') {
      items.push({ kind: 'text', key, label: item.question || '' });
    } else if (type === 'rating') {
      items.push({ kind: 'pick', key, label: item.question || '', note: '1–5 sao', style: 'scale', groups: [{ label: '', options: [1, 2, 3, 4, 5].map((v) => ({ value: v, stored: v, text: String(v) })) }] });
    } else if (type === 'scale') {
      const { min, max, values } = scaleValues(item, flavor);
      const ends = [item.scaleConfig?.minLabel && `${formatScore(min)} = ${item.scaleConfig.minLabel}`, item.scaleConfig?.maxLabel && `${formatScore(max)} = ${item.scaleConfig.maxLabel}`].filter(Boolean).join(', ');
      if (values.length > MAX_ROW_VALUES) items.push(numberItem(key, item.question || '', ends, min, max));
      else items.push({ kind: 'pick', key, label: item.question || '', note: ends, style: 'scale', groups: [{ label: '', options: values.map((v) => ({ value: v, stored: v, text: formatScore(v) })) }] });
    } else {
      // A choice: each option by its own text, as on screen.
      const options = (item.options || []).map((o, i) => ({ value: optionValue(o), stored: optionValue(o), text: o?.label || o?.columnLabel || `Lựa chọn ${i + 1}` }));
      if (options.length) items.push({ kind: 'pick', key, label: item.question || '', note: '', style: 'choices', groups: [{ label: '', options }] });
    }
  }
  return items;
}

/** What picking `value` in `level` stores: the level's own score at its top, else value × weight. */
function storedValue(row, level, value) {
  const cell = row.cells[level];
  return Math.abs(value - cell.top) < EPS ? cell.stored : roundScore(value * row.weight);
}

function numberItem(key, label, note, min, max) {
  const top = Math.max(Math.abs(Math.floor(min)), Math.abs(Math.floor(max)));
  const places = top >= 100 ? [100, 10, 1] : top >= 10 ? [10, 1] : [1];
  return { kind: 'number', key, label, note: [note, `ghi số từ ${formatScore(min)} đến ${formatScore(max)}`].filter(Boolean).join(', '), min, max, places };
}

/** Names of the digit rows of a 'number' item. */
export const PLACE_NAMES = { 100: 'Trăm', 10: 'Chục', 1: 'Đơn vị' };

// ---------------------------------------------------------------------------------------------
// Layout.

/**
 * Lays the items out on as many pages as they need. Returns
 * { pages: [{ blocks }], sets, fingerprint }: `blocks` are what each page draws; `sets` are the
 * groups of bubbles of which one is filled, each { id, page, item, key, place?, bubbles: [{ x, y, r,
 * value, stored, text, level? }] }, which the reader looks at.
 */
export function layoutSheet(items) {
  const pages = [{ blocks: [] }];
  const sets = [];
  let y = CONTENT.top;
  let scoredNo = 0;
  const width = CONTENT.right - CONTENT.left;

  const room = () => CONTENT.bottom - y;
  const newPage = () => {
    pages.push({ blocks: [] });
    y = CONTENT.top;
  };

  // Each item's blocks are built at y = 0 and moved where they land.
  const built = items.map((item, index) => {
    if (item.kind === 'section') {
      const lines = wrapText(item.title, FONT.section, width, { bold: true, maxLines: 2 });
      return { item, index, height: 3 + lines.length * 4.6 + 2.2, blocks: [{ type: 'section', y: 0, lines }], sets: [] };
    }
    if (item.kind === 'title') {
      const lines = wrapText(item.title, FONT.title, width, { bold: true, maxLines: 2 });
      return { item, index, height: 1.5 + lines.length * 4.3 + 1.2, blocks: [{ type: 'title', y: 0, lines }], sets: [] };
    }
    scoredNo += 1;
    const label = itemLabel(item.label, scoredNo);
    const labelLines = wrapText(item.note ? `${label} (${item.note})` : label, FONT.label, width, { bold: true, maxLines: 2 });
    const labelH = labelLines.length * FONT.labelLine + 0.8;
    if (item.kind === 'text') {
      const boxH = 15;
      return { item, index, height: labelH + boxH + 3, blocks: [{ type: 'text', y: 0, labelLines, boxY: labelH + 0.6, boxH }], sets: [] };
    }
    if (item.kind === 'number') {
      const rows = item.places.map((place, i) => {
        const cy = labelH + 0.6 + BUBBLE.r + i * (2 * BUBBLE.r + 2.2);
        const x0 = CONTENT.left + 16;
        const bubbles = Array.from({ length: place === 100 ? Math.min(10, Math.floor(Math.max(Math.abs(item.min), Math.abs(item.max)) / 100) + 1) : 10 }, (_, d) => ({
          x: mm(x0 + BUBBLE.r + d * BUBBLE.pitch), y: mm(cy), r: BUBBLE.r, value: d, stored: d, text: String(d),
        }));
        return { place, cy, bubbles };
      });
      const height = labelH + 0.6 + rows.length * (2 * BUBBLE.r + 2.2) + 2.2;
      return {
        item, index, height,
        blocks: [{ type: 'number', y: 0, labelLines, rows: rows.map((r) => ({ place: r.place, name: PLACE_NAMES[r.place], cy: r.cy, bubbles: r.bubbles })) }],
        sets: rows.map((r) => ({ key: item.key, place: r.place, bubbles: r.bubbles })),
      };
    }
    // A pick: bubbles in level groups (one line, smaller, or several lines), or choices with their text.
    if (item.style === 'choices') {
      const b = BUBBLE;
      const lines = [];
      let line = [];
      let x = CONTENT.left + 2;
      for (const opt of item.groups[0].options) {
        const text = fitText(opt.text, FONT.option, 70);
        const w = 2 * b.r + 1.3 + textWidth(text, FONT.option) + 4.5;
        if (line.length && x + w > CONTENT.right) {
          lines.push(line);
          line = [];
          x = CONTENT.left + 2;
        }
        line.push({ ...opt, x: x + b.r, label: text });
        x += w;
      }
      if (line.length) lines.push(line);
      const lineH = 2 * b.r + 2;
      const bubbles = [];
      lines.forEach((l, i) => l.forEach((o) => bubbles.push({ x: mm(o.x), y: mm(labelH + 0.6 + b.r + i * lineH), r: b.r, value: o.value, stored: o.stored, text: o.label })));
      return {
        item, index, height: labelH + 0.6 + lines.length * lineH + 2,
        blocks: [{ type: 'choices', y: 0, labelLines, bubbles }],
        sets: [{ key: item.key, bubbles }],
      };
    }
    const groups = item.groups.filter((g) => g.options.length);
    const named = groups.some((g) => g.label);
    const fits = (b) => groups.reduce((w, g) => w + g.options.length * b.pitch, 0) + (groups.length - 1) * b.gap <= width - 2;
    const b = fits(BUBBLE) ? BUBBLE : BUBBLE_SMALL;
    // Groups go on lines of their own when even small bubbles do not fit on one.
    const lines = [];
    let line = [];
    let w = 0;
    for (const g of groups) {
      const gw = g.options.length * b.pitch;
      if (line.length && w + b.gap + gw > width - 2) {
        lines.push(line);
        line = [];
        w = 0;
      }
      w += (line.length ? b.gap : 0) + gw;
      line.push(g);
    }
    if (line.length) lines.push(line);
    const lineH = (named ? FONT.levelLine : 0) + 2 * b.r + 2.2;
    const bubbles = [];
    const levelLabels = [];
    lines.forEach((l, i) => {
      const top = labelH + i * lineH;
      const cy = top + (named ? FONT.levelLine : 0) + b.r + 0.5;
      let x = CONTENT.left + 2;
      for (const g of l) {
        const first = x + b.r;
        for (const opt of g.options) {
          bubbles.push({ x: mm(x + b.r), y: mm(cy), r: b.r, value: opt.value, stored: opt.stored, text: opt.text, level: opt.level });
          x += b.pitch;
        }
        const last = x - b.pitch + b.r;
        if (g.label) levelLabels.push({ x: mm((first + last) / 2), y: mm(top + FONT.levelLine - 0.9), ...levelName(g.label, Math.max(g.options.length * b.pitch + b.gap - 1, 8)) });
        x += b.gap;
      }
    });
    return {
      item, index, height: labelH + lines.length * lineH + 1.6,
      blocks: [{ type: 'pick', y: 0, labelLines, bubbles, levelLabels, small: b === BUBBLE_SMALL }],
      sets: [{ key: item.key, bubbles }],
    };
  });

  for (let i = 0; i < built.length; i++) {
    const part = built[i];
    // A heading stays with what follows it.
    let need = part.height;
    if ((part.item.kind === 'section' || part.item.kind === 'title') && built[i + 1]) {
      need += built[i + 1].height;
      if (built[i + 1].item.kind === 'title' && built[i + 2]) need += built[i + 2].height;
    }
    if (need > room() && y > CONTENT.top) newPage();
    const page = pages.length - 1;
    const shift = (v) => mm(v + y);
    for (const block of part.blocks) {
      const placed = { ...block, y: shift(block.y), item: part.index };
      if (block.bubbles) placed.bubbles = block.bubbles.map((bb) => ({ ...bb, y: shift(bb.y) }));
      if (block.levelLabels) placed.levelLabels = block.levelLabels.map((l) => ({ ...l, y: shift(l.y) }));
      if (block.rows) placed.rows = block.rows.map((r) => ({ ...r, cy: shift(r.cy), bubbles: r.bubbles.map((bb) => ({ ...bb, y: shift(bb.y) })) }));
      if (block.boxY !== undefined) placed.boxY = shift(block.boxY);
      pages[page].blocks.push(placed);
    }
    for (const set of part.sets) {
      sets.push({ id: sets.length, page, item: part.index, key: set.key, ...(set.place ? { place: set.place } : {}), bubbles: set.bubbles.map((bb) => ({ ...bb, y: shift(bb.y) })) });
    }
    y += part.height;
  }

  return { pages, sets, fingerprint: fingerprintOf(items, sets) };
}

// ---------------------------------------------------------------------------------------------
// Fingerprint and QR payload.

/** FNV-1a, 32 bits, of a string's UTF-16 code units. */
export function fnv1a(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/** 24 bits that change whenever a bubble moves, a value changes, or an answer's name changes. */
function fingerprintOf(items, sets) {
  const parts = [`v${LAYOUT_VERSION}`];
  for (const item of items) if (item.kind === 'text') parts.push(`t:${item.key}`);
  for (const set of sets) {
    parts.push(`${set.page}:${set.key}:${set.place ?? ''}:${set.bubbles.map((b) => `${b.stored}@${b.x.toFixed(2)},${b.y.toFixed(2)},${b.r}`).join(',')}`);
  }
  return fnv1a(parts.join('|')) & 0xffffff;
}

/** 24 bits standing for a grader's email; 0 stands for a sheet with no grader printed on it. */
export function graderHash(email) {
  const e = typeof email === 'string' ? email.trim().toLowerCase() : '';
  if (!e) return 0;
  return (fnv1a(e) & 0xffffff) || 1;
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

function toBase64Url(bytes) {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63];
    if (i + 1 < bytes.length) out += B64[(n >> 6) & 63];
    if (i + 2 < bytes.length) out += B64[n & 63];
  }
  return out;
}

function fromBase64Url(text) {
  if (typeof text !== 'string' || !/^[A-Za-z0-9_-]*$/.test(text) || text.length % 4 === 1) return null;
  const bytes = [];
  for (let i = 0; i < text.length; i += 4) {
    const chunk = text.slice(i, i + 4);
    let n = 0;
    for (let k = 0; k < 4; k++) n = (n << 6) | (k < chunk.length ? B64.indexOf(chunk[k]) : 0);
    bytes.push((n >> 16) & 255);
    if (chunk.length > 2) bytes.push((n >> 8) & 255);
    if (chunk.length > 3) bytes.push(n & 255);
  }
  return Uint8Array.from(bytes);
}

const hexToBytes = (hex) => (typeof hex === 'string' && /^[0-9a-f]{24}$/i.test(hex) ? Array.from({ length: 12 }, (_, i) => parseInt(hex.slice(i * 2, i * 2 + 2), 16)) : null);
const bytesToHex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
const u24 = (v) => [(v >> 16) & 255, (v >> 8) & 255, v & 255];

const FORMAT = 1;

/**
 * The QR code's content, as bytes: which session (a live topic by its id, an exhibition by its
 * link's token), group, form, grain, page, layout fingerprint and grader, and a check byte. Raw
 * bytes keep the code small (29 × 29 modules for most sheets), so each module is about a
 * millimetre and still reads in a dim or slightly blurred photo. It is not a link: the sheet says
 * where to photograph it.
 */
export function encodePayload({ kind, topicId, token, projectId, form, grain, page, pages, fingerprint, grader }) {
  const project = hexToBytes(projectId);
  if (!project) throw new Error('Bad project id');
  if (!(page >= 1 && page <= 16 && pages >= page && pages <= 16)) throw new Error('Bad page');
  if (!(form in FORMS) || !GRAINS[grain]) throw new Error('Bad form or grain');
  let session;
  let rawToken = 0;
  if (kind === 'live') {
    session = hexToBytes(topicId);
    if (!session) throw new Error('Bad topic id');
  } else if (kind === 'exhibition') {
    if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(token)) throw new Error('Bad token');
    const raw = token.length === 22 ? fromBase64Url(token) : null;
    if (raw && raw.length === 16 && toBase64Url(raw) === token) {
      session = Array.from(raw);
      rawToken = 1;
    } else {
      session = [token.length, ...Array.from(token, (c) => c.charCodeAt(0))];
    }
  } else {
    throw new Error('Bad kind');
  }
  const bytes = [
    (FORMAT << 4) | ((kind === 'exhibition' ? 1 : 0) << 3) | (rawToken << 2) | FORMS[form],
    GRAINS[grain].code,
    ((page - 1) << 4) | (pages - 1),
    ...session,
    ...project,
    ...u24(fingerprint & 0xffffff),
    ...u24(grader & 0xffffff),
  ];
  bytes.push(fnv1a(String.fromCharCode(...bytes)) & 255);
  return Uint8Array.from(bytes);
}

/** A payload's bytes as text (base64url), for keys and messages. */
export const payloadText = (bytes) => toBase64Url(bytes);

/**
 * The payload in a QR code (its bytes, or the same as base64url text), or null when the code is
 * not one of these sheets' or does not check out.
 */
export function decodePayload(input) {
  let bytes = null;
  if (typeof input === 'string') {
    const hash = input.lastIndexOf('#');
    bytes = fromBase64Url((hash >= 0 ? input.slice(hash + 1) : input).trim());
  } else if (input && typeof input.length === 'number') {
    bytes = Uint8Array.from(input);
  }
  if (!bytes || bytes.length < 3 + 12 + 12 + 6 + 1) return null;
  const body = bytes.slice(0, -1);
  if ((fnv1a(String.fromCharCode(...body)) & 255) !== bytes[bytes.length - 1]) return null;
  const head = body[0];
  if (head >> 4 !== FORMAT) return null;
  const kind = (head >> 3) & 1 ? 'exhibition' : 'live';
  const form = FORM_BY_CODE[head & 3];
  const grain = GRAIN_BY_CODE[body[1]];
  if (!form || !grain) return null;
  const page = (body[2] >> 4) + 1;
  const pages = (body[2] & 15) + 1;
  if (page > pages) return null;
  let at = 3;
  const out = { kind, form, grain, page, pages };
  if (kind === 'live') {
    out.topicId = bytesToHex(body.slice(at, at + 12));
    at += 12;
  } else if ((head >> 2) & 1) {
    out.token = toBase64Url(body.slice(at, at + 16));
    at += 16;
  } else {
    const n = body[at];
    out.token = String.fromCharCode(...body.slice(at + 1, at + 1 + n));
    at += 1 + n;
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(out.token)) return null;
  }
  if (body.length !== at + 12 + 6) return null;
  out.projectId = bytesToHex(body.slice(at, at + 12));
  at += 12;
  out.fingerprint = (body[at] << 16) | (body[at + 1] << 8) | body[at + 2];
  out.grader = (body[at + 3] << 16) | (body[at + 4] << 8) | body[at + 5];
  return out;
}

/** Where graders photograph their sheets. */
export const scanPath = '/paper';

/** One sheet (all its pages) of a payload: the same group, form, grader and print. */
export const sheetKey = (p) => [p.kind, p.topicId || p.token, p.projectId, p.form, p.grain, p.fingerprint, p.grader, p.pages].join('|');
