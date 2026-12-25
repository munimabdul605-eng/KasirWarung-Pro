import { Capacitor, SystemBars, SystemBarsStyle } from '@capacitor/core';

const STORAGE_KEY = 'kw-color-scheme';

export type ResolvedTheme = 'light' | 'dark';

function getSystemTheme(): ResolvedTheme {
  if (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches
  ) {
    return 'dark';
  }
  return 'light';
}

export function getStoredScheme(): 'light' | 'dark' | null {
  try {
    const val = localStorage.getItem(STORAGE_KEY);
    return val === 'light' || val === 'dark' ? val : null;
  } catch {
    return null;
  }
}

export function getResolvedTheme(): ResolvedTheme {
  return getStoredScheme() ?? getSystemTheme();
}

export function applyThemeToDocument(override: 'light' | 'dark' | null): ResolvedTheme {
  const resolved = override ?? getSystemTheme();
  const meta = document.querySelector('meta[name="color-scheme"]');
  if (meta) {
    meta.setAttribute('content', override ?? 'light dark');
  }
  const themeColorMeta = document.querySelector('meta[name="theme-color"]');
  if (themeColorMeta) {
    themeColorMeta.setAttribute(
      'content',
      resolved === 'dark' ? '#0A0A0A' : '#F7F7F1'
    );
  }
  document.documentElement.classList.toggle('dark', resolved === 'dark');
  if (Capacitor.isNativePlatform()) {
    void SystemBars.setStyle({
      style: resolved === 'dark' ? SystemBarsStyle.Dark : SystemBarsStyle.Light,
    }).catch(() => {});
  }
  return resolved;
}

// Two-state toggle per Modern Web Guidance: removes override when returning to OS preference
export function toggleTheme(): ResolvedTheme {
  const currentRendered = getResolvedTheme();
  const target: ResolvedTheme = currentRendered === 'dark' ? 'light' : 'dark';
  const system = getSystemTheme();

  try {
    if (target === system) {
      localStorage.removeItem(STORAGE_KEY);
      return applyThemeToDocument(null);
    }
    localStorage.setItem(STORAGE_KEY, target);
    return applyThemeToDocument(target);
  } catch {
    return applyThemeToDocument(target);
  }
}

export function initThemeSync(onThemeChange: (theme: ResolvedTheme) => void): () => void {
  const sync = () => {
    onThemeChange(applyThemeToDocument(getStoredScheme()));
  };
  sync();

  const mql =
    typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-color-scheme: dark)')
      : null;

  const onStorage = (e: StorageEvent) => {
    if (e.key === STORAGE_KEY) sync();
  };

  window.addEventListener('storage', onStorage);
  mql?.addEventListener('change', sync);
  return () => {
    window.removeEventListener('storage', onStorage);
    mql?.removeEventListener('change', sync);
  };
}
