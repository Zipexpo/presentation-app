import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/app/api/auth/[...nextauth]/route';
import { connectToDB } from '@/lib/db';
import Topic from '@/models/Topic';
import ProjectSubmission from '@/models/ProjectSubmission';
import PeerReview from '@/models/PeerReview';
import ExhibitionReview from '@/models/ExhibitionReview';
import { exhibitionByToken } from '@/lib/exhibitionServer';
import { formQuestions, graderForm, gradingSettings } from '@/lib/exhibitions';
import { liveGraderForm } from '@/lib/paper/forms';
import { graderHash } from '@/lib/paper/sheet';
import {
  NOT_OWNER,
  SHEET_MISMATCH,
  accountByEmail,
  graderCandidates,
  isTopicOwner,
  lowerEmail,
  savedBy,
  sheetGraderCode,
  validEmail,
} from '@/lib/paperProxy';

// POST { kind: 'live', topicId } or { kind: 'exhibition', token }, with { projectId, form, code,
// email? }: who a paper sheet printed for another grader belongs to, for the topic's teacher, so the
// photo page (src/app/paper) can enter it for them (src/lib/paperProxy.js). Anyone else gets 403
// { code: 'not_owner' }: they save only the sheets printed with their own name.
//
// Answers { questions, graders: [{ email, name, account, form, saved }] }:
// - questions: an exhibition sheet's form (a live sheet's comes with the live page's config), so
//   the page can lay the sheet out without being one of its graders;
// - graders: the emails the sheet's code is made from, among the session's designated evaluators,
//   the teachers the topic is shared with and teachers' accounts; with `email`, just that one, or
//   400 { code: 'mismatch' } when the sheet was not printed for it. For each: whether they have an
//   account, the form they score with in this session ('survey' | 'criteria' | 'special', or null
//   for none), and their review of the group so far ({ at, by: 'grader' | 'you' | 'other', byName }).

const NO_STORE = { 'Cache-Control': 'no-store' };
const reply = (body, status = 200) => NextResponse.json(body, { status, headers: NO_STORE });
const fail = (status, error, extra) => reply({ error, ...extra }, status);
const HEX24 = /^[0-9a-f]{24}$/i;
const FORMS = new Set(['survey', 'criteria', 'special']);
const BAD = 'Dữ liệu không đúng định dạng.';

export async function POST(request) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return fail(401, 'Phiên đăng nhập đã hết. Đăng nhập lại rồi thử lại.');
  let body;
  try {
    body = await request.json();
  } catch {
    return fail(400, BAD);
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return fail(400, BAD);
  const code = sheetGraderCode(body.code);
  if (!code) return fail(400, BAD);
  if (typeof body.projectId !== 'string' || !HEX24.test(body.projectId) || !FORMS.has(body.form)) return fail(400, BAD);
  let typed = null;
  if (body.email !== undefined) {
    typed = lowerEmail(body.email);
    if (!validEmail(typed)) return fail(400, 'Email không hợp lệ.', { code: 'email' });
    if (graderHash(typed) !== code) return fail(400, SHEET_MISMATCH, { code: 'mismatch' });
  }

  try {
    await connectToDB();
    let topic;
    let evaluators = [];
    let questions = null;
    let formOf;
    let reviewOf;
    if (body.kind === 'live') {
      if (typeof body.topicId !== 'string' || !HEX24.test(body.topicId)) return fail(400, BAD);
      topic = await Topic.findById(body.topicId).select('teacherId invitedTeachers presentationConfig').lean();
      if (!topic) return fail(404, 'Không tìm thấy chủ đề ghi trên phiếu.');
      if (!isTopicOwner(topic, session.user.id)) return fail(403, NOT_OWNER, { code: 'not_owner' });
      const config = topic.presentationConfig || {};
      const special = config.specialEvaluationConfig;
      evaluators = special?.enabled ? special.evaluatorEmails || [] : [];
      formOf = (email) => liveGraderForm(config, email).form;
      reviewOf = (match) => PeerReview.findOne({ topicId: topic._id, projectId: body.projectId, 'scores.0': { $exists: true }, $or: match })
        .select('updatedAt createdAt enteredBy')
        .lean();
    } else if (body.kind === 'exhibition') {
      const found = await exhibitionByToken(body.token);
      if (!found) return fail(404, 'Phiên triển lãm ghi trên phiếu không còn mở.');
      topic = await Topic.findById(found.topicId).select('teacherId invitedTeachers').lean();
      if (!topic || !isTopicOwner(topic, session.user.id)) return fail(403, NOT_OWNER, { code: 'not_owner' });
      if (found.legacy || body.form === 'criteria') return fail(403, 'Phiên này không có chấm điểm.');
      const { grading } = found.exhibition;
      const special = gradingSettings(grading).specialEvaluationConfig;
      evaluators = special.enabled ? special.evaluatorEmails : [];
      questions = formQuestions(grading, body.form);
      formOf = (email) => graderForm(grading, { signedIn: true, email });
      reviewOf = (match) => ExhibitionReview.findOne({ exhibitionId: found.exhibition._id, projectId: body.projectId, $or: match })
        .select('updatedAt createdAt enteredBy')
        .lean();
    } else {
      return fail(400, BAD);
    }
    if (!(await ProjectSubmission.exists({ _id: body.projectId, topicId: topic._id }))) {
      return fail(404, 'Nhóm ghi trên phiếu không còn trong chủ đề này.');
    }

    const emails = typed ? [typed] : await graderCandidates(code, { evaluators, invited: topic.invitedTeachers || [] });
    const graders = [];
    for (const email of emails) {
      const account = await accountByEmail(email);
      const review = await reviewOf([...(account ? [{ reviewerId: account._id }] : []), { pendingEmail: email }]);
      graders.push({
        email,
        name: String(account?.name ?? '').trim(),
        account: Boolean(account),
        form: formOf(email) || null,
        saved: savedBy(review, session.user.id),
      });
    }
    return reply({ questions, graders });
  } catch (err) {
    console.error('Paper graders error:', err);
    return fail(500, 'Lỗi máy chủ. Vui lòng thử lại.');
  }
}
