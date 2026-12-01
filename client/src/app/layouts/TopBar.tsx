import { ChevronDown } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { Avatar, BrandLogo, VerifiedBadge } from '../../design';
import { NotificationBell } from '../../features/planner/NotificationBell';
import { useAuth } from '../AuthContext';
import { useAppPath } from '../basePath';
import { useExperience } from '../experience';
import { ThemeToggle } from '../ThemeToggle';
import { titleForPath } from './nav';

export function TopBar({ base = '' }: { base?: string }) {
  const { pathname } = useLocation();
  const { user } = useAuth();
  const path = useAppPath();
  const experience = useExperience();

  return (
    <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-4 border-b border-line/90 bg-surface/95 px-4 shadow-sm backdrop-blur-xl dark:border-onPrimary/14 dark:bg-primary-950/72 dark:backdrop-blur-2xl dark:backdrop-saturate-150 sm:px-6">
      <div className="flex items-center gap-2.5 lg:hidden">
        <Link to={path('/')} aria-label="LearnSpace Home" className="inline-flex">
          <BrandLogo variant="mark" size="sm" />
        </Link>
      </div>
      <h1 className="truncate font-display text-lg font-bold tracking-tight text-primary-900 dark:text-onPrimary lg:text-xl">
        {titleForPath(pathname, base, experience)}
      </h1>
      <div className="flex items-center gap-2">
        {user ? <NotificationBell /> : null}
        <ThemeToggle />
        {user && (
          <Link
            to={path('/profile')}
            aria-label="Your profile"
            className="glass-white ml-0.5 inline-flex items-center gap-2 rounded-full py-1 pl-1.5 pr-3 text-xs font-medium text-fg transition hover:border-highlightYellow"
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
