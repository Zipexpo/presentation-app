'use client'

import { useEffect, useState } from 'react'
import { useSession } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import { CircleAlert, KeyRound, Trash2, UserCheck, Users, UserX, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { PageHeader } from '@/components/app/PageHeader'
import { Panel } from '@/components/app/Panel'
import { EmptyState } from '@/components/app/EmptyState'
import { LoadingState } from '@/components/app/LoadingState'
import { ActivationBadge, StudentAccessDialog } from '@/components/StudentAccess'

const ROLE_OPTIONS = ['student', 'teacher', 'admin']
const ROLE_LABEL = { student: 'Sinh viên', teacher: 'Giảng viên', admin: 'Quản trị viên' }

const PILL = 'inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset'

export default function AdminUsersPage() {
  const { data: session, status } = useSession()
  const router = useRouter()
  const [users, setUsers] = useState([])
  const [loading, setLoading] = useState(true)
  const [savingId, setSavingId] = useState(null)
  // The person whose sign-in (activation, linked Google, lock, code) is being managed.
  const [accessFor, setAccessFor] = useState(null)
  // A failed load, role change, lock or delete used to only reach the console: the admin saw the
  // select jump back, or nothing at all, with no reason.
  const [error, setError] = useState('')

  useEffect(() => {
    if (status === 'unauthenticated') {
      router.replace('/login')
      return
    }
    if (status === 'authenticated' && session?.user.role !== 'admin') {
      router.replace('/')
      return
    }
  }, [status, session, router])

  useEffect(() => {
    const fetchUsers = async () => {
      try {
        const res = await fetch('/api/admin/users')
        const data = await res.json().catch(() => ({}))
        if (res.ok) setUsers(data)
        else setError(data.error || 'Không tải được danh sách người dùng.')
      } catch {
        setError('Không tải được danh sách người dùng. Vui lòng thử lại.')
      } finally {
        setLoading(false)
      }
    }
    fetchUsers()
  }, [])

  const updateUser = async (id, updates) => {
    setSavingId(id)
    try {
      const res = await fetch('/api/admin/users', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, ...updates }),
      })
      const data = await res.json().catch(() => ({}))
      if (res.ok) {
        setError('')
        setUsers((prev) => prev.map((u) => (u._id === id ? { ...u, ...data } : u)))
      } else {
        setError(data.error || 'Không cập nhật được người dùng.')
      }
    } catch {
      setError('Không cập nhật được người dùng. Vui lòng thử lại.')
    } finally {
      setSavingId(null)
    }
  }

  const deleteUser = async (id) => {
    if (!confirm('Bạn có chắc muốn xóa người dùng này?')) return
    setSavingId(id)
    try {
      const res = await fetch(`/api/admin/users?id=${id}`, {
        method: 'DELETE',
      })
      if (res.ok) {
        setError('')
        setUsers((prev) => prev.filter((u) => u._id !== id))
      } else {
        const data = await res.json().catch(() => ({}))
        setError(data.error || 'Không xóa được người dùng.')
      }
    } catch {
      setError('Không xóa được người dùng. Vui lòng thử lại.')
    } finally {
      setSavingId(null)
    }
  }

  if (loading) {
    return <LoadingState fullPage label="Đang tải người dùng…" />
  }

  return (
    <>
      <PageHeader
        title="Người dùng"
        description="Xem và quản lý tài khoản sinh viên, giảng viên và quản trị viên."
      />

      {error && (
        <div role="alert" className="mb-6 flex items-start gap-3 rounded-xl border border-red-200 bg-red-50/80 px-4 py-3 text-sm text-red-700">
          <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p className="min-w-0 flex-1">{error}</p>
          <button type="button" onClick={() => setError('')} className="shrink-0 text-red-600 hover:text-red-800" aria-label="Đóng thông báo">
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      <Panel title="Danh sách người dùng" description={`${users.length} người dùng`} icon={Users} padded={false}>
        {users.length === 0 ? (
          <div className="p-5 sm:p-6">
            <EmptyState icon={Users} title="Chưa có người dùng nào" />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="ui-table">
              <thead>
                <tr>
                  <th>Người dùng</th>
                  <th>MSSV</th>
                  <th>Đăng nhập</th>
                  <th>Vai trò</th>
                  <th>Trạng thái</th>
                  <th className="text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {users.map((user) => {
                  const who = user.name || user.email
                  return (
                    <tr key={user._id}>
                      <td>
                        <div className="font-medium text-slate-900">{user.name || '-'}</div>
                        <div className="text-xs text-slate-500">{user.email}</div>
                      </td>
                      <td>
                        <span className="font-mono text-slate-600">{user.studentId || '-'}</span>
                      </td>
                      <td>
                        <ActivationBadge activation={user.activation} />
                      </td>
                      <td>
                        <select
                          value={user.role}
                          onChange={(e) =>
                            updateUser(user._id, { role: e.target.value })
                          }
                          aria-label={`Vai trò của ${who}`}
                          className="h-9 w-full min-w-[9.5rem] rounded-md border border-input bg-white/75 px-3 text-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
                          disabled={savingId === user._id}
                        >
                          {ROLE_OPTIONS.map((role) => (
                            <option key={role} value={role}>
                              {ROLE_LABEL[role] ?? role}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td>
                        {user.active ? (
                          <span className={`${PILL} bg-emerald-50 text-emerald-700 ring-emerald-200`}>
                            Đang hoạt động
                          </span>
                        ) : (
                          <span className={`${PILL} bg-red-50 text-red-700 ring-red-200`}>
                            Đã vô hiệu hóa
                          </span>
                        )}
                      </td>
                      <td>
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setAccessFor(user)}
                          >
                            <KeyRound />
                            Quản lý đăng nhập
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8"
                            disabled={savingId === user._id}
                            onClick={() =>
                              updateUser(user._id, { active: !user.active })
                            }
                            aria-label={user.active ? `Vô hiệu hóa tài khoản của ${who}` : `Bật lại tài khoản của ${who}`}
                            title={user.active ? 'Vô hiệu hóa tài khoản' : 'Bật lại tài khoản'}
                          >
                            {user.active ? <UserX /> : <UserCheck />}
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-red-600 hover:bg-red-50 hover:text-red-700"
                            disabled={savingId === user._id}
                            onClick={() => deleteUser(user._id)}
                            aria-label={`Xóa người dùng ${who}`}
                            title="Xóa người dùng"
                          >
                            <Trash2 />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <StudentAccessDialog
        person={accessFor}
        open={Boolean(accessFor)}
        onOpenChange={(open) => { if (!open) setAccessFor(null) }}
        onChanged={(activation) =>
          setUsers((prev) => prev.map((u) => (u._id === accessFor?._id ? { ...u, activation } : u)))
        }
      />
    </>
  )
}
