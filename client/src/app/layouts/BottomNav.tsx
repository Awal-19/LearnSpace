import { useEffect, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { cn, motion, MOTION_SPRING, useReducedMotion } from '../../design';
import { useAppPath } from '../basePath';
import { useExperience } from '../experience';
import { isNavItemActive } from './nav';

/** Mobile five-item bottom bar: Home, Learning, Community, Ask AWAL, Planner. */
export function BottomNav({ base = '' }: { base?: string }) {
  const path = useAppPath();
  const experience = useExperience();
  const { pathname } = useLocation();
  const reduced = useReducedMotion();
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

  const relPath = base && pathname.startsWith(base) ? pathname.slice(base.length) || '/' : pathname;

  return (
    <nav
      aria-label="Mobile navigation"
      className={cn(
        'glass-shell fixed inset-x-0 bottom-0 z-30 border-t shadow-[0_-6px_24px_-8px_rgba(11,14,20,0.12)] transition-transform duration-150 lg:hidden',
        keyboardOpen ? 'pointer-events-none translate-y-full' : 'translate-y-0',
      )}
      style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
    >
      <ul className="mx-auto flex h-16 max-w-lg items-stretch justify-around px-1.5">
        {experience.nav.bottomNav.map((item) => {
          const Icon = item.icon;
          const active = isNavItemActive(item, relPath);
          return (
            <li key={item.to} className="min-w-0 flex-1">
              <NavLink
                to={path(item.to)}
                end={item.end}
                className={cn(
                  'relative flex h-full min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-[11px] font-semibold transition-colors duration-fast ease-soft',
                  active
                    ? 'text-fg dark:text-onPrimary'
                    : 'text-muted hover:text-fg dark:hover:text-onPrimary',
                )}
              >
                <span
                  className={cn(
                    'relative flex h-7 w-12 items-center justify-center rounded-full transition-colors duration-fast',
                    active ? 'text-onYellow dark:text-highlightYellow' : 'text-muted',
                  )}
                >
                  {active ? (
                    <motion.span
                      layoutId="mobile-bottom-nav-pill"
                      transition={reduced ? { duration: 0.08 } : MOTION_SPRING}
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 rounded-full bg-highlightYellow shadow-sm dark:border dark:border-onPrimary/22 dark:bg-onPrimary/[0.16]"
                    />
                  ) : null}
                  <Icon className="relative z-10 h-[18px] w-[18px]" aria-hidden="true" />
                </span>
                <span className="max-w-full truncate leading-tight">{item.label}</span>
              </NavLink>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
