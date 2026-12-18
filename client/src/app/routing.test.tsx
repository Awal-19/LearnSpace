import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { ToastProvider } from '../design';
import { AuthContext, type AuthContextValue } from './AuthContext';
import { ThemeProvider } from './ThemeProvider';
import { RequireAuth } from './RequireAuth';
import { routes } from './router';

const noop = () => undefined;

function makeAuth(partial: Pick<AuthContextValue, 'status' | 'user'>): AuthContextValue {
  return {
    ...partial,
    setSession: noop,
    updateUser: noop,
    clearSession: noop,
    logout: async () => undefined,
    markEmailVerified: noop,
  };
}

function renderAt(path: string, auth: Pick<AuthContextValue, 'status' | 'user'>) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <ThemeProvider>
      <QueryClientProvider client={qc}>
        <ToastProvider>
          <AuthContext.Provider value={makeAuth(auth)}>
            <RouterProvider router={router} />
          </AuthContext.Provider>
        </ToastProvider>
      </QueryClientProvider>
    </ThemeProvider>,
  );
  return router;
}

describe('route protection (T-AUTH-15)', () => {
  it('shows the Welcome landing page at / for unauthenticated visitors without login inputs', () => {
    const router = renderAt('/', { status: 'unauthenticated', user: null });
    expect(router.state.location.pathname).toBe('/');
    expect(
      screen.getByRole('heading', { level: 1, name: /Welcome to LearnSpace!/i }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Create an Account/i })).toHaveAttribute(
      'href',
      '/signup',
    );
    expect(screen.getByRole('link', { name: /Login here/i })).toHaveAttribute('href', '/login');
    expect(screen.getByText('Your Smart Learning Companion')).toBeInTheDocument();
    expect(screen.getByText('Access Learning Materials')).toBeInTheDocument();
    expect(screen.getByText('Track Your Progress')).toBeInTheDocument();
    expect(screen.getByText('Achieve Your Goals')).toBeInTheDocument();
    expect(screen.getByText('Secure • Reliable • Always Free')).toBeInTheDocument();
    expect(screen.getByText('LearnSpace – Built for ambitious students.')).toBeInTheDocument();
    expect(screen.queryByLabelText('Email')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Password')).not.toBeInTheDocument();
  });

  it('redirects unauthenticated users to /login and remembers where they were going', () => {
    const router = renderAt('/notes?x=1', { status: 'unauthenticated', user: null });
    expect(router.state.location.pathname).toBe('/login');
    expect(router.state.location.search).toBe(`?next=${encodeURIComponent('/notes?x=1')}`);
    expect(screen.getByRole('heading', { name: 'Welcome back' })).toBeInTheDocument();
  });

  it('shows a loading state while the session is being restored (no flash of login)', () => {
    const router = renderAt('/', { status: 'loading', user: null });
    expect(router.state.location.pathname).toBe('/');
    expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument();
  });

  it('renders the full-screen app shell without a permanent sidebar and opens workspace navigation on demand', async () => {
    const user = userEvent.setup();
    renderAt('/', {
      status: 'authenticated',
      user: { id: 'u1', email: 'a@b.co', name: 'Test User', emailVerified: true, avatarUrl: null },
    });
    // No permanent global left sidebar on initial render; mobile BottomNav has 5 primary destinations
    expect(screen.queryByRole('navigation', { name: 'Main' })).not.toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Primary' })).not.toBeInTheDocument();
    const mobileNav = screen.getByRole('navigation', { name: 'Mobile navigation' });
    expect(mobileNav).toBeInTheDocument();
    expect(screen.getByRole('main')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Your profile' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'More menu' })).toBeInTheDocument();

    // Clicking the workspace menu button reveals the 6 restructured main sections on demand
    const menuBtn = screen.getByRole('button', { name: 'Open navigation menu' });
    await user.click(menuBtn);
    expect(await screen.findByRole('navigation', { name: 'Main' })).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Home' }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('link', { name: 'Learning' }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('link', { name: 'Community' }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('link', { name: 'Ask AWAL' }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('link', { name: 'Planner' }).length).toBeGreaterThan(0);
    expect(screen.getByRole('link', { name: 'More' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Admin Console' })).not.toBeInTheDocument();

    // Expanding Learning reveals its grouped study destinations
    await user.click(screen.getByRole('button', { name: 'Expand Learning' }));
    expect(screen.getByRole('link', { name: 'My Courses' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'My Notes' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Exams & Assessments' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Grades & Results' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Focus Mode' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Learning Resources' })).toBeInTheDocument();
  });

  it('shows the 404 page for unknown routes', () => {
    renderAt('/definitely-not-here', { status: 'unauthenticated', user: null });
    expect(screen.getByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
  });

  it('redirects unverified users away from every protected route to /verify-email without rendering app content', () => {
    for (const path of ['/', '/notes', '/chat', '/settings']) {
      const router = renderAt(path, {
        status: 'authenticated',
        user: {
          id: 'u1',
          email: 'unverified@ug.edu.gh',
          name: 'Unverified User',
          emailVerified: false,
          avatarUrl: null,
        },
      });
      expect(router.state.location.pathname).toBe('/verify-email');
      expect(screen.getByRole('heading', { name: 'Verify your email' })).toBeInTheDocument();
      expect(screen.queryByRole('navigation', { name: 'Main' })).not.toBeInTheDocument();
      cleanup();
    }
  });

  it('RequireAuth is exported for reuse', () => {
    expect(RequireAuth).toBeTypeOf('function');
  });
});
