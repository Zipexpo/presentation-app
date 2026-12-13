import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/app/api/auth/[...nextauth]/route';
import { connectToDB } from '@/lib/db';
import Topic from '@/models/Topic';
import ProjectSubmission from '@/models/ProjectSubmission';
import Class from '@/models/Class';
import PeerReview from '@/models/PeerReview';
import { scoreKeyClashes } from '@/lib/rubricScoring';
import { checkScoringEdit } from '@/lib/rubricGuard';
import { scoreUsage } from '@/lib/scoreUsage';
import { liveFormFilter } from '@/lib/liveReviewForm';
import { publishTopicEvent } from '@/lib/realtimeServer';

async function requireTeacher() {
  const session = await getServerSession(authOptions);
  if (!session?.user || (session.user.role !== 'teacher' && session.user.role !== 'admin')) {
    return null;
  }
  return session;
}

export async function GET(_req, { params }) {
  const session = await requireTeacher();
  if (!session) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  await connectToDB();
  const { id } = await params;

  // Find topic first to check permissions (Owner OR Invited)
  const topic = await Topic.findById(id).lean();

  if (!topic) {
    return NextResponse.json({ error: 'Topic not found' }, { status: 404 });
  }

  // Check access
  const isOwner = topic.teacherId.toString() === session.user.id;
  const isInvited = topic.invitedTeachers?.includes(session.user.email);

  if (!isOwner && !isInvited) {
    // If not owner and not invited, deny.
    // NOTE: In future we might want Admin bypass? Currently Schema says teacherId required.
    // If Admin, maybe allow? existing code allowed admin in requireTeacher but tied find to teacherId.
    if (session.user.role !== 'admin') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
  }

  const projects = await ProjectSubmission.find(
    { topicId: id }
  )
    .sort({ submittedAt: 1 })
    .lean();

  return NextResponse.json({ topic, projects, isOwner });
}

export async function POST(request, { params }) {
  const session = await requireTeacher();
  if (!session) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  await connectToDB();
  const { id } = await params;

  const topic = await Topic.findOne({
    _id: id,
    teacherId: session.user.id,
  });

  if (!topic) {
    return NextResponse.json({ error: 'Topic not found' }, { status: 404 });
  }

  const { projectName, groupNumber } = await request.json();

  if (!projectName) {
    return NextResponse.json(
      { error: 'Project name is required' },
      { status: 400 }
    );
  }

  const project = await ProjectSubmission.create({
    topicId: topic._id,
    projectName,
    groupNumber,
    members: [],
  });

  return NextResponse.json(project, { status: 201 });
}

export async function PUT(request, { params }) {
  const session = await requireTeacher();
  if (!session) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const { id } = await params;
  const body = await request.json();
  const { title, description, submissionDeadline, presentationDate, submissionConfig, resourceRequirements, classId, presentationConfig } = body;

  // A review stores each score under the criterion's name, so two criteria with one name would
  // overwrite each other's score. The editor warns too; this is the rule.
  if (presentationConfig) {
    const clash = scoreKeyClashes(presentationConfig.surveyQuestions)[0]
      ?? scoreKeyClashes(presentationConfig.specialEvaluationConfig?.surveyQuestions)[0];
    if (clash !== undefined) {
      return NextResponse.json({ error: `Có hai tiêu chí cùng tên “${clash}”. Điểm được lưu theo tên tiêu chí nên chúng sẽ ghi đè điểm của nhau. Đổi tên một tiêu chí rồi lưu lại.` }, { status: 400 });
    }
  }

  await connectToDB();

  // Scores already given keep their meaning (src/lib/rubricGuard.js): a renamed criterion takes
  // its stored scores along, and edits that would move old scores against new ones are refused.
  let renames = [];
  let specialWasOn = false;
  if (presentationConfig) {
    const saved = await Topic.findOne({ _id: id, teacherId: session.user.id }).select('presentationConfig').lean();
    if (!saved) {
      return NextResponse.json({ error: 'Topic not found' }, { status: 404 });
    }
    const check = checkScoringEdit(saved.presentationConfig, presentationConfig, await scoreUsage(id));
    if (check.refused.length) {
      return NextResponse.json({ error: check.refused.join(' '), refused: check.refused }, { status: 409 });
    }
    renames = check.renames;
    specialWasOn = !!saved.presentationConfig?.specialEvaluationConfig?.enabled;
  }

  // Only one of the teacher's own classes (admins: any). The link decides who may submit, and
  // which topic's groups a Teamwo sync of that class mirrors.
  if (classId && session.user.role !== 'admin' && !(await Class.exists({ _id: classId, teacherId: session.user.id }))) {
    return NextResponse.json({ error: 'Class not found' }, { status: 404 });
  }

  // Construct update object to avoid overwriting with undefined or crashing on invalid dates
  const updateData = { updatedAt: new Date() };

  if (title !== undefined) updateData.title = title;
  if (description !== undefined) updateData.description = description;
  if (submissionDeadline) updateData.submissionDeadline = new Date(submissionDeadline);
  if (presentationDate) updateData.presentationDate = new Date(presentationDate);
  if (submissionConfig) updateData.submissionConfig = submissionConfig;
  if (resourceRequirements) updateData.resourceRequirements = resourceRequirements;
  if (presentationConfig) updateData.presentationConfig = presentationConfig;
  // "-- No Class Restriction --" sends '', which is no ObjectId (CastError): store null.
  if (classId !== undefined) updateData.classId = classId || null;
  if (body.invitedTeachers) updateData.invitedTeachers = body.invitedTeachers; // Allow updating invites

  // Stored scores follow renamed criteria. Which reviews: the ones the form scores, as the score
  // export reads them (src/lib/liveReviewForm.js). A new name that already has scores is refused
  // above, so no two names merge.
  const renameScores = (from, to, form) => PeerReview.updateMany(
    {
      topicId: id,
      ...liveFormFilter(form, specialWasOn),
      'scores.label': from,
    },
    { $set: { 'scores.$[s].label': to } },
    { arrayFilters: [{ 's.label': from }] }
  );

  // Reviews first, then the topic. If the topic is not saved, the names go back, so the reviews
  // keep matching the topic as it is stored.
  const renamed = [];
  let topic = null;
  try {
    for (const r of renames) {
      await renameScores(r.from, r.to, r.form);
      renamed.push(r);
    }
    topic = await Topic.findOneAndUpdate(
      { _id: id, teacherId: session.user.id },
      updateData,
      { new: true }
    );
  } finally {
    if (!topic) {
      for (const r of renamed.reverse()) {
        await renameScores(r.to, r.from, r.form).catch((err) => console.error('Could not put back a renamed score name:', err));
      }
    }
  }

  if (!topic) {
    return NextResponse.json({ error: 'Topic not found' }, { status: 404 });
  }

  // Open scoring pages reload the form now, not at their next 45 s check, so a grader does not
  // send scores under names that just changed.
  if (presentationConfig) await publishTopicEvent(id, 'state_changed', { action: 'config' });

  return NextResponse.json(topic);
}


