'use client'

import { useState, Suspense } from 'react'
import { signIn } from 'next-auth/react'
import { useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Loader2 } from 'lucide-react'

/** Sent back here by the sign-in callback when the Google step fails. */
const ERRORS = {
  expired: 'Phiên kích hoạt đã hết hạn (15 phút) hoặc đã được dùng. Nhập lại MSSV và mã kích hoạt.',
  google_taken: 'Tài khoản Google này đã liên kết với một người khác. Nhập lại MSSV và mã, rồi chọn tài khoản Google khác.',
  locked: 'Tài khoản đang tạm khoá. Liên hệ giảng viên để nhận mã kích hoạt mới.',
}

function ActivateForm() {
  const searchParams = useSearchParams()
  const [studentId, setStudentId] = useState('')
  const [code, setCode] = useState('')
  const [error, setError] = useState(ERRORS[searchParams.get('error')] || '')
  const [loading, setLoading] = useState(false)
  const [verified, setVerified] = useState(null) // { name, studentId } once step 1 passed
  const [linking, setLinking] = useState(false)

  const submit = async (e) => {
    e.preventDefault()
    setLoading(true)
    setError('')
    try {
      const res = await fetch('/api/auth/activate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ studentId, code }),
      })
      const data = await res.json().catch(() => ({}))
      if (res.ok) setVerified(data)
      else setError(data.error || 'Không kích hoạt được, thử lại.')
    } catch {
      setError('Lỗi kết nối, thử lại.')
    } finally {
      setLoading(false)
    }
  }

  const linkGoogle = () => {
    setLinking(true)
    // select_account: someone signed in to several Google accounts chooses which one to keep.
    // Keep this callbackUrl as is: the sign-in callback spends the ticket only for it
    // (startedFromActivate in api/auth/[...nextauth]/route.js).
    signIn('google', { callbackUrl: '/profile?activated=1' }, { prompt: 'select_account' })
  }

  return (
    <div className="w-full max-w-md space-y-8">
      <div className="text-center">
        <h2 className="mt-6 text-3xl font-bold tracking-tight text-gray-900">Kích hoạt tài khoản</h2>
        <p className="mt-2 text-sm text-gray-600">
          Dành cho sinh viên đăng nhập lần đầu. Xác nhận bằng MSSV, rồi liên kết một tài khoản Google để
          đăng nhập từ nay về sau. Không cần email.
        </p>
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {!verified ? (
        <form className="space-y-6" onSubmit={submit}>
          <div className="space-y-4">
            <div>
              <Label htmlFor="studentId">MSSV</Label>
              <Input id="studentId" name="studentId" autoComplete="username" required value={studentId}
                onChange={(e) => setStudentId(e.target.value)} className="mt-1" />
            </div>
            <div>
              <Label htmlFor="code">Mã kích hoạt</Label>
              <Input id="code" name="code" autoComplete="off" required value={code} placeholder="ví dụ 05032004"
                onChange={(e) => setCode(e.target.value)} className="mt-1" />
              <p className="mt-2 text-xs text-gray-500">
                Mã mặc định là <strong>ngày sinh</strong> của bạn, viết liền ngày-tháng-năm: sinh ngày 5/3/2004 thì
                nhập <strong>05032004</strong>. Nếu giảng viên đã đưa mã riêng (dạng XXXX-XXXX), nhập mã đó.
              </p>
            </div>
          </div>
          <Button type="submit" className="w-full" disabled={loading}>
            {loading ? (<><Loader2 className="mr-2 h-4 w-4 animate-spin" />Đang kiểm tra…</>) : 'Tiếp tục'}
          </Button>
        </form>
      ) : (
        <div className="space-y-6">
          <div className="rounded-lg border border-green-200 bg-green-50 p-4 text-sm text-green-900">
            <p>Xin chào <strong>{verified.name}</strong> ({verified.studentId}).</p>
            <p className="mt-2">
              Bước cuối: chọn tài khoản Google bạn sẽ dùng để đăng nhập. Từ lần sau chỉ cần bấm
              {' '}<strong>Google</strong> ở trang đăng nhập.
            </p>
          </div>
          <Button className="w-full" onClick={linkGoogle} disabled={linking}>
            {linking ? (<><Loader2 className="mr-2 h-4 w-4 animate-spin" />Đang mở Google…</>) : 'Liên kết với Google'}
          </Button>
          <p className="text-center text-xs text-gray-500">
            Bạn có 15 phút để hoàn tất. Không phải bạn?{' '}
            <button type="button" className="font-medium text-indigo-600 underline"
              onClick={() => { setVerified(null); setCode('') }}>Nhập lại</button>
          </p>
        </div>
      )}

      <p className="text-center text-sm text-gray-600">
        Đã kích hoạt rồi?{' '}
        <Link href="/login" className="font-medium text-indigo-600 hover:text-indigo-500">Đăng nhập</Link>
      </p>
    </div>
  )
}

export default function ActivatePage() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 py-12 px-4 sm:px-6 lg:px-8">
      <Suspense fallback={<div className="flex justify-center"><Loader2 className="h-8 w-8 animate-spin text-indigo-600" /></div>}>
        <ActivateForm />
      </Suspense>
    </div>
  )
}
