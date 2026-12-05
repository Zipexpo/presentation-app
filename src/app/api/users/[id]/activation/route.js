import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/app/api/auth/[...nextauth]/route';
import { connectToDB } from '@/lib/db';
import User from '@/models/User';
import Class from '@/models/Class';
import {
  generateCode,
  hashCode,
  linkedLogins,
  publicActivation,
  pushLog,
  CODE_TTL_DAYS,
} from '@/lib/activation';

export const dynamic = 'force-dynamic';

const json = (status, body) =>
  NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
const NOT_FOUND = 'Không tìm thấy người dùng.';
// The access history names who acted, with their role as the app shows it.
const ROLE_VI = { admin: 'quản trị viên', teacher: 'giảng viên', student: 'sinh viên' };

/** Admins manage anyone; a teacher manages the students of their own classes. */
async function loadManaged(params) {
  const session = await getServerSession(authOptions);
  const role = session?.user?.role;
  if (role !== 'admin' && role !== 'teacher') return { error: json(403, { error: 'Bạn không có quyền thực hiện thao tác này.' }) };

  const { id } = await params;
  if (!/^[a-f0-9]{24}$/i.test(String(id))) return { error: json(404, { error: NOT_FOUND }) };
  await connectToDB();
  const user = await User.findById(id);
  if (!user) return { error: json(404, { error: NOT_FOUND }) };

  if (role === 'teacher') {
    const inClass =
      user.role === 'student' && (await Class.exists({ teacherId: session.user.id, students: user._id }));
    if (!inClass) return { error: json(403, { error: 'Sinh viên này không thuộc lớp của bạn.' }) };
  }
  return { session, user };
}

/** Status, linked accounts and the recent access history of one person. */
export async function GET(request, { params }) {
  const { error, user } = await loadManaged(params);
  if (error) return error;

  await user.populate('accessLog.by', 'name role');
  const log = (user.accessLog || [])
    .slice(-20)
    .reverse()
    .map((e) => ({
      at: e.at,
      action: e.action,
      detail: e.detail || '',
      by: e.by?.name ? `${e.by.name} (${ROLE_VI[e.by.role] || e.by.role})` : null,
    }));

  return json(200, {
    id: user._id,
    name: user.name,
    email: user.email,
    studentId: user.studentId || null,
    ...publicActivation(user),
    log,
  });
}

/**
 * { action: 'lock' }                      – wrong person claimed it: unlink every Google account,
 *                                           end open sessions, refuse sign-in until a new code
 * { action: 'issue_code' }                – one-time code for the right student (shown once)
 * { action: 'unlink', providerAccountId } – remove one linked account
 */
export async function POST(request, { params }) {
  const { error, session, user } = await loadManaged(params);
  if (error) return error;

  let body;
  try {
    body = await request.json();
  } catch {
    body = {};
  }
  const action = body?.action;
  const by = session.user.id;
  const linked = linkedLogins(user);
  const linkedText = linked.map((a) => `${a.provider} ${a.email || ''}`.trim()).join(', ');

  if ((action === 'lock' || action === 'issue_code') && user._id.equals(by)) {
    return json(400, { error: 'Không thể khóa hoặc cấp mã cho chính tài khoản của bạn.' });
  }

  let code = null;
  const update = {};
  if (action === 'lock') {
    update.$set = { 'activation.locked': true };
    update.$unset = { 'activation.codeHash': 1, 'activation.codeExpires': 1, 'activation.ticketNonce': 1 };
    update.$pull = { accounts: { provider: { $ne: 'credentials' } } };
    update.$inc = { sessionVersion: 1 };
    pushLog(update, 'locked', { by, detail: linkedText ? `gỡ liên kết: ${linkedText}` : undefined });
  } else if (action === 'issue_code') {
    code = generateCode();
    update.$set = {
      'activation.codeHash': hashCode(code),
      'activation.codeExpires': new Date(Date.now() + CODE_TTL_DAYS * 86_400_000),
      'activation.locked': false,
      'activation.failedAttempts': 0,
    };
    update.$unset = { 'activation.blockedUntil': 1, 'activation.ticketNonce': 1 };
    // The code is for re-claiming: whoever holds the account now loses it.
    if (linked.length) {
      update.$pull = { accounts: { provider: { $ne: 'credentials' } } };
      update.$inc = { sessionVersion: 1 };
    }
    pushLog(update, 'code_issued', { by, detail: linkedText ? `gỡ liên kết: ${linkedText}` : undefined });
  } else if (action === 'unlink') {
    const pid = String(body?.providerAccountId || '');
    const target = linked.find((a) => a.providerAccountId === pid);
    if (!target) return json(404, { error: 'Tài khoản này không còn liên kết.' });
    update.$pull = { accounts: { provider: target.provider, providerAccountId: pid } };
    update.$inc = { sessionVersion: 1 };
    pushLog(update, 'unlinked', { by, detail: `${target.provider} ${target.email || ''}`.trim() });
  } else {
    return json(400, { error: 'Hành động không hợp lệ.' });
  }

  await User.updateOne({ _id: user._id }, update);
  const fresh = await User.findById(user._id);
  return json(200, { ...publicActivation(fresh), ...(code ? { code } : {}) });
}
