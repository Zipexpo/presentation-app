'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { signIn } from 'next-auth/react';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/app/EmptyState';
import { Link as LinkIcon, Link2, Loader2, Unlink } from 'lucide-react';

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
        <div className="space-y-5">
            {error && (
                <div role="alert" className="rounded-xl border border-red-200 bg-red-50/80 px-4 py-3 text-sm text-red-700">
                    {error}
                </div>
            )}

            <div className="space-y-3">
                {accounts.length === 0 ? (
                    <EmptyState
                        icon={Link2}
                        title="Chưa liên kết tài khoản nào"
                        description={providers.length > 0 ? 'Liên kết một tài khoản bên dưới để đăng nhập không cần mật khẩu.' : undefined}
                        className="py-8"
                    />
                ) : (
                    accounts.map((a) => (
                        <div
                            key={`${a.provider}:${a.providerAccountId}`}
                            className="ui-subtle flex flex-wrap items-center justify-between gap-3 p-4"
                        >
                            <div className="min-w-0">
                                <p className="font-semibold text-slate-900">{providerName(a.provider)}</p>
                                <p className="break-all text-sm text-slate-500">{a.email || '(không rõ địa chỉ)'}</p>
                            </div>
                            <Button
                                variant="outline"
                                size="sm"
                                className="shrink-0"
                                disabled={Boolean(busy) || lastWayIn}
                                title={lastWayIn ? 'Đây là cách đăng nhập duy nhất: liên kết tài khoản khác trước' : undefined}
                                onClick={() => unlink(a)}
                            >
                                {busy === `unlink:${a.providerAccountId}`
                                    ? <Loader2 className="animate-spin" />
                                    : <Unlink />}
                                Gỡ liên kết
                            </Button>
                        </div>
                    ))
                )}
            </div>

            {providers.length > 0 && (
                <div className="flex flex-wrap gap-3">
                    {providers.map((p) => {
                        const has = accounts.some((a) => a.provider === p);
                        return (
                            <Button key={p} onClick={() => link(p)} disabled={Boolean(busy)} variant="outline">
                                {busy === `link:${p}`
                                    ? <Loader2 className="animate-spin" />
                                    : <LinkIcon />}
                                {has ? `Liên kết tài khoản ${providerName(p)} khác` : `Liên kết ${providerName(p)}`}
                            </Button>
                        );
                    })}
                </div>
            )}

            {lastWayIn && accounts.length === 1 && (
                <p className="text-xs text-slate-500">
                    Đây là cách đăng nhập duy nhất của bạn nên chưa gỡ được. Muốn đổi sang tài khoản khác, liên kết tài
                    khoản mới trước rồi gỡ tài khoản này.
                </p>
            )}
        </div>
    );
}
