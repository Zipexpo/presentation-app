'use client';
import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { AlertCircle, CalendarClock } from 'lucide-react';
import TopicSubmissionForm from '@/components/student/TopicSubmissionForm';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { PageHeader } from '@/components/app/PageHeader';
import { Panel } from '@/components/app/Panel';

const BACK = { href: '/student', label: 'Tổng quan' };

export default function StudentTopicSubmissionPage() {
    const { topicId } = useParams();
    const [topic, setTopic] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [existingSubmission, setExistingSubmission] = useState(null);

    useEffect(() => {
        if (topicId) {
            fetch(`/api/student/topic/${topicId}`, { cache: 'no-store' })
                .then(res => {
                    if (!res.ok) throw new Error('Không tìm thấy chủ đề.');
                    return res.json();
                })
                .then(data => {
                    // API now returns { topic: {...}, existingSubmission: {...} }
                    if (data.topic) {
                        setTopic(data.topic);
                        // We'll store existing submission in local state if needed, or pass it down
                        // For simplicity, let's add it to state
                        setExistingSubmission(data.existingSubmission);
                    } else {
                        // Fallback for old API structure if any cache issues (unlikely)
                        setTopic(data);
                    }
                })
                .catch(err => setError(err.message))
                .finally(() => setLoading(false));
        }
    }, [topicId]);


    // ...

    if (loading) return (
        <div role="status" aria-label="Đang tải…">
            {/* Header Skeleton */}
            <div className="mb-6 space-y-3">
                <Skeleton className="h-4 w-24 bg-slate-200/70" />
                <Skeleton className="h-9 w-2/3 bg-slate-200/70" />
                <Skeleton className="h-5 w-full max-w-2xl bg-slate-200/70" />
            </div>

            {/* Form Skeleton */}
            <div className="ui-panel max-w-3xl overflow-hidden">
                {/* Hero */}
                <Skeleton className="h-48 w-full rounded-none bg-slate-200/60 sm:h-64" />

                {/* Inputs */}
                <div className="space-y-6 p-5 sm:p-8">
                    <div className="flex gap-4">
                        <Skeleton className="h-9 w-24 rounded-full bg-slate-200/70" />
                        <Skeleton className="h-9 flex-1 bg-slate-200/70" />
                    </div>
                    <Skeleton className="h-14 w-full bg-slate-200/70" />

                    {/* Members */}
                    <div className="space-y-3">
                        <div className="flex justify-between">
                            <Skeleton className="h-6 w-32 bg-slate-200/70" />
                            <Skeleton className="h-8 w-24 bg-slate-200/70" />
                        </div>
                        <div className="grid gap-3 sm:grid-cols-2">
                            <Skeleton className="h-16 w-full rounded-xl bg-slate-200/70" />
                            <Skeleton className="h-16 w-full rounded-xl bg-slate-200/70" />
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
    if (error) return (
        <>
            <PageHeader title="Nộp bài" back={BACK} />
            <Panel className="max-w-3xl">
                <div className="flex flex-col items-center py-6 text-center">
                    <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-red-600 ring-1 ring-red-100">
                        <AlertCircle className="h-6 w-6" />
                    </div>
                    <h2 className="text-lg font-semibold text-slate-900">Không tải được chủ đề</h2>
                    <p className="mt-1 text-sm text-red-700">{error}</p>
                    <Button variant="outline" className="mt-5" onClick={() => window.location.reload()}>
                        Thử lại
                    </Button>
                </div>
            </Panel>
        </>
    );

    return (
        <>
            <PageHeader
                back={BACK}
                title={topic.title}
                description={topic.description}
                actions={
                    <span className="inline-flex items-center gap-2 rounded-full bg-white/70 px-3 py-1.5 text-sm text-slate-700 ring-1 ring-inset ring-slate-200/80">
                        <CalendarClock className="h-4 w-4 text-blue-600" />
                        <span>
                            Hạn nộp:{' '}
                            <span className="font-medium text-slate-900">
                                {topic.submissionDeadline ? new Date(topic.submissionDeadline).toLocaleString('vi-VN') : 'Không có'}
                            </span>
                        </span>
                    </span>
                }
            />

            <TopicSubmissionForm
                topicId={topicId}
                topicConfig={{ ...topic.submissionConfig, resourceRequirements: topic.resourceRequirements || [] }}
                existingSubmission={topic.existingSubmission || existingSubmission}
            />
        </>
    );
}
