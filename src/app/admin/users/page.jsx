'use client'

import { useDeferredValue, useEffect, useMemo, useState } from 'react'
import { useSession } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  CircleAlert,
  KeyRound,
  Search,
  SearchX,
  Trash2,
  UserCheck,
  Users,
  UserX,
  X,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { PageHeader } from '@/components/app/PageHeader'
import { Panel } from '@/components/app/Panel'
import { EmptyState } from '@/components/app/EmptyState'
import { LoadingState } from '@/components/app/LoadingState'
import { ActivationBadge, StudentAccessDialog } from '@/components/StudentAccess'
import { DEFAULT_SORT, FIRST_DIR, matcher, searchText, sortUsers } from '@/lib/userList'
import { cn } from '@/lib/utils'

const ROLE_OPTIONS = ['student', 'teacher', 'admin']
const ROLE_LABEL = { student: 'Sinh viên', teacher: 'Giảng viên', admin: 'Quản trị viên' }
const ROLE_FILTERS = [
  ['all', 'Tất cả'],
  ['student', 'Sinh viên'],
  ['teacher', 'Giảng viên'],
  ['admin', 'Quản trị viên'],
]

// How the current order reads, under the list's title.
const SORT_TEXT = {
  name: { asc: 'tên A → Z', desc: 'tên Z → A' },
  studentId: { asc: 'MSSV tăng dần', desc: 'MSSV giảm dần' },
  activation: { asc: 'đăng nhập, cần xử lý trước', desc: 'đăng nhập, đã kích hoạt trước' },
  role: { asc: 'vai trò, quản trị viên trước', desc: 'vai trò, sinh viên trước' },
  active: { asc: 'trạng thái, bị vô hiệu hóa trước', desc: 'trạng thái, đang hoạt động trước' },
  createdAt: { asc: 'ngày tạo, cũ nhất trước', desc: 'ngày tạo, mới nhất trước' },
}

// Rows drawn at once. The list holds every account, and each row has a select and three buttons.
const PAGE = 100

const PILL = 'inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset'

const count = (n) => n.toLocaleString('vi-VN')

// A long address may wrap before the @ on a narrow screen, never in the middle of a word.
const breakableEmail = (email) => {
  const at = String(email || '').indexOf('@')
  return at > 0 ? <>{email.slice(0, at)}<wbr />{email.slice(at)}</> : email
}

/** A column title that sorts the table; a second click reverses the order. */
function SortHeader({ column, label, title, sort, onSort, className }) {
  const active = sort.column === column
  const Icon = !active ? ArrowUpDown : sort.dir === 'asc' ? ArrowUp : ArrowDown
  return (
    <th className={className} aria-sort={active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
      <button
        type="button"
        onClick={() => onSort(column)}
        title={title}
        className={cn(
          'group -mx-1 inline-flex items-center gap-1 rounded px-1 uppercase tracking-wide transition-colors hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
          active && 'text-slate-900'
        )}
      >
        {label}
        <Icon
          className={cn('h-3.5 w-3.5 shrink-0', active ? 'text-blue-600' : 'text-slate-300 group-hover:text-slate-500')}
          aria-hidden="true"
        />
      </button>
    </th>
  )
}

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
  const [query, setQuery] = useState('')
  const [role, setRole] = useState('all')
  const [sort, setSort] = useState(DEFAULT_SORT)
  const [limit, setLimit] = useState(PAGE)
  // Rows edited since the search, filter or order last changed are placed and filtered by their
  // values from before the edit. Otherwise changing a role under "Sinh viên" made the row vanish,
  // and a change while sorted by that column made it jump away from the pointer.
  const [frozen, setFrozen] = useState(() => new Map())
  // Typing stays smooth while a few thousand rows filter behind it.
  const deferredQuery = useDeferredValue(query)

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

  // Search text per account, worked out once per load or edit rather than on every key press.
  const texts = useMemo(() => new Map(users.map((u) => [u._id, searchText(u)])), [users])

  const { rows, roleCounts } = useMemo(() => {
    const valuesOf = (u) => frozen.get(u._id) || u
    const matches = matcher(deferredQuery)
    const found = users.filter((u) => matches(frozen.has(u._id) ? searchText(frozen.get(u._id)) : texts.get(u._id) || ''))
    const counts = { all: found.length, student: 0, teacher: 0, admin: 0 }
    for (const u of found) if (u.role in counts) counts[u.role] += 1
    const inRole = role === 'all' ? found : found.filter((u) => valuesOf(u).role === role)
    return { rows: sortUsers(inRole, sort, valuesOf), roleCounts: counts }
  }, [users, texts, frozen, deferredQuery, role, sort])

  const filtered = Boolean(query.trim()) || role !== 'all'
  const shown = rows.slice(0, limit)

  const changeQuery = (value) => {
    setQuery(value)
    setLimit(PAGE)
    setFrozen(new Map())
  }
  const changeRole = (value) => {
    setRole(value)
    setLimit(PAGE)
    setFrozen(new Map())
  }
  const changeSort = (column) => {
    setSort((s) => (s.column === column ? { column, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { column, dir: FIRST_DIR[column] }))
    setFrozen(new Map())
  }
  const clearFilters = () => {
    changeQuery('')
    setRole('all')
  }
  // Keeps an edited row's earlier values for placing it (see `frozen`).
  const freeze = (id) => {
    const before = users.find((u) => u._id === id)
    if (before) setFrozen((prev) => (prev.has(id) ? prev : new Map(prev).set(id, before)))
  }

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
        freeze(id)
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

  const sortText = SORT_TEXT[sort.column]?.[sort.dir]
  const description = `${filtered ? `${count(rows.length)} / ` : ''}${count(users.length)} người dùng${sortText ? ` · sắp theo ${sortText}` : ''}`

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

      <Panel title="Danh sách người dùng" description={description} icon={Users} padded={false}>
        {users.length === 0 ? (
          <div className="p-5 sm:p-6">
            <EmptyState icon={Users} title="Chưa có người dùng nào" />
          </div>
        ) : (
          <>
            <div className="flex flex-col gap-3 border-b border-slate-200/60 px-5 py-3 sm:px-6 xl:flex-row xl:items-center xl:justify-between">
              <div className="relative w-full min-w-0 xl:max-w-sm">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
                <Input
                  value={query}
                  onChange={(e) => changeQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape' && query) {
                      e.preventDefault()
                      changeQuery('')
                    }
                  }}
                  placeholder="Tìm theo tên, email, MSSV…"
                  aria-label="Tìm người dùng theo tên, email hoặc MSSV"
                  enterKeyHint="search"
                  className="bg-white/75 pl-9 pr-9"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => changeQuery('')}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    aria-label="Xóa nội dung tìm kiếm"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                )}
              </div>

              <div role="group" aria-label="Lọc theo vai trò" className="flex flex-wrap gap-1 self-start rounded-lg bg-white/60 p-1 ring-1 ring-slate-200/70 xl:shrink-0 xl:self-auto">
                {ROLE_FILTERS.map(([value, label]) => {
                  const on = role === value
                  return (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={on}
                      onClick={() => changeRole(value)}
                      className={cn(
                        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                        on ? 'bg-white text-blue-700 shadow-sm ring-1 ring-slate-200/70' : 'text-slate-600 hover:text-slate-900'
                      )}
                    >
                      {label}
                      <span className={cn('rounded-full px-1.5 text-xs tabular-nums', on ? 'bg-blue-50 text-blue-700' : 'bg-slate-100 text-slate-500')}>
                        {count(roleCounts[value])}
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>

            {rows.length === 0 ? (
              <div className="p-5 sm:p-6">
                <EmptyState
                  icon={SearchX}
                  title="Không tìm thấy người dùng phù hợp"
                  description="Thử tìm bằng một phần khác của tên, email hay MSSV, hoặc chọn vai trò khác."
                  action={<Button variant="outline" onClick={clearFilters}>Xóa tìm kiếm và bộ lọc</Button>}
                />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="ui-table [&_tbody_td]:px-3 [&_thead_th]:px-3">
                  <thead>
                    <tr>
                      <SortHeader column="name" label="Người dùng" title="Sắp xếp theo tên" sort={sort} onSort={changeSort} />
                      <SortHeader column="studentId" label="MSSV" title="Sắp xếp theo MSSV" sort={sort} onSort={changeSort} />
                      <SortHeader column="activation" label="Đăng nhập" title="Sắp xếp theo tình trạng đăng nhập" sort={sort} onSort={changeSort} />
                      <SortHeader column="role" label="Vai trò" title="Sắp xếp theo vai trò" sort={sort} onSort={changeSort} />
                      <SortHeader column="active" label="Trạng thái" title="Sắp xếp theo trạng thái tài khoản" sort={sort} onSort={changeSort} />
                      <SortHeader column="createdAt" label="Ngày tạo" title="Sắp xếp theo ngày tạo" sort={sort} onSort={changeSort} />
                      <th className="text-right">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shown.map((user) => {
                      const who = user.name || user.email
                      const created = user.createdAt ? new Date(user.createdAt) : null
                      return (
                        <tr key={user._id}>
                          <td>
                            <div className="font-medium text-slate-900">{user.name || '-'}</div>
                            <div className="text-xs text-slate-500">{breakableEmail(user.email)}</div>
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
                              {ROLE_OPTIONS.map((r) => (
                                <option key={r} value={r}>
                                  {ROLE_LABEL[r] ?? r}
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
                          <td className="whitespace-nowrap tabular-nums text-slate-600">
                            {created ? (
                              <time dateTime={created.toISOString()} title={created.toLocaleString('vi-VN')}>
                                {created.toLocaleDateString('vi-VN')}
                              </time>
                            ) : (
                              '-'
                            )}
                          </td>
                          <td>
                            <div className="flex items-center justify-end gap-1">
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-8 w-8"
                                onClick={() => setAccessFor(user)}
                                aria-label={`Quản lý đăng nhập của ${who}`}
                                title="Quản lý đăng nhập"
                              >
                                <KeyRound />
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

            {rows.length > shown.length && (
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200/60 px-5 py-3 text-sm text-slate-500 sm:px-6">
                <span>
                  Đang hiện {count(shown.length)} / {count(rows.length)} người dùng
                </span>
                <div className="flex gap-2">
                  <Button variant="outline" size="sm" onClick={() => setLimit((n) => n + PAGE)}>
                    Hiện thêm {count(Math.min(PAGE, rows.length - shown.length))}
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => setLimit(Infinity)}>
                    Hiện tất cả
                  </Button>
                </div>
              </div>
            )}
          </>
        )}
      </Panel>

      <StudentAccessDialog
        person={accessFor}
        open={Boolean(accessFor)}
        onOpenChange={(open) => { if (!open) setAccessFor(null) }}
        onChanged={(activation) => {
          if (!accessFor) return
          freeze(accessFor._id)
          setUsers((prev) => prev.map((u) => (u._id === accessFor._id ? { ...u, activation } : u)))
        }}
      />
    </>
  )
}
