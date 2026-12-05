'use client'

import { useEffect, useState } from 'react'
import { useSession } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { BookOpen, CalendarClock, Plus, Presentation, Share2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { PageHeader } from '@/components/app/PageHeader'
import { Panel } from '@/components/app/Panel'
import { EmptyState } from '@/components/app/EmptyState'
import { LoadingState } from '@/components/app/LoadingState'
import { cn } from '@/lib/utils'

const PILL = 'inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset'

// Date in vi-VN plus the time of day, which matters for a deadline.
const formatDateTime = (value) => {
  if (!value) return '-'
  const d = new Date(value)
  return `${d.toLocaleDateString('vi-VN')}, ${d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}`
}

// Optional parts of a submission a topic can ask for, keyed as in form.submissionConfig.
const REQUIREMENTS = [
  { key: 'includeSourceCode', label: 'Liên kết mã nguồn' },
  { key: 'includeThumbnail', label: 'Ảnh thu nhỏ (URL)' },
  { key: 'includeMaterials', label: 'Tài liệu khác' },
  { key: 'includeGroupName', label: 'Tên nhóm (không bắt buộc)' },
]

export default function TeacherTopicsPage() {
  const { data: session, status } = useSession()
  const router = useRouter()
  const [topics, setTopics] = useState([])
  const [classes, setClasses] = useState([])
  const [loading, setLoading] = useState(true)
  const [form, setForm] = useState({
    title: '',
    description: '',
    submissionDeadline: '',
    presentationDate: '',
    submissionConfig: {
      includeSourceCode: false,
      includeThumbnail: false,
      includeMaterials: false,
      includeGroupName: false,
    },
    classId: ''
  })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (status === 'unauthenticated') {
      router.replace('/login')
      return
    }
    if (status === 'authenticated' && session?.user.role !== 'teacher') {
      router.replace('/')
      return
    }
  }, [status, session, router])

  useEffect(() => {
    const fetchData = async () => {
      try {
        const [resTopics, resClasses] = await Promise.all([
          fetch('/api/teacher/topics'),
          fetch('/api/teacher/classes')
        ]);

        if (resTopics.ok) {
          const data = await resTopics.json();
          setTopics(data);
        }
        if (resClasses.ok) {
          const data = await resClasses.json();
          setClasses(data);
        }
      } finally {
        setLoading(false)
      }
    }
    fetchData()
  }, [])

  const handleChange = (e) => {
    const { name, value } = e.target
    setForm((prev) => ({ ...prev, [name]: value }))
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    setSaving(true)
    try {
      const payload = {
        ...form,
        submissionDeadline: form.submissionDeadline ? new Date(form.submissionDeadline).toISOString() : '',
        presentationDate: form.presentationDate ? new Date(form.presentationDate).toISOString() : ''
      }
      const res = await fetch('/api/teacher/topics', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const data = await res.json()
      if (!res.ok) {
        throw new Error(data.error || 'Không tạo được chủ đề.')
      }
      setTopics((prev) => [data, ...prev])
      setForm({
        title: '',
        description: '',
        submissionDeadline: '',
        presentationDate: '',
      })
    } catch (err) {
      console.error('Error in topic creation:', err);
      setError(err.message || 'Đã có lỗi xảy ra. Vui lòng thử lại.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <PageHeader
        title="Chủ đề"
        description="Tạo chủ đề thuyết trình, đặt hạn nộp và quản lý các chủ đề bạn tạo hoặc được mời tham gia."
      />

      <div className="grid items-start gap-6 xl:grid-cols-5">
        <Panel className="min-w-0 xl:col-span-2" title="Tạo chủ đề mới" icon={Plus}>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="title">Tên chủ đề</Label>
              <Input
                id="title"
                name="title"
                value={form.title}
                onChange={handleChange}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="classId">Lớp học (không bắt buộc)</Label>
              <select
                id="classId"
                name="classId"
                // `?? ''`: the form reset after creating a topic leaves classId out.
                value={form.classId ?? ''}
                onChange={handleChange}
                className="h-9 w-full rounded-md border border-input bg-white/75 px-3 text-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              >
                <option value="">Không giới hạn theo lớp</option>
                {classes.map(cls => (
                  <option key={cls._id} value={cls._id}>{cls.name}</option>
                ))}
              </select>
              <p className="text-xs text-slate-500">
                Khi gắn lớp, chỉ sinh viên của lớp đó mới nộp bài được và mới được tìm thấy khi thêm thành viên vào nhóm.
              </p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="description">Mô tả</Label>
              <Input
                id="description"
                name="description"
                value={form.description}
                onChange={handleChange}
                required
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-1">
              <div className="space-y-1.5">
                <Label htmlFor="submissionDeadline">Hạn nộp</Label>
                <Input
                  id="submissionDeadline"
                  name="submissionDeadline"
                  type="datetime-local"
                  value={form.submissionDeadline}
                  onChange={handleChange}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="presentationDate">Ngày thuyết trình</Label>
                <Input
                  id="presentationDate"
                  name="presentationDate"
                  type="datetime-local"
                  value={form.presentationDate}
                  onChange={handleChange}
                  required
                />
              </div>
            </div>

            {error && (
              <div role="alert" className="rounded-xl border border-red-200 bg-red-50/80 px-4 py-3 text-sm text-red-700">
                {error}
              </div>
            )}

            <div role="group" aria-labelledby="submission-requirements" className="ui-subtle space-y-3 p-4">
              <p id="submission-requirements" className="text-sm font-semibold text-slate-800">Yêu cầu nộp bài</p>
              <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-1">
                {REQUIREMENTS.map(({ key, label }) => (
                  <label key={key} className="flex cursor-pointer items-center gap-2 text-sm text-slate-700">
                    <input
                      type="checkbox"
                      // `?.`: the form reset after creating a topic leaves submissionConfig out.
                      checked={Boolean(form.submissionConfig?.[key])}
                      onChange={(e) => setForm(p => ({
                        ...p,
                        submissionConfig: { ...p.submissionConfig, [key]: e.target.checked }
                      }))}
                      className="h-4 w-4 shrink-0 cursor-pointer accent-blue-600"
                    />
                    <span>{label}</span>
                  </label>
                ))}
              </div>
            </div>

            <Button type="submit" disabled={saving}>
              {saving ? 'Đang tạo…' : 'Tạo chủ đề'}
            </Button>
          </form>
        </Panel>

        <Panel
          className="min-w-0 xl:col-span-3"
          title="Danh sách chủ đề"
          description={!loading && topics.length ? `${topics.length} chủ đề` : undefined}
          icon={BookOpen}
        >
          {loading ? (
            <LoadingState label="Đang tải chủ đề…" />
          ) : !topics.length ? (
            <EmptyState
              icon={BookOpen}
              title="Chưa có chủ đề nào"
              description="Tạo chủ đề đầu tiên để sinh viên bắt đầu nộp bài."
            />
          ) : (
            <ul className="space-y-3">
              {topics.map((topic) => {
                // The list can arrive before the session does: session.user crashed the page then.
                const isOwner = Boolean(session?.user?.id) && String(topic.teacherId) === String(session.user.id);
                return (
                  <li
                    key={topic._id}
                    className={cn(
                      'rounded-xl border p-4 transition-colors',
                      isOwner
                        ? 'border-white/70 bg-white/50 hover:bg-white/75'
                        : 'border-blue-100 bg-blue-50/50 hover:bg-blue-50/80'
                    )}
                  >
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="break-words font-semibold text-slate-900">{topic.title}</h3>
                          {isOwner ? (
                            <span className={cn(PILL, 'bg-emerald-50 text-emerald-700 ring-emerald-200')}>Chủ sở hữu</span>
                          ) : (
                            <span className={cn(PILL, 'bg-blue-50 text-blue-700 ring-blue-200')}>Được mời</span>
                          )}
                        </div>
                        <p className="mt-1 break-words text-sm text-slate-600">
                          {topic.description}
                        </p>
                      </div>
                      <Button asChild size="sm" variant={isOwner ? "outline" : "secondary"} className="shrink-0 self-start">
                        <Link href={`/teacher/topic/${topic._id}`}>
                          {isOwner ? 'Quản lý' : 'Xem'}
                        </Link>
                      </Button>
                    </div>
                    <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-500">
                      <span className="inline-flex items-center gap-1.5">
                        <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
                        Hạn nộp:{' '}
                        <span className="font-medium text-slate-700">{formatDateTime(topic.submissionDeadline)}</span>
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <Presentation className="h-3.5 w-3.5" aria-hidden="true" />
                        Thuyết trình:{' '}
                        <span className="font-medium text-slate-700">{formatDateTime(topic.presentationDate)}</span>
                      </span>
                      {isOwner && topic.invitedTeachers?.length > 0 && (
                        <TooltipProvider delayDuration={0}>
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <span
                                tabIndex={0}
                                className="inline-flex cursor-help items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-slate-600 transition-colors hover:bg-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                              >
                                <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                                Chia sẻ với {topic.invitedTeachers.length} giảng viên
                              </span>
                            </TooltipTrigger>
                            <TooltipContent className="bg-slate-900 border-slate-800 text-slate-100 text-xs shadow-xl p-3">
                              <p className="font-semibold mb-1 text-slate-400">Giảng viên được mời:</p>
                              <ul className="list-disc pl-3 space-y-0.5">
                                {topic.invitedTeachers.map((email, i) => (
                                  <li key={i}>{email}</li>
                                ))}
                              </ul>
                            </TooltipContent>
                          </Tooltip>
                        </TooltipProvider>
                      )}
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </Panel>
      </div>
    </>
  )
}
