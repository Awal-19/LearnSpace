import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { BrandLogo, Spinner } from '../design';
import { setPendingVerifyEmail } from '../features/auth/pendingVerify';
import { WelcomePage } from '../features/auth/WelcomePage';
import { useAuth } from './AuthContext';
import { AuthLayout } from './layouts/AuthLayout';

function FullPageLoading() {
  return (
    <div
      className="flex min-h-screen flex-col items-center justify-center gap-4 rybw-canvas p-6"
      role="status"
      aria-label="Loading"
    >
      <div className="relative flex items-center justify-center">
        <BrandLogo variant="mark" size="xl" decorative className="motion-safe:animate-pulse" />
      </div>
      <div className="flex items-center gap-2 text-xs font-medium text-muted">
        <Spinner label="Loading workspace" className="h-4 w-4 text-primary-600" />
        <span>Loading LearnSpace…</span>
      </div>
    </div>
  );
}

/** Single client-side AuthGate wrapper. The server independently enforces auth & verification on every endpoint. */
export function RequireAuth() {
  const { status, user } = useAuth();
  const location = useLocation();

  if (status === 'loading') return <FullPageLoading />;
  if (status === 'unauthenticated') {
    // New & logged-out visitors at `/` see the dedicated Welcome landing page instead of being
    // bounced to `/login`. Protected deep-links (`/notes`, `/courses`, etc.) still redirect to `/login?next=...`.
    if (location.pathname === '/') {
      return (
        <AuthLayout>
          <WelcomePage />
        </AuthLayout>
      );
    }
    const next = encodeURIComponent(location.pathname + location.search);
    return <Navigate to={`/login?next=${next}`} replace />;
  }
  if (!user || !user.emailVerified) {
    if (user?.email) setPendingVerifyEmail(user.email);
    return <Navigate to="/verify-email" replace />;
  }
  if (user.ageGroup === 'under_18' && user.guardianConsentStatus !== 'given') {
    return <Navigate to="/guardian-consent-required" replace />;
  }
  return <Outlet />;
}

export const AuthGate = RequireAuth;
