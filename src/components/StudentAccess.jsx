'use client';

import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Check, Copy, KeyRound, Loader2, Lock, Unlink } from 'lucide-react';

/** Matches activationStatus() in lib/activation.js. */
const STATUS = {
    active: {
        label: 'Đã kích hoạt',
        cls: 'bg-emerald-50 text-emerald-700 border-emerald-200',
        help: 'Đăng nhập bằng tài khoản Google đã liên kết (hoặc mật khẩu tự đặt).',
    },
    dob: {
        label: 'Chưa kích hoạt',
        cls: 'bg-slate-50 text-slate-600 border-slate-200',
        help: 'Sinh viên tự kích hoạt ở trang /activate bằng MSSV + ngày sinh (ddmmyyyy).',
    },
    code: {
        label: 'Chờ dùng mã',
        cls: 'bg-blue-50 text-blue-700 border-blue-200',
        help: 'Đã cấp mã kích hoạt. Ngày sinh không còn dùng được cho tài khoản này.',
    },
    locked: {
        label: 'Tạm khoá',
        cls: 'bg-red-50 text-red-700 border-red-200',
        help: 'Không đăng nhập và không kích hoạt được cho tới khi bạn cấp mã mới.',
    },
    no_secret: {
        label: 'Cần cấp mã',
        cls: 'bg-amber-50 text-amber-700 border-amber-200',
        help: 'Không còn gì để tự kích hoạt (thiếu ngày sinh, hoặc đã từng kích hoạt): cấp mã cho sinh viên.',
    },
};

const ACTIONS = { claimed: 'Kích hoạt', unlinked: 'Gỡ liên kết', locked: 'Tạm khoá', code_issued: 'Cấp mã' };
const NAMES = { google: 'Google', 'azure-ad': 'Microsoft' };
const when = (d) => (d ? new Date(d).toLocaleString('vi-VN') : '');

export function ActivationBadge({ activation }) {
    const s = STATUS[activation?.status];
    if (!s) return <span className="text-xs text-gray-400">-</span>;
    const linked = activation.linked || [];
    return (
        <div className="flex flex-col gap-0.5">
            <span className={`inline-flex w-fit items-center rounded-md border px-2 py-0.5 text-xs font-medium ${s.cls}`}>
                {s.label}
            </span>
            {linked[0]?.email && (
                <span className="text-xs text-gray-500 break-all">
                    {linked[0].email}{linked.length > 1 ? ` +${linked.length - 1}` : ''}
                </span>
            )}
        </div>
    );
}

/**
 * Teacher/admin controls for one person's sign-in: who holds it, lock it, give a one-time code.
 * person: { _id, name, studentId }. onChanged(activation) gets the new summary for the table.
 */
export function StudentAccessDialog({ person, open, onOpenChange, onChanged }) {
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(false);
    const [busy, setBusy] = useState(null);
    const [error, setError] = useState('');
    const [issued, setIssued] = useState(null); // { code, codeExpires }: shown once, never stored
    const [copied, setCopied] = useState(false);
    const id = person?._id;

    const load = async () => {
        const res = await fetch(`/api/users/${id}/activation`, { cache: 'no-store' });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(body.error || 'Không tải được thông tin đăng nhập.');
        setData(body);
    };

    useEffect(() => {
        if (!open || !id) return;
        setData(null);
        setError('');
        setIssued(null);
        setCopied(false);
        setLoading(true);
        load().catch((e) => setError(e.message)).finally(() => setLoading(false));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open, id]);

    const run = async (action, extra, question) => {
        if (question && !confirm(question)) return;
        setBusy(action + (extra?.providerAccountId || ''));
        setError('');
        try {
            const res = await fetch(`/api/users/${id}/activation`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action, ...(extra || {}) }),
            });
            const body = await res.json().catch(() => ({}));
            if (!res.ok) {
                setError(body.error || 'Không thực hiện được.');
                return;
            }
            const { code, ...activation } = body;
            if (code) {
                setIssued({ code, codeExpires: activation.codeExpires });
                setCopied(false);
            }
            onChanged?.(activation);
            await load().catch(() => setData((prev) => ({ ...prev, ...activation })));
        } catch {
            setError('Lỗi kết nối, thử lại.');
        } finally {
            setBusy(null);
        }
    };

    const copy = async () => {
        try {
            await navigator.clipboard.writeText(issued.code);
            setCopied(true);
        } catch {
            setCopied(false);
        }
    };

    const status = data ? STATUS[data.status] : null;
    const linked = data?.linked || [];
    const linkedText = linked.map((a) => a.email || NAMES[a.provider] || a.provider).join(', ');

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle>Đăng nhập của {person?.name}</DialogTitle>
                    <DialogDescription>
                        {person?.studentId ? `MSSV ${person.studentId}` : 'Không có MSSV'}{data?.email ? ` · ${data.email}` : ''}
                    </DialogDescription>
                </DialogHeader>

                {loading && <div className="flex justify-center py-6"><Loader2 className="h-6 w-6 animate-spin text-gray-400" /></div>}
                {error && <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}

                {data && status && (
                    <div className="space-y-5 text-sm">
                        <div>
                            <span className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium ${status.cls}`}>
                                {status.label}
                            </span>
                            <p className="mt-2 text-gray-600">{status.help}</p>
                            {data.status === 'code' && data.codeExpires && (
                                <p className="mt-1 text-gray-500">Mã hết hạn lúc {when(data.codeExpires)}.</p>
                            )}
                            {!data.hasDob && (data.status === 'dob' || data.status === 'no_secret') && (
                                <p className="mt-1 text-amber-700">
                                    Chưa có ngày sinh: import lại danh sách lớp có cột ngày sinh, hoặc cấp mã.
                                </p>
                            )}
                            {data.blockedUntil && (
                                <p className="mt-1 text-amber-700">
                                    Đang bị chặn tới {when(data.blockedUntil)} vì nhập sai nhiều lần. Cấp mã sẽ mở chặn ngay.
                                </p>
                            )}
                        </div>

                        {issued && (
                            <div className="rounded-lg border-2 border-blue-300 bg-blue-50 p-4">
                                <p className="text-xs font-semibold uppercase tracking-wide text-blue-800">Mã kích hoạt</p>
                                <div className="mt-2 flex items-center gap-3">
                                    <span className="font-mono text-2xl font-bold tracking-widest text-blue-900">{issued.code}</span>
                                    <Button size="sm" variant="outline" className="bg-white" onClick={copy}>
                                        {copied ? <Check className="mr-1 h-4 w-4" /> : <Copy className="mr-1 h-4 w-4" />}
                                        {copied ? 'Đã chép' : 'Chép'}
                                    </Button>
                                </div>
                                <p className="mt-2 text-xs text-blue-900">
                                    Đưa tận tay hoặc nhắn riêng cho đúng sinh viên này. Dùng một lần, hết hạn lúc {when(issued.codeExpires)}.
                                    Mã chỉ hiện lần này: đóng hộp thoại là không xem lại được (tạo mã mới thì mã cũ hết hiệu lực).
                                </p>
                            </div>
                        )}

                        <div>
                            <p className="font-medium text-gray-800">Tài khoản Google đang liên kết</p>
                            {linked.length === 0 ? (
                                <p className="mt-1 text-gray-500">Không có.</p>
                            ) : (
                                <ul className="mt-2 space-y-2">
                                    {linked.map((a) => (
                                        <li key={a.providerAccountId} className="flex items-center justify-between gap-3 rounded-md border px-3 py-2">
                                            <span className="break-all">
                                                <span className="font-medium">{NAMES[a.provider] || a.provider}</span> {a.email}
                                            </span>
                                            <Button size="sm" variant="outline" disabled={Boolean(busy)}
                                                onClick={() => run('unlink', { providerAccountId: a.providerAccountId },
                                                    `Gỡ ${a.email || 'tài khoản này'} khỏi ${person?.name}? Các phiên đang đăng nhập của người này sẽ bị đăng xuất.`)}>
                                                {busy === `unlink${a.providerAccountId}` ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Unlink className="mr-1 h-4 w-4" />}
                                                Gỡ
                                            </Button>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </div>

                        <div className="flex flex-wrap gap-2 border-t pt-4">
                            <Button variant="destructive" size="sm" disabled={Boolean(busy) || data.status === 'locked'}
                                onClick={() => run('lock', null,
                                    `Tạm khoá ${person?.name}? Mọi tài khoản Google đang liên kết${linkedText ? ` (${linkedText})` : ''} bị gỡ, phiên đang đăng nhập bị đăng xuất, và không ai kích hoạt được cho tới khi bạn cấp mã mới.`)}>
                                {busy === 'lock' ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Lock className="mr-1 h-4 w-4" />}
                                Tạm khoá &amp; gỡ liên kết
                            </Button>
                            <Button size="sm" disabled={Boolean(busy)}
                                onClick={() => run('issue_code', null, linked.length
                                    ? `Tạo mã mới sẽ gỡ ${linkedText} khỏi ${person?.name} và đăng xuất họ. Tiếp tục?`
                                    : null)}>
                                {busy === 'issue_code' ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <KeyRound className="mr-1 h-4 w-4" />}
                                {data.status === 'code' ? 'Tạo mã mới' : 'Tạo mã kích hoạt'}
                            </Button>
                        </div>

                        <div>
                            <p className="font-medium text-gray-800">Lịch sử</p>
                            {data.log?.length ? (
                                <ul className="mt-2 space-y-1 text-xs text-gray-600">
                                    {data.log.map((e, i) => (
                                        <li key={i}>
                                            <span className="text-gray-400">{when(e.at)}</span>{' '}
                                            <span className="font-medium text-gray-800">{ACTIONS[e.action] || e.action}</span>
                                            {e.detail ? ` · ${e.detail}` : ''}
                                            {e.by ? ` · bởi ${e.by}` : ''}
                                        </li>
                                    ))}
                                </ul>
                            ) : (
                                <p className="mt-1 text-xs text-gray-500">Chưa có.</p>
                            )}
                        </div>
                    </div>
                )}
            </DialogContent>
        </Dialog>
    );
}
