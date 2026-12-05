import { NextResponse } from 'next/server';
import mongoose from 'mongoose';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/app/api/auth/[...nextauth]/route';
import { connectToDB } from '@/lib/db';
import Topic from '@/models/Topic';
import { scoreUsage } from '@/lib/scoreUsage';

export const dynamic = 'force-dynamic';

/**
 * How many reviews each name of the topic's scoring forms has, for the rubric editor: it locks
 * what would move scores already given and shows how many reviews a rename carries along
 * (src/lib/rubricGuard.js). The topic's owner only, like saving the topic.
 */
export async function GET(_req, { params }) {
  const session = await getServerSession(authOptions);
  if (!session?.user || (session.user.role !== 'teacher' && session.user.role !== 'admin')) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const { id } = await params;
  if (!mongoose.isValidObjectId(id)) {
    return NextResponse.json({ error: 'Topic not found' }, { status: 404 });
  }

  await connectToDB();
  if (!(await Topic.exists({ _id: id, teacherId: session.user.id }))) {
    return NextResponse.json({ error: 'Topic not found' }, { status: 404 });
  }

  return NextResponse.json(await scoreUsage(id), { headers: { 'Cache-Control': 'no-store' } });
}
