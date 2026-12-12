import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ToastProvider } from '../design';
import { ApiError, request } from '../lib/apiClient';
import { AuthProvider, useAuth } from './AuthContext';
import {
  registerThemePersistListener,
  ThemeProvider,
  useTheme,
  type ThemePreference,
} from './ThemeProvider';

/**
 * Hydrates the user's saved theme preference once authenticated and persists
 * subsequent toggles to `/users/me/settings` (silently failing when offline).
 */
function ThemeSettingsSync() {
  const { status, user } = useAuth();
  const { setPreference } = useTheme();
  const hydratedForRef = useRef<string | null>(null);

  useEffect(() => {
    if (status !== 'authenticated' || !user?.id) {
      hydratedForRef.current = null;
      registerThemePersistListener(null);
      return;
    }

    registerThemePersistListener((next: ThemePreference) => {
      void request('/users/me/settings', {
        method: 'PATCH',
        body: { theme: next },
      }).catch(() => undefined);
    });

    if (hydratedForRef.current === user.id) return;
    hydratedForRef.current = user.id;

    void request<{ theme?: ThemePreference }>('/users/me/settings')
      .then((settings) => {
        const t = settings?.theme;
        if (t === 'light' || t === 'dark' || t === 'system') {
          setPreference(t, { skipRemote: true });
        }
      })
      .catch(() => undefined);

    return () => {
      registerThemePersistListener(null);
    };
  }, [status, user?.id, setPreference]);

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
  );
}
