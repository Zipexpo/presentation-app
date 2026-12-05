'use client';

import { useSession } from 'next-auth/react';
import Link from 'next/link';
import {
  ArrowRight,
  BarChart3,
  CalendarClock,
  ClipboardCheck,
  FileText,
  MessagesSquare,
  PlayCircle,
  Timer,
  Upload,
  Users,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { LoadingState } from '@/components/app/LoadingState';
import { useRoleSwitch } from '@/components/layout/RoleSwitch';
import { dashboardPath } from '@/lib/roles';

/** Labels of the role buttons a person with several roles picks from. */
const DASHBOARD_LABELS = { admin: 'Trang quản trị', teacher: 'Trang giảng viên', student: 'Trang sinh viên' };

const linkClass = 'font-medium text-slate-600 underline-offset-4 hover:text-blue-700 hover:underline';

export default function Home() {
  const { data: session, status } = useSession();
  // An admin who also teaches picks a dashboard instead of always landing on the admin one.
  const { roles, current, busy, choose } = useRoleSwitch();
  const isLoading = status === 'loading';

  if (isLoading) {
    return <LoadingState fullPage />;
  }

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-10 sm:px-6">
      {/* Hero */}
      <section className="pt-4 text-center sm:pt-10">
        <h1 className="mx-auto max-w-3xl text-4xl font-bold tracking-tight text-slate-900 sm:text-5xl">
          Thuyết trình trên lớp,{' '}
          <span className="bg-gradient-to-br from-blue-600 to-cyan-500 bg-clip-text text-transparent">
            gọn gàng từ đầu đến cuối
          </span>
        </h1>
        <p className="mx-auto mt-5 max-w-2xl text-base leading-relaxed text-slate-600 sm:text-lg">
          Quản lý chủ đề, bài nộp, buổi thuyết trình, nhận xét và chấm điểm của sinh viên ở cùng một nơi.
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          {session && roles.length > 1 ? (
            roles.map((r) => (
              <Button
                key={r}
                size="lg"
                variant={r === current ? 'default' : 'outline'}
                disabled={busy}
                onClick={() => choose(r)}
              >
                {DASHBOARD_LABELS[r] || r}
              </Button>
            ))
          ) : session ? (
            <Button asChild size="lg">
              <Link href={dashboardPath(session.user.role)}>
                Vào trang của tôi
                <ArrowRight />
              </Link>
            </Button>
          ) : (
            <>
              <Button asChild size="lg">
                <Link href="/register">
                  Tạo tài khoản
                  <ArrowRight />
                </Link>
              </Button>
              <Button asChild size="lg" variant="outline">
                <Link href="/login">Đăng nhập</Link>
              </Button>
            </>
          )}
        </div>
      </section>

      {/* Features */}
      <section className="mt-16 sm:mt-20">
        <div className="text-center">
          <h2 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">Tính năng chính</h2>
          <p className="mt-2 text-slate-600">Những gì PresentX hỗ trợ giảng viên và sinh viên trong một học phần.</p>
        </div>
        <div className="mt-8 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {features.map(({ name, description, icon: Icon }) => (
            <div key={name} className="ui-panel p-5">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600 ring-1 ring-blue-100">
                  <Icon className="h-5 w-5" />
                </span>
                <h3 className="font-semibold text-slate-900">{name}</h3>
              </div>
              <p className="mt-3 text-sm leading-relaxed text-slate-600">{description}</p>
            </div>
          ))}
        </div>
      </section>

      {/* How it works */}
      <section className="ui-panel mt-16 p-5 sm:p-8">
        <div className="text-center">
          <h2 className="text-2xl font-bold tracking-tight text-slate-900">Cách hoạt động</h2>
          <p className="mt-2 text-slate-600">Ba bước từ lúc tạo lớp đến khi chấm điểm.</p>
        </div>
        <ol className="mt-6 grid gap-4 md:grid-cols-3">
          {steps.map(({ title, text, icon: Icon }, i) => (
            <li key={title} className="ui-subtle p-4">
              <div className="flex items-center gap-3">
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-blue-600 text-xs font-semibold text-white">
                  {i + 1}
                </span>
                <Icon className="h-5 w-5 text-blue-600" />
              </div>
              <p className="mt-3 font-semibold text-slate-800">{title}</p>
              <p className="mt-1 text-sm leading-relaxed text-slate-600">{text}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* Call to action */}
      {!session && (
        <section className="mt-16 text-center">
          <h2 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            Sẵn sàng cho buổi thuyết trình tiếp theo?
          </h2>
          <p className="mx-auto mt-3 max-w-xl text-slate-600">
            Tạo tài khoản để bắt đầu dùng PresentX cho lớp học của bạn.
          </p>
          <div className="mt-6">
            <Button asChild size="lg">
              <Link href="/register">Đăng ký ngay</Link>
            </Button>
          </div>
        </section>
      )}

      {/* The privacy link must stay on the home page: Google's OAuth consent screen lists both. */}
      <footer className="mt-16 border-t border-slate-200/70 pt-6 text-center text-sm text-slate-500">
        &copy; {new Date().getFullYear()} PresentX
        {' · '}
        <Link href="/privacy" className={linkClass}>
          Chính sách quyền riêng tư
        </Link>
      </footer>
    </div>
  );
}

const features = [
  {
    name: 'Lên lịch thuyết trình',
    description: 'Đặt hạn nộp và tổ chức buổi thuyết trình cho từng chủ đề của lớp.',
    icon: CalendarClock,
  },
  {
    name: 'Nộp bài',
    description: 'Sinh viên nộp dự án cùng mọi tài liệu cần thiết ở cùng một nơi.',
    icon: FileText,
  },
  {
    name: 'Nhận xét trực tiếp',
    description: 'Nhận xét và hỏi đáp ngay trong lúc các nhóm thuyết trình.',
    icon: MessagesSquare,
  },
  {
    name: 'Tiêu chí chấm điểm',
    description: 'Tạo và áp dụng tiêu chí chấm điểm riêng để đánh giá thống nhất.',
    icon: ClipboardCheck,
  },
  {
    name: 'Đồng hồ tự động',
    description: 'Đồng hồ đếm giờ kèm cảnh báo giúp buổi thuyết trình đúng thời lượng.',
    icon: Timer,
  },
  {
    name: 'Tổng hợp kết quả',
    description: 'Xem phân bố điểm và nhận xét của từng nhóm, xuất điểm khi kết thúc.',
    icon: BarChart3,
  },
];

const steps = [
  {
    icon: Users,
    title: 'Tạo lớp học và chủ đề',
    text: 'Giảng viên thêm danh sách sinh viên, mở chủ đề với hạn nộp và tiêu chí chấm điểm.',
  },
  {
    icon: Upload,
    title: 'Sinh viên nộp bài',
    text: 'Sinh viên kích hoạt tài khoản bằng MSSV, lập nhóm và nộp dự án trước hạn nộp.',
  },
  {
    icon: PlayCircle,
    title: 'Trình chiếu và chấm điểm',
    text: 'Các nhóm lần lượt thuyết trình; người xem gửi nhận xét và chấm điểm trực tiếp.',
  },
];
