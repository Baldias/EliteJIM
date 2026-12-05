import { useEffect, useState } from 'react';

const OVERRIDE_KEY = 'elitejim-view-override';
const DESKTOP_QUERY = '(min-width: 1024px) and (pointer: fine)';
const FALLBACK_QUERY = '(min-width: 1024px)';

function getQueryOverride() {
  if (typeof window === 'undefined') return null;
  try {
    const param = new URLSearchParams(window.location.search).get('view');
    if (param === 'desktop' || param === 'mobile') {
      sessionStorage.setItem(OVERRIDE_KEY, param);
      return param;
    }
    if (param === 'auto') {
      sessionStorage.removeItem(OVERRIDE_KEY);
      return null;
    }
    const stored = sessionStorage.getItem(OVERRIDE_KEY);
    return stored === 'desktop' || stored === 'mobile' ? stored : null;
  } catch {
    return null;
  }
}

export function setViewOverride(mode) {
  if (typeof window === 'undefined') return;
  try {
    if (mode === 'desktop' || mode === 'mobile') {
      sessionStorage.setItem(OVERRIDE_KEY, mode);
    } else {
      sessionStorage.removeItem(OVERRIDE_KEY);
    }
    const url = new URL(window.location.href);
    url.searchParams.delete('view');
    window.history.replaceState({}, '', url.toString());
    window.dispatchEvent(new Event('elitejim-view-change'));
  } catch {
    // ignore storage errors
  }
}

function getMatcher() {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return null;
  const fine = window.matchMedia(DESKTOP_QUERY);
  if (fine.media !== 'not all') return fine;
  return window.matchMedia(FALLBACK_QUERY);
}

export function detectDesktopMode() {
  if (typeof window === 'undefined') return false;
  const override = getQueryOverride();
  if (override === 'desktop') return true;
  if (override === 'mobile') return false;
  const matcher = getMatcher();
  if (matcher) return matcher.matches;
  return window.innerWidth >= 1024;
}

export function useDesktopMode() {
  const [isDesktop, setIsDesktop] = useState(() => detectDesktopMode());

  useEffect(() => {
    const sync = () => setIsDesktop(detectDesktopMode());
    const matcher = getMatcher();
    if (matcher?.addEventListener) matcher.addEventListener('change', sync);
    else if (matcher?.addListener) matcher.addListener(sync);
    window.addEventListener('elitejim-view-change', sync);
    window.addEventListener('resize', sync);
    return () => {
      if (matcher?.removeEventListener) matcher.removeEventListener('change', sync);
      else if (matcher?.removeListener) matcher.removeListener(sync);
      window.removeEventListener('elitejim-view-change', sync);
      window.removeEventListener('resize', sync);
    };
  }, []);

  return isDesktop;
}
