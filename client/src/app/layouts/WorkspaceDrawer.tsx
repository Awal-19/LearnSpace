import { useQuery } from '@tanstack/react-query';
import { LogOut, ShieldCheck, X } from 'lucide-react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  AnimatePresence,
  Avatar,
  BrandLogo,
  cn,
  drawerBackdropVariants,
  drawerPanelVariants,
  motion,
  staggerContainerVariants,
  staggerItemVariants,
  useReducedMotion,
  VerifiedBadge,
} from '../../design';
import { getDueSummary } from '../../features/study/studyApi';
import { useAuth } from '../AuthContext';
import { useAppPath } from '../basePath';
import { useExperience } from '../experience';
import { type NavItem } from './nav';
import { useWorkspaceNav } from './WorkspaceNavContext';

function DrawerLink({
  item,
  badge,
  onNavigate,
}: {
  item: NavItem;
  badge?: string;
  onNavigate: () => void;
}) {
  const path = useAppPath();
  const Icon = item.icon;
  return (
    <NavLink
      to={path(item.to)}
      end={item.end}
      onClick={onNavigate}
      className={({ isActive }) =>
        cn(
          'group relative flex items-center gap-3 rounded-2xl px-3 py-2.5 text-sm font-semibold transition-colors duration-fast ease-soft',
          isActive
            ? 'border border-[rgb(var(--color-input-border))] bg-surface font-bold text-fg shadow-sm dark:border-onPrimary/22 dark:bg-onPrimary/[0.15] dark:text-onPrimary'
            : 'text-fg hover:bg-surface/75 hover:text-fg dark:text-muted dark:hover:bg-onPrimary/[0.09] dark:hover:text-onPrimary',
        )
      }
    >
      {({ isActive }) => (
        <>
          <span
            className={cn(
              'relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl transition-colors duration-fast',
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

/**
 * On-demand slide-over workspace switcher so every LearnSpace tab runs full-screen
 * without a permanent left-hand dashboard sidebar.
 */
export function WorkspaceDrawer() {
  const { isOpen, close } = useWorkspaceNav();
  const path = useAppPath();
  const { logout, user } = useAuth();
  const experience = useExperience();
  const isAdmin = user?.role === 'admin' || user?.role === 'super_admin';
  const navigate = useNavigate();
  const reduced = useReducedMotion();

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
    close();
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <AnimatePresence>
      {isOpen ? (
        <div
          className="fixed inset-0 z-50 flex"
          role="dialog"
          aria-modal="true"
          aria-label="LearnSpace workspaces"
        >
          <motion.button
            key="workspace-drawer-backdrop"
            type="button"
            aria-label="Close navigation menu"
            variants={drawerBackdropVariants}
            initial={reduced ? { opacity: 1 } : 'initial'}
            animate="animate"
            exit="exit"
            onClick={close}
            className="fixed inset-0 bg-primary-950/45 backdrop-blur-sm"
          />

          <motion.aside
            key="workspace-drawer-panel"
            variants={drawerPanelVariants}
            initial={reduced ? { opacity: 0 } : 'initial'}
            animate="animate"
            exit="exit"
            className="glass-shell relative z-10 flex h-dvh w-[min(18.5rem,86vw)] flex-col overflow-hidden border-r shadow-2xl"
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -bottom-12 -left-10 z-0 hidden h-56 w-64 rounded-full opacity-35 blur-2xl dark:block"
              style={{
                background:
                  'radial-gradient(circle, rgb(var(--color-yellow-400) / 0.28) 0%, rgb(var(--color-coral-500) / 0.22) 55%, transparent 78%)',
              }}
            />

            <div className="relative z-10 flex h-14 shrink-0 items-center justify-between border-b border-line/60 px-4 dark:border-onPrimary/12">
              <NavLink
                to={path('/')}
                onClick={close}
                aria-label="LearnSpace Home"
                className="transition-opacity hover:opacity-90"
              >
                <BrandLogo variant="lockup" size="sm" subtitle={experience.workspaceTagline} />
              </NavLink>
              <button
                type="button"
                onClick={close}
                aria-label="Close navigation menu"
                className="inline-flex h-8 w-8 items-center justify-center rounded-xl text-muted transition-colors hover:bg-surface2 hover:text-fg dark:hover:bg-onPrimary/10 dark:hover:text-onPrimary"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <nav aria-label="Main" className="relative z-10 flex-1 overflow-y-auto px-3 py-3">
              <p className="px-3 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-muted/80">
                Workspaces
              </p>
              <motion.div
                variants={staggerContainerVariants}
                initial={reduced ? 'visible' : 'hidden'}
                animate="visible"
                className="space-y-1"
              >
                {experience.nav.mainNav.map((item) => (
                  <motion.div key={item.to} variants={staggerItemVariants}>
                    <DrawerLink
                      item={item}
                      badge={item.to === '/assistant' ? dueBadge : undefined}
                      onNavigate={close}
                    />
                  </motion.div>
                ))}
              </motion.div>
            </nav>

            <div
              className="relative z-10 space-y-1 border-t border-line/60 px-3 py-3 dark:border-onPrimary/12"
              style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}
            >
              <nav aria-label="Account" className="space-y-1">
                {isAdmin ? (
                  <DrawerLink
                    item={{ to: '/admin', label: 'Admin Console', icon: ShieldCheck }}
                    onNavigate={close}
                  />
                ) : null}
                {experience.nav.accountNav.map((item) => (
                  <DrawerLink key={item.to} item={item} onNavigate={close} />
                ))}
              </nav>

              {user ? (
                <div className="glass-white mt-2 flex items-center justify-between gap-2 rounded-2xl px-2.5 py-2">
                  <NavLink
                    to={path('/profile')}
                    onClick={close}
                    className="flex min-w-0 items-center gap-2.5"
                  >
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
                    onClick={() => void handleLogout()}
                    aria-label="Log out"
                    title="Log out"
                    className="rounded-lg p-1.5 text-muted transition hover:bg-surface hover:text-danger dark:hover:bg-onPrimary/10"
                  >
                    <LogOut className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              ) : null}
            </div>
          </motion.aside>
        </div>
      ) : null}
    </AnimatePresence>
  );
}
