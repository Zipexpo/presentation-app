import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/app/api/auth/[...nextauth]/route';
import { connectToDB } from '@/lib/db';
import User from '@/models/User';
import bcrypt from 'bcryptjs';

export async function POST(request) {
    const session = await getServerSession(authOptions);
    if (!session) {
        return NextResponse.json({ error: 'Bạn cần đăng nhập.' }, { status: 401 });
    }

    try {
        const { currentPassword, newPassword, forceChange } = await request.json();

        if (!newPassword || newPassword.length < 8) {
            return NextResponse.json({ error: 'Mật khẩu cần ít nhất 8 ký tự' }, { status: 400 });
        }

        await connectToDB();
        const user = await User.findById(session.user.id);

        if (!user) {
            return NextResponse.json({ error: 'Không tìm thấy người dùng.' }, { status: 404 });
        }

        // The current password may be skipped only for the forced first-login change the database
        // asked for. Trusting `forceChange` from the client let any session take the account over.
        // An account without a password yet (Google-only) has nothing to confirm either.
        const skipCheck = (forceChange && user.mustChangePassword) || !user.password;
        if (!skipCheck) {
            const isValid = await bcrypt.compare(currentPassword, user.password);
            if (!isValid) {
                return NextResponse.json({ error: 'Mật khẩu hiện tại không đúng.' }, { status: 400 });
            }
        }

        const hashedPassword = await bcrypt.hash(newPassword, 10);
        user.password = hashedPassword;
        user.mustChangePassword = false;

        await user.save();

        // Send Email Notification
        const { sendPasswordChangedEmail } = await import('@/lib/email');
        await sendPasswordChangedEmail(user.email, user.name);

        return NextResponse.json({ success: true, message: 'Đã đổi mật khẩu.' });

    } catch (error) {
        console.error('Password change error:', error);
        return NextResponse.json({ error: 'Lỗi máy chủ. Vui lòng thử lại.' }, { status: 500 });
    }
}
