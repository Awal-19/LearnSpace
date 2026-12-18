import { ArrowLeft, ChevronDown, Menu, MoreHorizontal, Settings } from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Avatar, BrandLogo, VerifiedBadge } from '../../design';
import { NotificationBell } from '../../features/planner/NotificationBell';
import { useAuth } from '../AuthContext';
import { useAppPath } from '../basePath';
import { useExperience } from '../experience';
import { ThemeToggle } from '../ThemeToggle';
import { titleForPath } from './nav';
import { useWorkspaceNav } from './WorkspaceNavContext';

export function TopBar({ base = '' }: { base?: string }) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const path = useAppPath();
  const experience = useExperience();
  const nav = useWorkspaceNav();

  const relPath = base && pathname.startsWith(base) ? pathname.slice(base.length) || '/' : pathname;
  const isHome = relPath === '/' || relPath === '';

  const handleBack = () => {
    if (typeof window !== 'undefined' && window.history.length > 1) {
      navigate(-1);
    } else {
      navigate(path('/'));
    }
  };

  return (
    <header
      className="glass-shell sticky top-0 z-20 flex min-h-[3.5rem] w-full items-center justify-between gap-2 border-b px-2.5 sm:gap-3 sm:px-5 lg:px-6"
      style={{ paddingTop: 'env(safe-area-inset-top)' }}
    >
      <div className="flex min-w-0 items-center gap-1 sm:gap-2.5">
        <button
          type="button"
          onClick={nav.open}
          aria-label="Open navigation menu"
          aria-expanded={nav.isOpen}
          title="Open workspaces menu"
          className="inline-flex h-10 min-w-[40px] shrink-0 items-center justify-center gap-1.5 rounded-full border border-line/80 bg-surface2/75 px-2.5 text-xs font-semibold text-fg transition-colors hover:border-primary-400/60 hover:bg-surface hover:text-primary-600 dark:border-onPrimary/14 dark:bg-onPrimary/[0.06] dark:text-onPrimary dark:hover:bg-onPrimary/12 sm:h-9 sm:px-3"
        >
          <Menu className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="hidden sm:inline">Menu</span>
        </button>

        {!isHome ? (
          <button
            type="button"
            onClick={handleBack}
            aria-label="Go back"
            title="Go back"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-fg transition-colors hover:bg-surface2 hover:text-primary-600 dark:text-onPrimary/85 dark:hover:bg-onPrimary/10 dark:hover:text-onPrimary sm:h-9 sm:w-9"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          </button>
        ) : null}

        <Link
          to={path('/')}
          aria-label="LearnSpace Home"
          title="Return to Dashboard"
          className={`${!isHome ? 'hidden sm:inline-flex' : 'inline-flex'} shrink-0 items-center transition-opacity hover:opacity-85`}
        >
          <BrandLogo variant="mark" size="sm" />
        </Link>

        <h1 className="truncate font-display text-base font-bold tracking-tight text-primary-900 dark:text-onPrimary sm:text-lg">
          {titleForPath(pathname, base, experience)}
        </h1>
      </div>

      <div className="flex shrink-0 items-center gap-1 sm:gap-2">
        {user ? <NotificationBell /> : null}
        <ThemeToggle />
        {user ? (
          <Link
            to={path('/more')}
            aria-label="More menu"
            title="More (Profile, Settings)"
            className="inline-flex h-9 w-9 items-center justify-center rounded-full text-fg transition-colors hover:bg-surface2 hover:text-primary-600 dark:text-onPrimary/85 dark:hover:bg-onPrimary/10 dark:hover:text-onPrimary lg:hidden"
          >
            <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
          </Link>
        ) : null}
        {user ? (
          <Link
            to={path('/settings')}
            aria-label="Settings"
            title="Settings"
            className="hidden h-9 w-9 items-center justify-center rounded-full text-fg transition-colors hover:bg-surface2 hover:text-primary-600 dark:text-onPrimary/85 dark:hover:bg-onPrimary/10 dark:hover:text-onPrimary sm:inline-flex"
          >
            <Settings className="h-4 w-4" aria-hidden="true" />
          </Link>
        ) : null}
        {user && (
          <Link
            to={path('/profile')}
            aria-label="Your profile"
            className="glass-white ml-0.5 inline-flex items-center gap-2 rounded-full py-1 pl-1.5 pr-2.5 text-xs font-medium text-fg transition hover:border-highlightYellow sm:pr-3"
          >
            <Avatar
              name={user.name}
              src={user.avatarUrl}
              size="sm"
              className="h-7 w-7 ring-2 ring-highlightYellow"
            />
            <span className="hidden max-w-[130px] truncate sm:inline">{user.name}</span>
            {user.emailVerified ? (
              <VerifiedBadge
                tooltipPlacement="bottom"
                className="hidden h-3.5 w-3.5 sm:inline-flex"
              />
            ) : null}
            <ChevronDown className="hidden h-3.5 w-3.5 text-muted sm:inline" aria-hidden="true" />
          </Link>
        )}
      </div>
    </header>
  );
}
