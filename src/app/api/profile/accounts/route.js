import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/app/api/auth/[...nextauth]/route';
import { connectToDB } from '@/lib/db';
import User from '@/models/User';
import { linkedLogins, hasOwnPassword, pushLog } from '@/lib/activation';

export const dynamic = 'force-dynamic';

/**
 * The signed-in person removes one of their linked Google/Microsoft accounts. Never the last
 * way in: they link the new account first, then remove the old one.
 */
export async function DELETE(request) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: 'Bạn cần đăng nhập.' }, { status: 401 });

  let body;
  try {
    body = await request.json();
  } catch {
    body = {};
  }
  const provider = String(body?.provider || '');
  const providerAccountId = String(body?.providerAccountId || '');
  if (!provider || !providerAccountId) {
    return NextResponse.json({ error: 'Thiếu tài khoản cần gỡ.' }, { status: 400 });
  }

  await connectToDB();
  const user = await User.findById(session.user.id);
  if (!user) return NextResponse.json({ error: 'Bạn cần đăng nhập.' }, { status: 401 });

  const logins = linkedLogins(user);
  const target = logins.find((a) => a.provider === provider && a.providerAccountId === providerAccountId);
  if (!target) return NextResponse.json({ error: 'Tài khoản này không còn liên kết.' }, { status: 404 });
  if (logins.length <= 1 && !hasOwnPassword(user)) {
    return NextResponse.json(
      {
        error:
          'Đây là cách đăng nhập duy nhất của bạn. Liên kết tài khoản Google khác trước, rồi mới gỡ tài khoản này.',
      },
      { status: 409 }
    );
  }

  const update = { $pull: { accounts: { provider, providerAccountId } } };
  pushLog(update, 'unlinked', { by: user._id, detail: `${provider} ${target.email || ''} (tự gỡ)` });
  await User.updateOne({ _id: user._id }, update);
  return NextResponse.json({ ok: true });
}
