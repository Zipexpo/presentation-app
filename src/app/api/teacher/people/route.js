import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/app/api/auth/[...nextauth]/route';
import { connectToDB } from '@/lib/db';
import User from '@/models/User';
import { lookupEmails } from '@/lib/people';

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const lower = (s) => String(s ?? '').trim().toLowerCase();

/**
 * POST { emails: [...] } → { people: { [email]: { name, faculty, role, linked } } }: who each email
 * belongs to among the active accounts. Teachers use it where they type colleagues' emails
 * (designated graders, named paper sheets); an email without an account is left out of `people`.
 *
 * Only the name, faculty and role come back, never an id, another address or anything else on the
 * account. An email matches the account's own address, case aside, or else the address of a Google
 * or Microsoft account linked to it (`linked: true`): signing in with that account gives the session
 * that address, so the person is recognised as a grader by it too.
 */
export async function POST(request) {
  const session = await getServerSession(authOptions);
  if (!session?.user) {
    return NextResponse.json({ error: 'Bạn cần đăng nhập.' }, { status: 401 });
  }
  if (!['teacher', 'admin'].includes(session.user.role)) {
    return NextResponse.json({ error: 'Bạn không có quyền thực hiện thao tác này.' }, { status: 403 });
  }

  const body = await request.json().catch(() => null);
  const emails = lookupEmails(body?.emails);
  if (!emails.length) return NextResponse.json({ people: {} });

  await connectToDB();
  const patterns = emails.map((e) => new RegExp(`^${escapeRegex(e)}$`, 'i'));
  const users = await User.find({
    active: { $ne: false },
    $or: [{ email: { $in: patterns } }, { 'accounts.email': { $in: patterns } }],
  })
    .select('name email faculty role accounts.email')
    .lean();

  const people = {};
  for (const email of emails) {
    const own = users.find((u) => lower(u.email) === email);
    const user = own || users.find((u) => (u.accounts || []).some((a) => lower(a?.email) === email));
    if (!user) continue;
    people[email] = {
      name: String(user.name ?? '').trim(),
      faculty: String(user.faculty ?? '').trim(),
      role: user.role,
      linked: !own,
    };
  }
  return NextResponse.json({ people });
}
