import { lazy, type ComponentType } from 'react';

const RELOAD_KEY = 'ls-chunk-reload-at';
const RELOAD_COOLDOWN_MS = 15_000;

function isChunkLoadError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  const msg = err.message || '';
  return (
    err.name === 'ChunkLoadError' ||
    /Failed to fetch dynamically imported module/i.test(msg) ||
    /Importing a module script failed/i.test(msg) ||
    /Loading chunk [\w-]+ failed/i.test(msg)
  );
}

/**
 * Triggers a single safe page reload when a stale open tab requests a hashed JS chunk
 * that was replaced by a newer deployment. Guarded by sessionStorage to prevent loops.
 */
export function reloadOnceForStaleChunk(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const last = Number(window.sessionStorage.getItem(RELOAD_KEY) ?? '0');
    if (Date.now() - last < RELOAD_COOLDOWN_MS) {
      return false;
    }
    window.sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
  } catch {
    /* sessionStorage blocked — still attempt reload */
  }
  window.location.reload();
  return true;
}

/**
 * Wraps `React.lazy` so stale-deployment chunk 404s automatically reload once
 * instead of showing "Unexpected Application Error! Failed to fetch dynamically imported module".
 */
export function lazyWithRetry<T extends ComponentType<unknown>>(
  importer: () => Promise<{ default: T }>,
) {
  return lazy(async () => {
    try {
      const mod = await importer();
      return mod;
    } catch (err) {
      if (isChunkLoadError(err) && reloadOnceForStaleChunk()) {
        // Keep Suspense mounted while the browser navigates to the fresh build.
        return new Promise<{ default: T }>(() => undefined);
      }
      throw err;
    }
  });
}
