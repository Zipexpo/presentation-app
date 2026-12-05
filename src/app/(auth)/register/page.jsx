'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Loader2, UserPlus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { AuthCard } from '@/components/app/AuthCard';

/**
 * Self-registration. It used to post to /api/register (which does not exist) and redirect to a
 * /verify-email page that was never built, so no student could ever sign themselves up.
 */
// Mirrors STUDENT_DOMAINS in lib/registration.js (the server is what enforces it).
const DOMAINS = (process.env.NEXT_PUBLIC_REGISTER_EMAIL_DOMAINS || 'student.hcmus.edu.vn').split(',').map((d) => d.trim().toLowerCase());

export default function RegisterPage() {
  const router = useRouter();
  const [form, setForm] = useState({ name: '', email: '', studentId: '', password: '', confirm: '' });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const set = (k) => (e) => { setForm((f) => ({ ...f, [k]: e.target.value })); setError(''); };
  const mismatch = form.confirm && form.password !== form.confirm;
  const domain = form.email.trim().toLowerCase().split('@')[1] || '';
  const wrongDomain = form.email.includes('@') && domain.includes('.') && !DOMAINS.includes(domain);
  const ready = form.name.trim() && form.email.trim() && !wrongDomain && DOMAINS.includes(domain) && form.password.length >= 8 && form.password === form.confirm;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!ready) return;
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: form.name, email: form.email, studentId: form.studentId, password: form.password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Đăng ký thất bại, thử lại.');
      router.push(`/verify-email?email=${encodeURIComponent(data.email || form.email)}`);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthCard
      icon={UserPlus}
      title="Tạo tài khoản"
      description="Dành cho sinh viên. Một tài khoản dùng cho cả hệ thống thuyết trình và Teamwo. Giảng viên liên hệ quản trị viên để được cấp tài khoản."
      footer={
        <>
          Đã có tài khoản?{' '}
          <Link href="/login" className="font-medium text-blue-700 underline-offset-4 hover:text-blue-800 hover:underline">
            Đăng nhập
          </Link>
        </>
      }
    >
      {error && (
        <div role="alert" className="mb-5 rounded-xl border border-red-200 bg-red-50/80 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="name">Họ và tên</Label>
          <Input id="name" value={form.name} onChange={set('name')} required autoComplete="name" placeholder="Nguyễn Văn A" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="email">Email</Label>
          <Input id="email" type="email" value={form.email} onChange={set('email')} required autoComplete="email"
            placeholder={`mssv@${DOMAINS[0]}`} aria-describedby="email-help" aria-invalid={wrongDomain || undefined} />
          {wrongDomain ? (
            <p id="email-help" className="text-xs font-medium text-red-600">Chỉ đăng ký được bằng email sinh viên (@{DOMAINS[0]}).</p>
          ) : (
            <p id="email-help" className="text-xs text-slate-500">Email sinh viên (@{DOMAINS[0]}). Bạn sẽ nhận một liên kết để kích hoạt tài khoản.</p>
          )}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="studentId">MSSV <span className="font-normal text-slate-500">(không bắt buộc)</span></Label>
          <Input id="studentId" value={form.studentId} onChange={set('studentId')} placeholder="VD: 24130001" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="password">Mật khẩu</Label>
          <Input id="password" type="password" value={form.password} onChange={set('password')} required minLength={8}
            autoComplete="new-password" placeholder="Ít nhất 8 ký tự" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="confirm">Nhập lại mật khẩu</Label>
          <Input id="confirm" type="password" value={form.confirm} onChange={set('confirm')} required autoComplete="new-password"
            aria-invalid={mismatch || undefined} />
          {mismatch && <p className="text-xs font-medium text-red-600">Hai mật khẩu chưa khớp.</p>}
        </div>

        <Button type="submit" className="w-full" disabled={loading || !ready}>
          {loading ? (<><Loader2 className="animate-spin" />Đang tạo tài khoản…</>) : 'Đăng ký'}
        </Button>
      </form>
    </AuthCard>
  );
}
