
import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/app/api/auth/[...nextauth]/route';
import { connectToDB } from '@/lib/db';
import User from '@/models/User';

export async function POST(request) {
    const session = await getServerSession(authOptions);
    if (!session) {
        return NextResponse.json({ error: 'Bạn cần đăng nhập.' }, { status: 401 });
    }

    try {
        const { provider } = await request.json();

        await connectToDB();
        const user = await User.findById(session.user.id);

        if (!user) {
            return NextResponse.json({ error: 'Không tìm thấy người dùng.' }, { status: 404 });
        }

        // Check if account exists
        const accountIndex = user.accounts.findIndex(acc => acc.provider === provider);
        if (accountIndex === -1) {
            return NextResponse.json({ error: 'Tài khoản này chưa được liên kết.' }, { status: 400 });
        }

        // Prevent unlinking if it's the only login method AND no password set
        // (Assuming credentials provider requires a password)
        const hasPassword = !!user.password;
        const linkedAccountsCount = user.accounts.length;

        if (!hasPassword && linkedAccountsCount <= 1) {
            return NextResponse.json({ error: 'Không thể gỡ cách đăng nhập duy nhất của tài khoản.' }, { status: 400 });
        }

        // Remove the account
        user.accounts.splice(accountIndex, 1);
        await user.save();

        return NextResponse.json({ success: true, message: 'Đã gỡ liên kết tài khoản.' });

    } catch (error) {
        console.error('Unlink error:', error);
        return NextResponse.json({ error: 'Lỗi máy chủ. Vui lòng thử lại.' }, { status: 500 });
    }
}
