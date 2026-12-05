'use client'

import { useSearchParams } from 'next/navigation'
import { Suspense } from 'react'
import { CircleAlert } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { AuthCard } from '@/components/app/AuthCard'
import { LoadingState } from '@/components/app/LoadingState'

/** NextAuth's error codes, in words. The raw codes were shown, and decodeURIComponent on an
 *  already-decoded value threw on a stray "%", crashing the error page itself. */
const MESSAGES = {
  Configuration: 'Phương thức đăng nhập này chưa được cấu hình. Dùng email và mật khẩu.',
  AccessDenied: 'Đăng nhập bị từ chối.',
  Verification: 'Liên kết đăng nhập đã hết hạn hoặc đã được dùng.',
  OAuthAccountNotLinked: 'Email này đã có tài khoản. Đăng nhập bằng mật khẩu rồi liên kết Google/Microsoft trong Hồ sơ.',
  OAuthSignin: 'Không mở được trang đăng nhập của nhà cung cấp. Thử lại.',
  OAuthCallback: 'Nhà cung cấp trả về lỗi. Thử lại.',
  CredentialsSignin: 'Email hoặc mật khẩu không đúng.',
  SessionRequired: 'Cần đăng nhập để xem trang này.',
}

function ErrorContent() {
  const searchParams = useSearchParams()
  const error = searchParams.get('error')

  return (
    <AuthCard
      icon={CircleAlert}
      title="Lỗi đăng nhập"
      description={MESSAGES[error] || 'Có lỗi khi đăng nhập. Thử lại.'}
    >
      <Button asChild className="w-full">
        <a href="/login">Về trang đăng nhập</a>
      </Button>
    </AuthCard>
  )
}

export default function ErrorPage() {
  return (
    <Suspense fallback={<LoadingState fullPage />}>
      <ErrorContent />
    </Suspense>
  )
}
