import { EXPERIENCE_CONFIG, type ExperienceConfig } from '../experience';
import {
  Award,
  BookMarked,
  BookOpen,
  CalendarCheck,
  CalendarDays,
  ClipboardCheck,
  Compass,
  Film,
  GraduationCap,
  Home,
  MessageSquare,
  MoreHorizontal,
  Settings,
  Timer,
  User,
  UserCheck,
  Users,
  type LucideIcon,
} from 'lucide-react';

export interface NavSubItem {
  to: string;
  label: string;
  icon: LucideIcon;
  end?: boolean;
}

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  /** Match only the exact path (needed for "/"). */
  end?: boolean;
  /** Path prefixes that belong to this section for active-state highlighting. */
  matchPrefixes?: string[];
  /** Path prefixes excluded from matching this section (e.g. /community/videos belongs to Learning). */
  excludePrefixes?: string[];
  /** Collapsible secondary links under this main section. */
  children?: NavSubItem[];
}

export function isNavItemActive(item: NavItem, relPath: string): boolean {
  if (item.excludePrefixes?.some((p) => relPath === p || relPath.startsWith(`${p}/`))) {
    return false;
  }
  if (item.end) {
    return relPath === item.to;
  }
  if (item.matchPrefixes && item.matchPrefixes.length > 0) {
    return item.matchPrefixes.some((p) => relPath === p || relPath.startsWith(`${p}/`));
  }
  return relPath === item.to || relPath.startsWith(`${item.to}/`);
}

export function isLearningRoute(relPath: string): boolean {
  return (
    relPath === '/learning' ||
    relPath.startsWith('/learning/') ||
    relPath === '/courses' ||
    relPath.startsWith('/courses/') ||
    relPath.startsWith('/subjects/') ||
    relPath === '/notes' ||
    relPath.startsWith('/notes/') ||
    relPath === '/exams' ||
    relPath.startsWith('/exams/') ||
    relPath === '/grades' ||
    relPath.startsWith('/grades/') ||
    relPath === '/focus' ||
    relPath.startsWith('/focus/') ||
    relPath === '/community/videos' ||
    relPath.startsWith('/community/videos/')
  );
}

export function isPlannerRoute(relPath: string): boolean {
  return (
    relPath === '/planner' ||
    relPath.startsWith('/planner/') ||
    relPath === '/timetable' ||
    relPath.startsWith('/timetable/')
  );
}

/** Sidebar / Drawer: six primary LearnSpace sections. */
export const MAIN_NAV: NavItem[] = [
  { to: '/', label: 'Home', icon: Home, end: true },
  {
    to: '/courses',
    label: 'Learning',
    icon: GraduationCap,
    matchPrefixes: [
      '/learning',
      '/courses',
      '/subjects',
      '/notes',
      '/exams',
      '/grades',
      '/focus',
      '/community/videos',
    ],
    children: [
      { to: '/courses', label: 'My Courses', icon: BookMarked },
      { to: '/notes', label: 'My Notes', icon: BookOpen },
      { to: '/exams', label: 'Exams & Assessments', icon: ClipboardCheck },
      { to: '/grades', label: 'Grades & Results', icon: Award },
      { to: '/focus', label: 'Focus Mode', icon: Timer },
      { to: '/learning/resources', label: 'Learning Resources', icon: Film },
    ],
  },
  {
    to: '/community',
    label: 'Community',
    icon: Users,
    matchPrefixes: ['/community'],
    excludePrefixes: ['/community/videos'],
    children: [
      { to: '/community', label: 'Community Feed', icon: Home, end: true },
      { to: '/community/discover', label: 'Discover Students', icon: Compass },
      { to: '/community/connections', label: 'My Connections', icon: UserCheck },
      { to: '/community/groups', label: 'Study Groups', icon: Users },
      { to: '/community/discussions', label: 'Discussions', icon: MessageSquare },
    ],
  },
  {
    to: '/assistant',
    label: 'Ask AWAL',
    icon: MessageSquare,
    matchPrefixes: ['/assistant', '/chat', '/documents', '/study'],
  },
  {
    to: '/planner',
    label: 'Planner',
    icon: CalendarCheck,
    matchPrefixes: ['/planner', '/timetable'],
    children: [
      { to: '/planner', label: 'Study Planner & Tasks', icon: CalendarCheck },
      { to: '/timetable', label: 'Timetable', icon: CalendarDays },
    ],
  },
  {
    to: '/more',
    label: 'More',
    icon: MoreHorizontal,
    matchPrefixes: ['/more', '/profile', '/settings', '/admin'],
    children: [
      { to: '/profile', label: 'Profile', icon: User },
      { to: '/settings', label: 'Settings', icon: Settings },
    ],
  },
];

export const ACCOUNT_NAV: NavItem[] = [
  { to: '/profile', label: 'Profile', icon: User },
  { to: '/settings', label: 'Settings', icon: Settings },
];

/** Mobile bottom bar: five primary destinations. */
export const BOTTOM_NAV: NavItem[] = [
  { to: '/', label: 'Home', icon: Home, end: true },
  {
    to: '/courses',
    label: 'Learning',
    icon: GraduationCap,
    matchPrefixes: [
      '/learning',
      '/courses',
      '/subjects',
      '/notes',
      '/exams',
      '/grades',
      '/focus',
      '/community/videos',
    ],
  },
  {
    to: '/community',
    label: 'Community',
    icon: Users,
    matchPrefixes: ['/community'],
    excludePrefixes: ['/community/videos'],
  },
  {
    to: '/assistant',
    label: 'Ask AWAL',
    icon: MessageSquare,
    matchPrefixes: ['/assistant', '/chat', '/documents', '/study'],
  },
  {
    to: '/planner',
    label: 'Planner',
    icon: CalendarCheck,
    matchPrefixes: ['/planner', '/timetable'],
  },
];

/** Page title lookup for the top bar. */
export function titleForPath(
  pathname: string,
  base: string,
  experience: ExperienceConfig = EXPERIENCE_CONFIG.university,
): string {
  const path = base && pathname.startsWith(base) ? pathname.slice(base.length) || '/' : pathname;
  if (
    path === '/assistant' ||
    path.startsWith('/assistant/') ||
    path === '/chat' ||
    path.startsWith('/chat/') ||
    path === '/documents' ||
    path.startsWith('/documents/') ||
    path === '/study' ||
    path.startsWith('/study/')
  ) {
    return 'Ask AWAL';
  }
  if (
    path === '/learning/resources' ||
    path.startsWith('/learning/resources/') ||
    path === '/community/videos' ||
    path.startsWith('/community/videos/')
  ) {
    return 'Learning Resources';
  }
  if (path === '/community/leaderboard') return 'Learning Progress';
  if (path === '/community/requests') return 'My Connections';

  const childItems = experience.nav.mainNav.flatMap((item) => item.children ?? []);
  const all = [
    ...childItems,
    ...experience.nav.mainNav,
    ...experience.nav.accountNav,
    ...experience.nav.bottomNav,
  ];
  const exact = all.find((item) => item.to === path);
  if (exact) return exact.label === 'Home' ? experience.labels.home : exact.label;
  const prefix = all.find((item) => item.to !== '/' && path.startsWith(`${item.to}/`));
  return prefix?.label ?? 'LearnSpace';
}
