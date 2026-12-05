import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/app/api/auth/[...nextauth]/route';
import { connectToDB } from '@/lib/db';
import ProjectSubmission from '@/models/ProjectSubmission';
import Topic from '@/models/Topic';

export async function DELETE(request, { params }) {
    const session = await getServerSession(authOptions);
    if (!session || (session.user.role !== 'teacher' && session.user.role !== 'admin')) {
        return NextResponse.json({ error: 'Bạn không có quyền thực hiện thao tác này.' }, { status: 401 });
    }

    try {
        await connectToDB();
        const { id: topicId, projectId } = await params;

        // Only the topic's owner (the page shows Delete to nobody else) or an admin. Anyone else
        // gets the answer for a missing topic.
        const topic = await Topic.findById(topicId);
        if (!topic || (String(topic.teacherId) !== String(session.user.id) && session.user.role !== 'admin')) {
            return NextResponse.json({ error: 'Không tìm thấy chủ đề.' }, { status: 404 });
        }

        const project = await ProjectSubmission.findById(projectId);
        if (!project) {
            return NextResponse.json({ error: 'Không tìm thấy dự án.' }, { status: 404 });
        }

        if (project.topicId.toString() !== topicId) {
            return NextResponse.json({ error: 'Dự án không thuộc chủ đề này.' }, { status: 400 });
        }

        await ProjectSubmission.findByIdAndDelete(projectId);

        return NextResponse.json({ success: true, message: 'Đã xóa dự án.' });
    } catch (error) {
        console.error('Delete project error:', error);
        return NextResponse.json({ error: 'Lỗi máy chủ. Vui lòng thử lại.' }, { status: 500 });
    }
}
