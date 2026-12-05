'use client';

import { useState } from 'react';
import { usePathname } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { KeyRound, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { isLegacyUiPath } from '@/lib/uiScope';

const TEXT = {
    app: {
        title: 'Cần đổi mật khẩu',
        description: 'Để bảo vệ tài khoản, bạn cần đặt mật khẩu mới trước khi tiếp tục.',
        newPassword: 'Mật khẩu mới',
        confirmPassword: 'Nhập lại mật khẩu',
        mismatch: 'Hai mật khẩu chưa khớp.',
        tooShort: 'Mật khẩu cần ít nhất 8 ký tự.',
        failed: 'Không đổi được mật khẩu. Vui lòng thử lại.',
        unexpected: 'Đã có lỗi xảy ra. Vui lòng thử lại.',
        saving: 'Đang lưu…',
        submit: 'Đổi mật khẩu',
    },
    // The presenter screen and the live page keep their original English (see lib/uiScope.js).
    legacy: {
        title: 'Change Password Required',
        description: 'For your security, you must update your password before proceeding.',
        newPassword: 'New Password',
        confirmPassword: 'Confirm Password',
        mismatch: 'Passwords do not match',
        tooShort: 'Mật khẩu cần ít nhất 8 ký tự',
        failed: 'Failed to update password',
        unexpected: 'An unexpected error occurred',
        saving: 'Updating...',
        submit: 'Update Password',
    },
};

// /api/user/change-password now answers in Vietnamese; on the legacy pages its errors are shown
// as they read before, keyed by status. The length check above runs first, so a 400 here can only
// be the current-password one.
const LEGACY_SERVER_ERRORS = {
    400: 'Incorrect current password',
    401: 'Unauthorized',
    404: 'User not found',
    500: 'Server error',
};

export default function ForcePasswordChange() {
    const { data: session, update } = useSession();
    const legacy = isLegacyUiPath(usePathname());
    const [password, setPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);

    // If no session or password change not required, don't show
    if (!session?.user?.mustChangePassword) {
        return null;
    }

    const t = legacy ? TEXT.legacy : TEXT.app;

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError('');

        if (password !== confirmPassword) {
            setError(t.mismatch);
            return;
        }

        if (password.length < 8) {
            setError(t.tooShort);
            return;
        }

        setLoading(true);

        try {
            const res = await fetch('/api/user/change-password', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ currentPassword: '', newPassword: password, forceChange: true })
            });

            const data = await res.json();

            if (!res.ok) {
                setError((legacy ? LEGACY_SERVER_ERRORS[res.status] : data.error) || t.failed);
            } else {
                // Refresh session to clear mustChangePassword flag
                await update({ mustChangePassword: false });
                window.location.reload(); // Hard reload to ensure fresh state
            }
        } catch (err) {
            setError(t.unexpected);
        } finally {
            setLoading(false);
        }
    };

    return (
        <Dialog open={true}>
            {/* The dialog cannot be dismissed (Esc and outside clicks are blocked), so the app hides its
                close button; the legacy pages keep it as they had it. */}
            <DialogContent
                className={legacy ? 'sm:max-w-md' : 'sm:max-w-md [&>button]:hidden'}
                onPointerDownOutside={(e) => e.preventDefault()}
                onEscapeKeyDown={(e) => e.preventDefault()}
            >
                <DialogHeader>
                    {!legacy && (
                        <div className="mb-2 flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-blue-600 ring-1 ring-blue-100 max-sm:mx-auto">
                            <KeyRound className="h-5 w-5" />
                        </div>
                    )}
                    <DialogTitle className={legacy ? undefined : 'text-slate-900'}>{t.title}</DialogTitle>
                    <DialogDescription className={legacy ? undefined : 'text-slate-600'}>
                        {t.description}
                    </DialogDescription>
                </DialogHeader>
                <form onSubmit={handleSubmit} className="space-y-4">
                    <div className={legacy ? 'space-y-2' : 'space-y-1.5'}>
                        <Label htmlFor="new-password">{t.newPassword}</Label>
                        <Input
                            id="new-password"
                            type="password"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            required
                            placeholder={legacy ? undefined : 'Ít nhất 8 ký tự'}
                        />
                    </div>
                    <div className={legacy ? 'space-y-2' : 'space-y-1.5'}>
                        <Label htmlFor="confirm-password">{t.confirmPassword}</Label>
                        <Input
                            id="confirm-password"
                            type="password"
                            value={confirmPassword}
                            onChange={(e) => setConfirmPassword(e.target.value)}
                            required
                        />
                    </div>
                    {error && (legacy ? (
                        <p className="text-red-500 text-sm">{error}</p>
                    ) : (
                        <div role="alert" className="rounded-xl border border-red-200 bg-red-50/80 px-4 py-3 text-sm text-red-700">
                            {error}
                        </div>
                    ))}
                    <DialogFooter>
                        <Button type="submit" disabled={loading} className={legacy ? undefined : 'w-full sm:w-auto'}>
                            {loading
                                ? (legacy ? t.saving : <><Loader2 className="animate-spin" />{t.saving}</>)
                                : t.submit}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}
