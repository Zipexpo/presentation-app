'use client';

import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { Loader2, LockKeyhole } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { AuthCard } from '@/components/app/AuthCard';
import { LoadingState } from '@/components/app/LoadingState';

function ResetForm() {
  const router = useRouter();
  const token = useSearchParams().get('token') || '';
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(token ? '' : 'Thiếu liên kết đặt lại. Mở lại liên kết trong email.');
  const ready = token && password.length >= 8 && password === confirm;

  async function submit(e) {
    e.preventDefault();
    if (!ready) return;
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) setError(data.error || 'Không đặt được mật khẩu, thử lại.');
      else router.push('/login?reset=1');
    } catch {
      setError('Lỗi mạng, thử lại.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthCard icon={LockKeyhole} title="Đặt mật khẩu mới" description="Chọn mật khẩu mới cho tài khoản của bạn.">
      {error && (
        <div role="alert" className="mb-5 rounded-xl border border-red-200 bg-red-50/80 px-4 py-3 text-sm text-red-700">
          {error} <Link href="/forgot-password" className="font-semibold underline">Gửi liên kết mới</Link>
        </div>
      )}
      <form onSubmit={submit} className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="password">Mật khẩu mới</Label>
          <Input id="password" type="password" autoComplete="new-password" value={password} minLength={8}
            onChange={(e) => setPassword(e.target.value)} placeholder="Ít nhất 8 ký tự" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="confirm">Nhập lại mật khẩu</Label>
          <Input id="confirm" type="password" autoComplete="new-password" value={confirm}
            onChange={(e) => setConfirm(e.target.value)} aria-invalid={(confirm && password !== confirm) || undefined} />
          {confirm && password !== confirm && <p className="text-xs font-medium text-red-600">Hai mật khẩu chưa khớp.</p>}
        </div>
        <Button type="submit" className="w-full" disabled={loading || !ready}>
          {loading ? (<><Loader2 className="animate-spin" />Đang lưu…</>) : 'Lưu mật khẩu'}
        </Button>
      </form>
    </AuthCard>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<LoadingState fullPage />}>
      <ResetForm />
    </Suspense>
  );
}
