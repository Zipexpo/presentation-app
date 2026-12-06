import { NextResponse } from 'next/server';
import { connectToDB } from '@/lib/db';
import Exhibition from '@/models/Exhibition';
import { EXHIBITIONS_PER_TOPIC } from '@/lib/exhibitions';
import {
  exhibitionUsage,
  fail,
  moveOldGallery,
  newToken,
  readExhibitionFields,
  readGrading,
  teacherTopic,
  teacherView,
  windowProblem,
} from '@/lib/exhibitionServer';

// A topic's exhibition sessions (src/lib/exhibitions.js), for the topic page.
//
// GET   the sessions, oldest first, each with how many reviews each of its forms has (the editor
//       locks what would move scores already given). The topic's owner, teachers it is shared
//       with, and admins. The topic's first Phòng trưng bày becomes its first session here.
// POST  { name, material, resourceLabel?, startAt?, endAt?, grading?, enabled? }: a new session,
//       closed unless `enabled`. The owner only.

export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'no-store' };

export async function GET(_request, { params }) {
  try {
    await connectToDB();
    const { topic, isOwner, error } = await teacherTopic(params, { select: 'gallery' });
    if (error) return error;

    await moveOldGallery(topic);
    const exhibitions = await Exhibition.find({ topicId: topic._id }).sort({ createdAt: 1 }).lean();
    exhibitions.sort((a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0));
    const usage = await exhibitionUsage(exhibitions.map((e) => e._id));
    return NextResponse.json(
      { isOwner, exhibitions: exhibitions.map((e) => teacherView(e, usage.get(String(e._id)))) },
      { headers: NO_STORE }
    );
  } catch (err) {
    console.error('Exhibitions list error:', err);
    return fail(500, 'Lỗi máy chủ. Vui lòng thử lại.');
  }
}

export async function POST(request, { params }) {
  let body;
  try {
    body = await request.json();
  } catch {
    return fail(400, 'Dữ liệu không đúng định dạng.');
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return fail(400, 'Dữ liệu không đúng định dạng.');

  try {
    await connectToDB();
    const { topic, error } = await teacherTopic(params, { write: true, select: 'resourceRequirements' });
    if (error) return error;

    const fields = readExhibitionFields(body, topic, { partial: false });
    if (fields.error) return fail(400, fields.error);
    const problem = windowProblem({}, fields.set, {});
    if (problem) return fail(400, problem);
    let grading = {};
    if (body.grading !== undefined) {
      const read = readGrading(body.grading);
      if (read.error) return fail(400, read.error);
      grading = read.grading;
    }

    if ((await Exhibition.countDocuments({ topicId: topic._id })) >= EXHIBITIONS_PER_TOPIC) {
      return fail(400, `Mỗi chủ đề có tối đa ${EXHIBITIONS_PER_TOPIC} phiên triển lãm.`);
    }

    const now = new Date();
    const created = await Exhibition.create({
      ...fields.set,
      topicId: topic._id,
      enabled: fields.set.enabled === true,
      token: newToken(),
      grading,
      createdAt: now,
      updatedAt: now,
    });
    return NextResponse.json({ exhibition: teacherView(created.toObject()) }, { status: 201 });
  } catch (err) {
    if (err?.name === 'ValidationError' || err?.name === 'CastError') return fail(400, 'Dữ liệu không hợp lệ.');
    console.error('Exhibition create error:', err);
    return fail(500, 'Lỗi máy chủ. Vui lòng thử lại.');
  }
}
