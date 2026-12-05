'use client';

import { useState, useEffect } from 'react';
import { AlertTriangle, CheckCircle2, Loader2, Plus, UserPlus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
    DialogFooter,
    DialogDescription
} from '@/components/ui/dialog';

export default function MemberSearchDialog({ onAddMember, topicId }) {
    const [open, setOpen] = useState(false);
    const [searchType, setSearchType] = useState('studentId'); // 'studentId', 'email', 'name'
    const [searchQuery, setSearchQuery] = useState('');
    const [loading, setLoading] = useState(false);
    const [result, setResult] = useState(null); // Single selected result
    const [nameResults, setNameResults] = useState([]); // List for autocomplete
    const [manualEntry, setManualEntry] = useState(null);

    // reset state when type changes
    useEffect(() => {
        setSearchQuery('');
        setResult(null);
        setNameResults([]);
        setManualEntry(null);
    }, [searchType]);

    // Debounce for Name Autocomplete
    useEffect(() => {
        if (searchType !== 'name' || !searchQuery || searchQuery.length < 2) {
            setNameResults([]);
            return;
        }

        let cancelled = false;
        const timer = setTimeout(async () => {
            setLoading(true);
            try {
                let param = `name=${encodeURIComponent(searchQuery)}`;
                if (topicId) param += `&topicId=${topicId}`;

                const res = await fetch(`/api/student/check-user?${param}`);
                const data = await res.json();
                // A slower answer to an older query must not replace the newer query's results.
                if (cancelled) return;

                if (data.users) {
                    setNameResults(data.users);
                } else {
                    setNameResults([]);
                }
            } catch (err) {
                console.error(err);
            } finally {
                setLoading(false);
            }
        }, 300);

        return () => {
            cancelled = true;
            clearTimeout(timer);
        };
    }, [searchQuery, searchType, topicId]);

    const handleSearch = async () => {
        if (!searchQuery) return;
        setLoading(true);
        setResult(null);
        setManualEntry(null);
        setNameResults([]);

        try {
            let param = '';
            if (searchType === 'studentId') param = `studentId=${encodeURIComponent(searchQuery)}`;
            if (searchType === 'email') param = `email=${encodeURIComponent(searchQuery)}`;

            if (topicId) param += `&topicId=${topicId}`;

            const res = await fetch(`/api/student/check-user?${param}`);
            const data = await res.json();

            if (data.found && data.user) {
                setResult(data.user);
            } else {
                // Not found, enable manual entry
                setResult(null);
                setManualEntry({
                    studentId: searchType === 'studentId' ? searchQuery : '',
                    email: searchType === 'email' ? searchQuery : '',
                    name: ''
                });
            }
        } catch (error) {
            console.error(error);
        } finally {
            setLoading(false);
        }
    };

    // MSSV and name are marked required (*); a member with neither used to be added, and a class
    // topic then refused the whole submission.
    const manualReady = Boolean(manualEntry?.studentId.trim() && manualEntry?.name.trim());

    const handleAdd = () => {
        if (result) {
            onAddMember({
                name: result.name,
                email: result.email,
                studentId: result.studentId || '',
                isRegistered: true
            });
        } else if (manualEntry) {
            if (!manualReady) return;
            onAddMember({
                name: manualEntry.name.trim(),
                email: manualEntry.email.trim(),
                studentId: manualEntry.studentId.trim(),
                isRegistered: false
            });
        }
        setOpen(false);
        // Reset state
        setSearchQuery('');
        setResult(null);
        setNameResults([]);
        setManualEntry(null);
    };

    const selectNameResult = (user) => {
        setResult(user);
        setNameResults([]);
        setSearchQuery(''); // Clear query to show selected result state
    };

    return (
        <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
                <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
                    <Plus /> Thêm thành viên
                </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-[500px] overflow-visible">
                <DialogHeader>
                    <DialogTitle className="text-slate-900">Thêm thành viên nhóm</DialogTitle>
                    <DialogDescription>
                        Tìm sinh viên đã có tài khoản để thêm vào nhóm của bạn.
                    </DialogDescription>
                </DialogHeader>

                <div className="grid gap-4 py-4">
                    <div className="flex flex-col gap-2 sm:flex-row">
                        <div className="shrink-0 sm:w-[120px]">
                            <select
                                aria-label="Tìm theo"
                                className="h-9 w-full rounded-md border border-input bg-white/75 px-3 text-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
                                value={searchType}
                                onChange={(e) => setSearchType(e.target.value)}
                            >
                                <option value="studentId">MSSV</option>
                                <option value="name">Tên</option>
                                <option value="email">Email</option>
                            </select>
                        </div>
                        <div className="relative flex-1">
                            <Input
                                aria-label="Từ khóa tìm kiếm"
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                placeholder={
                                    searchType === 'studentId' ? "Nhập đúng MSSV…" :
                                        searchType === 'email' ? "Nhập đúng email…" :
                                            "Nhập tên để tìm…"
                                }
                                onKeyDown={(e) => e.key === 'Enter' && searchType !== 'name' && handleSearch()}
                                className={searchType === 'name' ? 'pr-9' : undefined}
                            />
                            {searchType === 'name' && loading && (
                                <Loader2 className="pointer-events-none absolute right-3 top-2.5 h-4 w-4 animate-spin text-blue-600" aria-hidden="true" />
                            )}
                        </div>
                        {searchType !== 'name' && (
                            <Button onClick={handleSearch} disabled={loading}>
                                {loading ? 'Đang tìm…' : 'Tìm kiếm'}
                            </Button>
                        )}
                    </div>

                    {/* Name Autocomplete Results List (Quick Add) */}
                    {searchType === 'name' && nameResults.length > 0 && (
                        <div className="max-h-60 overflow-y-auto rounded-xl border border-slate-200 bg-white/70">
                            {nameResults.map(user => (
                                <div key={user._id} className="flex items-center justify-between gap-3 border-b border-slate-100 p-3 last:border-0 hover:bg-slate-50">
                                    <div className="min-w-0 flex-1">
                                        <div className="truncate text-sm font-medium text-slate-900">{user.name}</div>
                                        <div className="truncate text-xs text-slate-500">{user.studentId} • {user.email}</div>
                                    </div>
                                    <Button size="sm" variant="secondary" className="h-7 shrink-0 text-xs" onClick={() => {
                                        onAddMember({
                                            name: user.name,
                                            email: user.email,
                                            studentId: user.studentId || '',
                                            isRegistered: true
                                        });
                                        // Optional: Disable button or show "Added" state?
                                        // For now, let's just add. User can see it in background list.
                                    }}>
                                        Thêm
                                    </Button>
                                </div>
                            ))}
                        </div>
                    )}

                    {/* Result Display */}
                    {result && (
                        <div className="relative rounded-xl border border-emerald-200 bg-emerald-50/80 p-4">
                            <div className="flex items-center justify-between gap-2 font-semibold text-emerald-700">
                                <span className="flex items-center gap-2">
                                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                                    Đã tìm thấy người dùng
                                </span>
                                <Button variant="ghost" size="sm" className="h-6 text-emerald-700 hover:bg-emerald-100 hover:text-emerald-800" onClick={() => setResult(null)}>Bỏ chọn</Button>
                            </div>
                            <dl className="mt-2 space-y-1 text-sm text-slate-700">
                                <div className="flex flex-wrap gap-x-1.5">
                                    <dt className="font-semibold text-slate-900">Họ và tên:</dt>
                                    <dd>{result.name}</dd>
                                </div>
                                <div className="flex flex-wrap gap-x-1.5">
                                    <dt className="font-semibold text-slate-900">Email:</dt>
                                    <dd className="break-all">{result.email}</dd>
                                </div>
                                <div className="flex flex-wrap gap-x-1.5">
                                    <dt className="font-semibold text-slate-900">MSSV:</dt>
                                    <dd>{result.studentId}</dd>
                                </div>
                            </dl>
                        </div>
                    )}

                    {/* Manual Entry Fallback */}
                    {manualEntry && (
                        <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/80 p-4">
                            <p className="flex items-center gap-2 text-sm font-medium text-amber-700">
                                <AlertTriangle className="h-4 w-4 shrink-0" />
                                Không tìm thấy người dùng. Nhập thông tin thủ công:
                            </p>
                            <div className="space-y-1.5">
                                <Label htmlFor="manual-member-student-id" className="text-xs">MSSV *</Label>
                                <Input
                                    id="manual-member-student-id"
                                    value={manualEntry.studentId}
                                    onChange={e => setManualEntry({ ...manualEntry, studentId: e.target.value })}
                                    placeholder="MSSV…"
                                />
                            </div>
                            <div className="space-y-1.5">
                                <Label htmlFor="manual-member-name" className="text-xs">Họ và tên *</Label>
                                <Input
                                    id="manual-member-name"
                                    value={manualEntry.name}
                                    onChange={e => setManualEntry({ ...manualEntry, name: e.target.value })}
                                    placeholder="Họ và tên"
                                />
                            </div>
                            <div className="space-y-1.5">
                                <Label htmlFor="manual-member-email" className="text-xs">Email</Label>
                                <Input
                                    id="manual-member-email"
                                    value={manualEntry.email}
                                    onChange={e => setManualEntry({ ...manualEntry, email: e.target.value })}
                                    placeholder="Địa chỉ email"
                                />
                            </div>
                        </div>
                    )}
                </div>

                <DialogFooter>
                    {(result || manualEntry) && (
                        <Button onClick={handleAdd} disabled={!result && !manualReady} className="w-full sm:w-auto">
                            <UserPlus /> Thêm vào nhóm
                        </Button>
                    )}
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
