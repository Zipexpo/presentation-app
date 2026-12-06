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
  Sparkles,
  Timer,
  Upload,
  Users,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { HomeHero } from '@/components/home/HomeHero';
import { HomePresenter } from '@/components/home/HomePresenter';
import { Reveal } from '@/components/home/Reveal';
import './home.css';

const linkClass = 'font-medium text-slate-600 underline-offset-4 hover:text-blue-700 hover:underline';

const SPARKLE_PATH = 'M12 0C12.9 6.6 17.4 11.1 24 12 17.4 12.9 12.9 17.4 12 24 11.1 17.4 6.6 12.9 0 12 6.6 11.1 11.1 6.6 12 0Z';

export default function Home() {
  const { status } = useSession();

  return (
    <div className="home-page">
      <HomeHero />

      {/* The presenter stands beside the features and the steps. */}
      <div className="home-tour">
        <HomePresenter />
        <div className="home-tour-body min-w-0">
          {/* Features */}
          <section className="home-section" aria-labelledby="home-features">
            <Reveal className="text-center">
              <span className="home-eyebrow">
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                Cho cả giảng viên và sinh viên
              </span>
              <h2 id="home-features" className="home-h2">
                Tính năng chính
              </h2>
              <p className="home-sub">Những gì PresentX hỗ trợ giảng viên và sinh viên trong một học phần.</p>
            </Reveal>
            <ul className="mt-10 grid gap-5 md:grid-cols-2 xl:grid-cols-3">
              {features.map(({ name, description, icon: Icon, tone }, i) => (
                <Reveal as="li" key={name} delay={(i % 3) * 110}>
                  <div className={`home-card tone-${tone}`}>
                    <div className="flex items-center gap-3.5">
                      <span className="home-card-icon">
                        <Icon className="h-6 w-6" aria-hidden="true" />
                      </span>
                      <h3 className="text-[17px] font-semibold text-slate-900">{name}</h3>
                    </div>
                    <p className="mt-3.5 text-sm leading-relaxed text-slate-600">{description}</p>
                  </div>
                </Reveal>
              ))}
            </ul>
          </section>

          {/* How it works */}
          <section className="home-section" aria-labelledby="home-steps">
            <Reveal className="text-center">
              <span className="home-eyebrow">
                <PlayCircle className="h-3.5 w-3.5" aria-hidden="true" />
                Ba bước
              </span>
              <h2 id="home-steps" className="home-h2">
                Cách hoạt động
              </h2>
              <p className="home-sub">Ba bước từ lúc tạo lớp đến khi chấm điểm.</p>
            </Reveal>
            <div className="home-steps">
              <svg className="home-steps-path" viewBox="0 0 600 40" preserveAspectRatio="none" aria-hidden="true">
                <path d="M0 26C90 -2 180 -2 300 20S510 42 600 26" />
              </svg>
              <ol className="home-steps-list">
                {steps.map(({ title, text, icon: Icon, tone }, i) => (
                  <Reveal as="li" key={title} delay={i * 160} className={`tone-${tone}`}>
                    <span className="home-step-num">{i + 1}</span>
                    <div className="home-card mt-4 text-center">
                      <Icon className="mx-auto h-6 w-6 text-[color:var(--tone-fg)]" aria-hidden="true" />
                      <p className="mt-2.5 font-semibold text-slate-800">{title}</p>
                      <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{text}</p>
                    </div>
                  </Reveal>
                ))}
              </ol>
            </div>
          </section>
        </div>
      </div>

      {/* Call to action */}
      {status === 'unauthenticated' && (
        <section className="home-section" aria-labelledby="home-cta">
          <Reveal className="home-cta">
            {CTA_SPARKLES.map((s) => (
              <svg
                key={`${s.x}-${s.y}`}
                className={`home-sparkle is-${s.tone}`}
                viewBox="0 0 24 24"
                style={{ left: `${s.x}%`, top: `${s.y}%`, width: s.size, '--d': `${s.delay}s`, '--t': `${s.dur}s` }}
                aria-hidden="true"
              >
                <path d={SPARKLE_PATH} />
              </svg>
            ))}
            <h2 id="home-cta" className="home-h2 relative">
              Sẵn sàng cho buổi thuyết trình tiếp theo?
            </h2>
            <p className="home-sub relative">Tạo tài khoản để bắt đầu dùng PresentX cho lớp học của bạn.</p>
            <div className="relative mt-7 flex flex-wrap justify-center gap-3">
              <Button
                asChild
                size="lg"
                className="home-shine h-11 rounded-full px-6 text-[15px] font-semibold shadow-lg shadow-blue-600/25"
              >
                <Link href="/register">
                  Đăng ký ngay
                  <ArrowRight />
                </Link>
              </Button>
            </div>
          </Reveal>
        </section>
      )}

      {/* The privacy link must stay on the home page: Google's OAuth consent screen lists both. */}
      <footer className="mx-auto mt-16 w-full max-w-5xl border-t border-slate-200/70 px-4 pt-6 text-center text-sm text-slate-500">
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
    tone: 'sky',
  },
  {
    name: 'Nộp bài',
    description: 'Sinh viên nộp dự án cùng mọi tài liệu cần thiết ở cùng một nơi.',
    icon: FileText,
    tone: 'sun',
  },
  {
    name: 'Nhận xét trực tiếp',
    description: 'Nhận xét và hỏi đáp ngay trong lúc các nhóm thuyết trình.',
    icon: MessagesSquare,
    tone: 'rose',
  },
  {
    name: 'Tiêu chí chấm điểm',
    description: 'Tạo và áp dụng tiêu chí chấm điểm riêng để đánh giá thống nhất.',
    icon: ClipboardCheck,
    tone: 'mint',
  },
  {
    name: 'Đồng hồ tự động',
    description: 'Đồng hồ đếm giờ kèm cảnh báo giúp buổi thuyết trình đúng thời lượng.',
    icon: Timer,
    tone: 'lilac',
  },
  {
    name: 'Tổng hợp kết quả',
    description: 'Xem phân bố điểm và nhận xét của từng nhóm, xuất điểm khi kết thúc.',
    icon: BarChart3,
    tone: 'peach',
  },
];

const steps = [
  {
    icon: Users,
    title: 'Tạo lớp học và chủ đề',
    text: 'Giảng viên thêm danh sách sinh viên, mở chủ đề với hạn nộp và tiêu chí chấm điểm.',
    tone: 'sky',
  },
  {
    icon: Upload,
    title: 'Sinh viên nộp bài',
    text: 'Sinh viên kích hoạt tài khoản bằng MSSV, lập nhóm và nộp dự án trước hạn nộp.',
    tone: 'sun',
  },
  {
    icon: PlayCircle,
    title: 'Trình chiếu và chấm điểm',
    text: 'Các nhóm lần lượt thuyết trình; người xem gửi nhận xét và chấm điểm trực tiếp.',
    tone: 'rose',
  },
];

const CTA_SPARKLES = [
  { x: 8, y: 22, size: '1.5rem', tone: 'sun', delay: 0.3, dur: 3.6 },
  { x: 16, y: 74, size: '1rem', tone: 'sky', delay: 1.4, dur: 4.1 },
  { x: 88, y: 26, size: '1.2rem', tone: 'rose', delay: 0.8, dur: 3.8 },
  { x: 93, y: 70, size: '1.6rem', tone: 'sun', delay: 2.1, dur: 3.3 },
  { x: 78, y: 84, size: '0.9rem', tone: 'sky', delay: 2.8, dur: 4.4 },
];
