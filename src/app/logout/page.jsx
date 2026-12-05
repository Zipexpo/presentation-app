'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { signOut, useSession } from 'next-auth/react'
import { LogOut } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { AuthCard } from '@/components/app/AuthCard'

export default function LogoutPage() {
  const { status } = useSession()
  const router = useRouter()

  useEffect(() => {
    if (status === 'unauthenticated') {
      router.replace('/login')
    }
  }, [status, router])

  const handleSignOut = async () => {
    await signOut({ callbackUrl: '/login' })
  }

  return (
    <AuthCard icon={LogOut} title="Đăng xuất" description="Bạn có chắc muốn đăng xuất khỏi tài khoản?">
      <div className="grid grid-cols-2 gap-3">
        <Button variant="outline" onClick={() => router.back()}>
          Hủy
        </Button>
        <Button variant="destructive" onClick={handleSignOut}>
          Đăng xuất
        </Button>
      </div>
    </AuthCard>
  )
}
