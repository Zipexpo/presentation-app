import Link from 'next/link';
import { getActiveTopics } from '@/lib/api';
import { buttonVariants } from '@/components/ui/button';
import { PageHeader } from '@/components/app/PageHeader';
import { EmptyState } from '@/components/app/EmptyState';
import { cn } from '@/lib/utils';
import { BookOpen, Calendar } from 'lucide-react';

export const dynamic = 'force-dynamic';

export default async function SubmitProjectPage() {
  const topics = await getActiveTopics();

  return (
    <>
      <PageHeader title="Chọn chủ đề" description="Chọn chủ đề thuyết trình để nộp bài cho nhóm của bạn." />

      {topics.length === 0 ? (
        <EmptyState
          icon={BookOpen}
          title="Chưa có chủ đề nào"
          description="Khi giảng viên tạo chủ đề, chủ đề sẽ hiện ở đây để bạn nộp bài."
        />
      ) : (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {topics.map(topic => (
            <article key={topic._id} className="ui-panel flex flex-col p-5">
              <div className="flex items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600 ring-1 ring-blue-100">
                  <BookOpen className="h-5 w-5" />
                </span>
                <h2 className="min-w-0 break-words pt-1.5 text-lg font-semibold leading-snug text-slate-900">{topic.title}</h2>
              </div>
              <p className="mt-3 line-clamp-2 flex-1 text-sm leading-relaxed text-slate-600">{topic.description}</p>
              <div className="mt-4 flex items-center gap-2 text-sm text-slate-500">
                <Calendar className="h-4 w-4 shrink-0" />
                <span>
                  Hạn nộp:{' '}
                  {topic.submissionDeadline
                    ? new Date(topic.submissionDeadline).toLocaleDateString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })
                    : 'Không có hạn nộp'}
                </span>
              </div>
              <Link href={`/student/submit-project/${topic._id}`} className={cn(buttonVariants(), 'mt-5 w-full')}>
                Nộp bài
              </Link>
            </article>
          ))}
        </div>
      )}
    </>
  );
}
