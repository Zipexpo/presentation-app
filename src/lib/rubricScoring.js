// Rubric scoring with notches inside a level.
//
// A rubric (a 'matrix' question, or a run of old-style 'rubric' questions) gives each level one
// score: its top. Picking a level scores that top, exactly as before. The grader may then pick a
// lower notch inside the level, down to just above the next lower level's top, so a piece of work
// "between Good and Effective" no longer has to be rounded to one of them. The lowest level keeps
// its own score only: the teacher's floor holds.
//
// Scores stay in the review as before: under the criterion's text, already multiplied by the
// criterion's weight. The highest possible score does not change, so the score export and the
// presenter's view read new reviews exactly like old ones.

const EPS = 1e-9;

/** Storage precision: notches like 3.25 × 1.5 must not leak float noise into the database. */
export const roundScore = (x) => Math.round(x * 10000) / 10000;

/** Display precision. Halves round up as in Excel, despite float noise (101.5 / 200 * 10 is 5.074999…). */
export const formatScore = (x) => String(Math.round(x * 100 + 1e-7) / 100);

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/**
 * Notch size, in the level scores' own unit. A question can set `scoreStep` (0 turns notches
 * off); otherwise quarter points on a scale up to 5 and half points above.
 */
export function stepFor(item, tops) {
  const set = num(item?.scoreStep);
  if (set !== null) return set > 0 ? set : 0;
  return Math.max(0, ...tops) <= 5 ? 0.25 : 0.5;
}

/**
 * One shape for both kinds of rubric:
 * { title, levels: [{ label }], step, rows: [{ key, text, weight, cells: [{ html, top, stored }], bands }] }
 * `top` is a level's score before weighting; `stored` is what picking the level stores, kept from
 * the question itself so an untouched level stores exactly what it always did.
 */
export function rubricTable(item) {
  const isMatrix = item?.type === 'matrix';
  const headers = (isMatrix ? item.columns : item?.questions?.[0]?.options) || [];
  const rawRows = (isMatrix ? item.rows : item?.questions) || [];

  const rows = rawRows.map((r) => {
    // As the score export reads it: a weight of 0 takes the criterion out of the total.
    const weight = num(r.weight) ?? 1;
    const cells = ((isMatrix ? r.cells : r.options) || []).map((c, i) => {
      const top = num(c.baseScore) ?? num(headers[i]?.baseScore) ?? (num(c.score) !== null && weight ? c.score / weight : 0);
      return { html: c.label || '', top, stored: num(c.score) ?? roundScore(top * weight) };
    });
    return { key: isMatrix ? r.text : r.question, text: (isMatrix ? r.text : r.question) || '', weight, cells };
  });

  const tops = rows.flatMap((r) => r.cells.map((c) => c.top));
  const step = stepFor(item, tops);
  for (const r of rows) r.bands = levelBands(r.cells.map((c) => c.top), step);

  return {
    title: isMatrix ? item.question || '' : '',
    // Old-style rubric options keep the level's name in columnLabel; their label is the description.
    levels: headers.map((h, i) => ({ label: (isMatrix ? h.label || h.columnLabel : h.columnLabel) || `Level ${i + 1}` })),
    step,
    rows,
  };
}

/**
 * Score range of each level, in level order: from one step above the next lower level's top up
 * to the level's own top. Levels may be listed best first; equal tops share one value.
 */
export function levelBands(tops, step) {
  const order = tops.map((top, i) => ({ i, top })).sort((a, b) => a.top - b.top || a.i - b.i);
  const bands = new Array(tops.length);
  order.forEach((o, k) => {
    const below = k > 0 ? order[k - 1].top : null;
    let lo = o.top;
    if (step > 0 && below !== null && o.top - below > EPS) lo = Math.min(o.top, roundScore(below + step));
    bands[o.i] = { lo, hi: o.top };
  });
  return bands;
}

/** The values a grader can pick inside a level, lowest first; always ends on the level's top. */
export function notches(band, step) {
  if (!band) return [];
  if (!(step > 0) || band.hi - band.lo < EPS) return [band.hi];
  const out = [];
  const n = Math.floor((band.hi - band.lo) / step + EPS);
  for (let k = 0; k <= n; k++) out.push(roundScore(band.lo + k * step));
  if (Math.abs(out[out.length - 1] - band.hi) > EPS) out.push(band.hi);
  return out;
}

/**
 * Which level and value a stored score stands for. An untouched level is recognised by its stored
 * score; a notch by its range. `preferred` settles levels that share a value.
 * Returns null when the criterion has no score yet, or when the score fits no level.
 */
export function readScore(row, stored, preferred) {
  if (typeof stored !== 'number') return null;
  const fits = (i) => row.bands[i] && Math.abs(row.cells[i].stored - stored) < EPS;
  if (preferred != null && fits(preferred)) return { level: preferred, value: row.cells[preferred].top };
  const exact = row.cells.findIndex((c, i) => fits(i));
  if (exact >= 0) return { level: exact, value: row.cells[exact].top };
  if (!row.weight) return null; // weight 0: every level stores 0, matched above

  const value = roundScore(stored / row.weight);
  const inBand = (i) => value >= row.bands[i].lo - EPS && value <= row.bands[i].hi + EPS;
  if (preferred != null && row.bands[preferred] && inBand(preferred)) return { level: preferred, value };
  const level = row.bands.findIndex((b, i) => inBand(i));
  return level >= 0 ? { level, value } : null;
}

/** What to store for `value` picked in `level`: the level's own stored score at its top. */
export function storedFor(row, level, value) {
  const cell = row.cells[level];
  if (!cell) return undefined;
  return Math.abs(value - cell.top) < EPS ? cell.stored : roundScore(value * row.weight);
}

/**
 * The names a set of survey questions stores its scores under, as the live page keys them: each
 * criterion of a matrix, and every other question except section headings.
 */
export function scoreKeys(questions) {
  return (questions || []).flatMap((q) => {
    if (!q || q.type === 'section') return [];
    if (q.type === 'matrix') return (q.rows || []).map((r) => r?.text ?? '');
    return [q.question ?? ''];
  });
}

/** Names that more than one question or criterion uses: their scores would overwrite each other. */
export function scoreKeyClashes(questions) {
  const seen = new Set();
  const clashes = new Set();
  for (const key of scoreKeys(questions)) {
    if (typeof key !== 'string' || !key.trim()) continue; // unnamed items are another matter
    if (seen.has(key)) clashes.add(key);
    else seen.add(key);
  }
  return [...clashes];
}

/**
 * Highest possible total of a set of survey questions, by the rule the score export and the
 * presenter's view use (src/app/api/topic/[id]/export-scores/route.js, calculateMaxScore), so the
 * total a grader sees here is the one the teacher gets.
 */
export function surveyMaxScore(questions) {
  const best = (list) => Math.max(0, ...(list || []).map((o) => (typeof o.score === 'number' ? o.score : o.baseScore) || 0));
  return (questions || []).reduce((total, q) => {
    switch (q.type) {
      case 'scale':
      case 'rating':
        return total + (q.scaleConfig?.max || 5);
      case 'choice':
      case 'rubric':
        return total + (q.options?.length ? best(q.options) : 0);
      case 'matrix':
        return total + (q.rows || []).reduce((sum, row) => {
          const weight = typeof row.weight === 'number' ? row.weight : 1;
          const rowMax = q.columns?.length ? best(q.columns) : q.options?.length ? best(q.options) : best(row.cells);
          return sum + rowMax * weight;
        }, 0);
      case 'text':
        return total + (q.textConfig?.maxScore || 0);
      default:
        return total;
    }
  }, 0);
}
