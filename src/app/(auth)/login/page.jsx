'use client'

import { useEffect, useState, Suspense } from 'react'
import { signIn, getProviders } from 'next-auth/react'
import { useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { ChevronDown, Loader2 } from 'lucide-react'

/** Codes thrown by authorize() (api/auth/[...nextauth]) and the flags other pages send here. */
const ERRORS = {
  invalid: 'Email hoặc mật khẩu không đúng.',
  // 5 and 15 are MAX_PASSWORD_FAILURES and PASSWORD_BLOCK_MINUTES in lib/passwordLogin.js.
  too_many: 'Nhập sai mật khẩu 5 lần nên đăng nhập bằng mật khẩu bị chặn 15 phút. Thử lại sau, hoặc đăng nhập bằng Google.',
  unverified: 'Email chưa được kích hoạt. Mở thư “Xác nhận email” trong hộp thư (xem cả Spam).',
  no_password: 'Tài khoản này đăng nhập bằng Google/Microsoft: dùng nút “Đăng nhập bằng Google”. Muốn có mật khẩu thì bấm “Quên mật khẩu”.',
  disabled: 'Tài khoản đã bị vô hiệu hoá. Liên hệ giảng viên hoặc quản trị viên.',
  locked: 'Tài khoản đang tạm khoá. Liên hệ giảng viên để nhận mã kích hoạt mới.',
  not_student_email: 'Tài khoản Google này chưa gắn với ai. Sinh viên đăng nhập lần đầu: bấm “Kích hoạt bằng MSSV”. Giảng viên: liên hệ quản trị viên để được cấp tài khoản.',
  OAuthAccountNotLinked: 'Email này đã có tài khoản. Đăng nhập bằng mật khẩu rồi liên kết Google/Microsoft trong Hồ sơ.',
}

const NOTICES = {
  profileCompleted: 'Đã lưu hồ sơ. Đăng nhập lại bằng mật khẩu vừa đặt.',
  reset: 'Đã đặt mật khẩu mới. Đăng nhập bằng mật khẩu đó.',
}

// How this browser signed in last time. Whoever used a password (staff, mostly) finds the
// password form already open instead of unfolding it on every visit.
const METHOD_KEY = 'presentx.loginMethod'
function rememberMethod(method) {
  try {
    localStorage.setItem(METHOD_KEY, method)
  } catch {
    // Storage blocked (private mode): the choice is just not remembered.
  }
}

/** Same-site paths only, or /login?callbackUrl=https://elsewhere would forward people off-site. */
function safePath(p) {
  // Parsed, not prefix-checked: "/\evil.com" or "/<tab>/evil.com" start with "/" but browsers
  // read them as another site.
  if (!p || !p.startsWith('/')) return '/'
  try {
    const u = new URL(p, 'http://site.invalid')
    return u.origin === 'http://site.invalid' ? u.pathname + u.search + u.hash : '/'
  } catch {
    return '/'
  }
}

function LoginForm() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const callbackUrl = safePath(searchParams.get('callbackUrl'))
  const flagError = searchParams.get('error')
  const notice = searchParams.get('profileCompleted') ? NOTICES.profileCompleted : searchParams.get('reset') ? NOTICES.reset : null

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState(flagError ? (ERRORS[flagError] || 'Đăng nhập không thành công, thử lại.') : '')
  const [code, setCode] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [social, setSocial] = useState([])
  const [providersLoaded, setProvidersLoaded] = useState(false)
  // Google and activation come first; the password form stays folded unless this visit is about
  // a password (one was just set, or the person was told to sign in with it before linking).
  const [showPassword, setShowPassword] = useState(Boolean(notice) || flagError === 'OAuthAccountNotLinked')

  // Only the providers this deployment configured (Google/Microsoft buttons used to show
  // regardless and end on an error page).
  useEffect(() => {
    getProviders()
      .then((p) => setSocial(Object.values(p || {}).filter((x) => x.type === 'oauth')))
      .catch(() => {})
      .finally(() => setProvidersLoaded(true))
  }, [])

  useEffect(() => {
    try {
      if (localStorage.getItem(METHOD_KEY) === 'password') setShowPassword(true)
    } catch {
      // Storage blocked: start folded.
    }
  }, [])

  // Without Google/Microsoft configured the password form is the only way in: no folding.
  const canFold = !providersLoaded || social.length > 0
  const passwordOpen = showPassword || !canFold

  const handleSubmit = async (e) => {
    e.preventDefault()
    setIsLoading(true)
    setError('')
    setCode('')

    try {
      const result = await signIn('credentials', { email, password, redirect: false, callbackUrl })
      if (result?.error) {
        setCode(result.error)
        setError(ERRORS[result.error] || 'Đăng nhập không thành công, thử lại.')
      } else {
        rememberMethod('password')
        router.push(callbackUrl)
      }
    } catch {
      setError('Có lỗi xảy ra, thử lại.')
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <div className="w-full max-w-md space-y-6">
      <div className="text-center">
        <h2 className="mt-6 text-3xl font-bold tracking-tight text-gray-900">Đăng nhập</h2>
      </div>

      {notice && !error && (
        <Alert>
          <AlertDescription>{notice}</AlertDescription>
        </Alert>
      )}
      {error && (
        <Alert variant="destructive">
          <AlertDescription>
            {error}
            {code === 'unverified' && (
              <> <Link href={`/verify-email?email=${encodeURIComponent(email)}`} className="font-semibold underline">Gửi lại email</Link></>
            )}
          </AlertDescription>
        </Alert>
      )}

      {social.length > 0 && (
        <div className="space-y-3">
          {social.map((p) => (
            <Button
              key={p.id}
              size="lg"
              variant={p.id === 'google' ? 'default' : 'outline'}
              className="w-full"
              onClick={() => {
                rememberMethod('google')
                signIn(p.id, { callbackUrl })
              }}
            >
              Đăng nhập bằng {p.id === 'azure-ad' ? 'Microsoft' : p.name}
            </Button>
          ))}
        </div>
      )}

      <div className="rounded-lg border border-indigo-200 bg-indigo-50 p-4 text-sm text-indigo-900">
        <p className="font-semibold">Sinh viên đăng nhập lần đầu?</p>
        <p className="mt-1">Xác nhận bằng MSSV và ngày sinh, rồi liên kết Google. Không cần email.</p>
        <Button
          asChild
          variant="outline"
          className="mt-3 w-full border-indigo-300 bg-white font-semibold text-indigo-700 hover:bg-indigo-100 hover:text-indigo-800"
        >
          <Link href="/activate">Kích hoạt bằng MSSV</Link>
        </Button>
      </div>

      <div className="border-t border-gray-200 pt-4">
        {canFold && (
          <button
            type="button"
            onClick={() => setShowPassword((v) => !v)}
            aria-expanded={passwordOpen}
            aria-controls="password-login"
            className="flex w-full items-center justify-center gap-1 text-sm font-medium text-gray-600 hover:text-gray-900"
          >
            Đăng nhập bằng email và mật khẩu
            <ChevronDown className={`h-4 w-4 transition-transform ${passwordOpen ? 'rotate-180' : ''}`} />
          </button>
        )}

        {passwordOpen && (
          <form id="password-login" className="mt-4 space-y-6" onSubmit={handleSubmit}>
            <div className="space-y-4">
              <div>
                <Label htmlFor="email">Email</Label>
                <Input id="email" name="email" type="email" autoComplete="email" required value={email}
                  onChange={(e) => setEmail(e.target.value)} className="mt-1" />
              </div>
              <div>
                <Label htmlFor="password">Mật khẩu</Label>
                <Input id="password" name="password" type="password" autoComplete="current-password" required value={password}
                  onChange={(e) => setPassword(e.target.value)} className="mt-1" />
              </div>
            </div>

            <div className="flex justify-between text-sm">
              <Link href="/register" className="font-medium text-indigo-600 hover:text-indigo-500">Đăng ký tài khoản</Link>
              <Link href="/forgot-password" className="font-medium text-indigo-600 hover:text-indigo-500">Quên mật khẩu?</Link>
            </div>

            <Button type="submit" className="w-full" disabled={isLoading}>
              {isLoading ? (<><Loader2 className="mr-2 h-4 w-4 animate-spin" />Đang đăng nhập…</>) : 'Đăng nhập'}
            </Button>
          </form>
        )}
      </div>
    </div>
  )
}

export default function LoginPage() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 py-12 px-4 sm:px-6 lg:px-8">
      <Suspense fallback={<div className="flex justify-center"><Loader2 className="h-8 w-8 animate-spin text-indigo-600" /></div>}>
        <LoginForm />
      </Suspense>
    </div>
  )
}
