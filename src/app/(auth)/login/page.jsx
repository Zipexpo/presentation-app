'use client'

import { useEffect, useState, Suspense } from 'react'
import { signIn, getProviders } from 'next-auth/react'
import { useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { AuthCard } from '@/components/app/AuthCard'
import { LoadingState } from '@/components/app/LoadingState'
import { returnTarget, withReturn } from '@/lib/returnTo'
import { ChevronDown, GraduationCap, Loader2, LogIn } from 'lucide-react'

/** Codes thrown by authorize() (api/auth/[...nextauth]) and the flags other pages send here. */
const ERRORS = {
  invalid: 'Email hoặc mật khẩu không đúng.',
  // 5 and 15 are MAX_PASSWORD_FAILURES and PASSWORD_BLOCK_MINUTES in lib/passwordLogin.js.
  too_many: 'Nhập sai mật khẩu 5 lần nên đăng nhập bằng mật khẩu bị chặn 15 phút. Thử lại sau, hoặc đăng nhập bằng Google.',
  unverified: 'Email chưa được kích hoạt. Mở thư “Xác nhận email” trong hộp thư (xem cả Spam).',
  no_password: 'Tài khoản này đăng nhập bằng Google/Microsoft: dùng nút “Đăng nhập bằng Google”. Muốn có mật khẩu thì bấm “Quên mật khẩu”.',
  disabled: 'Tài khoản đã bị vô hiệu hóa. Liên hệ giảng viên hoặc quản trị viên.',
  locked: 'Tài khoản đang tạm khóa. Liên hệ giảng viên để nhận mã kích hoạt mới.',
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

const linkClass = 'font-medium text-blue-700 underline-offset-4 hover:text-blue-800 hover:underline'

function LoginForm() {
  const router = useRouter()
  const searchParams = useSearchParams()
  // The page to open once signed in: same-site only, or /login?callbackUrl=https://elsewhere would
  // forward people off-site. After an error at Google, NextAuth sends it back as an absolute URL.
  const callbackUrl =
    returnTarget(searchParams.get('callbackUrl'), typeof window === 'undefined' ? undefined : window.location.origin) || '/'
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
  // a password (one was just set, or the person was told to sign in with it: before linking, or by
  // /activate because the account already has one).
  const [showPassword, setShowPassword] = useState(
    Boolean(notice) || flagError === 'OAuthAccountNotLinked' || searchParams.get('method') === 'password'
  )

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
    <AuthCard icon={LogIn} title="Đăng nhập" description="Chào mừng bạn đến với PresentX.">
      <div className="space-y-5">
        {notice && !error && (
          <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50/80 px-4 py-3 text-sm text-emerald-800">
            {notice}
          </div>
        )}
        {error && (
          <div role="alert" className="rounded-xl border border-red-200 bg-red-50/80 px-4 py-3 text-sm text-red-700">
            {error}
            {code === 'unverified' && (
              <> <Link href={`/verify-email?email=${encodeURIComponent(email)}`} className="font-semibold underline">Gửi lại email</Link></>
            )}
          </div>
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

        <div className="rounded-xl border border-blue-200/80 bg-blue-50/70 p-4 text-sm text-slate-700">
          <p className="flex items-center gap-2 font-semibold text-slate-900">
            <GraduationCap className="h-4 w-4 shrink-0 text-blue-600" aria-hidden="true" />
            Sinh viên đăng nhập lần đầu?
          </p>
          <p className="mt-1">Xác nhận bằng MSSV và ngày sinh, rồi liên kết Google. Không cần email.</p>
          <Button asChild variant="outline" className="mt-3 w-full font-semibold">
            <Link href={withReturn('/activate', callbackUrl)}>Kích hoạt bằng MSSV</Link>
          </Button>
        </div>

        <div className="border-t border-slate-200/70 pt-4">
          {canFold && (
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-expanded={passwordOpen}
              aria-controls="password-login"
              className="flex w-full items-center justify-center gap-1 rounded-md py-1 text-sm font-medium text-slate-600 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            >
              Đăng nhập bằng email và mật khẩu
              <ChevronDown className={`h-4 w-4 transition-transform ${passwordOpen ? 'rotate-180' : ''}`} />
            </button>
          )}

          {passwordOpen && (
            <form id="password-login" className="mt-4 space-y-4" onSubmit={handleSubmit}>
              <div className="space-y-1.5">
                <Label htmlFor="email">Email</Label>
                <Input id="email" name="email" type="email" autoComplete="email" required value={email}
                  onChange={(e) => setEmail(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="password">Mật khẩu</Label>
                <Input id="password" name="password" type="password" autoComplete="current-password" required value={password}
                  onChange={(e) => setPassword(e.target.value)} />
              </div>

              <div className="flex flex-wrap justify-between gap-2 text-sm">
                <Link href="/register" className={linkClass}>Đăng ký tài khoản</Link>
                <Link href="/forgot-password" className={linkClass}>Quên mật khẩu?</Link>
              </div>

              <Button type="submit" className="w-full" disabled={isLoading}>
                {isLoading ? (<><Loader2 className="animate-spin" />Đang đăng nhập…</>) : 'Đăng nhập'}
              </Button>
            </form>
          )}
        </div>
      </div>
    </AuthCard>
  )
}

export default function LoginPage() {
  return (
    <Suspense fallback={<LoadingState fullPage />}>
      <LoginForm />
    </Suspense>
  )
}
