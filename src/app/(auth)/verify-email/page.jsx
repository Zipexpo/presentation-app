'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { MailCheck, MailX, BadgeCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { AuthCard } from '@/components/app/AuthCard';
import { LoadingState } from '@/components/app/LoadingState';

const backToLogin = (
  <Link href="/login" className="font-medium text-blue-700 underline-offset-4 hover:text-blue-800 hover:underline">
    Quay lại đăng nhập
  </Link>
);

/**
 * Two states:
 *   ?email=…  right after registering: "check your inbox", with a resend button.
 *   ?token=…  the link from the email: activates the account, then sends the person on (back to
 *             Teamwo when they registered there, otherwise to sign in).
 */
function VerifyEmail() {
  const params = useSearchParams();
  const token = params.get('token');
  const email = params.get('email') || '';

  if (token) return <ConsumeToken token={token} />;
  return <CheckInbox email={email} />;
}

function ConsumeToken({ token }) {
  const [state, setState] = useState({ status: 'working' });
  const ran = useRef(false);

  useEffect(() => {
    // Strict mode runs effects twice in dev; the token is single-use, so only send it once.
    if (ran.current) return;
    ran.current = true;
    fetch('/api/auth/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token }),
    })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!res.ok) setState({ status: 'error', message: data.error || 'Không xác nhận được.', code: data.code });
        else setState({ status: 'done', email: data.email, returnTo: data.returnTo });
      })
      .catch(() => setState({ status: 'error', message: 'Lỗi mạng, thử lại.' }));
  }, [token]);

  useEffect(() => {
    if (state.status === 'done' && state.returnTo) {
      const t = setTimeout(() => { window.location.href = state.returnTo; }, 2500);
      return () => clearTimeout(t);
    }
  }, [state]);

  if (state.status === 'working') {
    return (
      <AuthCard icon={MailCheck} title="Xác nhận email">
        <LoadingState label="Đang xác nhận email…" className="py-4" />
      </AuthCard>
    );
  }
  if (state.status === 'error') {
    return (
      <AuthCard icon={MailX} title="Chưa xác nhận được" description={state.message} footer={backToLogin}>
        {state.code === 'expired_token' && <ResendBox email="" />}
      </AuthCard>
    );
  }
  return (
    <AuthCard
      icon={BadgeCheck}
      title="Đã kích hoạt tài khoản"
      description={
        <>
          <b className="break-all text-slate-800">{state.email}</b> đã được xác nhận.{' '}
          {state.returnTo ? 'Đang đưa bạn quay lại Teamwo để đăng nhập…' : 'Bạn có thể đăng nhập ngay.'}
        </>
      }
    >
      {state.returnTo ? (
        <Button className="w-full" onClick={() => { window.location.href = state.returnTo; }}>Quay lại Teamwo</Button>
      ) : (
        <Button asChild className="w-full"><Link href="/login">Đăng nhập</Link></Button>
      )}
    </AuthCard>
  );
}

function CheckInbox({ email }) {
  return (
    <AuthCard
      icon={MailCheck}
      title="Kiểm tra hộp thư"
      description={
        <>
          Đã gửi liên kết kích hoạt tới {email ? <b className="break-all text-slate-800">{email}</b> : 'email của bạn'}. Mở
          email và bấm <b className="text-slate-800">Xác nhận email</b> (hiệu lực 24 giờ). Không thấy thì xem cả thư mục
          Spam / Quảng cáo.
        </>
      }
      footer={backToLogin}
    >
      <ResendBox email={email} />
    </AuthCard>
  );
}

function ResendBox({ email: initial }) {
  const [email, setEmail] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);

  async function resend() {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch('/api/auth/resend-verification', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      const data = await res.json().catch(() => ({}));
      setMsg(res.ok ? { ok: true, text: 'Đã gửi lại. Kiểm tra hộp thư.' } : { ok: false, text: data.error || 'Gửi lại thất bại.' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="w-full space-y-3">
      {!initial && (
        <div className="space-y-1.5">
          <Label htmlFor="resend-email" className="sr-only">Email đã đăng ký</Label>
          <Input
            id="resend-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email đã đăng ký"
          />
        </div>
      )}
      <Button variant="outline" className="w-full" disabled={busy || !email} onClick={resend}>
        {busy ? 'Đang gửi…' : 'Gửi lại email'}
      </Button>
      {msg && (
        <p role="status" className={`text-center text-sm ${msg.ok ? 'text-emerald-700' : 'text-red-600'}`}>{msg.text}</p>
      )}
    </div>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={<LoadingState fullPage />}>
      <VerifyEmail />
    </Suspense>
  );
}
