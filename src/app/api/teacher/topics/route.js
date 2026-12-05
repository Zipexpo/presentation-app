import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/app/api/auth/[...nextauth]/route';
import { connectToDB } from '@/lib/db';
import Topic from '@/models/Topic';
import Class from '@/models/Class';

async function requireTeacher() {
  const session = await getServerSession(authOptions);
  if (!session?.user || (session.user.role !== 'teacher' && session.user.role !== 'admin')) {
    return null;
  }
  return session;
}

export async function GET() {
  const session = await requireTeacher();
  if (!session) {
    return NextResponse.json({ error: 'Bạn không có quyền thực hiện thao tác này.' }, { status: 403 });
  }

  await connectToDB();
  const topics = await Topic.find(
    {
      $or: [
        { teacherId: session.user.id },
        { invitedTeachers: session.user.email }
      ]
    },
    'title description submissionDeadline presentationDate createdAt teacherId invitedTeachers'
  )
    .sort({ createdAt: -1 })
    .lean();

  return NextResponse.json(topics);
}

export async function POST(request) {
  const session = await requireTeacher();
  if (!session) {
    return NextResponse.json({ error: 'Bạn không có quyền thực hiện thao tác này.' }, { status: 403 });
  }

  try {
    const { title, description, submissionDeadline, presentationDate, submissionConfig, classId } =
      await request.json();

    if (!title || !description || !submissionDeadline || !presentationDate) {
      return NextResponse.json(
        { error: 'Vui lòng điền đủ các trường bắt buộc.' },
        { status: 400 }
      );
    }

    await connectToDB();

    // Same rule as editing a topic: only one of the teacher's own classes (admins: any).
    if (classId && session.user.role !== 'admin' && !(await Class.exists({ _id: classId, teacherId: session.user.id }))) {
      return NextResponse.json({ error: 'Không tìm thấy lớp học.' }, { status: 404 });
    }

    const topic = await Topic.create({
      title,
      description,
      teacherId: session.user.id,
      submissionDeadline: new Date(submissionDeadline),
      presentationDate: new Date(presentationDate),
      submissionConfig: submissionConfig || {},
      classId: classId || undefined,
      presentationConfig: {
        gradingType: 'survey',
        surveyQuestions: [],
        gradingRubric: [],
        surveyWeight: 1,
        specialEvaluationConfig: {
          enabled: false,
          weight: 1,
          evaluatorEmails: [],
          surveyQuestions: []
        },
        durationPerProject: 10,
        questionDuration: 5,
        breakDuration: 2
      }
    });

    return NextResponse.json(topic.toObject(), { status: 201 });
  } catch (error) {
    console.error('Error creating topic:', error);
    // The raw message (Mongoose's, in English) is only logged.
    return NextResponse.json({ error: 'Không tạo được chủ đề. Vui lòng thử lại.' }, { status: 500 });
  }
}


