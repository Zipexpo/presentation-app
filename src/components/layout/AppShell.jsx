'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { LogOut, Menu, Presentation } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { Navbar } from '@/components/layout/Navbar';
import { RoleSwitch } from '@/components/layout/RoleSwitch';
import { NAV, OWN_AREA_PAGES, ROLE_TITLES, areaFor, isActive } from '@/components/layout/navigation';
import { dashboardPath } from '@/lib/roles';
import { withReturn } from '@/lib/returnTo';
import { isLegacyUiPath } from '@/lib/uiScope';
import { cn } from '@/lib/utils';

/**
 * Chrome around every page: a glass top bar, plus the role's sidebar on the admin, teacher and
 * student pages. The presenter screen and the student's live view keep the old navbar.
 */
export function AppShell({ children }) {
  const pathname = usePathname() || '/';
  const { data: session, status } = useSession();
  const [menuOpen, setMenuOpen] = useState(false);

  // Leaving through a link that does not close the sheet (the logo, or Back) left it marked open,
  // and it popped up by itself on the next page with a sidebar.
  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  if (isLegacyUiPath(pathname)) {
    return (
      <>
        <Navbar />
        {children}
      </>
    );
  }

  const area = areaFor(pathname, session?.user?.role);
  const items = area ? NAV[area] : null;
  // /profile and /paper belong to the user's role area, which is unknown until the session loads:
  // keep the sidebar layout from the first paint instead of jumping into it.
  const areaPending = !items && status === 'loading' && OWN_AREA_PAGES.includes(pathname);

  return (
    <div className="min-h-screen">
      <Topbar
        session={session}
        status={status}
        pathname={pathname}
        area={area}
        onMenu={items ? () => setMenuOpen(true) : null}
      />
      {items || areaPending ? (
        <div className="mx-auto flex w-full max-w-[1440px] gap-6 px-3 pt-6 sm:px-4 lg:px-6 lg:pt-8">
          {/* The sidebar starts where it sticks (top-24, under the page's top padding). Starting
              above that point it was pushed down 16px on long pages but not on short ones, so it
              jumped between pages. */}
          <aside className="sticky top-24 hidden h-[calc(100vh-7rem)] w-60 shrink-0 self-start lg:block">
            {items ? (
              <SideNav items={items} pathname={pathname} area={area} />
            ) : (
              <div className="ui-panel h-full" aria-hidden="true" />
            )}
          </aside>
          <main className="min-w-0 flex-1 pb-12">{children}</main>
          {items && (
            <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
              <SheetContent side="left" className="w-72 border-white/60 bg-white/85 p-4 backdrop-blur-xl">
                <SheetTitle className="sr-only">Điều hướng</SheetTitle>
                <div className="mb-4 pr-8">
                  <Brand />
                </div>
                <SideNav items={items} pathname={pathname} area={area} onNavigate={() => setMenuOpen(false)} />
              </SheetContent>
            </Sheet>
          )}
        </div>
      ) : (
        <main>{children}</main>
      )}
    </div>
  );
}

/** `compact` leaves only the logo on phones, for a top bar that also holds the role switch. */
function Brand({ compact = false, className }) {
  return (
    <Link href="/" className={cn('flex shrink-0 items-center gap-2.5', className)} aria-label="PresentX, trang chủ">
      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 to-cyan-500 text-white shadow-md shadow-blue-500/25">
        <Presentation className="h-5 w-5" />
      </span>
      <span className={cn('text-lg font-bold tracking-tight text-slate-900', compact && 'max-sm:hidden')}>
        Present<span className="text-blue-600">X</span>
      </span>
    </Link>
  );
}

function Topbar({ session, status, pathname, area, onMenu }) {
  const user = session?.user;
  const initial = (user?.name || user?.email || '?').trim().charAt(0).toUpperCase();
  // An admin who also teaches has the role switch up here too. On narrow screens it needs the room
  // of the app's name and of the role pill, which only repeats what the switch shows. Under 360px
  // the logo goes as well: the menu has it.
  const hasSwitch = (user?.roles?.length || 0) > 1;

  return (
    <header className="sticky top-0 z-40 border-b border-white/60 bg-white/60 backdrop-blur-xl">
      <div
        className={cn(
          'mx-auto flex h-16 w-full max-w-[1440px] items-center gap-3 px-3 sm:px-4 lg:px-6',
          hasSwitch && 'max-sm:gap-2'
        )}
      >
        {onMenu && (
          <button
            type="button"
            onClick={onMenu}
            aria-label="Mở menu"
            className="-ml-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-600 hover:bg-white/70 lg:hidden"
          >
            <Menu className="h-5 w-5" />
          </button>
        )}
        <Brand compact={hasSwitch} className={hasSwitch && onMenu ? 'max-[359px]:hidden' : undefined} />
        {area && (
          <span
            className={cn(
              'hidden rounded-full border border-white/70 bg-white/60 px-2.5 py-0.5 text-xs font-semibold text-slate-600',
              hasSwitch ? 'lg:inline' : 'sm:inline'
            )}
          >
            {ROLE_TITLES[area]}
          </span>
        )}

        {/* When room is short, the user's name is what gets cut. */}
        <div className="ml-auto flex min-w-0 items-center gap-1.5 sm:gap-2">
          {status === 'authenticated' && user ? (
            <>
              <RoleSwitch glass labels={ROLE_TITLES} />
              {!area && (
                <Button asChild size="sm" variant="outline" className="hidden sm:inline-flex">
                  <Link href={dashboardPath(user.role)}>Trang của tôi</Link>
                </Button>
              )}
              <Link
                href="/profile"
                title="Hồ sơ"
                className="flex min-w-0 items-center gap-2 rounded-full p-1 pr-1 transition-colors hover:bg-white/70 md:pr-3"
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-blue-500 to-indigo-500 text-sm font-semibold text-white">
                  {initial}
                </span>
                <span className="hidden max-w-[12rem] truncate text-sm font-medium text-slate-700 md:inline">
                  {user.name || user.email}
                </span>
              </Link>
              <Button asChild size="sm" variant="ghost" className="text-slate-600">
                <Link href="/logout" aria-label="Đăng xuất">
                  <LogOut />
                  <span className="hidden sm:inline">Đăng xuất</span>
                </Link>
              </Button>
            </>
          ) : status === 'unauthenticated' && pathname !== '/login' ? (
            <Button asChild size="sm">
              {/* Back to this page once signed in (a topic's Phòng trưng bày opened from its link). */}
              <Link href={withReturn('/login', pathname)}>Đăng nhập</Link>
            </Button>
          ) : null}
        </div>
      </div>
    </header>
  );
}

function SideNav({ items, pathname, area, onNavigate }) {
  return (
    <nav className="ui-panel flex h-full flex-col gap-1 p-3" aria-label="Điều hướng">
      <p className="px-3 pb-2 pt-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
        {ROLE_TITLES[area]}
      </p>
      {items.map((item) => {
        const Icon = item.icon;
        const active = isActive(item, pathname);
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            aria-current={active ? 'page' : undefined}
            className={cn(
              'group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors',
              active
                ? 'bg-white/85 text-blue-700 shadow-sm ring-1 ring-white'
                : 'text-slate-600 hover:bg-white/55 hover:text-slate-900'
            )}
          >
            <Icon className={cn('h-[18px] w-[18px]', active ? 'text-blue-600' : 'text-slate-400 group-hover:text-blue-500')} />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
