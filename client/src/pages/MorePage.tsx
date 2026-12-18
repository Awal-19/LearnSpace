import { ChevronRight, LogOut, ShieldCheck } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../app/AuthContext';
import { useAppPath } from '../app/basePath';
import { useExperience } from '../app/experience';
import { Avatar, Card, VerifiedBadge } from '../design';

/** "More" destination: Profile, Settings, and Admin Console (for authorized administrators only). */
export function MorePage() {
  const path = useAppPath();
  const { logout, user } = useAuth();
  const experience = useExperience();
  const navigate = useNavigate();
  const isAdmin = user?.role === 'admin' || user?.role === 'super_admin';

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="mx-auto max-w-lg space-y-4">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-fg">More</h1>
        <p className="mt-1 text-sm text-muted">
          Manage your account, preferences{isAdmin ? ', and administration tools' : ''}.
        </p>
      </div>

      {user ? (
        <Card className="p-4">
          <div className="flex items-center gap-3">
            <Avatar
              name={user.name}
              src={user.avatarUrl}
              size="md"
              className="ring-2 ring-highlightYellow"
            />
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-1.5 text-sm font-bold text-fg">
                <span className="truncate">{user.name}</span>
                {user.emailVerified ? <VerifiedBadge className="h-4 w-4" /> : null}
              </p>
              <p className="truncate text-xs text-muted">{user.email}</p>
            </div>
          </div>
        </Card>
      ) : null}

      <Card className="divide-y divide-line p-2 sm:p-2">
        {experience.nav.accountNav.map(({ to, label, icon: Icon }) => (
          <Link
            key={to}
            to={path(to)}
            className="flex min-h-12 items-center justify-between gap-3 rounded-xl px-3.5 py-3 text-sm font-medium text-fg transition hover:bg-surface2"
          >
            <span className="flex items-center gap-3">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary-600/10 text-primary-600 dark:text-primary-400">
                <Icon className="h-4 w-4" aria-hidden="true" />
              </span>
              {label}
            </span>
            <ChevronRight className="h-4 w-4 text-muted" aria-hidden="true" />
          </Link>
        ))}

        {isAdmin ? (
          <Link
            to="/admin"
            className="flex min-h-12 items-center justify-between gap-3 rounded-xl px-3.5 py-3 text-sm font-medium text-fg transition hover:bg-surface2"
          >
            <span className="flex items-center gap-3">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-highlightYellow/20 text-highlightYellowText dark:text-highlightYellow">
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              </span>
              Admin Console
            </span>
            <ChevronRight className="h-4 w-4 text-muted" aria-hidden="true" />
          </Link>
        ) : null}
      </Card>

      <Card className="p-2 sm:p-2">
        <button
          type="button"
          onClick={() => void handleLogout()}
          className="flex min-h-12 w-full items-center gap-3 rounded-xl px-3.5 py-3 text-sm font-medium text-danger transition hover:bg-danger/10"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-danger/10 text-danger">
            <LogOut className="h-4 w-4" aria-hidden="true" />
          </span>
          Log out
        </button>
      </Card>
    </div>
  );
}
