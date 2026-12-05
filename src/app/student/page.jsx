'use client';

import { useState, useEffect } from 'react';
import { useSession, signIn } from 'next-auth/react';
import Link from 'next/link';
import { BookOpen, FileText, Link2, Pencil, ShieldCheck, Users } from 'lucide-react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PageHeader } from '@/components/app/PageHeader';
import { Panel } from '@/components/app/Panel';
import { EmptyState } from '@/components/app/EmptyState';
import { LoadingState } from '@/components/app/LoadingState';
import { cn } from '@/lib/utils';

// Sign-in methods a student can link. `id` is the provider name signIn() and /api/user/unlink expect.
const PROVIDERS = [
    { id: 'google', name: 'Google' },
    { id: 'azure-ad', name: 'Microsoft' },
];

export default function StudentDashboard() {
    const { data: session } = useSession();
    const [data, setData] = useState({ classes: [], submissions: [], linkedProviders: [] });
    const [loading, setLoading] = useState(true);

    // Profile State
    const [passwords, setPasswords] = useState({ current: '', new: '', confirm: '' });
    const [passResult, setPassResult] = useState(null);
    const [passLoading, setPassLoading] = useState(false);

    useEffect(() => {
        const fetchData = async () => {
            try {
                const res = await fetch('/api/student/dashboard');
                if (res.ok) {
                    const json = await res.json();
                    setData(json);
                }
            } catch (error) {
                console.error('Failed to fetch dashboard data', error);
            } finally {
                setLoading(false);
            }
        };

        if (session?.user?.role === 'student') {
            fetchData();
        }
    }, [session]);

    const handleLink = (provider) => {
        signIn(provider, { callbackUrl: '/student' });
    };

    const handleUnlink = async (provider) => {
        const providerName = PROVIDERS.find((p) => p.id === provider)?.name || provider;
        if (!confirm(`Bạn có chắc muốn gỡ liên kết tài khoản ${providerName}?`)) return;

        try {
            const res = await fetch('/api/user/unlink', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ provider })
            });

            if (res.ok) {
                // Refresh data
                const updatedProviders = data.linkedProviders.filter(p => p !== provider);
                setData(prev => ({ ...prev, linkedProviders: updatedProviders }));
                alert('Đã gỡ liên kết tài khoản.');
            } else {
                const json = await res.json();
                alert(json.error || 'Không gỡ liên kết được tài khoản. Vui lòng thử lại.');
            }
        } catch (error) {
            console.error('Unlink error', error);
            alert('Đã có lỗi xảy ra. Vui lòng thử lại.');
        }
    };

    const handlePasswordChange = async (e) => {
        e.preventDefault();
        setPassResult(null);
        if (passwords.new !== passwords.confirm) {
            setPassResult({ error: 'Mật khẩu mới nhập lại không khớp.' });
            return;
        }

        setPassLoading(true);
        try {
            const res = await fetch('/api/user/change-password', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    currentPassword: passwords.current,
                    newPassword: passwords.new
                })
            });
            const data = await res.json();
            if (res.ok) {
                setPassResult({ success: 'Đã đổi mật khẩu.' });
                setPasswords({ current: '', new: '', confirm: '' });
            } else {
                setPassResult({ error: data.error || 'Không đổi được mật khẩu. Vui lòng thử lại.' });
            }
        } catch (err) {
            setPassResult({ error: 'Đã có lỗi xảy ra. Vui lòng thử lại.' });
        } finally {
            setPassLoading(false);
        }
    };

    if (loading) return <LoadingState fullPage />;

    return (
        <>
            <PageHeader
                title={session?.user?.name ? `Xin chào, ${session.user.name}` : 'Tổng quan'}
                description="Xem lớp học, bài nộp và quản lý tài khoản của bạn."
            />

            <Tabs defaultValue="dashboard" className="w-full">
                <TabsList className="mb-6 bg-white/60 ring-1 ring-white/70">
                    <TabsTrigger value="dashboard">Tổng quan</TabsTrigger>
                    <TabsTrigger value="profile">Hồ sơ của tôi</TabsTrigger>
                </TabsList>

                <TabsContent value="dashboard" className="space-y-6">
                    {/* Enrolled Classes */}
                    <Panel title="Lớp học của tôi" description="Các lớp học bạn đang tham gia." icon={Users}>
                        {data.classes.length === 0 ? (
                            <EmptyState
                                icon={Users}
                                title="Bạn chưa tham gia lớp học nào"
                                description="Khi giảng viên thêm bạn vào lớp, lớp học sẽ hiện ở đây."
                            />
                        ) : (
                            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                                {data.classes.map((cls) => (
                                    <div key={cls._id} className="ui-subtle flex flex-col p-4">
                                        <div className="flex items-start gap-3">
                                            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600 ring-1 ring-blue-100">
                                                <BookOpen className="h-5 w-5" />
                                            </span>
                                            <div className="min-w-0">
                                                <h3 className="break-words font-semibold text-slate-900">{cls.name}</h3>
                                                <p className="mt-0.5 text-sm text-slate-600">Giảng viên: {cls.teacherId?.name}</p>
                                            </div>
                                        </div>
                                        <Button variant="outline" className="mt-4 w-full" disabled>
                                            Xem chi tiết (sắp có)
                                        </Button>
                                    </div>
                                ))}
                            </div>
                        )}
                    </Panel>

                    {/* Project Submissions */}
                    <Panel
                        title="Bài nộp của tôi"
                        description="Bài nộp của bạn và của các nhóm có bạn."
                        icon={FileText}
                        padded={false}
                    >
                        {data.submissions.length === 0 ? (
                            <div className="p-5 sm:p-6">
                                <EmptyState
                                    icon={FileText}
                                    title="Bạn chưa nộp bài nào"
                                    description="Khi bạn hoặc nhóm của bạn nộp bài, bài nộp sẽ hiện ở đây."
                                />
                            </div>
                        ) : (
                            <div className="overflow-x-auto">
                                <table className="ui-table">
                                    <thead>
                                        <tr>
                                            <th>Tên dự án</th>
                                            <th>Chủ đề</th>
                                            <th>Ngày nộp</th>
                                            <th className="text-right">Thao tác</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {data.submissions.map((sub) => (
                                            <tr key={sub._id}>
                                                <td>
                                                    <span className="font-medium text-slate-900">{sub.projectName}</span>
                                                </td>
                                                <td>{sub.topicId?.title || 'Không rõ chủ đề'}</td>
                                                <td className="whitespace-nowrap">
                                                    {new Date(sub.submittedAt).toLocaleDateString('vi-VN')}
                                                </td>
                                                <td className="text-right">
                                                    {/* A submission whose topic was deleted has nowhere to be edited: its link
                                                        went to /student/submit-project/undefined. */}
                                                    {sub.topicId?._id ? (
                                                        <Button asChild variant="outline" size="sm">
                                                            <Link href={`/student/submit-project/${sub.topicId._id}`}>
                                                                <Pencil />
                                                                Sửa
                                                            </Link>
                                                        </Button>
                                                    ) : (
                                                        <span className="text-xs text-slate-400">Không sửa được</span>
                                                    )}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </Panel>
                </TabsContent>

                <TabsContent value="profile">
                    <div className="grid items-start gap-6 lg:grid-cols-2">
                        <Panel
                            title="Cài đặt bảo mật"
                            description="Quản lý mật khẩu và thông tin tài khoản."
                            icon={ShieldCheck}
                        >
                            {/* Account Info Read-only */}
                            <dl className="grid gap-3 sm:grid-cols-2">
                                <div className="ui-subtle px-4 py-3">
                                    <dt className="text-xs text-slate-500">Họ và tên</dt>
                                    <dd className="mt-0.5 break-words font-medium text-slate-900">{session?.user?.name}</dd>
                                </div>
                                <div className="ui-subtle px-4 py-3">
                                    <dt className="text-xs text-slate-500">Email</dt>
                                    <dd className="mt-0.5 break-all font-medium text-slate-900">{session?.user?.email}</dd>
                                </div>
                            </dl>

                            {/* Change Password Form */}
                            <form onSubmit={handlePasswordChange} className="mt-6 space-y-4 border-t border-slate-200/70 pt-6">
                                <h3 className="font-semibold text-slate-900">Đổi mật khẩu</h3>
                                <div className="space-y-1.5">
                                    <Label htmlFor="current-pass">Mật khẩu hiện tại</Label>
                                    <Input
                                        id="current-pass"
                                        type="password"
                                        value={passwords.current}
                                        onChange={(e) => setPasswords({ ...passwords, current: e.target.value })}
                                        required
                                    />
                                </div>
                                <div className="space-y-1.5">
                                    <Label htmlFor="new-pass">Mật khẩu mới</Label>
                                    <Input
                                        id="new-pass"
                                        type="password"
                                        value={passwords.new}
                                        onChange={(e) => setPasswords({ ...passwords, new: e.target.value })}
                                        required
                                    />
                                </div>
                                <div className="space-y-1.5">
                                    <Label htmlFor="confirm-pass">Nhập lại mật khẩu mới</Label>
                                    <Input
                                        id="confirm-pass"
                                        type="password"
                                        value={passwords.confirm}
                                        onChange={(e) => setPasswords({ ...passwords, confirm: e.target.value })}
                                        required
                                    />
                                </div>

                                {passResult && (
                                    <div
                                        role={passResult.error ? 'alert' : 'status'}
                                        className={cn(
                                            'rounded-xl border px-4 py-3 text-sm',
                                            passResult.error
                                                ? 'border-red-200 bg-red-50/80 text-red-700'
                                                : 'border-emerald-200 bg-emerald-50/80 text-emerald-700'
                                        )}
                                    >
                                        {passResult.error || passResult.success}
                                    </div>
                                )}

                                <Button type="submit" className="w-full" disabled={passLoading}>
                                    {passLoading ? 'Đang cập nhật…' : 'Cập nhật mật khẩu'}
                                </Button>
                            </form>
                        </Panel>

                        {/* Linked Accounts */}
                        <Panel
                            title="Tài khoản liên kết"
                            description="Liên kết thêm cách đăng nhập khác để vào nhanh hơn."
                            icon={Link2}
                        >
                            <div className="space-y-3">
                                {PROVIDERS.map(({ id, name }) => {
                                    const linked = data.linkedProviders?.includes(id);
                                    return (
                                        <div key={id} className="ui-subtle flex flex-wrap items-center justify-between gap-3 p-3">
                                            <div className="flex items-center gap-3">
                                                <span className="font-medium text-slate-900">{name}</span>
                                                {linked && (
                                                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700 ring-1 ring-inset ring-emerald-200">
                                                        Đã liên kết
                                                    </span>
                                                )}
                                            </div>
                                            {linked ? (
                                                <Button variant="outline" size="sm" onClick={() => handleUnlink(id)}>Gỡ liên kết</Button>
                                            ) : (
                                                <Button size="sm" onClick={() => handleLink(id)}>Liên kết</Button>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        </Panel>
                    </div>
                </TabsContent>
            </Tabs>
        </>
    );
}
