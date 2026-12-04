'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { signIn } from 'next-auth/react';
import { Button } from '@/components/ui/button';
import { Link as LinkIcon, Loader2, Unlink } from 'lucide-react';

const NAMES = { google: 'Google', 'azure-ad': 'Microsoft' };
const providerName = (id) => NAMES[id] || id;

/**
 * Linked Google/Microsoft accounts: each one signs in to this profile. People can add another
 * account and remove one, but never the last way in (no password of their own, one account).
 */
export default function AccountLinker({ accounts, hasPassword, providers }) {
    const router = useRouter();
    const [busy, setBusy] = useState(null);
    const [error, setError] = useState('');
    const lastWayIn = accounts.length <= 1 && !hasPassword;

    const link = (provider) => {
        setBusy(`link:${provider}`);
        // select_account: lets them pick a different Google account than the one already linked.
        signIn(
            provider,
            { callbackUrl: `/profile?linked=${provider === 'azure-ad' ? 'microsoft' : provider}` },
            { prompt: 'select_account' }
        );
    };

    const unlink = async (account) => {
        const label = `${providerName(account.provider)} ${account.email}`.trim();
        if (!confirm(`Gỡ liên kết ${label}? Sau khi gỡ, tài khoản đó không đăng nhập vào hồ sơ này được nữa.`)) return;
        setBusy(`unlink:${account.providerAccountId}`);
        setError('');
        try {
            const res = await fetch('/api/profile/accounts', {
                method: 'DELETE',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ provider: account.provider, providerAccountId: account.providerAccountId }),
            });
            const data = await res.json().catch(() => ({}));
            if (res.ok) router.refresh();
            else setError(data.error || 'Không gỡ được, thử lại.');
        } catch {
            setError('Lỗi kết nối, thử lại.');
        } finally {
            setBusy(null);
        }
    };

    return (
        <div className="space-y-6">
            {error && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>
            )}

            <div className="space-y-3">
                {accounts.length === 0 ? (
                    <p className="text-sm text-slate-500">Chưa liên kết tài khoản nào.</p>
                ) : (
                    accounts.map((a) => (
                        <div key={`${a.provider}:${a.providerAccountId}`}
                            className="flex items-center justify-between gap-4 p-4 border border-slate-200 rounded-xl bg-slate-50">
                            <div className="min-w-0">
                                <p className="font-semibold text-slate-800">{providerName(a.provider)}</p>
                                <p className="text-sm text-slate-500 break-all">{a.email || '(không rõ địa chỉ)'}</p>
                            </div>
                            <Button
                                variant="outline"
                                size="sm"
                                className="bg-white shrink-0"
                                disabled={Boolean(busy) || lastWayIn}
                                title={lastWayIn ? 'Đây là cách đăng nhập duy nhất: liên kết tài khoản khác trước' : undefined}
                                onClick={() => unlink(a)}
                            >
                                {busy === `unlink:${a.providerAccountId}`
                                    ? <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                                    : <Unlink className="w-4 h-4 mr-2" />}
                                Gỡ liên kết
                            </Button>
                        </div>
                    ))
                )}
            </div>

            <div className="flex flex-wrap gap-3">
                {providers.map((p) => {
                    const has = accounts.some((a) => a.provider === p);
                    return (
                        <Button key={p} onClick={() => link(p)} disabled={Boolean(busy)} variant="outline"
                            className="bg-white border-slate-300 hover:bg-slate-50 text-slate-700 shadow-sm">
                            {busy === `link:${p}`
                                ? <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                                : <LinkIcon className="w-4 h-4 mr-2" />}
                            {has ? `Liên kết tài khoản ${providerName(p)} khác` : `Liên kết ${providerName(p)}`}
                        </Button>
                    );
                })}
            </div>

            {lastWayIn && accounts.length === 1 && (
                <p className="text-xs text-slate-500">
                    Đây là cách đăng nhập duy nhất của bạn nên chưa gỡ được. Muốn đổi sang tài khoản khác, liên kết tài
                    khoản mới trước rồi gỡ tài khoản này.
                </p>
            )}
        </div>
    );
}
