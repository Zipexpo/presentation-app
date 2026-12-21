'use client'

import { useState, Suspense } from 'react'
import { signIn } from 'next-auth/react'
import { useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { AuthCard } from '@/components/app/AuthCard'
import { LoadingState } from '@/components/app/LoadingState'
import { returnTarget, withReturn } from '@/lib/returnTo'
import { IdCard, Loader2 } from 'lucide-react'

/** Sent back here by the sign-in callback when the Google step fails. */
const ERRORS = {
  expired: 'Phiên kích hoạt đã hết hạn (15 phút) hoặc đã được dùng. Nhập lại MSSV và mã kích hoạt.',
  google_taken: 'Tài khoản Google này đã liên kết với một người khác. Nhập lại MSSV và mã, rồi chọn tài khoản Google khác.',
  locked: 'Tài khoản đang tạm khóa. Liên hệ giảng viên để nhận mã kích hoạt mới.',
}

const linkClass = 'font-medium text-blue-700 underline-offset-4 hover:text-blue-800 hover:underline'

function ActivateForm() {
  const searchParams = useSearchParams()
  // The page the student was opening when asked to sign in (a live session, say): back there after.
  const back = returnTarget(searchParams.get('callbackUrl'))
  const [studentId, setStudentId] = useState('')
  const [code, setCode] = useState('')
  const [error, setError] = useState(ERRORS[searchParams.get('error')] || '')
  // 'google' or 'password' when the account is already active: the message then links to sign-in.
  const [signInWith, setSignInWith] = useState(null)
  const [loading, setLoading] = useState(false)
  const [verified, setVerified] = useState(null) // { name, studentId } once step 1 passed
  const [linking, setLinking] = useState(false)

  const submit = async (e) => {
    e.preventDefault()
    setLoading(true)
    setError('')
    setSignInWith(null)
    try {
      const res = await fetch('/api/auth/activate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ studentId, code }),
      })
      const data = await res.json().catch(() => ({}))
      if (res.ok) {
        setVerified(data)
      } else {
        setError(data.error || 'Không kích hoạt được, thử lại.')
        setSignInWith(data.signIn || null)
      }
    } catch {
      setError('Lỗi kết nối, thử lại.')
    } finally {
      setLoading(false)
    }
  }

  const linkGoogle = () => {
    setLinking(true)
    // select_account: someone signed in to several Google accounts chooses which one to keep.
    // Keep /profile?activated=1 as the target: the sign-in callback spends the ticket only for it
    // (startedFromActivate in api/auth/[...nextauth]/route.js). ?next= is the page to go on to.
    const callbackUrl = back ? `/profile?activated=1&next=${encodeURIComponent(back)}` : '/profile?activated=1'
    signIn('google', { callbackUrl }, { prompt: 'select_account' })
  }

  return (
    <AuthCard
      icon={IdCard}
      title="Kích hoạt tài khoản"
      description="Dành cho sinh viên đăng nhập lần đầu. Xác nhận bằng MSSV, rồi liên kết một tài khoản Google để đăng nhập từ nay về sau. Không cần email."
      footer={
        <>
          Đã kích hoạt rồi?{' '}
          <Link href={withReturn('/login', back)} className={linkClass}>Đăng nhập</Link>
        </>
      }
    >
      <div className="space-y-5">
        {error && (
          <div role="alert" className="rounded-xl border border-red-200 bg-red-50/80 px-4 py-3 text-sm text-red-700">
            {error}
            {signInWith && (
              <Button asChild variant="outline" className="mt-3 w-full font-semibold">
                <Link href={withReturn(signInWith === 'password' ? '/login?method=password' : '/login', back)}>Đăng nhập</Link>
              </Button>
            )}
          </div>
        )}

        {!verified ? (
          <form className="space-y-4" onSubmit={submit}>
            <div className="space-y-1.5">
              <Label htmlFor="studentId">MSSV</Label>
              <Input id="studentId" name="studentId" autoComplete="username" required value={studentId}
                onChange={(e) => setStudentId(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="code">Mã kích hoạt</Label>
              <Input id="code" name="code" autoComplete="off" required value={code} placeholder="VD: 05032004"
                aria-describedby="code-help" onChange={(e) => setCode(e.target.value)} />
              <p id="code-help" className="text-xs leading-relaxed text-slate-500">
                Mã mặc định là <strong className="text-slate-700">ngày sinh</strong> của bạn, viết liền ngày-tháng-năm: sinh
                ngày 5/3/2004 thì nhập <strong className="text-slate-700">05032004</strong>. Nếu giảng viên đã đưa mã riêng
                (dạng XXXX-XXXX), nhập mã đó.
              </p>
            </div>
            <Button type="submit" className="w-full" disabled={loading}>
              {loading ? (<><Loader2 className="animate-spin" />Đang kiểm tra…</>) : 'Tiếp tục'}
            </Button>
          </form>
        ) : (
          <div className="space-y-5">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/80 px-4 py-3 text-sm text-emerald-800">
              <p>Xin chào <strong>{verified.name}</strong> ({verified.studentId}).</p>
              <p className="mt-2">
                Bước cuối: chọn tài khoản Google bạn sẽ dùng để đăng nhập. Từ lần sau chỉ cần bấm
                {' '}<strong>Google</strong> ở trang đăng nhập.
              </p>
            </div>
            <Button className="w-full" onClick={linkGoogle} disabled={linking}>
              {linking ? (<><Loader2 className="animate-spin" />Đang mở Google…</>) : 'Liên kết với Google'}
            </Button>
            <p className="text-center text-xs text-slate-500">
              Bạn có 15 phút để hoàn tất. Không phải bạn?{' '}
              <button type="button" className="font-medium text-blue-700 underline underline-offset-4 hover:text-blue-800"
                onClick={() => { setVerified(null); setCode('') }}>Nhập lại</button>
            </p>
          </div>
        )}
      </div>
    </AuthCard>
  )
}

export default function ActivatePage() {
  return (
    <Suspense fallback={<LoadingState fullPage />}>
      <ActivateForm />
    </Suspense>
  )
}
