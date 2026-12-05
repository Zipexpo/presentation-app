'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, KeyRound, Loader2, MailCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { AuthCard } from '@/components/app/AuthCard';

const backToLogin = (
  <Link
    href="/login"
    className="inline-flex items-center gap-1 font-medium text-blue-700 underline-offset-4 hover:text-blue-800 hover:underline"
  >
    <ArrowLeft className="h-4 w-4" />
    Quay lại đăng nhập
  </Link>
);

/** The "Quên mật khẩu?" link on /login used to lead to a page that did not exist. */
export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');

  async function submit(e) {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) setError(data.error || 'Gửi thất bại, thử lại.');
      else setSent(true);
    } catch {
      setError('Lỗi mạng, thử lại.');
    } finally {
      setLoading(false);
    }
  }

  if (sent) {
    return (
      <AuthCard
        icon={MailCheck}
        title="Kiểm tra hộp thư"
        description={
          <>
            Nếu <b className="break-all text-slate-800">{email}</b> có tài khoản, một liên kết đặt lại mật khẩu vừa được gửi
            tới đó (hiệu lực 1 giờ). Xem cả thư mục Spam.
          </>
        }
        footer={backToLogin}
      />
    );
  }

  return (
    <AuthCard
      icon={KeyRound}
      title="Quên mật khẩu"
      description="Nhập email tài khoản, chúng tôi sẽ gửi liên kết để đặt mật khẩu mới."
      footer={backToLogin}
    >
      {error && (
        <div role="alert" className="mb-5 rounded-xl border border-red-200 bg-red-50/80 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}
      <form onSubmit={submit} className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="email">Email</Label>
          <Input id="email" type="email" required autoComplete="email" value={email}
            onChange={(e) => { setEmail(e.target.value); setError(''); }} />
        </div>
        <Button type="submit" className="w-full" disabled={loading || !email}>
          {loading ? (<><Loader2 className="animate-spin" />Đang gửi…</>) : 'Gửi liên kết'}
        </Button>
      </form>
    </AuthCard>
  );
}
