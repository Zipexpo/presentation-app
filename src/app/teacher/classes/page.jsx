'use client';

import { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from '@/components/ui/dialog';
import Link from 'next/link';
import { ArrowDownLeft, ArrowRight, ArrowUpRight, Check, Copy, Link2, Pencil, Plus, Search, SearchX, Users } from 'lucide-react';
import { PageHeader } from '@/components/app/PageHeader';
import { EmptyState } from '@/components/app/EmptyState';
import { LoadingState } from '@/components/app/LoadingState';

export default function ClassesPage() {
    const [classes, setClasses] = useState([]);
    const [loading, setLoading] = useState(true);
    const [newClassName, setNewClassName] = useState('');
    const [createOpen, setCreateOpen] = useState(false);

    // Search & Edit State
    const [searchQuery, setSearchQuery] = useState('');
    const [editingClass, setEditingClass] = useState(null);
    const [editName, setEditName] = useState('');

    // External sync (Teamwo) — one-time confirmation code per class + direction
    const [syncClass, setSyncClass] = useState(null);
    const [syncCode, setSyncCode] = useState(null);
    const [syncBusy, setSyncBusy] = useState(false);
    const [syncErr, setSyncErr] = useState('');
    const [copied, setCopied] = useState(false);

    const openSync = (cls) => {
        setSyncClass(cls);
        setSyncCode(null);
        setSyncErr('');
        setCopied(false);
    };

    const mintCode = async (kind) => {
        setSyncBusy(true);
        setSyncErr('');
        try {
            const res = await fetch('/api/teacher/sync-code', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ kind, classId: syncClass?._id })
            });
            const data = await res.json();
            if (res.ok) setSyncCode({ code: data.code, kind, minutes: data.expiresInMinutes });
            else setSyncErr(data.error || 'Không tạo được mã. Vui lòng thử lại.');
        } catch (error) {
            console.error(error);
            setSyncErr('Không tạo được mã. Vui lòng thử lại.');
        } finally {
            setSyncBusy(false);
        }
    };

    useEffect(() => {
        fetchClasses();
    }, []);

    const fetchClasses = async () => {
        try {
            const res = await fetch('/api/teacher/classes');
            const data = await res.json();
            if (res.ok) {
                setClasses(data);
            }
        } catch (error) {
            console.error('Failed to fetch classes', error);
        } finally {
            setLoading(false);
        }
    };

    const handleCreateClass = async () => {
        if (!newClassName.trim()) return;
        try {
            const res = await fetch('/api/teacher/classes', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ name: newClassName })
            });
            if (res.ok) {
                setNewClassName('');
                setCreateOpen(false);
                fetchClasses();
            }
        } catch (error) {
            console.error(error);
        }
    };

    const handleUpdateClass = async () => {
        if (!editName.trim() || !editingClass) return;
        try {
            const res = await fetch(`/api/teacher/classes/${editingClass._id}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ name: editName })
            });

            if (res.ok) {
                setEditingClass(null);
                setEditName('');
                fetchClasses();
            } else {
                alert('Không đổi được tên lớp. Vui lòng thử lại.');
            }
        } catch (error) {
            console.error(error);
            alert('Đã có lỗi khi đổi tên lớp. Vui lòng thử lại.');
        }
    };

    const filteredClasses = classes.filter(cls =>
        cls.name.toLowerCase().includes(searchQuery.toLowerCase())
    );

    return (
        <>
            <PageHeader
                title="Lớp học"
                description="Quản lý danh sách sinh viên của từng lớp, đổi tên lớp và đồng bộ với Teamwo."
                actions={
                    <Dialog open={createOpen} onOpenChange={setCreateOpen}>
                        <DialogTrigger asChild>
                            <Button><Plus /> Tạo lớp học</Button>
                        </DialogTrigger>
                        <DialogContent>
                            <DialogHeader>
                                <DialogTitle>Tạo lớp học mới</DialogTitle>
                                <DialogDescription>Sau khi tạo lớp, bạn có thể nhập danh sách sinh viên từ tệp CSV.</DialogDescription>
                            </DialogHeader>
                            <div className="space-y-1.5 py-2">
                                <Label htmlFor="new-class-name">Tên lớp học</Label>
                                <Input
                                    id="new-class-name"
                                    value={newClassName}
                                    onChange={(e) => setNewClassName(e.target.value)}
                                    placeholder="Ví dụ: CS101 - Nhập môn AI"
                                />
                            </div>
                            <DialogFooter>
                                <Button onClick={handleCreateClass}>Tạo lớp học</Button>
                            </DialogFooter>
                        </DialogContent>
                    </Dialog>
                }
            />

            <div className="space-y-6">
                {/* Search Bar */}
                <div className="relative max-w-md">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
                    <Input
                        placeholder="Tìm lớp học…"
                        aria-label="Tìm lớp học"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        className="pl-9"
                    />
                </div>

                {loading ? (
                    <LoadingState label="Đang tải lớp học…" />
                ) : classes.length === 0 ? (
                    <EmptyState
                        icon={Users}
                        title="Chưa có lớp học nào"
                        description="Tạo lớp học đầu tiên, sau đó nhập danh sách sinh viên của lớp."
                        action={<Button onClick={() => setCreateOpen(true)}><Plus /> Tạo lớp học</Button>}
                    />
                ) : filteredClasses.length === 0 ? (
                    <EmptyState
                        icon={SearchX}
                        title="Không tìm thấy lớp học phù hợp"
                        description="Thử tìm bằng một phần khác của tên lớp."
                    />
                ) : (
                    <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
                        {filteredClasses.map((cls) => (
                            <div key={cls._id} className="ui-panel ui-panel-hover group relative flex flex-col p-5">
                                <div className="flex items-start gap-3">
                                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600 ring-1 ring-blue-100 transition-colors group-hover:bg-blue-600 group-hover:text-white">
                                        <Users className="h-5 w-5" />
                                    </span>
                                    <div className="min-w-0 flex-1">
                                        <h2 className="break-words font-semibold text-slate-900">
                                            {/* The link covers the whole card; the icon buttons sit above it. */}
                                            <Link
                                                href={`/teacher/classes/${cls._id}`}
                                                className="after:absolute after:inset-0 after:rounded-2xl focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-blue-500"
                                            >
                                                {cls.name}
                                            </Link>
                                        </h2>
                                        <p className="mt-0.5 text-sm text-slate-500">{cls.students?.length || 0} sinh viên</p>
                                    </div>
                                    <div className="relative z-10 -mr-1 -mt-1 flex shrink-0 items-center">
                                        <Button
                                            variant="ghost"
                                            size="icon"
                                            className="h-8 w-8 text-slate-500 hover:text-blue-700"
                                            title="Đồng bộ với Teamwo"
                                            aria-label={`Đồng bộ lớp ${cls.name} với Teamwo`}
                                            onClick={(e) => { e.preventDefault(); openSync(cls); }}
                                        >
                                            <Link2 />
                                        </Button>
                                        <Button
                                            variant="ghost"
                                            size="icon"
                                            className="h-8 w-8 text-slate-500 hover:text-blue-700"
                                            title="Đổi tên lớp"
                                            aria-label={`Đổi tên lớp ${cls.name}`}
                                            onClick={(e) => {
                                                e.preventDefault();
                                                setEditingClass(cls);
                                                setEditName(cls.name);
                                            }}
                                        >
                                            <Pencil />
                                        </Button>
                                    </div>
                                </div>
                                <span className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold text-blue-700">
                                    Quản lý lớp
                                    <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
                                </span>
                            </div>
                        ))}
                    </div>
                )}
            </div>

            {/* Teamwo sync — mint a one-time confirmation code for this class */}
            <Dialog open={!!syncClass} onOpenChange={(open) => !open && setSyncClass(null)}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Đồng bộ “{syncClass?.name}” với Teamwo</DialogTitle>
                    </DialogHeader>
                    {!syncCode ? (
                        <div className="space-y-3 py-2">
                            <p className="text-sm text-slate-600">
                                Chọn chiều đồng bộ. Hệ thống tạo một mã dùng một lần: đưa mã này cho người quản lý bên Teamwo
                                để họ nhập ở đó. Mã hết hạn sau 30 phút.
                            </p>
                            <Button className="w-full" disabled={syncBusy} onClick={() => mintCode('export')}>
                                <ArrowUpRight /> Gửi lớp này sang Teamwo
                            </Button>
                            <Button className="w-full" variant="outline" disabled={syncBusy} onClick={() => mintCode('import')}>
                                <ArrowDownLeft /> Nhận một nhóm từ Teamwo vào lớp này
                            </Button>
                            <p className="text-xs text-slate-500">
                                Người hướng dẫn (mentor) không thuyết trình, nên mentor từ Teamwo được lưu vào ghi chú của lớp
                                chứ không thành sinh viên.
                            </p>
                            {syncErr && (
                                <div role="alert" className="rounded-xl border border-red-200 bg-red-50/80 px-4 py-3 text-sm text-red-700">
                                    {syncErr}
                                </div>
                            )}
                        </div>
                    ) : (
                        <div className="space-y-3 py-2">
                            <p className="text-sm font-medium text-slate-800">Mã xác nhận</p>
                            <div className="flex items-center gap-2">
                                <code className="flex-1 break-all rounded-lg bg-blue-50 px-3 py-2 font-mono text-lg font-bold tracking-widest text-blue-900 ring-1 ring-inset ring-blue-100">
                                    {syncCode.code}
                                </code>
                                <Button
                                    variant="outline"
                                    size="icon"
                                    title={copied ? 'Đã sao chép' : 'Sao chép mã'}
                                    aria-label={copied ? 'Đã sao chép' : 'Sao chép mã'}
                                    onClick={() => {
                                        navigator.clipboard?.writeText(syncCode.code);
                                        setCopied(true);
                                        setTimeout(() => setCopied(false), 1600);
                                    }}
                                >
                                    {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                                </Button>
                            </div>
                            <p className="text-sm text-slate-600">
                                {syncCode.kind === 'export'
                                    ? 'Trong Teamwo, chọn “Nhập lớp từ Presentation” rồi nhập mã này.'
                                    : 'Trong Teamwo, chọn “Gửi nhóm sang Presentation” rồi nhập mã này.'}
                                {' '}Mã chỉ dùng một lần · hết hạn sau {syncCode.minutes} phút.
                            </p>
                        </div>
                    )}
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setSyncClass(null)}>Đóng</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* Edit Class Dialog */}
            <Dialog open={!!editingClass} onOpenChange={(open) => !open && setEditingClass(null)}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Đổi tên lớp học</DialogTitle>
                    </DialogHeader>
                    <div className="space-y-1.5 py-2">
                        <Label htmlFor="edit-class-name">Tên lớp học</Label>
                        <Input
                            id="edit-class-name"
                            value={editName}
                            onChange={(e) => setEditName(e.target.value)}
                            placeholder="Ví dụ: CS101 - Nhập môn AI"
                        />
                    </div>
                    <DialogFooter className="gap-2 sm:space-x-0">
                        <Button variant="outline" onClick={() => setEditingClass(null)}>Hủy</Button>
                        <Button onClick={handleUpdateClass}>Lưu</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    );
}
