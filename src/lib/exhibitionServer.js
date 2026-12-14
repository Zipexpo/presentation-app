import { randomBytes } from 'node:crypto';
import mongoose from 'mongoose';
import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/app/api/auth/[...nextauth]/route';
import Topic from '@/models/Topic';
import Exhibition from '@/models/Exhibition';
import ExhibitionReview from '@/models/ExhibitionReview';
import ProjectSubmission from '@/models/ProjectSubmission';
import { DEFAULT_GALLERY_MATERIAL, GALLERY_MATERIAL_KINDS, GALLERY_TOKEN_PATTERN } from '@/lib/gallery';
import { EXHIBITION_NAME_MAX, FORM_TITLES, cleanEmails, formProblems } from '@/lib/exhibitions';

/** Server side of the exhibition sessions (src/lib/exhibitions.js). */

const BAD_INPUT = 'Dữ liệu không đúng định dạng.';
const QUESTIONS_MAX = 300;
const isObject = (v) => v != null && typeof v === 'object' && !Array.isArray(v);

// 128 random bits in 22 URL-safe characters: the link cannot be guessed, and it says nothing about
// the topic or the session.
export const newToken = () => randomBytes(16).toString('base64url');

export const fail = (status, error, extra) => NextResponse.json({ error, ...extra }, { status });

/**
 * The topic a teacher's exhibition request is about, if this teacher may see it: its owner, a
 * teacher it is shared with, or an admin (as the topic page itself). `write` asks for the owner:
 * only the owner opens, closes or changes sessions, as the topic's own scoring settings.
 * Returns { session, topic, isOwner } or { error } (a response).
 */
export async function teacherTopic(params, { write = false, select = '' } = {}) {
  const session = await getServerSession(authOptions);
  if (!session?.user || (session.user.role !== 'teacher' && session.user.role !== 'admin')) {
    return { error: fail(403, 'Bạn không có quyền thực hiện thao tác này.') };
  }
  const { id } = await params;
  // A malformed id would throw a cast error (500) instead of saying the topic is not there.
  if (!mongoose.isValidObjectId(id)) return { error: fail(404, 'Không tìm thấy chủ đề.') };
  const topic = await Topic.findById(id).select(`teacherId invitedTeachers ${select}`).lean();
  if (!topic) return { error: fail(404, 'Không tìm thấy chủ đề.') };
  const isOwner = String(topic.teacherId) === String(session.user.id);
  const isInvited = Array.isArray(topic.invitedTeachers) && topic.invitedTeachers.includes(session.user.email);
  if (!isOwner && !isInvited && session.user.role !== 'admin') return { error: fail(404, 'Không tìm thấy chủ đề.') };
  if (write && !isOwner) return { error: fail(403, 'Chỉ giảng viên tạo chủ đề mới thay đổi được phiên triển lãm.') };
  return { session, topic, isOwner };
}

/** One session of the topic, or { error }. */
export async function topicExhibition(topic, exId) {
  if (!mongoose.isValidObjectId(exId)) return { error: fail(404, 'Không tìm thấy phiên triển lãm.') };
  const exhibition = await Exhibition.findOne({ _id: exId, topicId: topic._id }).lean();
  if (!exhibition) return { error: fail(404, 'Không tìm thấy phiên triển lãm.') };
  return { exhibition };
}

/**
 * Moves the topic's first Phòng trưng bày (Topic.gallery, from before exhibition sessions) into an
 * exhibition with the same link, open or closed as it was, without scoring, and removes it from
 * the topic. Runs once: a topic that already has the moved session only loses the old field (its
 * removal may have failed before), and two pages moving it at once make one session, as the
 * token is unique among exhibitions. `topic` needs `gallery`.
 */
export async function moveOldGallery(topic) {
  const g = topic?.gallery;
  if (typeof g?.token !== 'string' || !g.token) return false;
  if (!(await Exhibition.exists({ topicId: topic._id, legacyGallery: true }))) {
    const material = GALLERY_MATERIAL_KINDS.includes(g.material) ? g.material : DEFAULT_GALLERY_MATERIAL;
    try {
      await Exhibition.create({
        topicId: topic._id,
        name: 'Phòng trưng bày',
        enabled: g.enabled === true,
        token: g.token,
        material,
        ...(material === 'resource' && typeof g.resourceLabel === 'string' ? { resourceLabel: g.resourceLabel } : {}),
        legacyGallery: true,
      });
    } catch (err) {
      if (err?.code !== 11000) throw err; // moved by the other page just now
    }
  }
  await Topic.updateOne({ _id: topic._id, 'gallery.token': g.token }, { $unset: { gallery: 1 } });
  return true;
}

/**
 * The session a public link opens: an open exhibition, or a topic's first gallery that has not
 * been moved yet (looking only, no scoring). null for a bad, old or closed link.
 * Returns { exhibition, topicId, legacy }.
 */
export async function exhibitionByToken(token) {
  if (typeof token !== 'string' || !GALLERY_TOKEN_PATTERN.test(token)) return null;
  const exhibition = await Exhibition.findOne({ token, enabled: true }).lean();
  if (exhibition) return { exhibition, topicId: exhibition.topicId, legacy: false };
  const topic = await Topic.findOne({ 'gallery.token': token, 'gallery.enabled': true }).select('gallery').lean();
  if (!topic) return null;
  // Moved already, though removing it from the topic failed: the session's link may have changed since.
  if (await Exhibition.exists({ topicId: topic._id, legacyGallery: true })) return null;
  return {
    exhibition: { name: 'Phòng trưng bày', material: topic.gallery.material, resourceLabel: topic.gallery.resourceLabel, grading: {} },
    topicId: topic._id,
    legacy: true,
  };
}

/**
 * Reviews per session and form, for the editor's guard: Map(id → { survey, special }), each
 * { reviews, labels: [[name, reviews]] }.
 */
export async function exhibitionUsage(exhibitionIds) {
  const out = new Map();
  const blank = () => ({ survey: { reviews: 0, labels: new Map() }, special: { reviews: 0, labels: new Map() } });
  for (const id of exhibitionIds) out.set(String(id), blank());
  if (!exhibitionIds.length) return out;
  const reviews = await ExhibitionReview.find({ exhibitionId: { $in: exhibitionIds }, 'scores.0': { $exists: true } })
    .select('exhibitionId form scores.label')
    .lean();
  for (const review of reviews) {
    const usage = out.get(String(review.exhibitionId));
    if (!usage) continue;
    const side = usage[review.form === 'special' ? 'special' : 'survey'];
    side.reviews += 1;
    for (const label of new Set((review.scores || []).map((s) => s?.label ?? ''))) {
      side.labels.set(label, (side.labels.get(label) || 0) + 1);
    }
  }
  const plain = (side) => ({ reviews: side.reviews, labels: [...side.labels] });
  for (const [id, usage] of out) out.set(id, { survey: plain(usage.survey), special: plain(usage.special) });
  return out;
}

/**
 * A teacher's grading settings for a session: { grading } or { error }. Weights from 0 to 1000;
 * evaluators' emails in lower case; every form in use has named items with different names.
 */
export function readGrading(value) {
  if (!isObject(value)) return { error: BAD_INPUT };
  const special = value.specialEvaluationConfig ?? {};
  if (!isObject(special)) return { error: BAD_INPUT };
  const survey = value.surveyQuestions ?? [];
  const specialQuestions = special.surveyQuestions ?? [];
  for (const list of [survey, specialQuestions]) {
    if (!Array.isArray(list) || list.length > QUESTIONS_MAX || !list.every(isObject)) return { error: BAD_INPUT };
  }
  const weight = (w) => (w === undefined ? 1 : typeof w === 'number' && Number.isFinite(w) && w >= 0 && w <= 1000 ? w : null);
  const surveyWeight = weight(value.surveyWeight);
  const specialWeight = weight(special.weight);
  if (surveyWeight === null || specialWeight === null) return { error: 'Trọng số phải là một số từ 0 đến 1000.' };
  for (const flag of [value.allowGuest, special.enabled]) {
    if (flag !== undefined && typeof flag !== 'boolean') return { error: BAD_INPUT };
  }
  const emails = special.evaluatorEmails;
  if (emails !== undefined && typeof emails !== 'string' && !(Array.isArray(emails) && emails.every((e) => typeof e === 'string'))) {
    return { error: BAD_INPUT };
  }
  const grading = {
    surveyQuestions: survey,
    surveyWeight,
    allowGuest: value.allowGuest === true,
    specialEvaluationConfig: {
      enabled: special.enabled === true,
      weight: specialWeight,
      evaluatorEmails: cleanEmails(emails),
      surveyQuestions: specialQuestions,
    },
  };
  const problems = [
    ...formProblems(FORM_TITLES.survey, survey),
    ...(grading.specialEvaluationConfig.enabled ? formProblems(FORM_TITLES.special, specialQuestions) : []),
  ];
  if (problems.length) return { error: problems.join(' ') };
  return { grading };
}

/**
 * A teacher's session fields other than grading: { set, unset } or { error }. `partial` (an edit)
 * reads only the fields sent; a new session needs a name. `topic` needs resourceRequirements.
 */
export function readExhibitionFields(body, topic, { partial }) {
  const set = {};
  const unset = {};
  const has = (key) => body[key] !== undefined;
  if (!partial || has('name')) {
    if (typeof body.name !== 'string' || !body.name.trim()) return { error: 'Hãy đặt tên cho phiên triển lãm.' };
    if (body.name.trim().length > EXHIBITION_NAME_MAX) return { error: `Tên phiên dài quá ${EXHIBITION_NAME_MAX} ký tự.` };
    set.name = body.name.trim();
  }
  if (has('enabled')) {
    if (typeof body.enabled !== 'boolean') return { error: BAD_INPUT };
    set.enabled = body.enabled;
  }
  if (!partial || has('material')) {
    const material = body.material ?? DEFAULT_GALLERY_MATERIAL;
    if (!GALLERY_MATERIAL_KINDS.includes(material)) return { error: 'Không có loại tài liệu này.' };
    set.material = material;
    if (material === 'resource') {
      // One of the topic's own items, by the name students see.
      if (typeof body.resourceLabel !== 'string' || !topic.resourceRequirements?.some((r) => r.label === body.resourceLabel)) {
        return { error: 'Không có mục này trong “Mục sinh viên cần nộp”.' };
      }
      set.resourceLabel = body.resourceLabel;
    } else if (partial) {
      unset.resourceLabel = 1;
    }
  }
  for (const key of ['startAt', 'endAt']) {
    if (!has(key)) continue;
    if (body[key] === null || body[key] === '') {
      if (partial) unset[key] = 1;
      continue;
    }
    const at = typeof body[key] === 'string' ? new Date(body[key]) : null;
    if (!at || !Number.isFinite(at.getTime())) return { error: 'Thời gian chấm không hợp lệ.' };
    set[key] = at;
  }
  return { set, unset };
}

/** The scoring time after an edit, checked: an end before the start would never open. */
export function windowProblem(saved, set, unset) {
  const pick = (key) => (key in set ? set[key] : key in unset ? null : saved?.[key] || null);
  const start = pick('startAt');
  const end = pick('endAt');
  if (start && end && new Date(end).getTime() <= new Date(start).getTime()) {
    return 'Giờ kết thúc chấm phải sau giờ bắt đầu.';
  }
  return null;
}

/**
 * What a session's score sheet is made of: the topic's groups and every review of the session,
 * newest change last.
 */
export async function resultsData(topic, exhibition) {
  const [projects, reviews] = await Promise.all([
    ProjectSubmission.find({ topicId: topic._id }).select('projectName groupNumber groupName').lean(),
    ExhibitionReview.find({ exhibitionId: exhibition._id })
      .select('projectId form reviewerName reviewerEmail userType scores createdAt updatedAt enteredBy')
      .lean(),
  ]);
  reviews.sort((a, b) => new Date(a.updatedAt || 0) - new Date(b.updatedAt || 0));
  return { projects, reviews };
}

/** A session as the teacher's page gets it. */
export function teacherView(exhibition, usage) {
  return {
    id: String(exhibition._id),
    name: exhibition.name,
    enabled: exhibition.enabled === true,
    token: exhibition.token,
    material: exhibition.material || DEFAULT_GALLERY_MATERIAL,
    resourceLabel: exhibition.resourceLabel || '',
    startAt: exhibition.startAt || null,
    endAt: exhibition.endAt || null,
    grading: exhibition.grading || {},
    legacyGallery: exhibition.legacyGallery === true,
    createdAt: exhibition.createdAt || null,
    updatedAt: exhibition.updatedAt || null,
    usage: usage || { survey: { reviews: 0, labels: [] }, special: { reviews: 0, labels: [] } },
  };
}
