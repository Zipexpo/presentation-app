import mongoose from 'mongoose';
import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/app/api/auth/[...nextauth]/route';
import { connectToDB } from '@/lib/db';
import ProjectSubmission from '@/models/ProjectSubmission';
import ExhibitionReview from '@/models/ExhibitionReview';
import Topic from '@/models/Topic';
import { graderHash } from '@/lib/paper/sheet';
import {
  NOT_OWNER,
  NOT_YOUR_SHEET,
  SHEET_MISMATCH,
  enteredByOf,
  isTopicOwner,
  lowerEmail,
  ownSheet,
  proxyTarget,
  sheetGraderCode,
  validEmail,
} from '@/lib/paperProxy';
import {
  FORM_TITLES,
  GUEST_NAME_MAX,
  TEXT_ANSWER_MAX,
  answerRules,
  formQuestions,
  graderForm,
  hasQuestions,
  windowState,
} from '@/lib/exhibitions';
import { exhibitionByToken } from '@/lib/exhibitionServer';

// Scoring in an exhibition session (src/lib/exhibitions.js), from its public page.
//
// GET  ?guestId=  the form this grader uses and their own scores so far:
//      { now, state, form: 'survey' | 'special' | null, reason, title, questions, grader, mine }.
//      `reason` says why there is no form: 'none' (nothing to score here), 'signin' (guests may
//      not score), 'empty' (the grader's form has no questions yet).
// POST { projectId, scores: [{ label, score, textValue? }], guestId?, reviewerName? }: saves this
//      grader's scores for one group, replacing earlier ones. Only while the session's scoring time
//      is open. Every answer must belong to the grader's form (409 form_changed otherwise: the
//      page reloads the form), every answer that carries points must be there (400 incomplete),
//      and no score may go beyond what the item allows.
// The form is decided here, never by the page: designated evaluators get the special form.
//
// Paper sheets (src/app/paper, src/lib/paperProxy.js) also send { paper: true, sheetGrader }: a
// sheet printed for a grader is saved by that grader, or entered for them by the topic's teacher
// with { onBehalfOf: email }. The teacher may enter paper sheets outside the scoring time too; GET
// says `owner: true` to them.

export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'no-store' };
const reply = (body, status = 200) => NextResponse.json(body, { status, headers: NO_STORE });
const fail = (status, error, extra) => reply({ error, ...extra }, status);

// Ids the page makes up for a guest (see the live page): letters, digits, _ and -.
const GUEST_ID = /^[A-Za-z0-9_-]{8,100}$/;

const CLOSED = {
  before: 'Chưa tới giờ chấm của phiên này.',
  after: 'Đã hết giờ chấm của phiên này.',
};

/** Who is asking: { signedIn, reviewerId, email, name, userType } or a guest with a valid id. */
async function grader(guestId) {
  const session = await getServerSession(authOptions);
  if (session?.user?.id && mongoose.isValidObjectId(session.user.id)) {
    return {
      signedIn: true,
      reviewerId: session.user.id,
      email: typeof session.user.email === 'string' ? session.user.email.trim().toLowerCase() : '',
      name: session.user.name || session.user.email || 'Người chấm',
      userType: session.user.role === 'teacher' || session.user.role === 'admin' ? 'teacher' : 'student',
    };
  }
  return { signedIn: false, guestId: typeof guestId === 'string' && GUEST_ID.test(guestId) ? guestId : null, userType: 'guest' };
}

const plainScores = (scores) => (scores || []).map((s) => ({
  label: s.label,
  score: typeof s.score === 'number' ? s.score : 0,
  ...(typeof s.textValue === 'string' ? { textValue: s.textValue } : {}),
}));

export async function GET(request, { params }) {
  const { token } = await params;
  try {
    await connectToDB();
    const found = await exhibitionByToken(token);
    if (!found) return fail(404, 'Not found');
    const { exhibition, legacy } = found;
    const now = Date.now();
    const state = legacy ? 'open' : windowState(exhibition, now);
    const base = { now, state, form: null, reason: 'none', title: null, questions: [], grader: null, mine: {} };
    if (legacy) return reply(base);

    const who = await grader(new URL(request.url).searchParams.get('guestId'));
    const owner = who.signedIn ? Boolean(await Topic.exists({ _id: found.topicId, teacherId: who.reviewerId })) : false;
    const form = graderForm(exhibition.grading, who);
    if (!form) {
      return reply({ ...base, owner, reason: hasQuestions(formQuestions(exhibition.grading, 'survey')) ? 'signin' : 'none' });
    }
    const questions = formQuestions(exhibition.grading, form);
    const answer = {
      ...base,
      owner,
      form,
      reason: hasQuestions(questions) ? null : 'empty',
      title: FORM_TITLES[form],
      questions,
      grader: who.signedIn ? { name: who.name, guest: false } : { name: null, guest: true },
    };

    const mine = {};
    if (who.signedIn || who.guestId) {
      const reviews = await ExhibitionReview.find({
        exhibitionId: exhibition._id,
        ...(who.signedIn ? { reviewerId: who.reviewerId } : { guestId: who.guestId }),
      }).select('projectId form scores reviewerName updatedAt').lean();
      for (const r of reviews) {
        mine[String(r.projectId)] = { form: r.form, scores: plainScores(r.scores), updatedAt: r.updatedAt || null, name: r.reviewerName || null };
      }
    }
    return reply({ ...answer, mine });
  } catch (err) {
    console.error('Exhibition scores error:', err);
    return fail(500, 'Lỗi máy chủ. Vui lòng thử lại.');
  }
}

export async function POST(request, { params }) {
  const { token } = await params;
  let body;
  try {
    body = await request.json();
  } catch {
    return fail(400, 'Dữ liệu không đúng định dạng.');
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return fail(400, 'Dữ liệu không đúng định dạng.');

  try {
    await connectToDB();
    const found = await exhibitionByToken(token);
    if (!found) return fail(404, 'Không mở được phiên triển lãm này.');
    const { exhibition, legacy } = found;
    if (legacy) return fail(403, 'Phiên này không có chấm điểm.', { code: 'no_form' });

    const who = await grader(body.guestId);
    let owner = null;
    const isOwner = async () => {
      if (owner === null) {
        const topic = who.signedIn ? await Topic.findById(found.topicId).select('teacherId').lean() : null;
        owner = isTopicOwner(topic, who.reviewerId);
      }
      return owner;
    };

    // A paper sheet printed for a grader: theirs to save, or the topic's teacher's to enter for them.
    const code = sheetGraderCode(body.sheetGrader);
    if (code === null) return fail(400, 'Dữ liệu không đúng định dạng.');
    let proxy = null; // the grader whose sheet the topic's teacher enters
    if (body.onBehalfOf !== undefined && body.onBehalfOf !== null) {
      const email = lowerEmail(body.onBehalfOf);
      if (!who.signedIn) return fail(401, 'Hãy đăng nhập để chấm điểm.', { code: 'signin' });
      if (!validEmail(email)) return fail(400, 'Email người chấm không hợp lệ.');
      if (!(await isOwner())) return fail(403, NOT_OWNER, { code: 'not_owner' });
      if (code && graderHash(email) !== code) return fail(400, SHEET_MISMATCH, { code: 'grader_mismatch' });
      if (email !== who.email) proxy = email;
    }
    if (!proxy && !(code ? who.signedIn && ownSheet(code, who.email) : true)) {
      return fail(403, NOT_YOUR_SHEET, { code: 'not_your_sheet' });
    }

    // The scoring time binds graders. The topic's teacher may still enter the paper sheets they
    // collected after it.
    const state = windowState(exhibition);
    if (state !== 'open' && !(body.paper === true && (await isOwner()))) return fail(403, CLOSED[state], { code: 'closed', state });

    const form = graderForm(exhibition.grading, proxy ? { signedIn: true, email: proxy } : who);
    if (!form) {
      return proxy
        ? fail(403, 'Người chấm này không có bảng chấm trong phiên.', { code: 'no_form' })
        : fail(401, 'Hãy đăng nhập để chấm điểm.', { code: 'signin' });
    }
    let reviewerName = who.name;
    if (!who.signedIn) {
      if (!who.guestId) return fail(400, 'Thiếu mã khách. Tải lại trang rồi thử lại.');
      reviewerName = typeof body.reviewerName === 'string' ? body.reviewerName.trim().slice(0, GUEST_NAME_MAX) : '';
      if (!reviewerName) return fail(400, 'Hãy nhập tên của bạn trước khi gửi điểm.', { code: 'name' });
    }

    const questions = formQuestions(exhibition.grading, form);
    if (!hasQuestions(questions)) return fail(403, 'Bảng chấm của phiên này chưa có câu hỏi.', { code: 'no_form' });

    const { projectId, scores } = body;
    if (typeof projectId !== 'string' || !mongoose.isValidObjectId(projectId) ||
      !(await ProjectSubmission.exists({ _id: projectId, topicId: found.topicId }))) {
      return fail(404, 'Không tìm thấy nhóm này trong phiên triển lãm.');
    }

    // The answers: each under a name of the grader's form, once, within what the item allows.
    if (!Array.isArray(scores) || scores.length > 500) return fail(400, 'Dữ liệu không đúng định dạng.');
    const rules = answerRules(questions);
    const seen = new Set();
    const clean = [];
    for (const s of scores) {
      if (!s || typeof s !== 'object' || typeof s.label !== 'string') return fail(400, 'Dữ liệu không đúng định dạng.');
      const rule = rules.get(s.label);
      if (!rule) {
        return fail(409, 'Bảng chấm vừa được giảng viên thay đổi. Kiểm tra lại điểm rồi gửi lại.', { code: 'form_changed' });
      }
      if (seen.has(s.label)) return fail(400, 'Dữ liệu không đúng định dạng.');
      seen.add(s.label);
      if (rule.text) {
        if (s.textValue == null || s.textValue === '') continue;
        if (typeof s.textValue !== 'string' || s.textValue.length > TEXT_ANSWER_MAX) {
          return fail(400, `Câu trả lời dài quá ${TEXT_ANSWER_MAX} ký tự.`);
        }
        if (!s.textValue.trim()) continue;
        clean.push({ label: s.label, score: 0, textValue: s.textValue });
        continue;
      }
      if (typeof s.score !== 'number' || !Number.isFinite(s.score) || s.score < rule.lo - 1e-6 || s.score > rule.hi + 1e-6) {
        return fail(400, `Điểm của “${s.label}” không hợp lệ.`);
      }
      clean.push({ label: s.label, score: s.score });
    }
    const missing = [...rules].filter(([key, rule]) => rule.required && !seen.has(key)).map(([key]) => key);
    if (missing.length) {
      return fail(400, `Còn ${missing.length} mục chưa chấm.`, { code: 'incomplete', missing });
    }
    if (!clean.length) return fail(400, 'Chưa có câu trả lời nào để gửi.');

    const filter = { exhibitionId: exhibition._id, projectId };
    const now = new Date();
    let update;
    if (proxy) {
      // The named grader's review, with who entered it: under their account, or under their email
      // until they first sign in.
      const target = await proxyTarget(proxy);
      // A sheet printed with another address of the teacher's own account is their own review.
      const own = String(target.account?._id ?? '') === String(who.reviewerId);
      Object.assign(filter, target.filter);
      reviewerName = target.name;
      update = {
        $set: {
          topicId: found.topicId,
          form,
          reviewerName,
          userType: target.userType,
          scores: clean,
          updatedAt: now,
          reviewerEmail: own ? who.email : proxy,
          ...(own ? {} : { enteredBy: enteredByOf({ id: who.reviewerId, name: who.name, email: who.email }, now) }),
        },
        $setOnInsert: { createdAt: now },
        ...(own ? { $unset: { enteredBy: 1 } } : {}),
      };
    } else {
      if (who.signedIn) filter.reviewerId = who.reviewerId;
      else filter.guestId = who.guestId;
      update = {
        $set: {
          topicId: found.topicId,
          form,
          reviewerName,
          userType: who.userType,
          scores: clean,
          updatedAt: now,
          ...(who.signedIn && who.email ? { reviewerEmail: who.email } : {}),
        },
        $setOnInsert: { createdAt: now },
        // Saved by the grader now: no longer a sheet the topic's teacher entered for them.
        ...(who.signedIn ? { $unset: { enteredBy: 1 } } : {}),
      };
    }
    let saved;
    try {
      saved = await ExhibitionReview.findOneAndUpdate(filter, update, { upsert: true, new: true }).lean();
    } catch (err) {
      // Two saves of one grader crossed: the other one made the review, so update it.
      if (err?.code !== 11000) throw err;
      saved = await ExhibitionReview.findOneAndUpdate(filter, update, { new: true }).lean();
    }
    if (!saved) return fail(500, 'Lỗi máy chủ. Vui lòng thử lại.');
    return reply({
      ok: true,
      review: { projectId, form, scores: plainScores(saved.scores), updatedAt: saved.updatedAt || now, name: reviewerName },
    });
  } catch (err) {
    console.error('Exhibition score save error:', err);
    return fail(500, 'Lỗi máy chủ. Vui lòng thử lại.');
  }
}
