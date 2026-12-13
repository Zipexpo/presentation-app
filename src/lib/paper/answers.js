// From what the reader saw on a page (src/lib/paper/reader.js) to answers, item by item, in the
// values the screen would store (src/lib/paper/sheet.js keeps each bubble's stored value).

/**
 * What one page of a sheet says: Map(key → { value, status, candidates, read }).
 * - value: the stored answer, or undefined when there is none to take as it is;
 * - status: 'ok' (clearly filled), 'weak' (filled faintly, or a digit row left out: to check),
 *   'multi' (more than one bubble filled), 'blank' (none), 'range' (a number outside the scale);
 * - candidates: for 'multi', the values filled in;
 * - read: for 'range', the number read.
 * `layout` is the sheet's layout with its items (src/lib/paper/forms.js sheetLayout), `page` the
 * page's index, `readSets` the reader's sets for it.
 */
export function pageAnswers(layout, page, readSets) {
  const read = new Map((readSets || []).map((s) => [s.id, s]));
  const perItem = new Map();
  for (const set of layout.sets) {
    if (set.page !== page || !read.has(set.id)) continue;
    if (!perItem.has(set.item)) perItem.set(set.item, []);
    perItem.get(set.item).push({ set, got: read.get(set.id) });
  }

  const out = new Map();
  for (const [index, parts] of perItem) {
    const item = layout.items[index];
    if (!item) continue;
    if (item.kind === 'pick') {
      const { set, got } = parts[0];
      const stored = (i) => set.bubbles[i]?.stored;
      out.set(item.key, {
        value: got.chosen != null ? stored(got.chosen) : undefined,
        status: got.status,
        candidates: got.status === 'multi' ? (got.candidates || []).map(stored) : [],
      });
      continue;
    }
    if (item.kind === 'number') {
      // Digit rows, highest place first. Leading rows may be left empty (85 on a 0–100 scale);
      // an empty row after a filled one is read as 0 but shown for checking.
      const rows = [...parts].sort((a, b) => b.set.place - a.set.place);
      if (rows.some((r) => r.got.status === 'multi')) {
        out.set(item.key, { value: undefined, status: 'multi', candidates: [] });
        continue;
      }
      if (rows.every((r) => r.got.status === 'blank')) {
        out.set(item.key, { value: undefined, status: 'blank', candidates: [] });
        continue;
      }
      let value = 0;
      let started = false;
      let doubt = false;
      for (const { set, got } of rows) {
        if (got.chosen == null) {
          if (started) doubt = true;
          continue;
        }
        started = true;
        if (got.status === 'weak') doubt = true;
        value += set.bubbles[got.chosen].value * set.place;
      }
      if (value < item.min || value > item.max) {
        out.set(item.key, { value: undefined, status: 'range', candidates: [], read: value });
      } else {
        out.set(item.key, { value, status: doubt ? 'weak' : 'ok', candidates: [] });
      }
    }
  }
  return out;
}
