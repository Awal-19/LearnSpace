import { Link } from 'react-router-dom';
import { EmptyState } from '../design';

export function NotFoundPage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-app rybw-canvas p-6">
      <EmptyState
        brand
        title="Page not found"
        description="The page you are looking for does not exist or has moved."
        action={
          <Link
            to="/"
            className="inline-flex h-11 items-center rounded-xl bg-brand-gradient px-5 text-sm font-medium text-onPrimary shadow-[var(--glow-primary)] hover:brightness-105"
          >
            Go to dashboard
          </Link>
        }
      />
    </div>
  );
}
