import { BookOpen, Download, FileText } from 'lucide-react';
import { getTopics, getSubmissions } from '@/lib/api';
import { buttonVariants } from '@/components/ui/button';
import { PageHeader } from '@/components/app/PageHeader';
import { Panel } from '@/components/app/Panel';
import { EmptyState } from '@/components/app/EmptyState';
import { CreateTopicButton } from '@/components/admin/CreateTopicButton';

export const dynamic = 'force-dynamic';

export default async function ManagementPage() {
  const topics = await getTopics();
  const submissions = await getSubmissions();

  return (
    <>
      <PageHeader
        title="Chủ đề & bài nộp"
        description="Xem mọi chủ đề và bài nộp của sinh viên trên hệ thống."
      />

      <div className="grid items-start gap-6 xl:grid-cols-2">
        {/* Topics Section */}
        <Panel
          title="Chủ đề"
          description={topics?.length ? `${topics.length} chủ đề` : undefined}
          icon={BookOpen}
          actions={<CreateTopicButton />}
        >
          <TopicList topics={topics} />
        </Panel>

        {/* Submissions Section */}
        <Panel
          title="Bài nộp của sinh viên"
          description={submissions?.length ? `${submissions.length} bài nộp` : undefined}
          icon={FileText}
          actions={<ExportFeedbackButton />}
          padded={false}
        >
          <SubmissionTable submissions={submissions} />
        </Panel>
      </div>
    </>
  );
}

function TopicList({ topics }) {
  if (!topics?.length) {
    return <EmptyState icon={BookOpen} title="Chưa có chủ đề nào" description="Chủ đề mới sẽ hiển thị ở đây." />;
  }

  return (
    <ul className="space-y-3">
      {topics.map((topic) => (
        <li key={topic._id} className="ui-subtle p-4">
          <h3 className="font-semibold text-slate-900">{topic.title}</h3>
          <p className="mt-1 text-sm text-slate-600 line-clamp-2">
            {topic.description}
          </p>
        </li>
      ))}
    </ul>
  );
}

function SubmissionTable({ submissions }) {
  if (!submissions?.length) {
    return (
      <div className="p-5 sm:p-6">
        <EmptyState icon={FileText} title="Chưa có bài nộp nào" description="Bài nộp của sinh viên sẽ hiển thị ở đây." />
      </div>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="ui-table">
        <thead>
          <tr>
            <th>Tên dự án</th>
            <th>Nhóm</th>
            <th>Thời gian nộp</th>
          </tr>
        </thead>
        <tbody>
          {submissions.map((s) => (
            <tr key={s._id}>
              <td>
                <span className="font-medium text-slate-900">{s.projectName}</span>
              </td>
              <td>{s.groupNumber ?? '-'}</td>
              <td className="whitespace-nowrap">
                {s.submittedAt
                  ? new Date(s.submittedAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })
                  : '-'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ExportFeedbackButton() {
  return (
    <button
      type="button"
      className={buttonVariants({ variant: 'outline', size: 'sm' })}
      disabled
    >
      <Download />
      Xuất nhận xét (sắp có)
    </button>
  );
}
