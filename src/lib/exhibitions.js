import { DEFAULT_GALLERY_MATERIAL, GALLERY_MATERIAL_KINDS } from '@/lib/gallery';
import { rubricTable, scoreKeys, surveyMaxScore } from '@/lib/rubricScoring';
import { checkForm, scoringForm } from '@/lib/rubricGuard';

/**
 * Phiên triển lãm (src/models/Exhibition.js): the rules the teacher's and the public API and both
 * pages share, so nothing here may need the server.
 *
 * An exhibition scores like the live session, with forms of its own: designated evaluators
 * (special form switched on, their email in the list) use the special form; everyone else signed
 * in, and guests where allowed, the main one. Scores are taken only inside the session's time.
 * Each review keeps the form it was given with, and the score sheet reads it with that form.
 */

export const EXHIBITION_NAME_MAX = 120;
export const EXHIBITIONS_PER_TOPIC = 50;
export const GUEST_NAME_MAX = 80;
export const TEXT_ANSWER_MAX = 2000;
const EMAILS_MAX = 300;
const WEIGHT_MAX = 1000;

export const FORM_TITLES = { survey: 'Bảng chấm', special: 'Bảng đánh giá riêng' };

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const weightOf = (v) => {
  const w = num(v);
  return w !== null && w >= 0 && w <= WEIGHT_MAX ? w : 1;
};

/** Emails as a list: from a list or from text with commas, semicolons or new lines; trimmed, lower case, once each. */
export function cleanEmails(value) {
  const parts = Array.isArray(value) ? value : typeof value === 'string' ? value.split(/[\s,;]+/) : [];
  const out = [];
  for (const part of parts) {
    if (typeof part !== 'string') continue;
    const email = part.trim().toLowerCase();
    if (email && email.length <= 254 && !out.includes(email)) out.push(email);
    if (out.length >= EMAILS_MAX) break;
  }
  return out;
}

/** An exhibition's grading setup with the defaults filled in. Also reads a topic's presentationConfig. */
export function gradingSettings(grading) {
  const g = grading || {};
  const special = g.specialEvaluationConfig || {};
  return {
    surveyQuestions: Array.isArray(g.surveyQuestions) ? g.surveyQuestions : [],
    surveyWeight: weightOf(g.surveyWeight),
    allowGuest: g.allowGuest === true,
    specialEvaluationConfig: {
      enabled: special.enabled === true,
      weight: weightOf(special.weight),
      evaluatorEmails: cleanEmails(special.evaluatorEmails),
      surveyQuestions: Array.isArray(special.surveyQuestions) ? special.surveyQuestions : [],
    },
  };
}

/** The questions of one form. */
export const formQuestions = (grading, form) => {
  const g = gradingSettings(grading);
  return form === 'special' ? g.specialEvaluationConfig.surveyQuestions : g.surveyQuestions;
};

/** A form has something to answer. */
export const hasQuestions = (questions) => scoreKeys(questions).length > 0;

/**
 * The forms a session scores with: the main one when it has something to answer, the special one
 * when it is switched on as well. Neither: the session is only for looking.
 */
export function formsInUse(grading) {
  const g = gradingSettings(grading);
  return {
    survey: hasQuestions(g.surveyQuestions),
    special: g.specialEvaluationConfig.enabled && hasQuestions(g.specialEvaluationConfig.surveyQuestions),
  };
}

/** The session's grading as the score guard reads a topic's (always the survey kind of form). */
const asConfig = (grading) => {
  const g = gradingSettings(grading);
  return { gradingType: 'survey', surveyQuestions: g.surveyQuestions, specialEvaluationConfig: g.specialEvaluationConfig };
};

/** The saved form, for the editor's guard (src/components/teacher/SurveyEditor.jsx). */
export const savedScoringForm = (grading, form) => scoringForm(asConfig(grading), form);

export function isEvaluator(grading, email) {
  const g = gradingSettings(grading);
  if (!g.specialEvaluationConfig.enabled || typeof email !== 'string') return false;
  const own = email.trim().toLowerCase();
  return !!own && g.specialEvaluationConfig.evaluatorEmails.includes(own);
}

/**
 * The form a grader uses: 'special' for a designated evaluator, 'survey' for anyone else signed
 * in, and for guests if the session lets them; null when this grader cannot score here, the main
 * form having nothing to answer among the reasons.
 */
export function graderForm(grading, { signedIn, email }) {
  if (signedIn && isEvaluator(grading, email)) return 'special';
  // A session whose main form has nothing to answer is only for looking, for everyone but its
  // designated evaluators: no form to hand out, so nobody is told to ask their teacher for one.
  if (!hasQuestions(formQuestions(grading, 'survey'))) return null;
  if (signedIn || gradingSettings(grading).allowGuest) return 'survey';
  return null;
}

const time = (v) => {
  if (v == null || v === '') return null;
  const t = new Date(v).getTime();
  return Number.isFinite(t) ? t : null;
};

/** Where the session's scoring time stands: 'before' it, 'open', or 'after' it. */
export function windowState(exhibition, now = Date.now()) {
  const start = time(exhibition?.startAt);
  const end = time(exhibition?.endAt);
  if (start !== null && now < start) return 'before';
  if (end !== null && now >= end) return 'after';
  return 'open';
}

/** The material settings of an exhibition, as src/lib/gallery.js reads a topic's gallery. */
export function exhibitionMaterial(exhibition) {
  const material = GALLERY_MATERIAL_KINDS.includes(exhibition?.material) ? exhibition.material : DEFAULT_GALLERY_MATERIAL;
  return {
    material,
    resourceLabel: material === 'resource' && typeof exhibition?.resourceLabel === 'string' ? exhibition.resourceLabel : '',
  };
}

/**
 * What a form accepts under each name: Map(name → { lo, hi, required, text }). `hi` is the most a
 * single answer can store (a matrix criterion's best level times its weight), `lo` the least.
 * Every answer that carries points is required: a missing one would count as zero.
 */
export function answerRules(questions) {
  const rules = new Map();
  const add = (key, values, points, text = false) => {
    const all = [0, points, ...values].filter((v) => num(v) !== null);
    rules.set(key ?? '', { lo: Math.min(...all), hi: Math.max(...all), required: !text && points > 0, text });
  };
  for (const q of questions || []) {
    if (!q || q.type === 'section') continue;
    if (q.type === 'matrix') {
      const table = rubricTable(q);
      (q.rows || []).forEach((r, i) => {
        const row = table.rows[i];
        add(r?.text, row.cells.flatMap((c) => [c.stored, c.top * row.weight]), surveyMaxScore([{ ...q, rows: [r] }]));
      });
      continue;
    }
    const type = q.type || 'choice';
    const points = surveyMaxScore([{ ...q, type }]);
    if (type === 'text') add(q.question, [], points, true);
    else if (type === 'scale') add(q.question, [num(q.scaleConfig?.min) ?? 1, num(q.scaleConfig?.max) ?? 5], points);
    else if (type === 'rating') add(q.question, [1, 5], points);
    else if (type === 'rubric') {
      const row = rubricTable({ type: 'rubric-group', questions: [q] }).rows[0];
      add(q.question, row ? row.cells.flatMap((c) => [c.stored, c.top * row.weight]) : [], points);
    } else add(q.question, (q.options || []).map((o) => num(o?.score) ?? num(o?.baseScore) ?? 0), points);
  }
  return rules;
}

/**
 * Problems that stop a form from being saved: an item without a name, or two with one name (a
 * review stores answers by name, so they would overwrite each other).
 */
export function formProblems(title, questions) {
  const problems = [];
  const seen = new Set();
  for (const key of scoreKeys(questions)) {
    const name = typeof key === 'string' ? key.trim() : '';
    if (!name) {
      if (!problems.includes('unnamed')) problems.push('unnamed');
      continue;
    }
    if (seen.has(key)) problems.push(key);
    seen.add(key);
  }
  return problems.map((p) => (p === 'unnamed'
    ? `${title}: có câu hỏi hoặc tiêu chí chưa đặt tên. Đặt tên cho mọi mục chấm rồi lưu lại.`
    : `${title}: có hai mục cùng tên “${p}”. Điểm được lưu theo tên nên chúng sẽ ghi đè điểm của nhau.`));
}

/**
 * Reviews each form of an exhibition has, as the guard reads them: { survey, special }, each
 * { reviews, labels: Map(name → reviews) }. `usage` is what the teacher's API sends, labels as
 * [name, count] pairs.
 */
export function exhibitionFormUsage(usage) {
  const side = (s) => ({ reviews: s?.reviews || 0, labels: new Map(s?.labels || []) });
  return { survey: side(usage?.survey), special: side(usage?.special) };
}

/**
 * Checks new grading settings against the saved ones and the reviews already given, as the live
 * session's guard does (src/lib/rubricGuard.js): { refused: [messages], renames: [{ form, from, to, reviews }] }.
 * Turning the special form off is refused once it has reviews: those would have no form left.
 */
export function checkExhibitionEdit(before, after, usage) {
  const refused = [];
  const renames = [];
  const use = exhibitionFormUsage(usage);
  const b = asConfig(before);
  const a = asConfig(after);
  if (use.special.reviews > 0 && !a.specialEvaluationConfig.enabled) {
    refused.push(`Đã có ${use.special.reviews} lượt đánh giá riêng nên không tắt đánh giá riêng được nữa.`);
  }
  for (const form of ['survey', 'special']) {
    const result = checkForm(FORM_TITLES[form], scoringForm(b, form), scoringForm(a, form), use[form]);
    refused.push(...result.refused);
    renames.push(...result.renames.map((r) => ({ form, ...r })));
  }
  return { refused, renames };
}

const dropIds = (value) => {
  if (Array.isArray(value)) return value.map(dropIds);
  if (value && typeof value === 'object' && !(value instanceof Date)) {
    return Object.fromEntries(Object.entries(value).filter(([k]) => k !== '_id').map(([k, v]) => [k, dropIds(v)]));
  }
  return value;
};

/** An old topic's criteria form as the survey questions the topic's edit form turns it into. */
function liveSurveyQuestions(config) {
  const questions = Array.isArray(config?.surveyQuestions) ? config.surveyQuestions : [];
  const criteria = Array.isArray(config?.gradingRubric) ? config.gradingRubric : [];
  if ((!config?.gradingType || config.gradingType === 'rubric') && criteria.length && !questions.length) {
    return criteria.map((r) => ({ type: 'scale', question: r.label, scaleConfig: { min: 1, max: r.maxScore || 10, minLabel: 'Kém', maxLabel: 'Xuất sắc' } }));
  }
  return questions;
}

/**
 * A copy of a whole scoring setup for an exhibition: both forms, both weights, guests and the
 * evaluators. From another exhibition's `grading`, or with `live` from a topic's presentationConfig.
 * Database ids are left out: the copy is a new form.
 */
export function copyGrading(source, { live = false } = {}) {
  const g = gradingSettings(source);
  if (live) g.surveyQuestions = liveSurveyQuestions(source);
  return dropIds(JSON.parse(JSON.stringify(g)));
}

const round2 = (x) => Math.round(x * 100 + 1e-7) / 100;

/** A review's total under one form, and out of 10 (null when the form has no points). */
export function reviewScore(review, form) {
  let total = 0;
  for (const s of review?.scores || []) {
    if (form.keys.has(s?.label ?? '') && num(s?.score) !== null) total += s.score;
  }
  return { total: Math.round(total * 10000) / 10000, score10: form.max > 0 ? round2((total / form.max) * 10) : null };
}

/**
 * The final score from the two averages, as the live session's score sheet works it out: the
 * weighted mean when both forms have scores, otherwise the one that has. Weights of 0 and 0 count
 * the two alike. null when neither has scores.
 */
export function finalScore(survey, special, surveyWeight, specialWeight) {
  const s = survey?.count ? survey.avg : null;
  const p = special?.count ? special.avg : null;
  if (s === null && p === null) return null;
  if (p === null) return round2(s);
  if (s === null) return round2(p);
  const total = surveyWeight + specialWeight;
  return round2(total > 0 ? (s * surveyWeight + p * specialWeight) / total : (s + p) / 2);
}

/**
 * The session's results: per group, each form's average out of 10 and how many reviews it has,
 * and the final score. `projects` are the topic's groups; reviews of a group that no longer exists
 * are left out, as in the live session's score sheet. Each form says whether the results show it
 * (`inUse`): the session scores with it (formsInUse), or it has reviews already.
 */
export function exhibitionResults(grading, projects, reviews) {
  const g = gradingSettings(grading);
  const forms = {
    survey: { keys: new Set(scoreKeys(g.surveyQuestions)), max: surveyMaxScore(g.surveyQuestions), weight: g.surveyWeight },
    special: { keys: new Set(scoreKeys(g.specialEvaluationConfig.surveyQuestions)), max: surveyMaxScore(g.specialEvaluationConfig.surveyQuestions), weight: g.specialEvaluationConfig.weight },
  };
  const inUse = formsInUse(grading);
  const byProject = new Map();
  for (const review of reviews || []) {
    const id = String(review.projectId);
    if (!byProject.has(id)) byProject.set(id, []);
    byProject.get(id).push(review);
    inUse[review.form === 'special' ? 'special' : 'survey'] = true;
  }
  const rows = (projects || []).map((p) => {
    const id = String(p._id);
    const mine = byProject.get(id) || [];
    const part = (form) => {
      const scores = mine
        .filter((r) => (r.form === 'special' ? 'special' : 'survey') === form)
        .map((r) => reviewScore(r, forms[form]).score10)
        .filter((v) => v !== null);
      return { count: scores.length, avg: scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : null };
    };
    const survey = part('survey');
    const special = part('special');
    return {
      id,
      projectName: p.projectName || '',
      groupNumber: Number.isFinite(p.groupNumber) ? p.groupNumber : null,
      groupName: p.groupName || '',
      reviews: mine.length,
      survey,
      special,
      final: finalScore(survey, special, forms.survey.weight, forms.special.weight),
    };
  });
  rows.sort((a, b) => (a.groupNumber ?? Infinity) - (b.groupNumber ?? Infinity) || a.projectName.localeCompare(b.projectName, 'vi', { numeric: true }));
  return {
    forms: {
      survey: { max: forms.survey.max, weight: forms.survey.weight, inUse: inUse.survey },
      special: { max: forms.special.max, weight: forms.special.weight, enabled: g.specialEvaluationConfig.enabled, inUse: inUse.special },
    },
    rows,
  };
}
