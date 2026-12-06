import { NextResponse } from 'next/server';
import { connectToDB } from '@/lib/db';
import Exhibition from '@/models/Exhibition';
import ExhibitionReview from '@/models/ExhibitionReview';
import { checkExhibitionEdit } from '@/lib/exhibitions';
import {
  exhibitionUsage,
  fail,
  newToken,
  readExhibitionFields,
  readGrading,
  teacherTopic,
  teacherView,
  topicExhibition,
  windowProblem,
} from '@/lib/exhibitionServer';

// One exhibition session of a topic (src/lib/exhibitions.js). The topic's owner only.
//
// PUT    { name?, enabled?, material?, resourceLabel?, startAt?, endAt?, grading? }: change the
//        fields sent. `grading` replaces both forms and the weights; once a form has reviews,
//        what would move their scores is refused (409) and renamed items take their scores along,
//        as in the live session (src/lib/rubricGuard.js).
// POST   a new link; the old one stops working at once.
// DELETE the session and every score given in it.
// All but DELETE answer { exhibition }, as the list does.

const readBody = async (request) => {
  try {
    const body = await request.json();
    return body && typeof body === 'object' && !Array.isArray(body) ? body : null;
  } catch {
    return null;
  }
};

const answer = async (exhibition) => {
  const usage = await exhibitionUsage([exhibition._id]);
  return NextResponse.json({ exhibition: teacherView(exhibition, usage.get(String(exhibition._id))) });
};

export async function PUT(request, { params }) {
  const body = await readBody(request);
  if (!body) return fail(400, 'Dữ liệu không đúng định dạng.');

  try {
    await connectToDB();
    const { topic, error } = await teacherTopic(params, { write: true, select: 'resourceRequirements' });
    if (error) return error;
    const { exId } = await params;
    const found = await topicExhibition(topic, exId);
    if (found.error) return found.error;
    const saved = found.exhibition;

    const fields = readExhibitionFields(body, topic, { partial: true });
    if (fields.error) return fail(400, fields.error);
    const { set, unset } = fields;
    const problem = windowProblem(saved, set, unset);
    if (problem) return fail(400, problem);

    let renames = [];
    if (body.grading !== undefined) {
      const read = readGrading(body.grading);
      if (read.error) return fail(400, read.error);
      const usage = (await exhibitionUsage([saved._id])).get(String(saved._id));
      const check = checkExhibitionEdit(saved.grading, read.grading, usage);
      if (check.refused.length) return fail(409, check.refused.join(' '), { refused: check.refused });
      renames = check.renames;
      set.grading = read.grading;
    }
    if (!Object.keys(set).length && !Object.keys(unset).length) return fail(400, 'Không có thay đổi nào.');
    set.updatedAt = new Date();

    // Scores follow renamed items, in the reviews given with that form. A new name that already
    // has scores is refused above, so no two names merge.
    const renameScores = (from, to, form) => ExhibitionReview.updateMany(
      { exhibitionId: saved._id, form, 'scores.label': from },
      { $set: { 'scores.$[s].label': to } },
      { arrayFilters: [{ 's.label': from }] }
    );

    // Reviews first, then the session. If the session is not saved, the names go back, so the
    // reviews keep matching the session as it is stored.
    const renamed = [];
    let updated = null;
    try {
      for (const r of renames) {
        await renameScores(r.from, r.to, r.form);
        renamed.push(r);
      }
      const update = Object.keys(unset).length ? { $set: set, $unset: unset } : { $set: set };
      updated = await Exhibition.findOneAndUpdate({ _id: saved._id, topicId: topic._id }, update, { new: true, runValidators: true }).lean();
    } finally {
      if (!updated) {
        for (const r of renamed.reverse()) {
          await renameScores(r.to, r.from, r.form).catch((err) => console.error('Could not put back a renamed score name:', err));
        }
      }
    }
    if (!updated) return fail(404, 'Không tìm thấy phiên triển lãm.');
    return answer(updated);
  } catch (err) {
    if (err?.name === 'ValidationError' || err?.name === 'CastError') return fail(400, 'Dữ liệu không hợp lệ.');
    console.error('Exhibition update error:', err);
    return fail(500, 'Lỗi máy chủ. Vui lòng thử lại.');
  }
}

export async function POST(_request, { params }) {
  try {
    await connectToDB();
    const { topic, error } = await teacherTopic(params, { write: true });
    if (error) return error;
    const { exId } = await params;
    const found = await topicExhibition(topic, exId);
    if (found.error) return found.error;

    const updated = await Exhibition.findOneAndUpdate(
      { _id: found.exhibition._id, topicId: topic._id },
      { $set: { token: newToken(), updatedAt: new Date() } },
      { new: true }
    ).lean();
    if (!updated) return fail(404, 'Không tìm thấy phiên triển lãm.');
    return answer(updated);
  } catch (err) {
    console.error('Exhibition link error:', err);
    return fail(500, 'Lỗi máy chủ. Vui lòng thử lại.');
  }
}

export async function DELETE(_request, { params }) {
  try {
    await connectToDB();
    const { topic, error } = await teacherTopic(params, { write: true });
    if (error) return error;
    const { exId } = await params;
    const found = await topicExhibition(topic, exId);
    if (found.error) return found.error;

    // The session first, so its page closes at once; then its scores.
    await Exhibition.deleteOne({ _id: found.exhibition._id, topicId: topic._id });
    const { deletedCount } = await ExhibitionReview.deleteMany({ exhibitionId: found.exhibition._id });
    return NextResponse.json({ ok: true, deletedReviews: deletedCount || 0 });
  } catch (err) {
    console.error('Exhibition delete error:', err);
    return fail(500, 'Lỗi máy chủ. Vui lòng thử lại.');
  }
}
