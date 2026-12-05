'use client'

import { useEffect } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useSession } from 'next-auth/react'
import { ArrowRight, FileText, Globe2, KeyRound, Layers3, PlayCircle, Users } from 'lucide-react'
import { PageHeader } from '@/components/app/PageHeader'
import { LoadingState } from '@/components/app/LoadingState'

const cards = [
  {
    href: '/admin/users',
    title: 'Người dùng',
    description: 'Xem và quản lý tài khoản sinh viên, giảng viên và quản trị viên.',
    icon: Users,
  },
  {
    href: '/admin/domains',
    title: 'Tên miền email',
    description: 'Chọn tên miền email nào được nhận vai trò giảng viên hay sinh viên.',
    icon: Globe2,
  },
  {
    href: '/admin/management',
    title: 'Chủ đề & bài nộp',
    description: 'Xem mọi chủ đề và bài nộp của sinh viên trên hệ thống.',
    icon: Layers3,
  },
  {
    href: '/admin/presentation-sections',
    title: 'Phiên thuyết trình',
    description: 'Theo dõi và điều khiển các phiên thuyết trình đang diễn ra.',
    icon: PlayCircle,
  },
  {
    href: '/admin/api-keys',
    title: 'API key',
    description: 'Tạo và thu hồi khóa bí mật cho ứng dụng bên ngoài.',
    icon: KeyRound,
  },
  {
    href: '/admin/api-docs',
    title: 'Tài liệu API',
    description: 'Hướng dẫn và danh sách endpoint cho nhà phát triển.',
    icon: FileText,
  },
]

export default function AdminDashboardPage() {
  const { data: session, status } = useSession()
  const router = useRouter()

  useEffect(() => {
    if (status === 'unauthenticated') {
      router.replace('/login')
    } else if (status === 'authenticated' && session?.user.role !== 'admin') {
      router.replace('/')
    }
  }, [status, session, router])

  if (status === 'loading') return <LoadingState fullPage />

  return (
    <>
      <PageHeader
        title="Quản trị hệ thống"
        description="Quản lý người dùng, quy tắc tên miền, chủ đề và các phiên thuyết trình trên toàn hệ thống."
      />

      <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
        {cards.map(({ href, title, description, icon: Icon }) => (
          <Link key={href} href={href} className="ui-panel ui-panel-hover group flex flex-col p-5">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-600 ring-1 ring-blue-100 transition-colors group-hover:bg-blue-600 group-hover:text-white">
                <Icon className="h-5 w-5" />
              </span>
              <h2 className="font-semibold text-slate-900">{title}</h2>
            </div>
            <p className="mt-3 flex-1 text-sm leading-relaxed text-slate-600">{description}</p>
            <span className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-blue-700">
              Mở
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
            </span>
          </Link>
        ))}
      </div>
    </>
  )
}
