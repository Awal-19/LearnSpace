import { ChevronRight, LogOut, MoreHorizontal, ShieldCheck, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  AnimatePresence,
  Avatar,
  cn,
  drawerBackdropVariants,
  motion,
  MOTION_EASE,
  MOTION_SPRING,
  useReducedMotion,
  VerifiedBadge,
} from '../../design';
import { useAuth } from '../AuthContext';
import { useAppPath } from '../basePath';
import { useExperience } from '../experience';

const PRIMARY_BOTTOM_DESTINATIONS = new Set(['/', '/courses', '/community', '/assistant']);

export function BottomNav({ base = '' }: { base?: string }) {
  const path = useAppPath();
  const experience = useExperience();
  const { user, logout } = useAuth();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const reduced = useReducedMotion();
  const [moreOpen, setMoreOpen] = useState(false);
  const [keyboardOpen, setKeyboardOpen] = useState(false);

  // Hide mobile bottom navigation while soft virtual keyboard is open so it never sits above the keyboard
  useEffect(() => {
    if (typeof window === 'undefined' || !window.visualViewport) return;
    const vv = window.visualViewport;
    const onResize = () => {
      setKeyboardOpen(window.innerHeight - vv.height > 120);
    };
    vv.addEventListener('resize', onResize);
    return () => vv.removeEventListener('resize', onResize);
  }, []);

  const isAdmin = user?.role === 'admin' || user?.role === 'super_admin';

  // Close the More sheet whenever route changes
  useEffect(() => {
    setMoreOpen(false);
  }, [pathname]);

  // Close with Escape and lock body scroll while More sheet is open
  useEffect(() => {
    if (!moreOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMoreOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [moreOpen]);

  const relPath = base && pathname.startsWith(base) ? pathname.slice(base.length) || '/' : pathname;

  const primaryItems = useMemo(
    () => experience.nav.bottomNav.filter((item) => item.to !== '/more'),
    [experience.nav.bottomNav],
  );

  // Secondary destinations shown in the More sheet: Notes, Planner, Timetable, Exams, Focus, Grades, etc.
  const moreMainItems = useMemo(
    () => experience.nav.mainNav.filter((item) => !PRIMARY_BOTTOM_DESTINATIONS.has(item.to)),
    [experience.nav.mainNav],
  );

  const isMoreRouteActive = useMemo(() => {
    if (relPath === '/more') return true;
    if (relPath.startsWith('/admin')) return true;
    const secondaryPaths = [
      ...moreMainItems.map((i) => i.to),
      ...experience.nav.accountNav.map((i) => i.to),
    ];
    return secondaryPaths.some((p) => relPath === p || relPath.startsWith(`${p}/`));
  }, [experience.nav.accountNav, moreMainItems, relPath]);

  const handleLogout = async () => {
    setMoreOpen(false);
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <>
      <nav
        aria-label="Mobile navigation"
        className={cn(
          'glass-shell fixed inset-x-0 bottom-0 z-30 border-t shadow-[0_-6px_24px_-8px_rgba(11,14,20,0.12)] transition-transform duration-150 lg:hidden',
          keyboardOpen && !moreOpen ? 'pointer-events-none translate-y-full' : 'translate-y-0',
        )}
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
      >
        <ul className="mx-auto flex h-16 max-w-lg items-stretch justify-around px-1.5">
          {primaryItems.map(({ to, label, icon: Icon, end }) => (
            <li key={to} className="min-w-0 flex-1">
              <NavLink
                to={path(to)}
                end={end}
                onClick={() => setMoreOpen(false)}
                className={({ isActive }) =>
                  cn(
                    'relative flex h-full min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-[11px] font-semibold transition-colors duration-fast ease-soft',
                    isActive
                      ? 'text-fg dark:text-onPrimary'
                      : 'text-muted hover:text-fg dark:hover:text-onPrimary',
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    <span
                      className={cn(
                        'relative flex h-7 w-12 items-center justify-center rounded-full transition-colors duration-fast',
                        isActive ? 'text-onYellow dark:text-highlightYellow' : 'text-muted',
                      )}
                    >
                      {isActive ? (
                        <motion.span
                          layoutId="mobile-bottom-nav-pill"
                          transition={reduced ? { duration: 0.08 } : MOTION_SPRING}
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-0 rounded-full bg-highlightYellow shadow-sm dark:border dark:border-onPrimary/22 dark:bg-onPrimary/[0.16]"
                        />
                      ) : null}
                      <Icon className="relative z-10 h-[18px] w-[18px]" aria-hidden="true" />
                    </span>
                    <span className="max-w-full truncate leading-tight">{label}</span>
                  </>
                )}
              </NavLink>
            </li>
          ))}

          {/* More button -> opens native-style bottom sheet drawer */}
          <li className="min-w-0 flex-1">
            <button
              type="button"
              onClick={() => setMoreOpen((v) => !v)}
              aria-expanded={moreOpen}
              aria-haspopup="dialog"
              aria-label="More destinations"
              className={cn(
                'relative flex h-full w-full min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-[11px] font-semibold transition-colors duration-fast ease-soft',
                moreOpen || isMoreRouteActive
                  ? 'text-fg dark:text-onPrimary'
                  : 'text-muted hover:text-fg dark:hover:text-onPrimary',
              )}
            >
              <span
                className={cn(
                  'relative flex h-7 w-12 items-center justify-center rounded-full transition-colors duration-fast',
                  moreOpen || isMoreRouteActive
                    ? 'text-onYellow dark:text-highlightYellow'
                    : 'text-muted',
                )}
              >
                {moreOpen || isMoreRouteActive ? (
                  <motion.span
                    layoutId="mobile-bottom-nav-pill"
                    transition={reduced ? { duration: 0.08 } : MOTION_SPRING}
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 rounded-full bg-highlightYellow shadow-sm dark:border dark:border-onPrimary/22 dark:bg-onPrimary/[0.16]"
                  />
                ) : null}
                <MoreHorizontal className="relative z-10 h-[18px] w-[18px]" aria-hidden="true" />
              </span>
              <span className="max-w-full truncate leading-tight">More</span>
            </button>
          </li>
        </ul>
      </nav>

      {/* Mobile "More" Bottom Sheet Menu */}
      <AnimatePresence>
        {moreOpen ? (
          <div
            className="fixed inset-0 z-50 flex flex-col justify-end lg:hidden"
            role="dialog"
            aria-modal="true"
            aria-label="More LearnSpace destinations"
          >
            <motion.button
              key="more-sheet-backdrop"
              type="button"
              aria-label="Close more menu"
              variants={drawerBackdropVariants}
              initial={reduced ? { opacity: 1 } : 'initial'}
              animate="animate"
              exit="exit"
              onClick={() => setMoreOpen(false)}
              className="fixed inset-0 bg-primary-950/50 backdrop-blur-sm"
            />

            <motion.div
              key="more-sheet-panel"
              initial={reduced ? { opacity: 0 } : { y: '100%' }}
              animate={reduced ? { opacity: 1 } : { y: 0 }}
              exit={reduced ? { opacity: 0 } : { y: '100%' }}
              transition={{ duration: 0.2, ease: MOTION_EASE }}
              className="glass-shell relative z-10 flex max-h-[85dvh] w-full flex-col overflow-hidden rounded-t-[28px] border-t shadow-2xl"
              style={{ paddingBottom: 'max(1rem, env(safe-area-inset-bottom))' }}
            >
              {/* Drag indicator & header */}
              <div className="flex shrink-0 flex-col items-center px-4 pb-2 pt-2.5">
                <span className="h-1 w-10 rounded-full bg-line" aria-hidden="true" />
                <div className="mt-2.5 flex w-full items-center justify-between">
                  <h2 className="font-display text-base font-bold text-fg dark:text-onPrimary">
                    More Tools &amp; Account
                  </h2>
                  <button
                    type="button"
                    onClick={() => setMoreOpen(false)}
                    aria-label="Close more menu"
                    className="inline-flex h-10 w-10 items-center justify-center rounded-full text-muted transition-colors hover:bg-surface2 hover:text-fg dark:hover:bg-onPrimary/10"
                  >
                    <X className="h-5 w-5" aria-hidden="true" />
                  </button>
                </div>
              </div>

              <div className="flex-1 space-y-5 overflow-y-auto overscroll-contain px-4 pb-3 pt-1">
                {/* Study & Planning Grid (2-column thumb-friendly cards) */}
                <div>
                  <p className="mb-2 px-1 text-[11px] font-bold uppercase tracking-wider text-muted">
                    Study Tools
                  </p>
                  <div className="grid grid-cols-2 gap-2.5">
                    {moreMainItems.map(({ to, label, icon: Icon }) => (
                      <NavLink
                        key={to}
                        to={path(to)}
                        onClick={() => setMoreOpen(false)}
                        className={({ isActive }) =>
                          cn(
                            'flex min-h-[54px] items-center gap-3 rounded-2xl border px-3.5 py-2.5 text-sm font-semibold transition-colors',
                            isActive
                              ? 'border-primary-500/40 bg-primary-50/90 text-primary-700 shadow-xs dark:border-highlightYellow/40 dark:bg-onPrimary/[0.14] dark:text-onPrimary'
                              : 'border-line/80 bg-surface/90 text-fg hover:bg-surface2 dark:border-onPrimary/12 dark:bg-surface2/70',
                          )
                        }
                      >
                        {({ isActive }) => (
                          <>
                            <span
                              className={cn(
                                'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl',
                                isActive
                                  ? 'bg-highlightYellow text-onYellow'
                                  : 'bg-surface2 text-fg dark:bg-onPrimary/10 dark:text-onPrimary',
                              )}
                            >
                              <Icon className="h-4 w-4" aria-hidden="true" />
                            </span>
                            <span className="min-w-0 truncate">{label}</span>
                          </>
                        )}
                      </NavLink>
                    ))}
                  </div>
                </div>

                {/* Account & Admin List */}
                <div className="space-y-1.5">
                  <p className="px-1 text-[11px] font-bold uppercase tracking-wider text-muted">
                    Account{isAdmin ? ' & Administration' : ''}
                  </p>
                  <div className="divide-y divide-line/60 overflow-hidden rounded-2xl border border-line/80 bg-surface/90 dark:divide-onPrimary/10 dark:border-onPrimary/12 dark:bg-surface2/70">
                    {isAdmin ? (
                      <NavLink
                        to="/admin"
                        onClick={() => setMoreOpen(false)}
                        className="flex min-h-[52px] items-center justify-between gap-3 px-4 py-2.5 text-sm font-semibold text-fg transition-colors hover:bg-surface2"
                      >
                        <span className="flex items-center gap-3">
                          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-highlightYellow/20 text-highlightYellowText dark:text-highlightYellow">
                            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                          </span>
                          <span>Admin Console</span>
                        </span>
                        <ChevronRight className="h-4 w-4 text-muted" aria-hidden="true" />
                      </NavLink>
                    ) : null}

                    {experience.nav.accountNav.map(({ to, label, icon: Icon }) => (
                      <NavLink
                        key={to}
                        to={path(to)}
                        onClick={() => setMoreOpen(false)}
                        className="flex min-h-[52px] items-center justify-between gap-3 px-4 py-2.5 text-sm font-semibold text-fg transition-colors hover:bg-surface2"
                      >
                        <span className="flex items-center gap-3">
                          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-surface2 text-fg dark:bg-onPrimary/10 dark:text-onPrimary">
                            <Icon className="h-4 w-4" aria-hidden="true" />
                          </span>
                          <span>{label}</span>
                        </span>
                        <ChevronRight className="h-4 w-4 text-muted" aria-hidden="true" />
                      </NavLink>
                    ))}
                  </div>
                </div>

                {/* User Summary + Sign Out */}
                {user ? (
                  <div className="flex items-center justify-between gap-3 rounded-2xl border border-line/80 bg-surface/90 px-3.5 py-2.5 dark:border-onPrimary/12 dark:bg-surface2/70">
                    <NavLink
                      to={path('/profile')}
                      onClick={() => setMoreOpen(false)}
                      className="flex min-w-0 flex-1 items-center gap-3"
                    >
                      <Avatar
                        name={user.name}
                        src={user.avatarUrl}
                        size="sm"
                        className="h-9 w-9 ring-2 ring-highlightYellow"
                      />
                      <div className="min-w-0">
                        <p className="flex items-center gap-1 text-sm font-bold text-fg">
                          <span className="truncate">{user.name}</span>
                          {user.emailVerified ? <VerifiedBadge className="h-3.5 w-3.5" /> : null}
                        </p>
                        <p className="truncate text-xs text-muted">{user.email}</p>
                      </div>
                    </NavLink>
                    <button
                      type="button"
                      onClick={() => void handleLogout()}
                      aria-label="Log out"
                      className="inline-flex h-11 items-center gap-1.5 rounded-xl border border-danger/30 bg-danger/10 px-3 text-xs font-semibold text-danger transition-colors hover:bg-danger/15"
                    >
                      <LogOut className="h-4 w-4" aria-hidden="true" />
                      <span>Sign out</span>
                    </button>
                  </div>
                ) : null}
              </div>
            </motion.div>
          </div>
        ) : null}
      </AnimatePresence>
    </>
  );
}
