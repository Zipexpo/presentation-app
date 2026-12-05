import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/app/api/auth/[...nextauth]/route';
import { connectToDB } from '@/lib/db';
import User from '@/models/User';
import Topic from '@/models/Topic';
import Class from '@/models/Class';

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export async function GET(request) {
    try {
        // The answer holds names, e-mails and MSSV. Anyone could ask before (?name=. listed ten
        // accounts of any role), so it now needs a signed-in user and only finds students, the
        // people a group can add.
        const session = await getServerSession(authOptions);
        if (!session?.user?.id) {
            return NextResponse.json({ error: 'Bạn cần đăng nhập.' }, { status: 401 });
        }

        const { searchParams } = new URL(request.url);
        const studentId = searchParams.get('studentId');
        const email = searchParams.get('email');
        const topicId = searchParams.get('topicId');
        const name = searchParams.get('name');

        if (!studentId && !email && !name) {
            return NextResponse.json({ error: 'Nhập nội dung cần tìm.' }, { status: 400 });
        }

        await connectToDB();

        const query = { role: 'student' };
        if (studentId) query.studentId = studentId.trim();
        if (email) query.email = email.trim();
        if (name) {
            // Matched as plain text: a raw "(" used to crash the query and "." matched everyone.
            const text = name.trim().slice(0, 100);
            if (text.length < 2) {
                return NextResponse.json({ found: false, users: [] });
            }
            query.name = { $regex: escapeRegex(text), $options: 'i' };
        }

        // Restriction Logic
        if (topicId) {
            const topic = await Topic.findById(topicId);
            if (topic && topic.classId) {
                const classDoc = await Class.findById(topic.classId);
                if (classDoc && classDoc.students?.length > 0) {
                    // RESTRICT: User must be in this list
                    query._id = { $in: classDoc.students };
                }
            }
        }

        // If searching by name, we might get multiple results
        if (name) {
            const users = await User.find(query, 'name email studentId').limit(10).lean();
            return NextResponse.json({ found: users.length > 0, users });
        }

        // ID/Email usually unique
        const user = await User.findOne(query, 'name email studentId').lean();

        if (user) {
            return NextResponse.json({ found: true, user });
        } else {
            return NextResponse.json({ found: false });
        }

    } catch (error) {
        console.error('Check user error:', error);
        return NextResponse.json({ error: 'Lỗi máy chủ. Vui lòng thử lại.' }, { status: 500 });
    }
}
