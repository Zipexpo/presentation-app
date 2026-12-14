import { formatScore, rubricTable, scoreKeys, surveyMaxScore } from '@/lib/rubricScoring';
import { answerRules, cleanEmails, gradingSettings, hasQuestions } from '@/lib/exhibitions';
import { layoutSheet, sheetItems } from '@/lib/paper/sheet';

// Which forms a session's paper sheets carry, and the rules for saving what is read from them.
// Everything here follows the page that scores on screen, so a review saved from paper is the
// review the grader would have saved there:
// - a live session: src/app/student/live/[topicId]/page.jsx, saving through
//   /api/student/topics/[id]/review;
// - an exhibition session: src/components/gallery/ScorePanel.jsx, saving through
//   /api/gallery/[token]/scores.

export const PAPER_FORM_TITLES = { survey: 'Bảng chấm', special: 'Bảng đánh giá riêng', criteria: 'Bảng tiêu chí' };

const lower = (v) => (typeof v === 'string' ? v.trim().toLowerCase() : '');

function entry(form, flavor, source, extra = {}) {
  return { form, flavor, source, title: PAPER_FORM_TITLES[form], ...extra };
}

/** A live session's main form: its survey, or an old topic's criteria. */
function liveMain(config) {
  const c = config || {};
  if (c.gradingType === 'survey') return entry('survey', 'live', { questions: c.surveyQuestions || [] });
  return entry('criteria', 'live', { criteria: (c.gradingRubric || []).filter(Boolean) });
}

function liveSpecial(config) {
  const s = config?.specialEvaluationConfig || {};
  return entry('special', 'live', { questions: s.surveyQuestions || [] }, { evaluators: cleanEmails(s.evaluatorEmails) });
}

function exhibitionForm(grading, form) {
  const g = gradingSettings(grading);
  return form === 'special'
    ? entry('special', 'exhibition', { questions: g.specialEvaluationConfig.surveyQuestions }, { evaluators: g.specialEvaluationConfig.evaluatorEmails })
    : entry('survey', 'exhibition', { questions: g.surveyQuestions });
}

/** Something on the form to answer. */
export function formHasItems(f) {
  return f.source.criteria ? f.source.criteria.length > 0 : hasQuestions(f.source.questions);
}

/**
 * The forms a session's sheets can be printed with, each { form, title, flavor, source,
 * evaluators? }: the main form, and the designated evaluators' form when it is switched on.
 * `session`: { kind: 'live', config } (a topic's presentationConfig) or { kind: 'exhibition', grading }.
 */
export function paperForms(session) {
  if (session?.kind === 'live') {
    const out = [liveMain(session.config)];
    if (session.config?.specialEvaluationConfig?.enabled) out.push(liveSpecial(session.config));
    return out.filter(formHasItems);
  }
  const g = gradingSettings(session?.grading);
  const out = [exhibitionForm(g, 'survey')];
  if (g.specialEvaluationConfig.enabled) out.push(exhibitionForm(g, 'special'));
  return out.filter(formHasItems);
}

/**
 * The form the live page gives a signed-in grader: the evaluators' form to a designated evaluator
 * (even an empty one), else the main form.
 */
export function liveGraderForm(config, email) {
  const s = config?.specialEvaluationConfig;
  const own = lower(email);
  if (s?.enabled && own && (s.evaluatorEmails || []).some((e) => lower(e) === own)) return liveSpecial(config);
  return liveMain(config);
}

/**
 * A live session's form by name, whoever grades with it: what a sheet printed for another grader
 * is read with when the topic's teacher enters it (src/lib/paperProxy.js). Null when the session
 * has no such form now.
 */
export function liveFormEntry(config, form) {
  if (form === 'special') return config?.specialEvaluationConfig?.enabled ? liveSpecial(config) : null;
  const main = liveMain(config);
  return main.form === form ? main : null;
}

/** An exhibition's form by name, as the scores route hands it to a grader ({ form, questions }). */
export const exhibitionGraderForm = (form, questions) => entry(form, 'exhibition', { questions: questions || [] });

/** A sheet's layout for one form and grain (src/lib/paper/sheet.js). */
export function sheetLayout(f, grain) {
  const items = sheetItems(f.source, { grain, flavor: f.flavor });
  return { items, ...layoutSheet(items) };
}

/** The names an answer may be saved under, as the screen sends them. */
export function answerNames(f) {
  if (f.source.criteria) return new Set(f.source.criteria.map((c) => c.label));
  if (f.flavor === 'exhibition') return new Set(answerRules(f.source.questions).keys());
  return new Set(scoreKeys(f.source.questions));
}

/** Names of the text answers: typed in, never read from paper. */
export function textNames(f) {
  if (f.source.criteria) return new Set();
  return new Set((f.source.questions || []).filter((q) => q?.type === 'text').map((q) => q.question ?? ''));
}

/**
 * What must be answered before saving. The live page asks for every rubric criterion of a survey
 * kind of form; the gallery (and its route) for every answer that carries points.
 */
export function requiredNames(f) {
  if (f.source.criteria) return [];
  if (f.flavor === 'exhibition') return [...answerRules(f.source.questions)].filter(([, r]) => r.required).map(([key]) => key);
  // A run of old rubric questions is one rubric, as on the live page.
  const rubrics = [];
  let group = null;
  for (const q of f.source.questions || []) {
    if (q?.type === 'rubric') {
      if (!group) {
        group = { type: 'rubric-group', questions: [] };
        rubrics.push(group);
      }
      group.questions.push(q);
    } else {
      group = null;
      if (q?.type === 'matrix') rubrics.push(q);
    }
  }
  return rubrics.flatMap((item) => rubricTable(item).rows.map((row) => row.key));
}

/**
 * The answers as the save route takes them: [{ label, score }], and [{ label, score: 0, textValue }]
 * for a text answer. Only names of this form, only answers given.
 */
export function scoresBody(f, answers) {
  const names = answerNames(f);
  const texts = textNames(f);
  const out = [];
  for (const [label, value] of Object.entries(answers || {})) {
    if (!names.has(label)) continue;
    if (texts.has(label)) {
      if (typeof value === 'string' && value.trim()) out.push({ label, score: 0, textValue: value });
    } else if (typeof value === 'number' && Number.isFinite(value)) {
      out.push({ label, score: value });
    }
  }
  return out;
}

/** The total out of 10, as the screen shows it, or null when the form has no points. */
export function totalOutOf10(f, answers) {
  const sum = (keys) => Object.entries(answers || {}).reduce((t, [k, v]) => t + (keys.has(k) && typeof v === 'number' ? v : 0), 0);
  if (f.source.criteria) {
    const max = f.source.criteria.reduce((t, c) => t + (typeof c.maxScore === 'number' ? c.maxScore : 10), 0);
    return max > 0 ? (sum(new Set(f.source.criteria.map((c) => c.label))) / max) * 10 : null;
  }
  const max = surveyMaxScore(f.source.questions);
  return max > 0 ? (sum(new Set(scoreKeys(f.source.questions))) / max) * 10 : null;
}

export const formatTotal = (v) => (v === null ? '' : `${formatScore(v)}/10`);

/** A group as the sheets and pages name it. */
export function groupLine(project) {
  const name = project?.projectName || 'Dự án chưa đặt tên';
  return project?.groupNumber != null ? `Nhóm ${project.groupNumber} · ${name}` : name;
}
