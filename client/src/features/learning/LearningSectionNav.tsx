import { Award, BookMarked, BookOpen, ClipboardCheck, Film, Timer } from 'lucide-react';
import { NavLink, useLocation } from 'react-router-dom';
import { useAppPath } from '../../app/basePath';
import { useExperience } from '../../app/experience';
import { cn } from '../../design';

interface SectionTab {
  to: string;
  label: string;
  icon: typeof BookMarked;
  matchPrefixes: string[];
}

export function LearningSectionNav({ base = '' }: { base?: string }) {
  const path = useAppPath();
  const exp = useExperience();
  const { pathname } = useLocation();
  const relPath = base && pathname.startsWith(base) ? pathname.slice(base.length) || '/' : pathname;

  const tabs: SectionTab[] = [
    {
      to: '/courses',
      label: exp.isShs ? 'My Subjects' : 'My Courses',
      icon: BookMarked,
      matchPrefixes: ['/courses', '/subjects', '/learning'],
    },
    {
      to: '/notes',
      label: 'My Notes',
      icon: BookOpen,
      matchPrefixes: ['/notes'],
    },
    {
      to: '/exams',
      label: exp.isShs ? 'Exam Prep (WASSCE)' : 'Exams & Assessments',
      icon: ClipboardCheck,
      matchPrefixes: ['/exams'],
    },
    ...(exp.features.showGpa
      ? [
          {
            to: '/grades',
            label: 'Grades & Results',
            icon: Award,
            matchPrefixes: ['/grades'],
          },
        ]
      : []),
    {
      to: '/focus',
      label: 'Focus Mode',
      icon: Timer,
      matchPrefixes: ['/focus'],
    },
    {
      to: '/learning/resources',
      label: 'Learning Resources',
      icon: Film,
      matchPrefixes: ['/learning/resources', '/community/videos'],
    },
  ];

  return (
    <nav
      aria-label="Learning sections"
      className="mb-5 flex items-center gap-1.5 overflow-x-auto pb-1"
    >
      {tabs.map((tab) => {
        const Icon = tab.icon;
        const active =
          tab.to === '/courses'
            ? relPath === '/courses' ||
              relPath.startsWith('/courses/') ||
              relPath.startsWith('/subjects/') ||
              relPath === '/learning'
            : tab.matchPrefixes.some((p) => relPath === p || relPath.startsWith(`${p}/`));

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
