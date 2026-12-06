'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';

/** Just activated on the way to a page (a live session, say): back there after a moment. */
export default function ContinueTo({ href }) {
    const router = useRouter();

    useEffect(() => {
        const timer = setTimeout(() => router.replace(href), 3000);
        return () => clearTimeout(timer);
    }, [href, router]);

    return (
        <div className="mt-3 flex flex-wrap items-center gap-3">
            <Button asChild size="sm">
                <Link href={href} replace>Quay lại trang đang mở</Link>
            </Button>
            <span className="text-xs text-emerald-700">Tự chuyển sau vài giây…</span>
        </div>
    );
}
