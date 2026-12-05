'use client'

import Link from 'next/link'
import { useSession } from 'next-auth/react'
import { ArrowRight, BookOpen, CalendarClock, PlayCircle, Users } from 'lucide-react'
import { PageHeader } from '@/components/app/PageHeader'
import { Panel } from '@/components/app/Panel'

const shortcuts = [
  {
    href: '/teacher/classes',
    title: 'Lớp học',
    description: 'Quản lý danh sách sinh viên, thêm sinh viên mới và chia nhóm.',
    cta: 'Xem lớp học',
    icon: Users,
  },
  {
    href: '/teacher/topics',
    title: 'Chủ đề',
    description: 'Tạo chủ đề thuyết trình, đặt hạn nộp và yêu cầu nộp bài.',
    cta: 'Quản lý chủ đề',
    icon: BookOpen,
  },
]

const steps = [
  { icon: Users, title: 'Tạo lớp học', text: 'Tạo lớp và thêm danh sách sinh viên của lớp.' },
  { icon: CalendarClock, title: 'Tạo chủ đề', text: 'Đặt hạn nộp, tài liệu cần nộp và tiêu chí chấm cho chủ đề.' },
  {
    icon: PlayCircle,
    title: 'Mở buổi thuyết trình',
    text: 'Trong trang chủ đề, bấm trình chiếu để các nhóm lên thuyết trình và nhận điểm.',
  },
]

export default function TeacherDashboardPage() {
  const { data: session } = useSession()
  const name = session?.user?.name

  return (
    <>
      <PageHeader
        title={name ? `Xin chào, ${name}` : 'Tổng quan'}
        description="Quản lý lớp học, chủ đề thuyết trình và bài nộp của sinh viên."
      />

      <div className="grid gap-5 md:grid-cols-2">
        {shortcuts.map(({ href, title, description, cta, icon: Icon }) => (
          <Link key={href} href={href} className="ui-panel ui-panel-hover group relative overflow-hidden p-6">
            <Icon className="pointer-events-none absolute -right-6 -top-6 h-32 w-32 rotate-12 text-blue-900/[0.06]" />
            <span className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-600 to-cyan-500 text-white shadow-lg shadow-blue-500/25">
              <Icon className="h-6 w-6" />
            </span>
            <h2 className="text-lg font-semibold text-slate-900">{title}</h2>
            <p className="mt-1 text-sm leading-relaxed text-slate-600">{description}</p>
            <span className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold text-blue-700">
              {cta}
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
            </span>
          </Link>
        ))}
      </div>

      <Panel className="mt-6" title="Bắt đầu nhanh" description="Ba bước để tổ chức một buổi thuyết trình.">
        <ol className="grid gap-4 md:grid-cols-3">
          {steps.map(({ icon: Icon, title, text }, i) => (
            <li key={title} className="ui-subtle p-4">
              <div className="flex items-center gap-3">
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-blue-600 text-xs font-semibold text-white">
                  {i + 1}
                </span>
                <Icon className="h-5 w-5 text-blue-600" />
              </div>
              <p className="mt-3 font-semibold text-slate-800">{title}</p>
              <p className="mt-1 text-sm text-slate-600">{text}</p>
            </li>
          ))}
        </ol>
      </Panel>
    </>
  )
}
