import {
  Activity,
  ArrowLeft,
  BarChart3,
  Cpu,
  FileSearch,
  Film,
  GraduationCap,
  Headphones,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Menu,
  MessageSquareWarning,
  MoreHorizontal,
  Search,
  Settings,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../app/AuthContext';
import { ThemeToggle } from '../../app/ThemeToggle';
import {
  AnimatePresence,
  Avatar,
  Badge,
  BrandLogo,
  cn,
  drawerBackdropVariants,
  drawerPanelVariants,
  motion,
  PageTransition,
  useReducedMotion,
  VerifiedBadge,
} from '../../design';
import { AdminPageErrorBoundary } from './AdminPageErrorBoundary';

const ADMIN_NAV = [
  { to: '/admin', label: 'Overview', icon: LayoutDashboard, end: true, superOnly: false },
  { to: '/admin/users', label: 'Users', icon: Users, superOnly: false },
  { to: '/admin/ai-usage', label: 'AI Usage', icon: Cpu, superOnly: false },
  { to: '/admin/content', label: 'Content', icon: FileSearch, superOnly: false },
  { to: '/admin/learning', label: 'Learning', icon: GraduationCap, superOnly: false },
  { to: '/admin/videos', label: 'Videos', icon: Film, superOnly: false },
  { to: '/admin/live-rooms', label: 'Live Rooms', icon: Headphones, superOnly: false },
  { to: '/admin/shs', label: 'SHS & Safety', icon: ShieldCheck, superOnly: false },
  { to: '/admin/announcements', label: 'Announcements', icon: Megaphone, superOnly: false },
  { to: '/admin/feedback', label: 'Feedback', icon: MessageSquareWarning, superOnly: false },
  { to: '/admin/audit-log', label: 'Audit Log', icon: ShieldCheck, superOnly: false },
  { to: '/admin/system', label: 'System', icon: Activity, superOnly: false },
  { to: '/admin/settings', label: 'Settings', icon: Settings, superOnly: false },
  { to: '/admin/reports', label: 'Reports', icon: BarChart3, superOnly: false },
  { to: '/admin/team', label: 'Team / Admins', icon: Users, superOnly: true },
  { to: '/admin/platform-settings', label: 'Platform Policy', icon: ShieldCheck, superOnly: true },
];

export function AdminLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const reduced = useReducedMotion();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [quickSearch, setQuickSearch] = useState('');

  useEffect(() => {
    setSidebarOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!sidebarOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSidebarOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [sidebarOpen]);

  const activeNav =
    ADMIN_NAV.find((item) =>
      item.end ? location.pathname === item.to : location.pathname.startsWith(item.to),
    ) ?? ADMIN_NAV[0];

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (quickSearch.trim()) {
      navigate(`/admin/users?q=${encodeURIComponent(quickSearch.trim())}`);
    }
  };

  const handleBack = () => {
    if (typeof window !== 'undefined' && window.history.length > 1) {
      navigate(-1);
    } else {
      navigate('/');
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="rybw-canvas relative flex min-h-dvh w-full flex-col overflow-x-clip text-fg">
      <AnimatePresence>
        {sidebarOpen ? (
          <div
            className="fixed inset-0 z-50 flex"
            role="dialog"
            aria-modal="true"
            aria-label="Admin Console navigation"
          >
            <motion.button
              key="admin-drawer-backdrop"
              type="button"
              aria-label="Close admin menu"
              variants={drawerBackdropVariants}
              initial={reduced ? { opacity: 1 } : 'initial'}
              animate="animate"
              exit="exit"
              className="fixed inset-0 bg-primary-950/45 backdrop-blur-sm"
              onClick={() => setSidebarOpen(false)}
            />

            <motion.aside
              key="admin-drawer-panel"
              variants={drawerPanelVariants}
              initial={reduced ? { opacity: 0 } : 'initial'}
              animate="animate"
              exit="exit"
              className="glass-shell relative z-10 flex h-dvh w-[min(18.5rem,86vw)] flex-col overflow-hidden border-r shadow-2xl"
            >
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -bottom-12 -left-10 z-0 hidden h-56 w-64 rounded-full opacity-30 blur-2xl dark:block"
                style={{
                  background:
                    'radial-gradient(circle, rgb(var(--color-yellow-400) / 0.26) 0%, rgb(var(--color-coral-500) / 0.2) 55%, transparent 78%)',
                }}
              />

              <div className="relative z-10 flex h-14 shrink-0 items-center justify-between border-b border-line/60 px-4 dark:border-onPrimary/12">
                <NavLink
                  to="/admin"
                  onClick={() => setSidebarOpen(false)}
                  aria-label="LearnSpace Admin Console"
                  className="transition-opacity hover:opacity-90"
                >
                  <BrandLogo variant="lockup" size="sm" subtitle="Admin Console" />
                </NavLink>
                <button
                  type="button"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-xl text-muted transition hover:bg-surface2 hover:text-fg dark:hover:bg-onPrimary/10"
                  onClick={() => setSidebarOpen(false)}
                  aria-label="Close admin menu"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="relative z-10 border-b border-line/60 px-3 py-2.5 md:hidden dark:border-onPrimary/12">
                <form
                  onSubmit={(e) => {
                    handleSearch(e);
                    setSidebarOpen(false);
                  }}
                  className="relative"
                >
                  <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted" />
                  <input
                    value={quickSearch}
                    onChange={(e) => setQuickSearch(e.target.value)}
                    placeholder="Search users by name or email…"
                    aria-label="Search users"
                    className="h-10 w-full rounded-xl border border-line bg-surface/85 pl-9 pr-3 text-base text-fg placeholder:text-[rgb(var(--color-placeholder))] focus:border-primary-500 focus:outline-none dark:bg-surface2/60 sm:text-xs"
                  />
                </form>
              </div>

              <nav
                aria-label="Admin navigation"
                className="relative z-10 flex-1 space-y-1 overflow-y-auto px-3 py-4"
              >
                <p className="px-3 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-muted/80">
                  Console
                </p>
                {ADMIN_NAV.filter((item) => !item.superOnly).map((item) => {
                  const Icon = item.icon;
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      end={item.end}
                      onClick={() => setSidebarOpen(false)}
                      className={({ isActive }) =>
                        cn(
                          'group relative flex items-center gap-3 rounded-2xl px-3 py-2 text-sm font-semibold transition-colors duration-fast ease-soft',
                          isActive
                            ? 'border border-[rgb(var(--color-input-border))] bg-surface font-bold text-fg shadow-sm dark:border-onPrimary/22 dark:bg-onPrimary/[0.15] dark:text-onPrimary'
                            : 'text-fg hover:bg-surface/75 hover:text-fg dark:text-muted dark:hover:bg-onPrimary/[0.08] dark:hover:text-onPrimary',
                        )
                      }
                    >
                      {({ isActive }) => (
                        <>
                          <span
                            className={cn(
                              'flex h-7 w-7 shrink-0 items-center justify-center rounded-xl transition-colors duration-fast',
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
                          <span className="truncate">{item.label}</span>
                        </>
                      )}
                    </NavLink>
                  );
                })}

                {user?.role === 'super_admin' ? (
                  <div className="pt-3">
                    <p className="px-3 pb-1.5 text-[10px] font-bold uppercase tracking-[0.08em] text-highlightYellowText dark:text-highlightYellow">
                      Super Admin
                    </p>
                    <div className="space-y-1">
                      {ADMIN_NAV.filter((item) => item.superOnly).map((item) => {
                        const Icon = item.icon;
                        return (
                          <NavLink
                            key={item.to}
                            to={item.to}
                            end={item.end}
                            onClick={() => setSidebarOpen(false)}
                            className={({ isActive }) =>
                              cn(
                                'group relative flex items-center gap-3 rounded-2xl px-3 py-2 text-sm font-medium transition-colors duration-fast ease-soft',
                                isActive
                                  ? 'border border-yellow-400/70 bg-surface/90 font-semibold text-fg shadow-sm dark:border-highlightYellow/45 dark:bg-onPrimary/[0.15] dark:text-onPrimary'
                                  : 'text-fg/85 hover:bg-surface/55 hover:text-fg dark:text-muted dark:hover:bg-highlightYellow/12 dark:hover:text-highlightYellow',
                              )
                            }
                          >
                            {({ isActive }) => (
                              <>
                                <span
                                  className={cn(
                                    'flex h-7 w-7 shrink-0 items-center justify-center rounded-xl transition-colors duration-fast',
                                    isActive
                                      ? 'bg-highlightYellow text-onYellow shadow-sm dark:bg-highlightYellow/20 dark:text-highlightYellow'
                                      : 'text-highlightYellowText dark:text-highlightYellow',
                                  )}
                                >
                                  <Icon
                                    className="h-4 w-4 shrink-0 transition-transform duration-fast group-hover:scale-105"
                                    aria-hidden="true"
                                  />
                                </span>
                                <span className="truncate">{item.label}</span>
                              </>
                            )}
                          </NavLink>
                        );
                      })}
                    </div>
                  </div>
                ) : null}
              </nav>

              <div className="relative z-10 space-y-1.5 border-t border-line/70 px-3 py-3">
                <NavLink
                  to="/"
                  className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium text-muted transition-colors hover:bg-surface2 hover:text-fg"
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  Student App
                </NavLink>
                {user ? (
                  <div
                    className={cn(
                      'flex items-center justify-between gap-2 rounded-xl border px-2.5 py-2',
                      user.role === 'super_admin'
                        ? 'border-yellow-400/60 bg-yellow-50/60 dark:border-yellow-400/30 dark:bg-yellow-400/10'
                        : 'border-line/70 bg-surface2/50',
                    )}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <Avatar name={user.name} src={user.avatarUrl} size="sm" />
                      <div className="min-w-0">
                        <p className="flex min-w-0 items-center gap-1 text-xs font-semibold text-fg">
                          <span className="truncate">{user.name}</span>
                          {user.emailVerified ? <VerifiedBadge className="h-3.5 w-3.5" /> : null}
                        </p>
                        {user.role === 'super_admin' ? (
                          <Badge tone="gold" className="mt-0.5 text-[10px]">
                            Super Admin
                          </Badge>
                        ) : (
                          <p className="truncate text-[11px] text-muted">Admin</p>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleLogout()}
                      aria-label="Log out"
                      title="Log out"
                      className="rounded-lg p-1.5 text-muted transition hover:bg-surface hover:text-danger"
                    >
                      <LogOut className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleLogout()}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium text-muted hover:bg-surface2 hover:text-danger"
                  >
                    <LogOut className="h-4 w-4" aria-hidden="true" />
                    Log out
                  </button>
                )}
              </div>
            </motion.aside>
          </div>
        ) : null}
      </AnimatePresence>

      <div className="relative z-10 flex min-h-dvh w-full min-w-0 flex-1 flex-col">
        <header
          className="glass-shell sticky top-0 z-30 flex min-h-[3.5rem] w-full min-w-0 items-center justify-between gap-2 border-b px-2.5 sm:gap-3 sm:px-5 lg:px-6"
          style={{ paddingTop: 'env(safe-area-inset-top)' }}
        >
          <div className="flex min-w-0 items-center gap-1.5 sm:gap-2.5">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-expanded={sidebarOpen}
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-line/80 bg-surface2/75 px-2.5 text-xs font-semibold text-fg transition-colors hover:border-primary-400/60 hover:bg-surface hover:text-primary-600 dark:border-onPrimary/14 dark:bg-onPrimary/[0.06] dark:text-onPrimary dark:hover:bg-onPrimary/12 sm:px-3"
              aria-label="Open admin menu"
            >
              <Menu className="h-4 w-4 shrink-0" />
              <span className="hidden sm:inline">Admin Menu</span>
            </button>

            <button
              type="button"
              onClick={handleBack}
              aria-label="Go back"
              title="Go back"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-fg transition-colors hover:bg-surface2 hover:text-primary-600 dark:text-onPrimary/85 dark:hover:bg-onPrimary/10 dark:hover:text-onPrimary"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            </button>

            <Link
              to="/"
              aria-label="Return to LearnSpace Dashboard"
              title="Return to LearnSpace Dashboard"
              className="inline-flex shrink-0 items-center transition-opacity hover:opacity-85"
            >
              <BrandLogo variant="mark" size="sm" />
            </Link>

            <h1 className="truncate font-display text-base font-bold tracking-tight text-primary-900 dark:text-onPrimary sm:text-lg">
              {activeNav?.label ?? 'Admin Console'}
            </h1>

            <form onSubmit={handleSearch} className="relative ml-2 hidden md:block">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted" />
              <input
                value={quickSearch}
                onChange={(e) => setQuickSearch(e.target.value)}
                placeholder="Search users by name or email…"
                className="w-64 rounded-full border border-line bg-surface/75 py-1.5 pl-9 pr-3 text-xs text-fg placeholder:text-[rgb(var(--color-placeholder))] transition-colors focus:border-primary-500 focus:bg-surface focus:outline-none dark:bg-surface2/50 lg:w-72"
              />
            </form>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <Link
              to="/"
              className="hidden h-8 items-center gap-1.5 rounded-full border border-line/80 bg-surface2/70 px-3 text-xs font-semibold text-fg transition-colors hover:border-primary-400/60 hover:bg-surface hover:text-primary-600 dark:border-onPrimary/14 dark:bg-onPrimary/[0.06] dark:text-onPrimary dark:hover:bg-onPrimary/12 xl:inline-flex"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Student App
            </Link>
            <ThemeToggle />
            <div className="glass-white flex items-center gap-2 rounded-full py-1 pl-1.5 pr-3 text-xs">
              {user ? (
                <Avatar
                  name={user.name}
                  src={user.avatarUrl}
                  size="sm"
                  className="h-7 w-7 ring-2 ring-highlightYellow"
                />
              ) : null}
              <span className="hidden font-medium text-fg sm:inline">{user?.name}</span>
              {user?.emailVerified ? (
                <VerifiedBadge
                  tooltipPlacement="bottom"
                  className="hidden h-3.5 w-3.5 sm:inline-flex"
                />
              ) : null}
              <Badge tone={user?.role === 'super_admin' ? 'gold' : 'whiteGlass'}>
                {user?.role === 'super_admin' ? 'Super Admin' : 'Admin'}
              </Badge>
            </div>
          </div>
        </header>

        <main className="w-full min-w-0 flex-1 px-3.5 py-4 pb-[calc(5.25rem+env(safe-area-inset-bottom))] sm:px-6 sm:py-5 lg:px-8 lg:pb-8">
          <PageTransition routeKey={location.pathname} className="w-full min-w-0">
            <AdminPageErrorBoundary key={location.pathname}>
              <Outlet />
            </AdminPageErrorBoundary>
          </PageTransition>
        </main>

        {/* Mobile Admin Bottom Navigation */}
        <nav
          aria-label="Admin mobile navigation"
          className="glass-shell fixed inset-x-0 bottom-0 z-30 border-t lg:hidden"
          style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
        >
          <ul className="mx-auto flex h-16 max-w-lg items-stretch justify-around px-1.5">
            {[
              { to: '/admin', label: 'Overview', icon: LayoutDashboard, end: true },
              { to: '/admin/users', label: 'Users', icon: Users, end: false },
              { to: '/admin/ai-usage', label: 'AI Usage', icon: Cpu, end: false },
              { to: '/admin/content', label: 'Content', icon: FileSearch, end: false },
            ].map(({ to, label, icon: Icon, end }) => (
              <li key={to} className="min-w-0 flex-1">
                <NavLink
                  to={to}
                  end={end}
                  className={({ isActive }) =>
                    cn(
                      'flex h-full min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-[11px] font-semibold transition-colors',
                      isActive ? 'text-fg dark:text-onPrimary' : 'text-muted hover:text-fg',
                    )
                  }
                >
                  {({ isActive }) => (
                    <>
                      <span
                        className={cn(
                          'flex h-7 w-11 items-center justify-center rounded-full transition-colors',
                          isActive
                            ? 'bg-highlightYellow text-onYellow shadow-sm dark:border dark:border-onPrimary/22 dark:bg-onPrimary/[0.16] dark:text-highlightYellow'
                            : '',
                        )}
                      >
                        <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
                      </span>
                      <span className="max-w-full truncate">{label}</span>
                    </>
                  )}
                </NavLink>
              </li>
            ))}
            <li className="min-w-0 flex-1">
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                aria-label="Open all admin sections"
                className={cn(
                  'flex h-full w-full min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-[11px] font-semibold transition-colors',
                  sidebarOpen ? 'text-fg dark:text-onPrimary' : 'text-muted hover:text-fg',
                )}
              >
                <span
                  className={cn(
                    'flex h-7 w-11 items-center justify-center rounded-full transition-colors',
                    sidebarOpen
                      ? 'bg-highlightYellow text-onYellow shadow-sm dark:bg-onPrimary/[0.16] dark:text-highlightYellow'
                      : '',
                  )}
                >
                  <MoreHorizontal className="h-[18px] w-[18px]" aria-hidden="true" />
                </span>
                <span>More</span>
              </button>
            </li>
          </ul>
        </nav>
      </div>
    </div>
  );
}
