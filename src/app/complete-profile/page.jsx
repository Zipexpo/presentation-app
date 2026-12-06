'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { useSession, signOut } from 'next-auth/react'
import { KeyRound, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { AuthCard } from '@/components/app/AuthCard'
import { LoadingState } from '@/components/app/LoadingState'
import { returnTarget, withReturn } from '@/lib/returnTo'

/** The page the person was opening when the middleware stopped them here (its ?callbackUrl=). */
const comeBackTo = () => returnTarget(new URLSearchParams(window.location.search).get('callbackUrl'))

export default function CompleteProfilePage() {
  const { data: session, status } = useSession()
  const router = useRouter()

  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (status === 'unauthenticated') {
      router.replace(withReturn('/login', comeBackTo()))
    }
    if (status === 'authenticated' && session?.user?.profileCompleted) {
      router.replace(comeBackTo() || '/')
    }
  }, [status, session, router])

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')

    if (password.length < 8) {
      setError('Mật khẩu cần ít nhất 8 ký tự.')
      return
    }
    if (password !== confirmPassword) {
      setError('Hai mật khẩu chưa khớp.')
      return
    }

    setLoading(true)
    try {
      const res = await fetch('/api/auth/complete-profile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      })

      const data = await res.json()
      if (!res.ok) {
        throw new Error(data.error || 'Không lưu được, thử lại.')
      }

      // Profile saved; sign out so the user can log in with the new password, then go on to the
      // page they were opening
      await signOut({ callbackUrl: withReturn('/login?profileCompleted=1', comeBackTo()) })
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  if (status === 'loading') {
    return <LoadingState fullPage />
  }

  // The old form also asked for a username nothing could sign in with.
  return (
    <AuthCard
      icon={KeyRound}
      title="Đặt mật khẩu"
      description={
        <>
          Đặt mật khẩu để đăng nhập bằng email{' '}
          {session?.user?.email ? <b className="break-all text-slate-800">{session.user.email}</b> : null} (cả ở Teamwo),
          ngoài Google/Microsoft.
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="password">Mật khẩu</Label>
          <Input
            id="password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            minLength={8}
            placeholder="Ít nhất 8 ký tự"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="confirmPassword">Nhập lại mật khẩu</Label>
          <Input
            id="confirmPassword"
            type="password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            required
            minLength={8}
          />
        </div>

        {error && (
          <div role="alert" className="rounded-xl border border-red-200 bg-red-50/80 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}

        <Button type="submit" className="w-full" disabled={loading}>
          {loading ? (<><Loader2 className="animate-spin" />Đang lưu…</>) : 'Lưu và tiếp tục'}
        </Button>
      </form>
    </AuthCard>
  )
}
