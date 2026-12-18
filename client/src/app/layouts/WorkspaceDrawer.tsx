import { useQuery } from '@tanstack/react-query';
import { ChevronDown, LogOut, ShieldCheck, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  AnimatePresence,
  Avatar,
  BrandLogo,
  cn,
  drawerBackdropVariants,
  drawerPanelVariants,
  motion,
  useReducedMotion,
  VerifiedBadge,
} from '../../design';
import { getDueSummary } from '../../features/study/studyApi';
import { useAuth } from '../AuthContext';
import { useAppPath } from '../basePath';
import { useExperience } from '../experience';
import { isNavItemActive, type NavItem, type NavSubItem } from './nav';
import { useWorkspaceNav } from './WorkspaceNavContext';

function DrawerSection({
  item,
  childrenItems,
  relPath,
  badge,
  expanded,
  onToggle,
  onNavigate,
}: {
  item: NavItem;
  childrenItems?: NavSubItem[];
  relPath: string;
  badge?: string;
  expanded: boolean;
  onToggle: () => void;
  onNavigate: () => void;
}) {
  const path = useAppPath();
  const Icon = item.icon;
  const active = isNavItemActive(item, relPath);
  const hasChildren = Boolean(childrenItems && childrenItems.length > 0);

  return (
    <div className="space-y-0.5">
      <div className="flex items-center gap-1">
        <NavLink
          to={path(item.to)}
          end={item.end}
          onClick={onNavigate}
          className={cn(
            'group relative flex min-w-0 flex-1 items-center gap-3 rounded-2xl px-3 py-2.5 text-sm font-semibold transition-colors duration-fast ease-soft',
            active
              ? 'border border-[rgb(var(--color-input-border))] bg-surface font-bold text-fg shadow-sm dark:border-onPrimary/22 dark:bg-onPrimary/[0.15] dark:text-onPrimary'
              : 'text-fg hover:bg-surface/75 hover:text-fg dark:text-muted dark:hover:bg-onPrimary/[0.09] dark:hover:text-onPrimary',
          )}
        >
          <span
            className={cn(
              'relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl transition-colors duration-fast',
              active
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
        </NavLink>

        {hasChildren ? (
          <button
            type="button"
            onClick={onToggle}
            aria-expanded={expanded}
            aria-label={`${expanded ? 'Collapse' : 'Expand'} ${item.label}`}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-muted transition-colors hover:bg-surface/75 hover:text-fg dark:hover:bg-onPrimary/[0.09] dark:hover:text-onPrimary"
          >
            <ChevronDown
              className={cn('h-4 w-4 transition-transform duration-150', expanded && 'rotate-180')}
              aria-hidden="true"
            />
          </button>
        ) : null}
      </div>

      {hasChildren && expanded ? (
        <div className="ml-5 space-y-0.5 border-l border-line/70 pl-3 dark:border-onPrimary/12">
          {childrenItems!.map((sub) => {
            const SubIcon = sub.icon;
            const subActive = sub.end
              ? relPath === sub.to
              : relPath === sub.to ||
                relPath.startsWith(`${sub.to}/`) ||
                (sub.to === '/learning/resources' && relPath.startsWith('/community/videos')) ||
                (sub.to === '/community/connections' && relPath === '/community/requests');
            return (
              <NavLink
                key={sub.to}
                to={sub.to === '/admin' ? '/admin' : path(sub.to)}
                end={sub.end}
                onClick={onNavigate}
                className={cn(
                  'flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-semibold transition-colors duration-fast',
                  subActive
                    ? 'bg-primary-50/90 text-primary-700 dark:bg-onPrimary/[0.12] dark:text-highlightYellow'
                    : 'text-muted hover:bg-surface/75 hover:text-fg dark:hover:bg-onPrimary/[0.08] dark:hover:text-onPrimary',
                )}
              >
                <SubIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="min-w-0 flex-1 truncate">{sub.label}</span>
              </NavLink>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

/**
 * On-demand slide-over workspace switcher displaying the six primary LearnSpace sections
 * with collapsible secondary links.
 */
export function WorkspaceDrawer({ base = '' }: { base?: string }) {
  const { isOpen, close } = useWorkspaceNav();
  const path = useAppPath();
  const { pathname } = useLocation();
  const { logout, user } = useAuth();
  const experience = useExperience();
  const isAdmin = user?.role === 'admin' || user?.role === 'super_admin';
  const navigate = useNavigate();
  const reduced = useReducedMotion();

  const relPath = base && pathname.startsWith(base) ? pathname.slice(base.length) || '/' : pathname;

  const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>({});

  // Auto-expand the currently active main section when the route changes
  useEffect(() => {
    const activeSection = experience.nav.mainNav.find(
      (item) => item.children && item.children.length > 0 && isNavItemActive(item, relPath),
    );
    if (activeSection) {
      setExpandedSections((prev) => ({ ...prev, [activeSection.label]: true }));
    }
  }, [experience.nav.mainNav, relPath]);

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
            className="glass-shell relative z-10 flex h-dvh w-[min(19rem,86vw)] flex-col overflow-hidden border-r shadow-2xl"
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

            <nav
              aria-label="Main"
              className="relative z-10 flex-1 space-y-1.5 overflow-y-auto px-3 py-3"
            >
              <p className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-muted/80">
                Navigation
              </p>
              {experience.nav.mainNav.map((item) => {
                const resolvedChildren =
                  item.to === '/more'
                    ? [
                        ...(item.children ?? []),
                        ...(isAdmin
                          ? [{ to: '/admin', label: 'Admin Console', icon: ShieldCheck }]
                          : []),
                      ]
                    : item.children;

                return (
                  <DrawerSection
                    key={item.to}
                    item={item}
                    childrenItems={resolvedChildren}
                    relPath={relPath}
                    badge={item.to === '/assistant' ? dueBadge : undefined}
                    expanded={Boolean(expandedSections[item.label])}
                    onToggle={() =>
                      setExpandedSections((prev) => ({
                        ...prev,
                        [item.label]: !prev[item.label],
                      }))
                    }
                    onNavigate={close}
                  />
                );
              })}
            </nav>

            {user ? (
              <div
                className="relative z-10 border-t border-line/60 px-3 py-3 dark:border-onPrimary/12"
                style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}
              >
                <div className="glass-white flex items-center justify-between gap-2 rounded-2xl px-2.5 py-2">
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
              </div>
            ) : null}
          </motion.aside>
        </div>
      ) : null}
    </AnimatePresence>
  );
}
