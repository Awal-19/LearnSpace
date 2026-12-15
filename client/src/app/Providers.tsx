import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AppMotionProvider, ToastProvider } from '../design';
import { ApiError, request } from '../lib/apiClient';
import { AuthProvider, useAuth } from './AuthContext';
import {
  registerThemePersistListener,
  setThemePreference,
  ThemeProvider,
  type ThemePreference,
} from './ThemeProvider';

/**
 * Hydrates the user's saved theme preference once authenticated and persists
 * subsequent toggles to `/users/me/settings` in the background (debounced +
 * fire-and-forget with quiet retry). Does NOT subscribe to theme state so it
 * never re-renders on toggle.
 */
function ThemeSettingsSync() {
  const { status, user } = useAuth();
  const hydratedForRef = useRef<string | null>(null);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingThemeRef = useRef<ThemePreference | null>(null);

  useEffect(() => {
    if (status !== 'authenticated' || !user?.id) {
      hydratedForRef.current = null;
      registerThemePersistListener(null);
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      return;
    }

    const persistWithRetry = (theme: ThemePreference, attempt = 0) => {
      void request('/users/me/settings', {
        method: 'PATCH',
        body: { theme },
      }).catch(() => {
        if (attempt >= 2) return;
        const delayMs = attempt === 0 ? 1500 : 4500;
        setTimeout(() => {
          if (pendingThemeRef.current === theme) {
            persistWithRetry(theme, attempt + 1);
          }
        }, delayMs);
      });
    };

    registerThemePersistListener((next: ThemePreference) => {
      pendingThemeRef.current = next;
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      saveTimerRef.current = setTimeout(() => {
        if (pendingThemeRef.current === next) {
          persistWithRetry(next, 0);
        }
      }, 250);
    });

    if (hydratedForRef.current === user.id) return;
    hydratedForRef.current = user.id;

    void request<{ theme?: ThemePreference }>('/users/me/settings')
      .then((settings) => {
        const t = settings?.theme;
        if (t === 'light' || t === 'dark' || t === 'system') {
          setThemePreference(t, { skipRemote: true, disableTransitions: true });
        }
      })
      .catch(() => undefined);

    return () => {
      registerThemePersistListener(null);
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, [status, user?.id]);

  return null;
}

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        refetchOnWindowFocus: false,
        // Never retry client errors (4xx); retry transient failures twice.
        retry: (failureCount, error) =>
          !(error instanceof ApiError && error.status >= 400 && error.status < 500) &&
          failureCount < 2,
      },
    },
  });
}

export function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(createQueryClient);
  return (
    <AppMotionProvider>
      <ThemeProvider>
        <QueryClientProvider client={queryClient}>
          <ToastProvider>
            <AuthProvider>
              <ThemeSettingsSync />
              {children}
            </AuthProvider>
          </ToastProvider>
        </QueryClientProvider>
      </ThemeProvider>
    </AppMotionProvider>
  );
}
