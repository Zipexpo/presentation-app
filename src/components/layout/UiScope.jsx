'use client';

import { useEffect, useLayoutEffect } from 'react';
import { usePathname } from 'next/navigation';
import { isLegacyUiPath } from '@/lib/uiScope';

// A layout effect switches the theme before the browser paints the page just navigated to.
const useBeforePaint = typeof window === 'undefined' ? useEffect : useLayoutEffect;

/** Keeps <html data-ui> right when client-side navigation crosses into or out of a legacy page. */
export function UiScope() {
  const pathname = usePathname();

  useBeforePaint(() => {
    const root = document.documentElement;
    if (isLegacyUiPath(pathname)) {
      root.removeAttribute('data-ui');
      root.lang = 'en';
    } else {
      root.setAttribute('data-ui', 'app');
      root.lang = 'vi';
    }
  }, [pathname]);

  return null;
}
