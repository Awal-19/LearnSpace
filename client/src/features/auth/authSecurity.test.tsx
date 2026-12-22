import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { AuthContext, type AuthContextValue, type AuthUser } from '../../app/AuthContext';
import { ToastProvider } from '../../design';
import { setAccessToken } from '../../lib/apiClient';
import { DeleteAccountCard } from '../profile/DeleteAccountCard';
import { ForgotPasswordPage } from './ForgotPasswordPage';
import { GoogleButton } from './GoogleButton';

beforeAll(() => {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: (query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => undefined,
      removeListener: () => undefined,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      dispatchEvent: () => false,
    }),
  });
  if (typeof HTMLDialogElement !== 'undefined') {
    if (!HTMLDialogElement.prototype.showModal) {
      HTMLDialogElement.prototype.showModal = function showModal() {
        this.setAttribute('open', '');
      };
    }
    if (!HTMLDialogElement.prototype.close) {
      HTMLDialogElement.prototype.close = function close() {
        this.removeAttribute('open');
      };
    }
  }
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  setAccessToken(null);
});

function renderTree(ui: React.ReactNode, user: AuthUser | null = null, clearSession = vi.fn()) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const auth: AuthContextValue = {
    status: user ? 'authenticated' : 'unauthenticated',
    user,
    setSession: vi.fn(),
    updateUser: vi.fn(),
    clearSession,
    logout: vi.fn(async () => undefined),
    markEmailVerified: vi.fn(),
  };
  if (user) setAccessToken('mock-token');
  return {
    clearSession,
    ...render(
      <QueryClientProvider client={qc}>
        <ToastProvider>
          <AuthContext.Provider value={auth}>
            <MemoryRouter>{ui}</MemoryRouter>
          </AuthContext.Provider>
        </ToastProvider>
      </QueryClientProvider>,
    ),
  };
}

describe('Auth Security UI (Google + Apple Sign-In, Password Reset, Account Deletion)', () => {
  it('renders both Google and Apple sign-in buttons when enabled by /auth/providers', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              google: true,
              apple: true,
              captcha: { provider: null, siteKey: null },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          ),
      ),
    );

    renderTree(<GoogleButton label="Continue with Google" />);

    const googleLink = await screen.findByRole('link', { name: 'Continue with Google' });
    const appleLink = await screen.findByRole('link', { name: 'Continue with Apple' });
    expect(googleLink.getAttribute('href')).toContain('/auth/google');
    expect(appleLink.getAttribute('href')).toContain('/auth/apple');
  });

  it('shows neutral confirmation message after submitting forgot-password request', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/auth/providers')) {
          return new Response(
            JSON.stringify({
              google: false,
              apple: false,
              captcha: { provider: null, siteKey: null },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }
        return new Response(
          JSON.stringify({
            message:
              'If an account exists with this email address, password reset instructions will be sent.',
          }),
          { status: 202, headers: { 'Content-Type': 'application/json' } },
        );
      }),
    );

    renderTree(<ForgotPasswordPage />);
    await userEvent.type(screen.getByLabelText('Email'), 'student@ucc.edu.gh');
    await userEvent.click(screen.getByRole('button', { name: 'Send reset link' }));

    expect(
      await screen.findByText(
        'If an account exists with this email address, password reset instructions will be sent.',
      ),
    ).toBeInTheDocument();
  });

  it('requires DELETE confirmation for OAuth accounts and clears session on successful deletion', async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetchMock);

    const oauthUser: AuthUser = {
      id: 'u-oauth-1',
      email: 'kofi@ucc.edu.gh',
      name: 'Kofi Boateng',
      emailVerified: true,
      avatarUrl: null,
      hasPassword: false,
    };

    const { clearSession } = renderTree(
      <DeleteAccountCard heading="Account Management" />,
      oauthUser,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Delete account' }));
    expect(screen.getByText(/Account deletion requires a recent sign-in/i)).toBeInTheDocument();

    // Rejects empty confirmation
    await userEvent.click(screen.getByRole('button', { name: 'Delete my account' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Type DELETE to confirm.');

    // Accepts DELETE and calls DELETE /users/me
    await userEvent.type(screen.getByLabelText(/Type "DELETE" to confirm/i), 'DELETE');
    await userEvent.click(screen.getByRole('button', { name: 'Delete my account' }));

    await waitFor(() => {
      expect(clearSession).toHaveBeenCalledTimes(1);
    });
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/users/me'),
      expect.objectContaining({ method: 'DELETE' }),
    );
  });
});
