import Link from 'next/link';
import { ShieldAlert, ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { AuthCard } from '@/components/app/AuthCard';

export default function ForbiddenPage() {
    return (
        <AuthCard
            icon={ShieldAlert}
            title="Không có quyền truy cập"
            description="Lỗi 403: bạn không có quyền vào trang này. Khu vực này dành cho giảng viên hoặc quản trị viên."
        >
            <Button asChild className="w-full">
                <Link href="/">
                    <ArrowLeft />
                    Về trang chủ
                </Link>
            </Button>
        </AuthCard>
    );
}
