// Keeps scores already given meaning what they meant when the teacher edits a scoring form.
//
// A review stores each answer under the criterion's or question's name, the score already
// multiplied by the criterion's weight, and the score export divides a review's total by the
// form's highest total as it is now. So once a form has reviews, most edits would quietly move old
// scores against new ones. On a real rubric (highest total 200), deleting one criterion turned an
// old 7/10 into 7.57, adding one or doubling a weight turned it into 6.36, and a renamed
// criterion's old scores dropped out of their column in the export. Once a form has reviews:
//   - a renamed criterion or question takes its stored answers along (the topic route renames
//     them in the reviews when it saves);
//   - adding or removing anything that carries points, or changing a weight, a level's score, a
//     scale or a question's type, is refused; so is removing a question that has answers;
//   - what does not touch scoring stays free: level names and descriptions, the notch size,
//     section headings, matrix titles, choice labels.
// Criteria and questions are told apart by their database id, which the editor keeps, so a rename
// is not mistaken for one criterion removed and another added.
//
// Which reviews a form scores follows the score export (src/lib/liveReviewForm.js): while the
// judges' form is switched on, each review counts with the form it was given with, and older
// reviews, which do not say, count as teachers' with the judges' form and everyone else's with the
// main one. While it is off, every review counts with the main form.

import { roundScore, rubricTable, surveyMaxScore } from './rubricScoring.js';

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const idOf = (x) => (x?._id != null ? String(x._id) : null);
const quote = (key) => (String(key).trim() ? `“${key}”` : '(mục chưa đặt tên)');

/**
 * Everything a form stores answers under: { id, altId, key, points, scoring }. `points` is the
 * item's share of the highest total; `scoring` sums up what its scores mean (weight, level
 * scores, scale, type), so two versions of an item score alike when it is equal.
 */
export function scoredItems(questions) {
  const items = [];
  for (const q of questions || []) {
    if (!q || q.type === 'section') continue;
    if (q.type === 'matrix') {
      const table = rubricTable(q);
      const columns = (q.columns || []).map((c) => roundScore(num(c.score) ?? num(c.baseScore) ?? 0)).sort((a, b) => a - b);
      (q.rows || []).forEach((r, i) => {
        const row = table.rows[i];
        const levels = row.cells.map((c) => `${roundScore(c.top)}/${roundScore(c.stored)}`).sort();
        items.push({
          id: idOf(r),
          altId: r?.id != null ? String(r.id) : null,
          key: r?.text ?? '',
          points: surveyMaxScore([{ ...q, rows: [r] }]),
          scoring: JSON.stringify(['matrix', row.weight, levels, columns]),
        });
      });
      continue;
    }
    const type = q.type || 'choice';
    let scoring;
    if (type === 'scale' || type === 'rating') scoring = [num(q.scaleConfig?.min) ?? 1, num(q.scaleConfig?.max) ?? 5];
    else if (type === 'text') scoring = [num(q.textConfig?.maxScore) ?? 0];
    else scoring = [num(q.weight) ?? 1, (q.options || []).map((o) => `${num(o.score)}/${num(o.baseScore)}`).sort()];
    items.push({ id: idOf(q), altId: null, key: q.question ?? '', points: surveyMaxScore([{ ...q, type }]), scoring: JSON.stringify([type, scoring]) });
  }
  return items;
}

/**
 * The form one group of reviews is scored with: { byName, items }. Old topics on the criteria
 * form (gradingType other than 'survey') store answers under the criteria's names. The edit form
 * turns those criteria into scale questions of the same names, so they are matched by name and
 * points.
 */
export function scoringForm(config, form) {
  if (form === 'special') return { byName: false, items: scoredItems(config?.specialEvaluationConfig?.surveyQuestions) };
  if (config?.gradingType === 'survey') return { byName: false, items: scoredItems(config?.surveyQuestions) };
  return {
    byName: true,
    items: (config?.gradingRubric || []).map((c) => ({ id: null, altId: null, key: c?.label ?? '', points: num(c?.maxScore) || 10, scoring: null })),
  };
}

/**
 * What saving `after` over `before` does to one form: { renames: [{ from, to }], refused:
 * [{ kind: 'added' | 'removed' | 'changed', key }] }. `answered` (a Set or Map of names) holds
 * the names reviews store answers under: an item without points nobody answered may go.
 */
export function formChanges(before, after, answered = new Set()) {
  const byName = before.byName || after.byName;
  const ids = new Map();
  const altIds = new Map();
  const names = new Map();
  for (const o of before.items) {
    if (o.id) ids.set(o.id, o);
    if (o.altId) altIds.set(o.altId, o);
    if (!names.has(o.key)) names.set(o.key, o);
  }
  const matched = new Set();
  const renames = [];
  const refused = [];
  for (const n of after.items) {
    let o = byName ? names.get(n.key) : n.id ? ids.get(n.id) : n.altId ? altIds.get(n.altId) : undefined;
    if (o && matched.has(o)) o = undefined; // a copy keeps its original's id: the copy is new
    if (!o) {
      if (n.points > 0) refused.push({ kind: 'added', key: n.key });
      continue;
    }
    matched.add(o);
    const same = byName ? Math.abs(o.points - n.points) < 1e-9 : o.scoring === n.scoring;
    if (!same) refused.push({ kind: 'changed', key: n.key });
    if (o.key !== n.key) renames.push({ from: o.key, to: n.key });
  }
  for (const o of before.items) {
    if (!matched.has(o) && (o.points > 0 || answered.has(o.key))) refused.push({ kind: 'removed', key: o.key });
  }
  return { renames, refused };
}

/**
 * Reviews each form has scored: { survey, special }, each { reviews, labels: Map(name → reviews) }.
 * `usage` is what scoreUsage (src/lib/scoreUsage.js) returns: the reviews kept with each form, and
 * the older ones by teachers and by everyone else, labels as [name, count] pairs.
 */
export function formUsage(config, usage) {
  const sum = (...groups) => {
    const out = { reviews: 0, labels: new Map() };
    for (const group of groups) {
      out.reviews += group?.reviews || 0;
      for (const [name, n] of group?.labels || []) out.labels.set(name, (out.labels.get(name) || 0) + n);
    }
    return out;
  };
  if (config?.specialEvaluationConfig?.enabled) {
    return { survey: sum(usage?.survey, usage?.student), special: sum(usage?.special, usage?.teacher) };
  }
  return { survey: sum(usage?.survey, usage?.student, usage?.teacher, usage?.special), special: sum() };
}

/**
 * How many reviews switching the judges' form on or off would read with another form than the one
 * they were given with: older teachers' reviews, which do not say and are read with the judges'
 * form only while it is on, and, while it is on, the reviews kept with it.
 */
export function specialSwitchReviews(config, usage) {
  const on = !!config?.specialEvaluationConfig?.enabled;
  return (usage?.teacher?.reviews || 0) + (on ? usage?.special?.reviews || 0 : 0);
}

/** Why the judges' form cannot be switched: `on` whether it is on now, `count` from specialSwitchReviews. */
export function specialSwitchMessage(on, count) {
  return on
    ? `Đã có ${count} lượt chấm theo Bảng đánh giá riêng nên không tắt đánh giá riêng được nữa: các điểm đó sẽ bị tính theo bảng khác.`
    : `Đã có ${count} lượt chấm cũ của giảng viên nên không bật đánh giá riêng được nữa: điểm của họ sẽ bị tính theo bảng khác.`;
}

/** How a form is called in messages, as the topic's settings tabs call it. */
export function formTitle(config, form) {
  if (form === 'special') return 'Bảng đánh giá riêng';
  return config?.specialEvaluationConfig?.enabled ? 'Bảng chấm của khán giả' : 'Bảng chấm';
}

const CHANGE_WORDS = { added: 'thêm', removed: 'xoá', changed: 'đổi cách tính điểm của' };

/** One refused change in words, e.g. 'xoá “Time Management”'. */
export const describeChange = ({ kind, key }) => `${CHANGE_WORDS[kind]} ${quote(key)}`;

/**
 * Checks one form: { refused: [messages], renames: [{ from, to, reviews }] }. Only names with
 * stored answers need renaming. A new name that already has answers stored under it is refused,
 * as the answers would merge; to swap two names, the teacher goes through a spare name.
 */
export function checkForm(title, before, after, use) {
  const refused = [];
  const renames = [];
  if (!use?.reviews) return { refused, renames };
  const changes = formChanges(before, after, use.labels);
  if (changes.refused.length) {
    const shown = changes.refused.slice(0, 4).map(describeChange).join(', ');
    const more = changes.refused.length > 4 ? ` và ${changes.refused.length - 4} thay đổi khác` : '';
    refused.push(`${title} đã có ${use.reviews} lượt chấm nên không lưu được thay đổi làm lệch điểm đã chấm: ${shown}${more}. Vẫn sửa được tên, mô tả, nhãn mức và bước chấm lẻ.`);
  }
  for (const r of changes.renames) {
    if (!use.labels.has(r.from)) continue;
    if (!String(r.to).trim()) refused.push(`${title}: tiêu chí ${quote(r.from)} đã có điểm nên không để trống tên được.`);
    else if (use.labels.has(r.to)) refused.push(`${title}: không đổi tên ${quote(r.from)} thành ${quote(r.to)} được vì đã có điểm lưu dưới tên ${quote(r.to)}. Muốn hoán đổi hai tên thì đổi qua một tên tạm, lưu, rồi đổi tiếp.`);
    else renames.push({ from: r.from, to: r.to, reviews: use.labels.get(r.from) });
  }
  return { refused, renames };
}

/**
 * Checks a new presentationConfig against the saved one and the reviews already scored.
 * Returns { refused: [messages], renames: [{ form, from, to, reviews }] }; the topic route
 * refuses to save while `refused` is not empty.
 */
export function checkScoringEdit(before, after, usage) {
  const refused = [];
  const renames = [];
  const forms = formUsage(before, usage);
  const specialBefore = !!before?.specialEvaluationConfig?.enabled;
  const switching = specialSwitchReviews(before, usage);
  if (switching > 0 && specialBefore !== !!after?.specialEvaluationConfig?.enabled) {
    refused.push(specialSwitchMessage(specialBefore, switching));
  }
  for (const form of ['survey', 'special']) {
    const result = checkForm(formTitle(before, form), scoringForm(before, form), scoringForm(after, form), forms[form]);
    refused.push(...result.refused);
    renames.push(...result.renames.map((r) => ({ form, ...r })));
  }
  return { refused, renames };
}
