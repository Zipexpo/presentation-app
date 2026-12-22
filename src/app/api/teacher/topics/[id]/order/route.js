import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/app/api/auth/[...nextauth]/route';
import { connectToDB } from '@/lib/db';
import Topic from '@/models/Topic';
import ProjectSubmission from '@/models/ProjectSubmission';

const isId = (v) => typeof v === 'string' && /^[0-9a-f]{24}$/i.test(v);

// Saves the order groups present in (src/lib/presentationOrder.js), set by shuffling or dragging the
// playlist on the presentation page. Only the topic's own teacher, like the presentation controls
// next door. `order` lists project ids; an empty list goes back to group-number order.
export async function PUT(request, { params }) {
  const session = await getServerSession(authOptions);
  if (!session?.user || (session.user.role !== 'teacher' && session.user.role !== 'admin')) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const { id } = await params;
  if (!isId(id)) {
    return NextResponse.json({ error: 'Topic not found' }, { status: 404 });
  }

  const body = await request.json().catch(() => null);
  const order = body?.order;
  if (!Array.isArray(order) || order.length > 1000 || !order.every(isId)) {
    return NextResponse.json({ error: 'Thứ tự trình bày không hợp lệ.' }, { status: 400 });
  }

  await connectToDB();

  const topic = await Topic.findOne({ _id: id, teacherId: session.user.id }).select('_id').lean();
  if (!topic) {
    return NextResponse.json({ error: 'Topic not found' }, { status: 404 });
  }

  // Only this topic's groups, each once.
  const own = new Set(
    (await ProjectSubmission.find({ topicId: id }).select('_id').lean()).map((p) => String(p._id))
  );
  const saved = [...new Set(order.map((v) => v.toLowerCase()))].filter((v) => own.has(v));

  await Topic.updateOne({ _id: id, teacherId: session.user.id }, { $set: { presentationOrder: saved } });

  return NextResponse.json({ order: saved });
}
