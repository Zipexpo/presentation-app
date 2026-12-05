import Link from 'next/link';
import { SearchX } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { AuthCard } from '@/components/app/AuthCard';

/** Any URL that matches no page, and every notFound() call that has no closer not-found file. */
export default function NotFound() {
  return (
    <AuthCard
      icon={SearchX}
      title="Không tìm thấy trang"
      description="Trang bạn tìm không tồn tại hoặc đã được chuyển đi. Hãy kiểm tra lại đường dẫn."
    >
      <Button asChild className="w-full">
        <Link href="/">Về trang chủ</Link>
      </Button>
    </AuthCard>
  );
}
