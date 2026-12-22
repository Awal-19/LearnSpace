import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { request } from '../../lib/apiClient';

export interface AuthProvidersInfo {
  google: boolean;
  apple?: boolean;
  captcha?: {
    provider: 'turnstile' | 'hcaptcha' | null;
    siteKey: string | null;
  };
}

export function useAuthProviders() {
  return useQuery({
    queryKey: ['auth-providers'],
    queryFn: () => request<AuthProvidersInfo>('/auth/providers', { auth: false }),
    staleTime: 5 * 60_000,
    retry: false,
  });
}

declare global {
  interface Window {
    turnstile?: {
      render: (
        el: HTMLElement,
        opts: {
          sitekey: string;
          callback: (token: string) => void;
          'expired-callback'?: () => void;
          'error-callback'?: () => void;
          theme?: 'auto' | 'light' | 'dark';
        },
      ) => string;
      remove?: (widgetId: string) => void;
    };
  }
}

/**
 * Loads and renders Cloudflare Turnstile when configured on the server via /auth/providers.
 * Renders nothing when bot protection is disabled (e.g. local dev / automated unit tests).
 */
export function BotProtectionWidget({ onToken }: { onToken: (token: string | null) => void }) {
  const { data } = useAuthProviders();
  const containerRef = useRef<HTMLDivElement>(null);
  const onTokenRef = useRef(onToken);
  onTokenRef.current = onToken;

  const provider = data?.captcha?.provider ?? null;
  const siteKey = data?.captcha?.siteKey ?? null;

  useEffect(() => {
    if (provider !== 'turnstile' || !siteKey || !containerRef.current) return;

    let widgetId: string | null = null;
    let cancelled = false;

    const mountWidget = () => {
      if (cancelled || !containerRef.current || !window.turnstile) return;
      containerRef.current.innerHTML = '';
      widgetId = window.turnstile.render(containerRef.current, {
        sitekey: siteKey,
        theme: 'auto',
        callback: (token) => onTokenRef.current(token),
        'expired-callback': () => onTokenRef.current(null),
        'error-callback': () => onTokenRef.current(null),
      });
    };

    if (window.turnstile) {
      mountWidget();
    } else {
      const existing = document.querySelector<HTMLScriptElement>(
        'script[src*="challenges.cloudflare.com/turnstile"]',
      );
      if (existing) {
        existing.addEventListener('load', mountWidget, { once: true });
      } else {
        const script = document.createElement('script');
        script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
        script.async = true;
        script.defer = true;
        script.addEventListener('load', mountWidget, { once: true });
        document.head.appendChild(script);
      }
    }

    return () => {
      cancelled = true;
      if (widgetId && window.turnstile?.remove) {
        try {
          window.turnstile.remove(widgetId);
        } catch {
          /* ignore cleanup error */
        }
      }
    };
  }, [provider, siteKey]);

  if (provider !== 'turnstile' || !siteKey) return null;

  return (
    <div className="space-y-1">
      <div ref={containerRef} className="min-h-[65px]" aria-label="Bot verification check" />
    </div>
  );
}
