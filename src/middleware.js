import { getToken } from 'next-auth/jwt';
import { NextResponse } from 'next/server';
import { returnTarget, withReturn } from '@/lib/returnTo';

export async function middleware(req) {
  const path = req.nextUrl.pathname;
  // This page with its query, to come back to once the person has signed in.
  const here = path + req.nextUrl.search;
  const token = await getToken({ req });

  // Skip middleware for all API routes so they can handle their own auth
  if (path.startsWith('/api/')) {
    return NextResponse.next();
  }

  // Public files (icons under /logo icon/, images…) must load for signed-out visitors too, e.g.
  // guests on /student/live/*.
  if (/\.[a-z0-9]+$/i.test(path)) {
    return NextResponse.next();
  }

  // Define public/auth routes (without /auth prefix)
  // /privacy is the privacy policy linked from the Google OAuth consent screen: anyone must reach it.
  const publicRoutes = ['/', '/login', '/register', '/activate', '/privacy', '/verify-email', '/forgot-password', '/reset-password', '/error', '/complete-profile', '/logout'];
  // Signed-in users are sent home from these. /verify-email and /reset-password are not here: a
  // signed-in person must still be able to open the link from their email.
  const authRoutes = ['/login', '/register', '/activate', '/forgot-password', '/error'];

  // If accessing auth route while authenticated: on to the page the sign-in was for, if any
  // (signed in meanwhile in another tab, say).
  if (authRoutes.includes(path) && token) {
    const back = returnTarget(req.nextUrl.searchParams.get('callbackUrl'), req.nextUrl.origin);
    return NextResponse.redirect(new URL(back || '/', req.url));
  }

  // Force users with incomplete profiles to complete them, then come back here
  if (
    token &&
    token.profileCompleted === false &&
    path !== '/complete-profile' &&
    path !== '/logout'
  ) {
    return NextResponse.redirect(new URL(withReturn('/complete-profile', here), req.url));
  }

  // If accessing protected route without auth
  if (!publicRoutes.includes(path) && !token) {
    // Allow guest access to live student page (auth check happens in page/api)
    if (path.startsWith('/student/live/')) {
      return NextResponse.next();
    }

    // A topic's Phòng trưng bày is for anyone with its link; /api/gallery/<token> decides.
    if (path.startsWith('/gallery/')) {
      return NextResponse.next();
    }

    return NextResponse.redirect(new URL(withReturn('/login', here), req.url));
  }

  // Role-based redirects
  if (path.startsWith('/admin') && token?.role !== 'admin') {
    return NextResponse.redirect(new URL('/403', req.url));
  }

  if (path.startsWith('/teacher') && token?.role !== 'teacher') {
    return NextResponse.redirect(new URL('/403', req.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    '/admin/:path*',
    '/teacher/:path*',
    '/student/:path*',
    '/((?!_next/static|_next/image|favicon.ico|images).*)',
  ],
};