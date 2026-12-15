import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';
import { AppBackdrop } from './AppBackdrop';
import { resolveBackdropArea } from './backdropConfig';
import { AuthContext, type AuthContextValue } from './AuthContext';
import { ThemeProvider } from './ThemeProvider';
import { ThemeToggle } from './ThemeToggle';

const here = path.dirname(fileURLToPath(import.meta.url));
const indexCssPath = path.resolve(here, '..', 'index.css');

function renderWithProviders(route = '/', learnerType: 'university' | 'shs' = 'university') {
  const authValue: AuthContextValue = {
    status: 'authenticated',
    user: {
      id: 'u-1',
      email: 'student@example.com',
      name: 'Ada Student',
      emailVerified: true,
      avatarUrl: null,
      learnerType,
    },
    setSession: () => undefined,
    updateUser: () => undefined,
    clearSession: () => undefined,
    logout: async () => undefined,
    markEmailVerified: () => undefined,
  };

  return render(
    <ThemeProvider>
      <AuthContext.Provider value={authValue}>
        <MemoryRouter initialEntries={[route]}>
          <AppBackdrop />
          <ThemeToggle />
        </MemoryRouter>
      </AuthContext.Provider>
    </ThemeProvider>,
  );
}

describe('AppBackdrop & fallback resilience', () => {
  const originalConnection = (navigator as { connection?: unknown }).connection;

  afterEach(() => {
    Object.defineProperty(navigator, 'connection', {
      value: originalConnection,
      configurable: true,
      writable: true,
    });
  });

  it('resolves backdrop area from route and learnerType, never theme', () => {
    expect(resolveBackdropArea('/', null, false)).toBe('auth');
    expect(resolveBackdropArea('/welcome', null, false)).toBe('auth');
    expect(resolveBackdropArea('/login', 'university')).toBe('auth');
    expect(resolveBackdropArea('/signup', 'shs')).toBe('auth');
    expect(resolveBackdropArea('/admin', 'university')).toBe('admin');
    expect(resolveBackdropArea('/admin/users', 'shs')).toBe('admin');
    expect(resolveBackdropArea('/', 'shs')).toBe('shs');
    expect(resolveBackdropArea('/courses', 'university')).toBe('university');
  });

  it('keeps the exact same photo DOM node and src when toggling theme', async () => {
    renderWithProviders('/', 'university');
    const backdrop = screen.getByTestId('app-backdrop');
    const imgBefore = backdrop.querySelector('img');
    expect(imgBefore).not.toBeNull();
    const srcBefore = imgBefore?.getAttribute('src');

    await userEvent.click(screen.getByRole('button', { name: /Switch to (dark|light) mode/ }));

    const imgAfter = backdrop.querySelector('img');
    expect(imgAfter).toBe(imgBefore);
    expect(imgAfter?.getAttribute('src')).toBe(srcBefore);
  });

  it('skips loading the photo when Save-Data is enabled while preserving fallback layer', () => {
    Object.defineProperty(navigator, 'connection', {
      value: { saveData: true },
      configurable: true,
      writable: true,
    });

    renderWithProviders('/', 'shs');
    const backdrop = screen.getByTestId('app-backdrop');
    expect(backdrop.querySelector('.app-backdrop-fallback')).not.toBeNull();
    expect(backdrop.querySelector('img')).toBeNull();
  });

  it('falls back cleanly when the image fails to load', () => {
    renderWithProviders('/', 'university');
    const backdrop = screen.getByTestId('app-backdrop');
    const img = backdrop.querySelector('img');
    expect(img).not.toBeNull();
    fireEvent.error(img!);
    expect(backdrop.querySelector('img')).toBeNull();
    expect(backdrop.querySelector('.app-backdrop-fallback')).not.toBeNull();
  });

  it('defines backdrop-filter and reduced-transparency fallbacks in index.css', () => {
    const css = fs.readFileSync(indexCssPath, 'utf8');
    expect(css).toContain('@supports not (backdrop-filter: blur(1px))');
    expect(css).toContain('@media (prefers-reduced-transparency: reduce)');
    expect(css).toContain('--glass-fallback-bg');
  });
});
