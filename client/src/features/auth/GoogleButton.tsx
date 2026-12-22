import { API_BASE_URL } from '../../lib/apiClient';
import { useAuthProviders } from './BotProtectionWidget';

export function GoogleButton({
  label = 'Continue with Google',
  dividerPosition = 'bottom',
}: {
  label?: string;
  dividerPosition?: 'bottom' | 'top' | 'none';
}) {
  const { data } = useAuthProviders();

  const showGoogle = Boolean(data?.google);
  const showApple = Boolean(data?.apple);
  if (!showGoogle && !showApple) return null;

  const appleLabel = label.toLowerCase().includes('sign up')
    ? 'Sign up with Apple'
    : 'Continue with Apple';

  const divider = (
    <div className="relative flex items-center text-[11px] font-semibold uppercase tracking-wider text-muted">
      <div className="flex-1 border-t border-line" />
      <span className="px-3">OR</span>
      <div className="flex-1 border-t border-line" />
    </div>
  );

  return (
    <div className="space-y-3">
      {dividerPosition === 'top' ? divider : null}

      {showGoogle ? (
        <a
          href={`${API_BASE_URL}/auth/google`}
          className="inline-flex min-h-[48px] w-full items-center justify-center gap-2.5 rounded-full border border-[rgb(var(--color-input-border))] bg-surface px-5 text-sm font-semibold text-fg shadow-sm transition duration-fast ease-soft hover:-translate-y-0.5 hover:bg-surface2 hover:shadow-md active:translate-y-0 active:scale-[0.985] dark:border-onPrimary/25 dark:bg-onPrimary/[0.08] dark:text-onPrimary dark:hover:bg-onPrimary/[0.15]"
        >
          <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="#4285F4"
              d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
            />
            <path
              fill="#34A853"
              d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
            />
            <path
              fill="#FBBC05"
              d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
            />
            <path
              fill="#EA4335"
              d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
            />
          </svg>
          {label}
        </a>
      ) : null}

      {showApple ? (
        <a
          href={`${API_BASE_URL}/auth/apple`}
          className="inline-flex min-h-[48px] w-full items-center justify-center gap-2.5 rounded-full border border-[rgb(var(--color-input-border))] bg-primary-950 px-5 text-sm font-semibold text-onPrimary shadow-sm transition duration-fast ease-soft hover:-translate-y-0.5 hover:opacity-95 hover:shadow-md active:translate-y-0 active:scale-[0.985] dark:border-onPrimary/25 dark:bg-surface dark:text-fg"
        >
          <svg className="h-4 w-4 shrink-0 fill-current" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M16.365 1.43c0 1.14-.493 2.27-1.177 3.08-.744.9-1.99 1.57-2.987 1.57-.12 0-.23-.02-.3-.03-.01-.06-.04-.22-.04-.39 0-1.15.572-2.27 1.206-2.98.804-.94 2.142-1.64 3.248-1.68.03.13.05.28.05.43zm4.565 15.71c-.03.07-.463 1.58-1.518 3.12-.945 1.34-1.94 2.71-3.43 2.71-1.517 0-1.9-.88-3.63-.88-1.698 0-2.302.91-3.67.91-1.377 0-2.332-1.26-3.428-2.8-1.287-1.82-2.323-4.63-2.323-7.28 0-4.28 2.797-6.55 5.552-6.55 1.448 0 2.675.95 3.6.95.865 0 2.222-1.01 3.902-1.01.613 0 2.886.06 4.374 2.19-.13.09-2.383 1.37-2.383 4.19 0 3.26 2.854 4.42 2.955 4.45z" />
          </svg>
          {appleLabel}
        </a>
      ) : null}

      {dividerPosition === 'bottom' ? divider : null}
    </div>
  );
}
