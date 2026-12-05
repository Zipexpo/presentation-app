import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/app/api/auth/[...nextauth]/route';
import { connectToDB } from '@/lib/db';
import User from '@/models/User';
import Class from '@/models/Class';
import { sendAccountCreationEmail } from '@/lib/email';
import bcrypt from 'bcryptjs';
import { tempPassword } from '@/lib/tempPassword';

export async function POST(request) {
    const session = await getServerSession(authOptions);
    if (!session || session.user.role !== 'teacher') {
        return NextResponse.json({ error: 'Bạn không có quyền thực hiện thao tác này.' }, { status: 401 });
    }

    try {
        const { userId, classId } = await request.json();

        if (!userId || !classId) {
            return NextResponse.json({ error: 'Thiếu thông tin sinh viên hoặc lớp học.' }, { status: 400 });
        }

        await connectToDB();

        // Verify teacher owns the class
        const classDoc = await Class.findOne({ _id: classId, teacherId: session.user.id });
        if (!classDoc) {
            return NextResponse.json({ error: 'Không tìm thấy lớp học, hoặc lớp không thuộc quyền của bạn.' }, { status: 404 });
        }

        // Only a student of this class, looked up by the id stored on the class rather than the
        // raw request value: otherwise a teacher could pair their own classId with anyone's
        // userId (another teacher, an admin) and reset that person's password.
        const studentId = classDoc.students.find((id) => String(id) === String(userId));
        const user = studentId ? await User.findById(studentId) : null;
        if (!user || user.role !== 'student') {
            return NextResponse.json({ error: 'Không tìm thấy sinh viên này trong lớp.' }, { status: 404 });
        }

        // Generate a new temporary password
        // Always allow resending, even if profile is completed.
        // This acts as a manual password reset by the teacher.

        // We must generate a NEW temp password.
        let newTempPassword = tempPassword();

        // Update password
        const hashedPassword = await bcrypt.hash(newTempPassword, 10);
        user.password = hashedPassword;
        user.mustChangePassword = true;

        // Send Email
        const emailResult = await sendAccountCreationEmail(user.email, user.name, newTempPassword, session.user.name);

        if (emailResult.success) {
            user.accountCreationEmailSent = true;
            await user.save();
            return NextResponse.json({ success: true });
        } else {
            return NextResponse.json({ error: 'Không gửi được email: ' + emailResult.error }, { status: 500 });
        }

    } catch (error) {
        console.error('Resend email error:', error);
        return NextResponse.json({ error: 'Lỗi máy chủ. Vui lòng thử lại.' }, { status: 500 });
    }
}
