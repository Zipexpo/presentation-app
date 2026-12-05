'use client';

import { useState, useEffect } from 'react';
import { useSession } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Key, Plus, Trash2, Copy, Check, AlertTriangle, FileText, ShieldCheck } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import Link from 'next/link';
import { PageHeader } from '@/components/app/PageHeader';
import { Panel } from '@/components/app/Panel';
import { EmptyState } from '@/components/app/EmptyState';
import { LoadingState } from '@/components/app/LoadingState';

/** Mirrors ApiKey.ALL_SCOPES (models/ApiKey.js) — keep the two in step. */
const SCOPES = [
    { id: 'users:read', label: 'Xem tài khoản', hint: 'GET /api/external/users' },
    { id: 'users:write', label: 'Tạo / cập nhật tài khoản', hint: 'POST + PUT /api/external/users' },
    { id: 'users:delete', label: 'Xóa tài khoản', hint: 'DELETE — xóa vĩnh viễn, chỉ cấp khi thật cần' },
    { id: 'auth:login', label: 'Xác thực mật khẩu (SSO)', hint: 'POST /api/external/auth/login' },
    { id: 'auth:register', label: 'Đăng ký tài khoản mới', hint: 'Biểu mẫu đăng ký của Teamwo — tài khoản vẫn được kích hoạt qua liên kết gửi trong email' },
    { id: 'sync:class', label: 'Đồng bộ nhóm', hint: 'Vẫn cần mã xác nhận riêng cho từng lớp' },
];
const DEFAULT_SCOPES = ['users:read', 'auth:login', 'sync:class'];

const PILL = 'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset';

/** Tooltip for a scope pill: the Vietnamese description and what it unlocks. */
const scopeTitle = (id) => {
    const s = SCOPES.find((x) => x.id === id);
    return s ? `${s.label} — ${s.hint}` : undefined;
};

/** The scope checklist shared by the create and edit dialogs. */
function ScopeOptions({ isChecked, onToggle }) {
    return (
        <div className="space-y-1 rounded-xl border border-slate-200 bg-slate-50 p-2">
            {SCOPES.map((s) => (
                <label key={s.id} className="flex cursor-pointer items-start gap-2.5 rounded-lg px-2 py-1.5 text-sm hover:bg-white">
                    <input
                        type="checkbox"
                        className="mt-0.5 h-4 w-4 shrink-0 accent-blue-600"
                        checked={isChecked(s.id)}
                        onChange={() => onToggle(s.id)}
                    />
                    <span className="min-w-0">
                        <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <span className={`font-medium ${s.id === 'users:delete' ? 'text-red-600' : 'text-slate-800'}`}>
                                {s.label}
                            </span>
                            <code className="rounded bg-slate-200/70 px-1.5 py-0.5 font-mono text-[11px] text-slate-600">{s.id}</code>
                        </span>
                        <span className="mt-0.5 block text-xs text-slate-500">{s.hint}</span>
                    </span>
                </label>
            ))}
        </div>
    );
}

export default function ApiKeysPage() {
    const { data: session, status } = useSession();
    const router = useRouter();

    const [keys, setKeys] = useState([]);
    const [loading, setLoading] = useState(true);
    const [generating, setGenerating] = useState(false);

    // UI State
    const [showCreateModal, setShowCreateModal] = useState(false);
    const [newKeyName, setNewKeyName] = useState('');
    const [newKeyScopes, setNewKeyScopes] = useState(DEFAULT_SCOPES);
    const [generatedKey, setGeneratedKey] = useState(null); // The raw key
    const [copied, setCopied] = useState(false);
    const [editingKey, setEditingKey] = useState(null); // { _id, name, scopes }

    const toggleScope = (list, id) =>
        list.includes(id) ? list.filter((s) => s !== id) : [...list, id];

    const saveScopes = async () => {
        if (!editingKey) return;
        try {
            const res = await fetch('/api/admin/api-keys', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ id: editingKey._id, scopes: editingKey.scopes })
            });
            if (res.ok) {
                setKeys(keys.map((k) => (k._id === editingKey._id ? { ...k, scopes: editingKey.scopes } : k)));
                setEditingKey(null);
            } else {
                const data = await res.json().catch(() => ({}));
                alert(data.error || 'Không cập nhật được quyền. Vui lòng thử lại.');
            }
        } catch (error) {
            console.error(error);
            alert('Lỗi kết nối khi cập nhật quyền. Vui lòng thử lại.');
        }
    };

    const [feedback, setFeedback] = useState({ isOpen: false, type: '', title: '', message: '' });

    useEffect(() => {
        if (status === 'unauthenticated' || (session && session.user.role !== 'admin')) {
            router.push('/dashboard');
            return;
        }

        if (status === 'authenticated') {
            fetchKeys();
        }
    }, [status, session, router]);

    const fetchKeys = async () => {
        try {
            setLoading(true);
            const res = await fetch('/api/admin/api-keys');
            if (res.ok) {
                const data = await res.json();
                setKeys(data);
            }
        } catch (error) {
            console.error('Failed to fetch keys:', error);
        } finally {
            setLoading(false);
        }
    };

    const handleCreateKey = async (e) => {
        e.preventDefault();
        if (!newKeyName.trim()) return;

        try {
            setGenerating(true);
            const res = await fetch('/api/admin/api-keys', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ name: newKeyName.trim(), scopes: newKeyScopes })
            });

            if (res.ok) {
                const data = await res.json();
                setGeneratedKey({ raw: data.apiKey, name: data.record.name });
                setKeys([data.record, ...keys]);
                setNewKeyName('');
                setNewKeyScopes(DEFAULT_SCOPES);
                setShowCreateModal(false);
            } else {
                alert('Không tạo được API key. Vui lòng thử lại.');
            }
        } catch (error) {
            console.error(error);
            alert('Lỗi kết nối khi tạo API key. Vui lòng thử lại.');
        } finally {
            setGenerating(false);
        }
    };

    const handleRevokeKey = async (id) => {
        if (!window.confirm('Bạn có chắc muốn thu hồi API key này? Các ứng dụng đang dùng key sẽ mất quyền truy cập ngay lập tức.')) {
            return;
        }

        try {
            const res = await fetch(`/api/admin/api-keys?id=${id}`, { method: 'DELETE' });
            if (res.ok) {
                setKeys(keys.filter(k => k._id !== id));
            } else {
                alert('Không thu hồi được API key. Vui lòng thử lại.');
            }
        } catch (error) {
            console.error(error);
            alert('Lỗi kết nối khi thu hồi API key. Vui lòng thử lại.');
        }
    };

    const copyToClipboard = () => {
        if (!generatedKey) return;
        navigator.clipboard.writeText(generatedKey.raw);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
    };

    if (loading) {
        return <LoadingState fullPage label="Đang tải API key…" />;
    }

    return (
        <>
            <PageHeader
                title="API key"
                description="Quản lý quyền truy cập API của PresentX cho các ứng dụng bên ngoài."
                actions={
                    <>
                        <Button variant="outline" asChild>
                            <Link href="/admin/api-docs">
                                <FileText /> Xem tài liệu API
                            </Link>
                        </Button>
                        <Button onClick={() => setShowCreateModal(true)}>
                            <Plus /> Tạo API key
                        </Button>
                    </>
                }
            />

            {/* Generated Key Modal (CRITICAL: Show only once) */}
            <Dialog open={!!generatedKey} onOpenChange={(open) => {
                if (!open && window.confirm('Bạn đã sao chép API key chưa? Sau khi đóng, bạn sẽ không xem lại được key này.')) {
                    setGeneratedKey(null);
                }
            }}>
                <DialogContent className="max-h-[90vh] max-w-md overflow-y-auto sm:max-w-lg">
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2 text-xl text-emerald-700">
                            <Check className="h-5 w-5" /> Đã tạo API key
                        </DialogTitle>
                        <DialogDescription className="pt-1 text-slate-600">
                            Hãy sao chép API key mới của <strong className="text-slate-900">{generatedKey?.name}</strong>.
                            <span className="mt-3 flex items-center gap-2 font-semibold text-red-600">
                                <AlertTriangle className="h-4 w-4 shrink-0" />
                                Lưu lại ngay: bạn sẽ không xem lại được key này.
                            </span>
                        </DialogDescription>
                    </DialogHeader>

                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-center">
                        <code className="break-all font-mono text-base tracking-wider text-slate-800">
                            {generatedKey?.raw}
                        </code>
                        <div className="mt-4 flex justify-center">
                            <Button
                                onClick={copyToClipboard}
                                variant="outline"
                                className={copied ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-50 hover:text-emerald-700' : ''}
                            >
                                {copied ? <Check /> : <Copy />}
                                {copied ? 'Đã sao chép' : 'Sao chép'}
                            </Button>
                        </div>
                    </div>

                    <div className="flex justify-end">
                        <Button
                            onClick={() => {
                                if (window.confirm('Xác nhận bạn đã lưu API key này ở nơi an toàn?')) {
                                    setGeneratedKey(null);
                                }
                            }}
                        >
                            Tôi đã lưu key
                        </Button>
                    </div>
                </DialogContent>
            </Dialog>

            <Panel
                title="Danh sách API key"
                description={keys.length ? `${keys.length} API key` : undefined}
                icon={Key}
                padded={false}
            >
                {keys.length === 0 ? (
                    <div className="p-5 sm:p-6">
                        <EmptyState
                            icon={Key}
                            title="Chưa có API key nào"
                            description="Tạo API key để ứng dụng bên ngoài truy cập API của PresentX."
                            action={
                                <Button onClick={() => setShowCreateModal(true)}>
                                    <Plus /> Tạo API key
                                </Button>
                            }
                        />
                    </div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="ui-table">
                            <thead>
                                <tr>
                                    <th>Tên</th>
                                    <th>Tiền tố</th>
                                    <th>Quyền</th>
                                    <th>Ngày tạo</th>
                                    <th className="text-right">Thao tác</th>
                                </tr>
                            </thead>
                            <tbody>
                                {keys.map((k) => (
                                    <tr key={k._id}>
                                        <td>
                                            <div className="flex items-center gap-3">
                                                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-blue-50 text-blue-600 ring-1 ring-blue-100">
                                                    <Key className="h-4 w-4" />
                                                </span>
                                                <span className="font-medium text-slate-900">{k.name}</span>
                                            </div>
                                        </td>
                                        <td>
                                            <span className="whitespace-nowrap font-mono text-slate-500">{k.prefix}••••••••</span>
                                        </td>
                                        <td>
                                            {!k.scopes || k.scopes.length === 0 ? (
                                                <span className={`${PILL} whitespace-nowrap bg-amber-50 text-amber-700 ring-amber-200`}>
                                                    <AlertTriangle className="h-3 w-3" /> Toàn quyền (kiểu cũ)
                                                </span>
                                            ) : (
                                                <span className="flex flex-wrap gap-1">
                                                    {k.scopes.map((s) => (
                                                        <span
                                                            key={s}
                                                            title={scopeTitle(s)}
                                                            className={`rounded-full px-2 py-0.5 font-mono text-xs ring-1 ring-inset ${
                                                                s === 'users:delete'
                                                                    ? 'bg-red-50 text-red-700 ring-red-200'
                                                                    : 'bg-slate-50 text-slate-600 ring-slate-200'
                                                            }`}
                                                        >
                                                            {s}
                                                        </span>
                                                    ))}
                                                </span>
                                            )}
                                        </td>
                                        <td className="whitespace-nowrap">
                                            {new Date(k.createdAt).toLocaleDateString('vi-VN')}
                                        </td>
                                        <td>
                                            <div className="flex justify-end gap-1">
                                                <Button
                                                    variant="ghost"
                                                    size="sm"
                                                    onClick={() => setEditingKey({ _id: k._id, name: k.name, scopes: k.scopes ?? [] })}
                                                >
                                                    <ShieldCheck /> Quyền
                                                </Button>
                                                <Button
                                                    variant="ghost"
                                                    size="sm"
                                                    onClick={() => handleRevokeKey(k._id)}
                                                    className="text-red-600 hover:bg-red-50 hover:text-red-700"
                                                >
                                                    <Trash2 /> Thu hồi
                                                </Button>
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </Panel>

            {/* Create Modal */}
            <Dialog open={showCreateModal} onOpenChange={setShowCreateModal}>
                <DialogContent className="max-h-[90vh] max-w-md overflow-y-auto sm:max-w-lg">
                    <DialogHeader>
                        <DialogTitle className="text-xl">Tạo API key</DialogTitle>
                        <DialogDescription>
                            Đặt tên dễ nhận biết cho ứng dụng sẽ dùng key này.
                        </DialogDescription>
                    </DialogHeader>

                    <form onSubmit={handleCreateKey} className="space-y-5">
                        <div className="space-y-1.5">
                            <Label htmlFor="api-key-name">Tên ứng dụng</Label>
                            <Input
                                id="api-key-name"
                                value={newKeyName}
                                onChange={(e) => setNewKeyName(e.target.value)}
                                placeholder="Ví dụ: Ứng dụng di động"
                                required
                                autoFocus
                            />
                        </div>

                        <fieldset className="space-y-1.5">
                            <legend className="text-sm font-medium text-slate-900">Quyền</legend>
                            <p className="text-xs text-slate-500">
                                Chỉ cấp những quyền ứng dụng này cần. Teamwo cần{' '}
                                <code className="font-mono">auth:login</code>, <code className="font-mono">sync:class</code>
                                {' '}và, cho biểu mẫu đăng ký, <code className="font-mono">auth:register</code>.
                            </p>
                            <ScopeOptions
                                isChecked={(id) => newKeyScopes.includes(id)}
                                onToggle={(id) => setNewKeyScopes((cur) => toggleScope(cur, id))}
                            />
                        </fieldset>

                        <div className="flex flex-wrap justify-end gap-2 border-t border-slate-200 pt-4">
                            <Button type="button" variant="ghost" onClick={() => setShowCreateModal(false)}>
                                Hủy
                            </Button>
                            <Button type="submit" disabled={generating || !newKeyName.trim() || newKeyScopes.length === 0}>
                                {generating ? 'Đang tạo…' : 'Tạo API key'}
                            </Button>
                        </div>
                    </form>
                </DialogContent>
            </Dialog>

            {/* Edit scopes — the only way to lock down a legacy full-access key */}
            <Dialog open={!!editingKey} onOpenChange={(open) => !open && setEditingKey(null)}>
                <DialogContent className="max-h-[90vh] max-w-md overflow-y-auto sm:max-w-lg">
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2 text-xl">
                            <ShieldCheck className="h-5 w-5 text-blue-600" /> Quyền của API key
                        </DialogTitle>
                        <DialogDescription>
                            Những việc <strong className="text-slate-900">{editingKey?.name}</strong> được phép làm. Thay đổi có hiệu lực ngay.
                        </DialogDescription>
                    </DialogHeader>

                    {editingKey?.scopes.length === 0 && (
                        <p className="rounded-xl border border-amber-200 bg-amber-50/80 px-4 py-3 text-sm text-amber-800">
                            Key này chưa lưu quyền nào nên hiện đang có <strong>toàn quyền</strong>.
                            Hãy chọn đúng những quyền nó cần để giới hạn lại.
                        </p>
                    )}

                    <ScopeOptions
                        isChecked={(id) => editingKey?.scopes.includes(id) ?? false}
                        onToggle={(id) => setEditingKey((cur) => ({ ...cur, scopes: toggleScope(cur.scopes, id) }))}
                    />

                    <div className="flex flex-wrap justify-end gap-2 border-t border-slate-200 pt-4">
                        <Button type="button" variant="ghost" onClick={() => setEditingKey(null)}>Hủy</Button>
                        <Button
                            onClick={saveScopes}
                            disabled={!editingKey || editingKey.scopes.length === 0}
                        >
                            Lưu quyền
                        </Button>
                    </div>
                </DialogContent>
            </Dialog>
        </>
    );
}
