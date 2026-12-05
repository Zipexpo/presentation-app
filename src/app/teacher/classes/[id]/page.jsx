'use client';

import { useState, useEffect } from 'react';
import { useParams } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import Papa from 'papaparse';
import { CircleAlert, CircleCheck, Download, FileUp, Loader2, SearchX, Send, Upload, UserCog, Users } from 'lucide-react';
import { ActivationBadge, StudentAccessDialog } from '@/components/StudentAccess';
import { PageHeader } from '@/components/app/PageHeader';
import { Panel } from '@/components/app/Panel';
import { EmptyState } from '@/components/app/EmptyState';
import { LoadingState } from '@/components/app/LoadingState';
import { FileField } from '@/components/app/FileField';
import { cn } from '@/lib/utils';

// Column names the CSV importer and its template use. They stay in English: the template file is
// read back by handleImport, so only the explanation around them is translated.
const CSV_COLUMNS = [
    { name: 'Student ID', hint: 'MSSV' },
    { name: 'Name', hint: 'họ và tên' },
    { name: 'Email', hint: 'email của sinh viên' },
    { name: 'Birthday(DD/MM/YYYY)', hint: 'ngày sinh, không bắt buộc' },
];

export default function ClassDetailPage() {
    const params = useParams();
    const [classData, setClassData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [importing, setImporting] = useState(false);
    const [importProgress, setImportProgress] = useState(0); // 0 to 100
    const [resendingId, setResendingId] = useState(null);

    // UI State
    const [notification, setNotification] = useState(null); // { type: 'success'|'error', message: '' }
    const [confirmDialog, setConfirmDialog] = useState({ open: false, student: null });

    // CSV State
    const [csvFile, setCsvFile] = useState(null);
    const [encoding, setEncoding] = useState('auto'); // Default to auto
    const [importResult, setImportResult] = useState(null);

    // The student whose sign-in (activation, linked Google, lock, code) is being managed.
    const [accessFor, setAccessFor] = useState(null);

    useEffect(() => {
        fetchClassData();
    }, [params.id]);

    const fetchClassData = async () => {
        setLoading(true);
        try {
            const res = await fetch(`/api/teacher/classes/${params.id}`);
            const data = await res.json();
            if (res.ok) {
                setClassData(data);
            }
        } catch (error) {
            console.error('Failed to fetch class', error);
            setNotification({ type: 'error', message: 'Không tải được thông tin lớp học.' });
        } finally {
            setLoading(false);
        }
    };

    const handleFileChange = (e) => {
        if (e.target.files && e.target.files[0]) {
            setCsvFile(e.target.files[0]);
        }
    };

    const handleImport = async () => {
        if (!csvFile) return;
        setImporting(true);
        setImportProgress(10); // Start
        setImportResult(null);

        Papa.parse(csvFile, {
            header: false,
            skipEmptyLines: true,
            encoding: "UTF-8",
            complete: async (results) => {
                setImportProgress(30); // Parsed
                const lines = results.data;

                if (!lines || lines.length === 0) {
                    setImportResult({ error: 'Không có dữ liệu trong tệp CSV.' });
                    setImporting(false);
                    return;
                }

                const startIndex =
                    lines[0][2]?.toLowerCase().includes('email') ? 1 : 0;

                const students = [];

                for (let i = startIndex; i < lines.length; i++) {
                    const cols = lines[i];
                    if (cols.length >= 3) {
                        students.push({
                            studentId: cols[0]?.trim(),
                            name: cols[1]?.trim(),
                            email: cols[2]?.trim(),
                            birthday: cols[3]?.trim() || null,
                        });
                    }
                }

                if (students.length === 0) {
                    setImportResult({ error: 'Không tìm thấy sinh viên hợp lệ nào trong tệp CSV.' });
                    setImporting(false);
                    return;
                }

                setImportProgress(50); // Parsed & Ready to send

                // Chunking to prevent Serverless Timeout (10s)
                const PREFERRED_BATCH_SIZE = 5;
                const chunks = [];
                for (let i = 0; i < students.length; i += PREFERRED_BATCH_SIZE) {
                    chunks.push(students.slice(i, i + PREFERRED_BATCH_SIZE));
                }

                let totalAdded = 0;
                let totalRenamed = [];
                let totalErrors = [];
                let failedBatches = 0;

                for (let i = 0; i < chunks.length; i++) {
                    const chunk = chunks[i];
                    try {
                        const res = await fetch(`/api/teacher/classes/${params.id}`, {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ students: chunk }),
                        });

                        const data = await res.json();
                        if (data.success) {
                            totalAdded += data.addedCount || 0;
                            if (data.renamed) {
                                totalRenamed = [...totalRenamed, ...data.renamed];
                            }
                            if (data.errors) {
                                totalErrors = [...totalErrors, ...data.errors];
                            }
                        } else {
                            failedBatches++;
                            totalErrors.push({ error: `Đợt ${i + 1} bị lỗi: ${data.error || 'lỗi không xác định'}` });
                        }
                    } catch (err) {
                        failedBatches++;
                        totalErrors.push({ error: `Lỗi kết nối ở đợt ${i + 1}: ${err.message}` });
                    }

                    const percentComplete = 50 + Math.round(((i + 1) / chunks.length) * 50);
                    setImportProgress(percentComplete);
                }

                setImportResult({
                    success: failedBatches < chunks.length,
                    addedCount: totalAdded,
                    renamed: totalRenamed,
                    errors: totalErrors
                });

                // A re-upload that only fixes names adds nobody, but the table still needs refreshing.
                if (totalAdded > 0 || totalRenamed.length > 0) {
                    fetchClassData();
                    setCsvFile(null);
                    setNotification({
                        type: 'success',
                        message: `Đã nhập xong: thêm ${totalAdded} sinh viên${totalRenamed.length > 0 ? `, cập nhật tên ${totalRenamed.length} sinh viên` : ''}. ${totalErrors.length > 0 ? `(${totalErrors.length} cảnh báo)` : ''}`
                    });
                } else if (totalErrors.length > 0) {
                    setNotification({ type: 'error', message: 'Không nhập được sinh viên nào.' });
                }

                setImportProgress(100);
                setImporting(false);
                setTimeout(() => setImportProgress(0), 3000);
            },
            error: (error) => {
                setImportResult({ error: 'Không đọc được tệp CSV: ' + error.message });
                setImporting(false);
                setNotification({ type: 'error', message: 'Lỗi đọc tệp CSV: ' + error.message });
            },
        });
    };

    const handleResendEmail = (student) => {
        setConfirmDialog({ open: true, student });
    };

    const confirmResend = async () => {
        const student = confirmDialog.student;
        if (!student) return;

        setConfirmDialog({ open: false, student: null });
        setResendingId(student._id);

        try {
            const res = await fetch('/api/teacher/users/resend-email', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ userId: student._id, classId: params.id })
            });
            const data = await res.json();
            if (res.ok) {
                setNotification({ type: 'success', message: `Đã gửi email cho ${student.name}.` });
                fetchClassData(); // Refresh component
            } else {
                setNotification({ type: 'error', message: data.error || 'Không gửi được email.' });
            }
        } catch (error) {
            console.error(error);
            setNotification({ type: 'error', message: 'Không gửi được email. Vui lòng thử lại.' });
        } finally {
            setResendingId(null);
            setTimeout(() => setNotification((prev) => prev?.type === 'success' ? null : prev), 5000);
        }
    };

    const downloadTemplate = () => {
        const csvContent = "\uFEFFStudent ID,Name,Email,Birthday(DD/MM/YYYY)\nID001,John Doe,john@school.edu,25/12/2000\nID002,Jane Smith,jane@school.edu,";
        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = "class_import_template.csv";
        a.click();
    };

    if (loading) return <LoadingState fullPage label="Đang tải lớp học…" />;
    if (!classData) {
        return (
            <>
                <PageHeader back={{ href: '/teacher/classes', label: 'Lớp học' }} title="Không tìm thấy lớp học" />
                <EmptyState
                    icon={SearchX}
                    title="Lớp học này không tồn tại hoặc bạn không có quyền xem"
                    description="Kiểm tra lại đường dẫn, hoặc quay lại danh sách lớp học."
                />
            </>
        );
    }

    const studentCount = classData.students?.length || 0;

    return (
        <>
            <PageHeader
                back={{ href: '/teacher/classes', label: 'Lớp học' }}
                title={classData.name}
                description="Quản lý danh sách sinh viên và việc đăng nhập của từng sinh viên trong lớp."
            />

            {notification && (
                <div
                    role={notification.type === 'error' ? 'alert' : 'status'}
                    className={cn(
                        'mb-6 flex items-start gap-3 rounded-xl border px-4 py-3 text-sm',
                        notification.type === 'success'
                            ? 'border-emerald-200 bg-emerald-50/80 text-emerald-700'
                            : 'border-red-200 bg-red-50/80 text-red-700'
                    )}
                >
                    {notification.type === 'success'
                        ? <CircleCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                        : <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />}
                    <div className="min-w-0">
                        <p className="font-medium">{notification.type === 'success' ? 'Thành công' : 'Đã có lỗi xảy ra'}</p>
                        <p className="mt-0.5">{notification.message}</p>
                    </div>
                </div>
            )}

            <div className="grid items-start gap-6 xl:grid-cols-3">
                <Panel
                    className="min-w-0 xl:col-span-2"
                    title="Sinh viên"
                    description={`${studentCount} sinh viên`}
                    icon={Users}
                    padded={false}
                >
                    {classData.students && classData.students.length > 0 ? (
                        <div className="overflow-x-auto">
                            <table className="ui-table">
                                <thead>
                                    <tr>
                                        <th>MSSV</th>
                                        <th>Sinh viên</th>
                                        <th>Đăng nhập</th>
                                        <th className="text-right">Thao tác</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {classData.students.map(s => (
                                        <tr key={s._id}>
                                            <td className="whitespace-nowrap font-mono text-slate-600">{s.studentId || '-'}</td>
                                            {/* Name and email share a cell, as on the admin's user list: in their own
                                                column the emails broke in the middle on a laptop screen. */}
                                            <td>
                                                <p className="font-medium text-slate-900">{s.name}</p>
                                                <div className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-500">
                                                    <span className="whitespace-nowrap">{s.email}</span>
                                                    {s.accountCreationEmailSent ? (
                                                        <span title="Đã gửi email tạo tài khoản" className="shrink-0 text-emerald-500">
                                                            <CircleCheck className="h-3.5 w-3.5" aria-hidden="true" />
                                                            <span className="sr-only">Đã gửi email tạo tài khoản</span>
                                                        </span>
                                                    ) : (
                                                        <span title="Chưa gửi email tạo tài khoản" className="shrink-0 text-amber-500">
                                                            <CircleAlert className="h-3.5 w-3.5" aria-hidden="true" />
                                                            <span className="sr-only">Chưa gửi email tạo tài khoản</span>
                                                        </span>
                                                    )}
                                                </div>
                                            </td>
                                            <td>
                                                <ActivationBadge activation={s.activation} />
                                            </td>
                                            <td className="text-right">
                                                <div className="flex justify-end gap-1">
                                                    <Button
                                                        variant="ghost"
                                                        size="icon"
                                                        className="h-8 w-8 text-slate-500 hover:text-blue-700"
                                                        title="Quản lý đăng nhập"
                                                        aria-label={`Quản lý đăng nhập của ${s.name}`}
                                                        onClick={() => setAccessFor(s)}
                                                    >
                                                        <UserCog />
                                                    </Button>
                                                    <Button
                                                        variant="ghost"
                                                        size="icon"
                                                        className="h-8 w-8 text-slate-500 hover:text-blue-700"
                                                        title={resendingId === s._id ? 'Đang gửi…' : 'Gửi lại email (đặt lại mật khẩu)'}
                                                        aria-label={resendingId === s._id ? `Đang gửi email cho ${s.name}` : `Gửi lại email cho ${s.name}`}
                                                        onClick={() => handleResendEmail(s)}
                                                        disabled={resendingId === s._id}
                                                    >
                                                        {resendingId === s._id ? <Loader2 className="animate-spin" /> : <Send />}
                                                    </Button>
                                                </div>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    ) : (
                        <div className="p-5 sm:p-6">
                            <EmptyState
                                icon={Users}
                                title="Lớp chưa có sinh viên nào"
                                description="Nhập danh sách sinh viên từ tệp CSV ở mục “Nhập danh sách sinh viên”."
                            />
                        </div>
                    )}
                </Panel>

                <Panel
                    className="min-w-0"
                    title="Nhập danh sách sinh viên"
                    description="Thêm nhiều sinh viên cùng lúc từ tệp CSV."
                    icon={FileUp}
                >
                    <div className="space-y-4">
                        <div className="ui-subtle space-y-2 p-3 text-xs leading-relaxed text-slate-600">
                            <p className="font-medium text-slate-700">
                                Tệp CSV có các cột theo đúng thứ tự dưới đây. Nên dùng tệp mẫu và giữ nguyên dòng tiêu đề:
                            </p>
                            <ol className="list-decimal space-y-1 pl-4">
                                {CSV_COLUMNS.map((col) => (
                                    <li key={col.name}>
                                        <code className="rounded bg-white/80 px-1 py-0.5 font-mono text-[11px] text-slate-800 ring-1 ring-inset ring-slate-200">
                                            {col.name}
                                        </code>
                                        : {col.hint}
                                    </li>
                                ))}
                            </ol>
                            <p>Lưu tệp ở dạng CSV UTF-8 để giữ đúng dấu tiếng Việt.</p>
                            <p>Tải lên lại danh sách đã sửa sẽ cập nhật họ tên theo MSSV.</p>
                            <p>
                                Ngày sinh (DD/MM/YYYY) là mã kích hoạt mặc định: sinh viên vào trang /activate, nhập MSSV và
                                ngày sinh rồi liên kết tài khoản Google.
                            </p>
                        </div>

                        <div className="space-y-1.5">
                            <Label htmlFor="roster-file">Chọn tệp CSV</Label>
                            <FileField id="roster-file" accept=".csv" onChange={handleFileChange} fileName={csvFile?.name || ''} />
                        </div>

                        {importing && (
                            <div
                                role="progressbar"
                                aria-label="Tiến độ nhập"
                                aria-valuemin={0}
                                aria-valuemax={100}
                                aria-valuenow={importProgress}
                                className="h-2 w-full overflow-hidden rounded-full bg-slate-200/80"
                            >
                                <div className="h-full rounded-full bg-blue-600 transition-all duration-300" style={{ width: `${importProgress}%` }}></div>
                            </div>
                        )}

                        <Button className="w-full" onClick={handleImport} disabled={!csvFile || importing}>
                            {importing ? <Loader2 className="animate-spin" /> : <Upload />}
                            {importing ? `Đang nhập… ${importProgress}%` : 'Tải lên và nhập'}
                        </Button>

                        {importResult && (
                            <div
                                className={cn(
                                    'rounded-xl border px-4 py-3 text-sm',
                                    importResult.success
                                        ? 'border-emerald-200 bg-emerald-50/80 text-emerald-800'
                                        : 'border-red-200 bg-red-50/80 text-red-700'
                                )}
                            >
                                {importResult.success ? (
                                    <>
                                        <p className="font-semibold">Đã nhập xong</p>
                                        <p>Đã thêm {importResult.addedCount} sinh viên.</p>
                                        {importResult.renamed?.length > 0 && (
                                            <div className="mt-2 text-xs">
                                                <p className="font-semibold">Đã cập nhật họ tên ({importResult.renamed.length}):</p>
                                                <ul className="list-disc pl-4">
                                                    {importResult.renamed.map((r, i) => (
                                                        <li key={i}><span className="font-mono">{r.studentId}</span>: {r.from} → {r.to}</li>
                                                    ))}
                                                </ul>
                                            </div>
                                        )}
                                        {importResult.errors?.length > 0 && (
                                            <div className="mt-2 text-xs text-amber-800">
                                                <p className="font-semibold">Cảnh báo:</p>
                                                <ul className="list-disc pl-4">
                                                    {importResult.errors.map((e, i) => (
                                                        <li key={i}>{e.error}{e.student?.email && ` (${e.student.email})`}</li>
                                                    ))}
                                                </ul>
                                            </div>
                                        )}
                                    </>
                                ) : (
                                    <>
                                        {importResult.error && <p>{importResult.error}</p>}
                                        {importResult.errors?.length > 0 && (
                                            <ul className="list-disc pl-4 text-xs">
                                                {importResult.errors.map((e, i) => (
                                                    <li key={i}>{e.error}{e.student?.email && ` (${e.student.email})`}</li>
                                                ))}
                                            </ul>
                                        )}
                                    </>
                                )}
                            </div>
                        )}

                        <Button variant="outline" size="sm" className="w-full" onClick={downloadTemplate}>
                            <Download /> Tải tệp mẫu
                        </Button>
                    </div>
                </Panel>
            </div>

            <StudentAccessDialog
                person={accessFor}
                open={Boolean(accessFor)}
                onOpenChange={(open) => { if (!open) setAccessFor(null); }}
                onChanged={(activation) => setClassData((prev) => ({
                    ...prev,
                    students: prev.students.map((x) => (x._id === accessFor?._id ? { ...x, activation } : x)),
                }))}
            />

            {/* Confirmation Dialog */}
            <Dialog open={confirmDialog.open} onOpenChange={(open) => setConfirmDialog(prev => ({ ...prev, open }))}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Xác nhận gửi lại thông tin đăng nhập</DialogTitle>
                        <DialogDescription>
                            Thao tác này sẽ <strong>đặt lại mật khẩu</strong> của <strong>{confirmDialog.student?.name}</strong> và
                            gửi cho sinh viên một email chào mừng mới.
                            <br /><br />
                            Bạn có chắc muốn tiếp tục?
                        </DialogDescription>
                    </DialogHeader>
                    <DialogFooter className="gap-2 sm:space-x-0">
                        <Button variant="outline" onClick={() => setConfirmDialog({ open: false, student: null })}>Hủy</Button>
                        <Button onClick={confirmResend}>Gửi lại email</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    );
}
