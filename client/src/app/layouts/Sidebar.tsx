import { useQuery } from '@tanstack/react-query';
import { LogOut, ShieldCheck } from 'lucide-react';
import { NavLink, useNavigate } from 'react-router-dom';
import { Avatar, BrandLogo, cn, motion, MOTION_SPRING, VerifiedBadge } from '../../design';
import { getDueSummary } from '../../features/study/studyApi';
import { useAuth } from '../AuthContext';
import { useAppPath } from '../basePath';
import { useExperience } from '../experience';
import { type NavItem } from './nav';

function SidebarLink({ item, badge }: { item: NavItem; badge?: string }) {
  const path = useAppPath();
  const Icon = item.icon;
  return (
    <NavLink
      to={path(item.to)}
      end={item.end}
      className={({ isActive }) =>
        cn(
          'group relative flex items-center gap-3 rounded-2xl px-3 py-2 text-sm font-semibold transition-colors duration-fast ease-soft',
          isActive
            ? 'font-bold text-fg dark:text-onPrimary'
            : 'text-fg hover:bg-surface/75 hover:text-fg dark:text-muted dark:hover:bg-onPrimary/[0.09] dark:hover:text-onPrimary',
        )
      }
    >
      {({ isActive }) => (
        <>
          {isActive ? (
            <motion.span
              layoutId="sidebar-active-pill"
              transition={MOTION_SPRING}
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 rounded-2xl border border-[rgb(var(--color-input-border))] bg-surface shadow-sm dark:border-onPrimary/22 dark:bg-onPrimary/[0.15]"
            />
          ) : null}
          <span
            className={cn(
              'relative z-10 flex h-7 w-7 shrink-0 items-center justify-center rounded-xl transition-colors duration-fast',
              isActive
                ? 'bg-highlightYellow text-onYellow shadow-sm dark:bg-highlightYellow/20 dark:text-highlightYellow'
                : 'text-fg dark:text-muted dark:group-hover:text-onPrimary',
            )}
          >
            <Icon
              className="h-4 w-4 shrink-0 transition-transform duration-fast group-hover:scale-105"
              aria-hidden="true"
            />
          </span>
          <span className="relative z-10 min-w-0 flex-1 truncate">{item.label}</span>
          {badge ? (
            <span
              aria-label={`${badge} due`}
              className="relative z-10 shrink-0 rounded-full bg-accentRedFill px-1.5 py-0.5 text-[10px] font-bold leading-none text-onPrimary shadow-sm"
            >
              {badge}
            </span>
          ) : null}
        </>
      )}
    </NavLink>
  );
}

export function Sidebar() {
  const path = useAppPath();
  const { logout, user } = useAuth();
  const experience = useExperience();
  const isAdmin = user?.role === 'admin' || user?.role === 'super_admin';
  const navigate = useNavigate();

  const dueSummaryQuery = useQuery({
    queryKey: ['decks', 'due-summary'],
    queryFn: () =>
      getDueSummary().catch(() => ({
        dueTodayCount: 0,
        reviewedTodayCount: 0,
        streakDays: 0,
        decks: [],
      })),
    enabled: Boolean(user),
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });
  const dueCount = dueSummaryQuery.data?.dueTodayCount ?? 0;
  const dueBadge = dueCount > 0 ? (dueCount > 99 ? '99+' : String(dueCount)) : undefined;

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <aside className="glass-shell fixed inset-y-0 left-0 z-30 hidden w-sidebar flex-col overflow-hidden border-r lg:flex">
      {/* Faint warm sunrise glow near the bottom of the sidebar (dark mode) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-12 -left-10 z-0 hidden h-56 w-64 rounded-full opacity-35 blur-2xl dark:block"
        style={{
          background:
            'radial-gradient(circle, rgb(var(--color-yellow-400) / 0.28) 0%, rgb(var(--color-coral-500) / 0.22) 55%, transparent 78%)',
        }}
      />

      <div className="relative z-10 flex h-16 items-center border-b border-line/60 px-5 dark:border-onPrimary/12">
        <NavLink
          to={path('/')}
          aria-label="LearnSpace Home"
          className="transition-opacity hover:opacity-90"
        >
          <BrandLogo variant="lockup" size="md" subtitle={experience.workspaceTagline} />
        </NavLink>
      </div>

      <nav aria-label="Main" className="relative z-10 flex-1 space-y-1 overflow-y-auto px-3 py-4">
        <p className="px-3 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-muted/80">
          Workspace
        </p>
        {experience.nav.mainNav.map((item) => (
          <SidebarLink
            key={item.to}
            item={item}
            badge={item.to === '/assistant' ? dueBadge : undefined}
          />
        ))}
      </nav>

      <div className="relative z-10 space-y-1 border-t border-line/60 px-3 py-3 dark:border-onPrimary/12">
        <nav aria-label="Account" className="space-y-1">
          {isAdmin ? (
            <SidebarLink item={{ to: '/admin', label: 'Admin Console', icon: ShieldCheck }} />
          ) : null}
          {experience.nav.accountNav.map((item) => (
            <SidebarLink key={item.to} item={item} />
          ))}
        </nav>

        {user ? (
          <div className="glass-white mt-2 flex items-center justify-between gap-2 rounded-2xl px-2.5 py-2">
            <NavLink to={path('/profile')} className="flex min-w-0 items-center gap-2.5">
              <Avatar
                name={user.name}
                src={user.avatarUrl}
                size="sm"
                className="ring-2 ring-highlightYellow"
              />
              <div className="min-w-0">
                <p className="flex min-w-0 items-center gap-1 text-xs font-semibold text-fg">
                  <span className="truncate">{user.name}</span>
                  {user.emailVerified ? <VerifiedBadge className="h-3.5 w-3.5" /> : null}
                </p>
                <p className="truncate text-[11px] text-muted">{user.email}</p>
              </div>
            </NavLink>
            <button
              type="button"
              onClick={handleLogout}
              aria-label="Log out"
              title="Log out"
              className="rounded-lg p-1.5 text-muted transition hover:bg-surface hover:text-danger dark:hover:bg-onPrimary/10"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        ) : null}
      </div>
    </aside>
  );
}
