// A link someone opens before signing in (a live session, a topic's Phòng trưng bày, any page)
// must open again once they have signed in. The page travels as ?callbackUrl=<path> through
// /login, /activate and /complete-profile, and through the sign-in callback's error stops.
// Used by the middleware too, so nothing here may need Node or the browser.

/** Steps of signing in: never a page to come back to. */
const SIGN_IN_STEPS = [
  '/login',
  '/register',
  '/activate',
  '/forgot-password',
  '/reset-password',
  '/verify-email',
  '/complete-profile',
  '/logout',
  '/error',
];

/**
 * The same-site path in `p`, or null. Parsed, not prefix-checked: "/\evil.com" or
 * "/<tab>/evil.com" start with "/" but browsers read them as another site. An absolute URL counts
 * only on `origin`: NextAuth hands the callbackUrl back that way after an error at Google.
 */
export function safePath(p, origin) {
  if (typeof p !== 'string' || !p) return null;
  try {
    if (p.startsWith('/')) {
      const u = new URL(p, 'http://site.invalid');
      return u.origin === 'http://site.invalid' ? u.pathname + u.search + u.hash : null;
    }
    if (!origin) return null;
    const u = new URL(p);
    // Checked again as a path: "https://this.site//evil.com" is on this site, its path is not.
    return u.origin === origin ? safePath(u.pathname + u.search + u.hash) : null;
  } catch {
    return null;
  }
}

/** Where to send someone once signed in, if anywhere: not the home page, not a sign-in step. */
export function returnTarget(p, origin) {
  const path = safePath(p, origin);
  if (!path || path === '/') return null;
  return SIGN_IN_STEPS.includes(path.split(/[?#]/)[0]) ? null : path;
}

/** `page` with ?callbackUrl=… added when `back` is a page to come back to. */
export function withReturn(page, back, origin) {
  const target = returnTarget(back, origin);
  if (!target) return page;
  return `${page}${page.includes('?') ? '&' : '?'}callbackUrl=${encodeURIComponent(target)}`;
}
