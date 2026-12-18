import { CalendarCheck, CalendarDays } from 'lucide-react';
import { NavLink, useLocation } from 'react-router-dom';
import { useAppPath } from '../../app/basePath';
import { cn } from '../../design';

export function PlannerSectionNav({ base = '' }: { base?: string }) {
  const path = useAppPath();
  const { pathname } = useLocation();
  const relPath = base && pathname.startsWith(base) ? pathname.slice(base.length) || '/' : pathname;

  const tabs = [
    { to: '/planner', label: 'Study Planner & Tasks', icon: CalendarCheck },
    { to: '/timetable', label: 'Timetable', icon: CalendarDays },
  ];

  return (
    <nav
      aria-label="Planner sections"
      className="mb-5 flex items-center gap-1.5 overflow-x-auto pb-1"
    >
      {tabs.map((tab) => {
        const Icon = tab.icon;
        const active = relPath === tab.to || relPath.startsWith(`${tab.to}/`);
        return (
          <NavLink
            key={tab.to}
            to={path(tab.to)}
            className={cn(
              'inline-flex min-h-[40px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors',
              active
                ? 'bg-primary-900 text-onPrimary shadow-sm dark:bg-highlightYellow dark:text-onYellow'
                : 'border border-line bg-surface text-muted hover:bg-surface2 hover:text-fg',
            )}
          >
            <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{tab.label}</span>
          </NavLink>
        );
      })}
    </nav>
  );
}
