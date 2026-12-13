import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/app/api/auth/[...nextauth]/route';
import { connectToDB } from '@/lib/db';
import Topic from '@/models/Topic';
import ProjectSubmission from '@/models/ProjectSubmission';

// The panel's email list stays with the topic's teachers (src/app/api/teacher/topics/[id]). A page
// here only needs to know whether its own user is on the panel, to hand them the panel's form, so
// each caller gets back just their own entry, if any: students and guests no longer receive the
// panel's emails.
function configForCaller(config, email) {
    const special = config?.specialEvaluationConfig;
    if (!special) return config;
    const own = typeof email === 'string' ? email.trim().toLowerCase() : '';
    const mine = own
        ? (special.evaluatorEmails || []).filter((e) => typeof e === 'string' && e.trim().toLowerCase() === own)
        : [];
    return { ...config, specialEvaluationConfig: { ...special, evaluatorEmails: mine } };
}

export async function GET(req, { params }) {
    await connectToDB();
    const { id } = await params;

    const topic = await Topic.findById(id).select('title presentationConfig activeSession').lean();

    if (!topic) {
        return NextResponse.json({ error: 'Topic not found' }, { status: 404 });
    }

    // Check Auth vs Guest Permission
    const session = await getServerSession(authOptions);
    const allowGuest = topic.presentationConfig?.allowGuest;

    if (!session?.user && !allowGuest) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    let currentProject = null;

    if (topic.activeSession?.currentProjectId) {
        // Member names only: the page shows just the presenters' names, and anyone may watch when
        // guests are allowed, so members' emails and student ids stay out.
        currentProject = await ProjectSubmission.findById(topic.activeSession.currentProjectId)
            .select('projectName groupNumber members.name videoLink presentationLink sourceCodeLink storageLink resources additionalMaterials')
            .lean();
    }

    return NextResponse.json({
        topicTitle: topic.title,
        config: configForCaller(topic.presentationConfig, session?.user?.email),
        session: topic.activeSession,
        currentProject
    });
}
