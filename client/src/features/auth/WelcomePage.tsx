import { ArrowRight, UserPlus } from 'lucide-react';
import { Link, Navigate } from 'react-router-dom';
import { useAuth } from '../../app/AuthContext';
import { BrandLogo } from '../../design';
import { GoogleButton } from './GoogleButton';

/**
 * Dedicated public Welcome card shown on `/` (and `/welcome`) for unauthenticated visitors.
 * Displays no login inputs; guides new visitors to registration (`/signup`) or Google OAuth,
 * while giving returning users a clear path to `/login`.
 */
export function WelcomePage() {
  const { status, user } = useAuth();

  if (status === 'authenticated') {
    return <Navigate to={user?.emailVerified ? '/' : '/verify-email'} replace />;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col items-center text-center">
        <BrandLogo variant="full" size="lg" className="mb-5" decorative />
        <h2 className="font-display text-2xl font-bold tracking-[-0.025em] text-fg sm:text-[28px]">
          Welcome to LearnSpace!
        </h2>
        <p className="mt-2 max-w-[320px] text-sm font-medium leading-relaxed text-muted">
          Get started by creating your account and join our learning community.
        </p>
      </div>

      <div className="space-y-4">
        <Link
          to="/signup"
          className="group inline-flex min-h-[50px] w-full items-center justify-center gap-2.5 rounded-full bg-highlightYellow px-6 text-base font-bold text-onYellow shadow-[var(--glow-sun)] transition duration-fast ease-soft hover:-translate-y-0.5 hover:bg-highlightYellowHover hover:shadow-lg active:translate-y-0 active:scale-[0.985]"
        >
          <UserPlus className="h-5 w-5 shrink-0" aria-hidden="true" />
          <span>Create an Account</span>
          <ArrowRight
            className="h-5 w-5 shrink-0 transition-transform duration-fast group-hover:translate-x-0.5"
            aria-hidden="true"
          />
        </Link>

        <GoogleButton label="Sign up with Google" dividerPosition="top" />
      </div>

      <div className="border-t border-line pt-4 text-center">
        <p className="text-sm font-medium text-muted">
          Already have an account?{' '}
          <Link
            to="/login"
            className="font-bold text-primary-600 underline decoration-primary-400/60 underline-offset-4 transition-colors hover:text-primary-700 hover:decoration-primary-600 dark:text-highlightYellow dark:decoration-highlightYellow/60 dark:hover:text-yellow-300"
          >
            Login here
          </Link>
        </p>
      </div>
    </div>
  );
}
