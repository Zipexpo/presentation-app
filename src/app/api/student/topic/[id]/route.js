import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/app/api/auth/[...nextauth]/route';
import { connectToDB } from '@/lib/db';
import Topic from '@/models/Topic';
import ProjectSubmission from '@/models/ProjectSubmission';
import User from '@/models/User';

export const dynamic = 'force-dynamic';

export async function GET(request, { params }) {
    try {
        const { id } = await params;
        await connectToDB();

        // Only what the submit page shows and its form needs. This route asks for no sign-in, and it
        // used to send the whole topic: the panel's and invited teachers' emails with it.
        const topic = await Topic.findById(id)
            .select('title description submissionDeadline submissionConfig resourceRequirements')
            .lean();

        if (!topic) {
            return NextResponse.json({ error: 'Không tìm thấy chủ đề.' }, { status: 404 });
        }

        // Apply defaults for submissionConfig and labels if missing (since .lean() doesn't apply schema defaults)
        if (!topic.submissionConfig) topic.submissionConfig = {};

        // Defaults
        const defaultLabels = {
            sourceCode: 'Source Code',
            thumbnail: 'Thumbnail',
            materials: 'Additional Materials',
            groupName: 'Group Name',
            video: 'Demo Video',
            presentation: 'Presentation Slides'
        };

        topic.submissionConfig.labels = { ...defaultLabels, ...(topic.submissionConfig.labels || {}) };

        // Ensure boolean flags have defaults if undefined (schema defaults: true for video/presentation)
        if (topic.submissionConfig.includeVideo === undefined) topic.submissionConfig.includeVideo = true;
        if (topic.submissionConfig.includePresentation === undefined) topic.submissionConfig.includePresentation = true;


        // Check for existing submission if user is logged in
        const session = await getServerSession(authOptions);
        let existingSubmission = null;

        if (session?.user?.id) {
            // The same matches as the student dashboard: the submitter, or a member listed by e-mail
            // or MSSV. A teammate listed only by MSSV saw the project there but got an empty form here.
            const user = await User.findById(session.user.id);

            const query = {
                topicId: id,
                $or: [
                    { submitterId: session.user.id },
                    ...(user?.email ? [{ 'members.email': user.email }] : []),
                    ...(user?.studentId ? [{ 'members.studentId': user.studentId }] : []),
                ],
            };

            existingSubmission = await ProjectSubmission.findOne(query);
        }

        return NextResponse.json({ topic, existingSubmission });
    } catch (error) {
        console.error(error);
        return NextResponse.json({ error: 'Lỗi máy chủ. Vui lòng thử lại.' }, { status: 500 });
    }
}
