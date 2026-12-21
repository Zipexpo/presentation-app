import { NextResponse } from 'next/server';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { connectToDB } from '@/lib/db';
import User from '@/models/User';
import {
  activationStatus,
  hasOwnPassword,
  linkedLogins,
  normalizeDob,
  hashCode,
  sameHash,
  signTicket,
  MAX_FAILED_ATTEMPTS,
  BLOCK_MINUTES,
  TICKET_COOKIE,
  TICKET_MINUTES,
} from '@/lib/activation';

export const dynamic = 'force-dynamic';

const reply = (status, body) =>
  NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
const WRONG = 'MSSV hoặc mã kích hoạt không đúng.';

/** How an account that is already active signs in: `text` for the message, `method` for the page. */
function wayIn(user) {
  const google = linkedLogins(user).length > 0;
  const password = hasOwnPassword(user);
  return {
    text: [google && 'Google đã liên kết', password && 'email trường và mật khẩu đã đặt'].filter(Boolean).join(', hoặc bằng '),
    method: google ? 'google' : 'password',
  };
}

/**
 * Step 1 of a student's first sign-in (/activate): MSSV + activation code. On success it sets a
 * 15-minute ticket cookie; step 2 is "Liên kết với Google", which the sign-in callback finishes.
 */
export async function POST(request) {
  let body;
  try {
    body = await request.json();
  } catch {
    return reply(400, { error: 'Yêu cầu không hợp lệ.' });
  }
  const studentId = String(body?.studentId ?? '').trim();
  const code = String(body?.code ?? '').trim();
  if (!studentId || !code) return reply(400, { error: 'Nhập MSSV và mã kích hoạt.' });
  if (studentId.length > 40 || code.length > 40) return reply(400, { error: WRONG });

  await connectToDB();
  const escaped = studentId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const user = await User.findOne({ studentId: new RegExp(`^${escaped}$`, 'i') });
  if (!user || user.role !== 'student') return reply(400, { error: WRONG });
  if (user.active === false) return reply(403, { error: 'Tài khoản đã bị vô hiệu hóa. Liên hệ giảng viên.' });

  const now = new Date();
  const a = user.activation || {};
  const status = activationStatus(user, now);

  // Already active and no birthday on file: nothing typed here can match. A student who had set a
  // password typed the right birthday, was told it was wrong and got blocked after five tries, so
  // name the way in instead, and before the block so that those already caught by it see it too.
  if (status === 'active' && !a.dobHash) {
    const { text, method } = wayIn(user);
    return reply(409, {
      error: `Tài khoản này đã được kích hoạt từ trước nên không dùng ngày sinh được nữa. Hãy đăng nhập bằng ${text}. Không vào được thì nhờ giảng viên cấp mã kích hoạt.`,
      signIn: method,
    });
  }

  if (a.blockedUntil && new Date(a.blockedUntil) > now) {
    const minutes = Math.ceil((new Date(a.blockedUntil) - now) / 60_000);
    return reply(429, {
      error: `Nhập sai quá nhiều lần. Thử lại sau ${minutes} phút, hoặc nhờ giảng viên cấp mã kích hoạt.`,
    });
  }

  if (status === 'locked') {
    return reply(423, { error: 'Tài khoản đang tạm khóa. Liên hệ giảng viên để nhận mã kích hoạt mới.' });
  }
  if (status === 'no_secret') {
    return reply(400, {
      error: 'Tài khoản này chưa có mã kích hoạt (danh sách lớp thiếu ngày sinh). Nhờ giảng viên cấp mã.',
    });
  }

  // While a teacher's code is pending only that code works; otherwise the date of birth.
  let ok = false;
  let method = 'dob';
  if (status === 'code') {
    method = 'code';
    ok = sameHash(hashCode(code), a.codeHash);
  } else if (a.dobHash) {
    const dob = normalizeDob(code);
    ok = Boolean(dob) && (await bcrypt.compare(dob, a.dobHash));
  }

  if (!ok) {
    const failed = (a.failedAttempts || 0) + 1;
    const blocked = failed >= MAX_FAILED_ATTEMPTS;
    await User.updateOne(
      { _id: user._id },
      {
        $set: blocked
          ? {
              'activation.failedAttempts': 0,
              'activation.blockedUntil': new Date(now.getTime() + BLOCK_MINUTES * 60_000),
            }
          : { 'activation.failedAttempts': failed },
      }
    );
    if (blocked) {
      return reply(429, {
        error: `Nhập sai ${MAX_FAILED_ATTEMPTS} lần. Thử lại sau ${BLOCK_MINUTES} phút, hoặc nhờ giảng viên cấp mã kích hoạt.`,
      });
    }
    const hint =
      status === 'code'
        ? 'Nhập mã giảng viên đưa (dạng XXXX-XXXX).'
        : 'Mã mặc định là ngày sinh, viết liền ngày-tháng-năm (ví dụ 05032004).';
    return reply(400, { error: `${WRONG} ${hint} Còn ${MAX_FAILED_ATTEMPTS - failed} lần thử.` });
  }

  // The right code for an account that already has a way in. Say so plainly: if this person
  // never activated it, someone else did, and that is the case a teacher has to hear about.
  if (status === 'active') {
    await User.updateOne({ _id: user._id }, { $set: { 'activation.failedAttempts': 0 } });
    const { text, method } = wayIn(user);
    return reply(409, {
      error: `Tài khoản này đã được kích hoạt: hãy đăng nhập bằng ${text}. Nếu bạn chưa từng kích hoạt, báo giảng viên ngay, vì có thể người khác đã nhận tài khoản của bạn.`,
      signIn: method,
    });
  }

  const nonce = crypto.randomBytes(16).toString('hex');
  await User.updateOne(
    { _id: user._id },
    {
      $set: { 'activation.ticketNonce': nonce, 'activation.failedAttempts': 0 },
      $unset: { 'activation.blockedUntil': 1 },
    }
  );

  const res = reply(200, { ok: true, name: user.name, studentId: user.studentId });
  res.cookies.set(TICKET_COOKIE, signTicket({ uid: String(user._id), nonce, m: method }), {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax', // must survive the top-level redirect back from Google
    path: '/',
    maxAge: TICKET_MINUTES * 60,
  });
  return res;
}
