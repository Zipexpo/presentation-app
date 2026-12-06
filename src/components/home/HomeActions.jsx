'use client';

import Link from 'next/link';
import { useSession } from 'next-auth/react';
import { ArrowRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useRoleSwitch } from '@/components/layout/RoleSwitch';
import { dashboardPath } from '@/lib/roles';
import { cn } from '@/lib/utils';

/** Labels of the role buttons a person with several roles picks from. */
const DASHBOARD_LABELS = { admin: 'Trang quản trị', teacher: 'Trang giảng viên', student: 'Trang sinh viên' };

const big =
  'h-11 rounded-full px-6 text-[15px] font-semibold transition-[transform,box-shadow,background-color] hover:-translate-y-0.5 2xl:h-12 2xl:px-7 2xl:text-base';
const primary = cn(big, 'home-shine shadow-lg shadow-blue-600/25 hover:shadow-xl hover:shadow-blue-600/30');
const secondary = cn(big, 'border-white bg-white/85 text-slate-700 shadow-md shadow-slate-900/5 backdrop-blur hover:bg-white');

/**
 * The hero's buttons, which depend on who is signed in. While the session loads they keep their
 * place, so the page does not jump.
 */
export function HomeActions({ className, style }) {
  const { data: session, status } = useSession();
  // An admin who also teaches picks a dashboard instead of always landing on the admin one.
  const { roles, current, busy, choose } = useRoleSwitch();

  return (
    <div className={cn('flex flex-wrap justify-center gap-3', className)} style={style}>
      {status === 'loading' ? (
        <>
          <span className="home-ghost h-11 w-44 rounded-full" aria-hidden="true" />
          <span className="home-ghost h-11 w-32 rounded-full" aria-hidden="true" />
        </>
      ) : session && roles.length > 1 ? (
        roles.map((r) => (
          <Button
            key={r}
            size="lg"
            variant={r === current ? 'default' : 'outline'}
            disabled={busy}
            onClick={() => choose(r)}
            className={r === current ? primary : secondary}
          >
            {DASHBOARD_LABELS[r] || r}
          </Button>
        ))
      ) : session ? (
        <Button asChild size="lg" className={primary}>
          <Link href={dashboardPath(session.user.role)}>
            Vào trang của tôi
            <ArrowRight />
          </Link>
        </Button>
      ) : (
        <>
          <Button asChild size="lg" className={primary}>
            <Link href="/register">
              Tạo tài khoản
              <ArrowRight />
            </Link>
          </Button>
          <Button asChild size="lg" variant="outline" className={secondary}>
            <Link href="/login">Đăng nhập</Link>
          </Button>
        </>
      )}
    </div>
  );
}
