import { useSyncExternalStore, type ReactNode } from 'react';
import { META_THEME_COLORS } from '../design/palette';

export type ThemePreference = 'system' | 'light' | 'dark';
export type ResolvedTheme = 'light' | 'dark';
export type BackdropStrength = 'low' | 'medium' | 'high';

export const THEME_STORAGE_KEY = 'ls-theme';
export const BACKDROP_STRENGTH_STORAGE_KEY = 'ls-backdrop-strength';
export const THEME_SWITCHING_CLASS = 'theme-switching';

interface ThemeSnapshot {
  preference: ThemePreference;
  resolved: ResolvedTheme;
}

type ThemePersistListener = (next: ThemePreference) => void;
type StoreListener = () => void;

const storeListeners = new Set<StoreListener>();
let persistListener: ThemePersistListener | null = null;
let systemListenerBound = false;
let switchRafA = 0;
let switchRafB = 0;

function getSystemMatchesDark(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

export function readBackdropStrength(): BackdropStrength {
  if (typeof localStorage === 'undefined') return 'medium';
  try {
    const value = localStorage.getItem(BACKDROP_STRENGTH_STORAGE_KEY);
    return value === 'low' || value === 'medium' || value === 'high' ? value : 'medium';
  } catch {
    return 'medium';
  }
}

export function setBackdropStrength(strength: BackdropStrength): void {
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('data-backdrop-strength', strength);
  }
  try {
    localStorage.setItem(BACKDROP_STRENGTH_STORAGE_KEY, strength);
  } catch {
    /* ignore */
  }
}

function readStored(): ThemePreference {
  if (typeof localStorage === 'undefined') return 'system';
  try {
    const value = localStorage.getItem(THEME_STORAGE_KEY);
    return value === 'light' || value === 'dark' || value === 'system' ? value : 'system';
  } catch {
    return 'system';
  }
}

function resolve(preference: ThemePreference): ResolvedTheme {
  if (preference === 'system') return getSystemMatchesDark() ? 'dark' : 'light';
  return preference;
}

function applyToDocument(theme: ResolvedTheme, disableTransitions = false): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;

  if (disableTransitions) {
    root.classList.add(THEME_SWITCHING_CLASS);
    if (switchRafA) cancelAnimationFrame(switchRafA);
    if (switchRafB) cancelAnimationFrame(switchRafB);
  }

  root.classList.toggle('dark', theme === 'dark');
  root.setAttribute('data-theme', theme);
  root.setAttribute('data-backdrop-strength', readBackdropStrength());
  root.style.colorScheme = theme;

  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute(
      'content',
      theme === 'dark' ? META_THEME_COLORS.dark : META_THEME_COLORS.light,
    );
  }

  if (disableTransitions && typeof requestAnimationFrame === 'function') {
    switchRafA = requestAnimationFrame(() => {
      switchRafB = requestAnimationFrame(() => {
        root.classList.remove(THEME_SWITCHING_CLASS);
        switchRafA = 0;
        switchRafB = 0;
        if (import.meta.env.DEV && typeof performance !== 'undefined') {
          try {
            performance.mark('theme-toggle-end');
            performance.measure('theme-toggle', 'theme-toggle-start', 'theme-toggle-end');
          } catch {
            /* ignore missing mark */
          }
        }
      });
    });
  }
}

let currentSnapshot: ThemeSnapshot = {
  preference: readStored(),
  resolved: resolve(readStored()),
};

function emitChange(): void {
  for (const listener of storeListeners) listener();
}

function bindSystemListener(): void {
  if (systemListenerBound || typeof window === 'undefined' || !window.matchMedia) return;
  systemListenerBound = true;
  const query = window.matchMedia('(prefers-color-scheme: dark)');
  const onChange = () => {
    if (currentSnapshot.preference !== 'system') return;
    const nextResolved = query.matches ? 'dark' : 'light';
    if (nextResolved === currentSnapshot.resolved) return;
    currentSnapshot = { preference: 'system', resolved: nextResolved };
    applyToDocument(nextResolved, true);
    emitChange();
  };
  query.addEventListener('change', onChange);
}

function subscribe(listener: StoreListener): () => void {
  bindSystemListener();
  storeListeners.add(listener);
  return () => {
    storeListeners.delete(listener);
  };
}

function getSnapshot(): ThemeSnapshot {
  return currentSnapshot;
}

/**
 * Allows the authenticated settings sync layer to persist theme toggles to the
 * user's account in the background without coupling the theme store to AuthContext.
 */
export function registerThemePersistListener(fn: ThemePersistListener | null): void {
  persistListener = fn;
}

/**
 * Synchronously updates `data-theme`, `.dark`, `colorScheme`, `<meta name="theme-color">`,
 * and `localStorage`, then notifies only subscribed consumers (no root React re-render).
 */
export function setThemePreference(
  next: ThemePreference,
  options?: { skipRemote?: boolean; disableTransitions?: boolean },
): void {
  if (import.meta.env.DEV && typeof performance !== 'undefined') {
    try {
      performance.clearMarks('theme-toggle-start');
      performance.clearMarks('theme-toggle-end');
      performance.clearMeasures('theme-toggle');
      performance.mark('theme-toggle-start');
    } catch {
      /* ignore */
    }
  }

  const nextResolved = resolve(next);
  currentSnapshot = { preference: next, resolved: nextResolved };
  applyToDocument(nextResolved, options?.disableTransitions ?? true);

  try {
    localStorage.setItem(THEME_STORAGE_KEY, next);
  } catch {
    /* storage unavailable: preference lasts for this session only */
  }

  emitChange();

  if (!options?.skipRemote && persistListener) {
    persistListener(next);
  }
}

export function toggleTheme(): void {
  const next: ThemePreference = currentSnapshot.resolved === 'dark' ? 'light' : 'dark';
  setThemePreference(next);
}

/**
 * Re-syncs the external store from `localStorage` (used on mount and in tests).
 */
export function syncThemeFromStorage(): void {
  const pref = readStored();
  const nextResolved = resolve(pref);
  currentSnapshot = { preference: pref, resolved: nextResolved };
  applyToDocument(nextResolved, false);
  emitChange();
}

/**
 * Pure pass-through provider (holds NO React state at the root).
 * Re-syncs the DOM attribute on mount if `localStorage` changed before hydration.
 */
export function ThemeProvider({ children }: { children: ReactNode }) {
  bindSystemListener();
  const pref = readStored();
  const nextResolved = resolve(pref);
  if (pref !== currentSnapshot.preference || nextResolved !== currentSnapshot.resolved) {
    currentSnapshot = { preference: pref, resolved: nextResolved };
  }
  applyToDocument(nextResolved, false);
  return <>{children}</>;
}

export interface ThemeContextValue {
  preference: ThemePreference;
  resolved: ResolvedTheme;
  setPreference: (preference: ThemePreference, options?: { skipRemote?: boolean }) => void;
  /** Flip between light and dark based on what is currently shown. */
  toggle: () => void;
}

export function useTheme(): ThemeContextValue {
  const snap = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  return {
    preference: snap.preference,
    resolved: snap.resolved,
    setPreference: setThemePreference,
    toggle: toggleTheme,
  };
}
