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
import { useLocation } from 'react-router-dom';
import { useAuth } from './AuthContext';
import {
  FALLBACK_CATEGORY_CONFIGS,
  INSTITUTION_CATEGORIES,
  type InstitutionCategory,
} from './institutionCatalog';

export type LearnerExperienceType = InstitutionCategory;

export interface ExperienceNavSubItem {
  to: string;
  label: string;
  icon: LucideIcon;
  end?: boolean;
}

export interface ExperienceNavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  end?: boolean;
  matchPrefixes?: string[];
  excludePrefixes?: string[];
  children?: ExperienceNavSubItem[];
}

export interface ExperienceConfig {
  learnerType: LearnerExperienceType;
  isShs: boolean;
  workspaceTagline: string;
  labels: {
    home: string;
    courseSingular: string;
    coursePlural: string;
    courseLower: string;
    coursePluralLower: string;
    courseHub: string;
    teacher: string;
    term: string;
    termOptions: readonly string[];
    level: string;
    levelOptions: readonly string[];
    slides: string;
    courseNotes: string;
    examPrep: string;
    recommendedResources: string;
    institution: string;
    studentId: string;
    aiQuizMe: string;
  };
  features: {
    showGpa: boolean;
    showCourseCode: boolean;
    showCreditHours: boolean;
    showUniversityTimetable: boolean;
    showCommunity: boolean;
  };
  nav: {
    mainNav: ExperienceNavItem[];
    bottomNav: ExperienceNavItem[];
    accountNav: ExperienceNavItem[];
  };
  aiQuickActions: ReadonlyArray<{
    id: 'explain_simple' | 'example' | 'quiz_me' | 'summarize';
    label: string;
  }>;
}

const ACCOUNT_NAV: ExperienceNavItem[] = [
  { to: '/profile', label: 'Profile', icon: User },
  { to: '/settings', label: 'Settings', icon: Settings },
];

const TERTIARY_NAV: ExperienceConfig['nav'] = {
  mainNav: [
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
      children: ACCOUNT_NAV,
    },
  ],
  bottomNav: [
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
  ],
  accountNav: ACCOUNT_NAV,
};

const TERTIARY_QUICK_ACTIONS: ExperienceConfig['aiQuickActions'] = [
  { id: 'explain_simple', label: 'Explain simply' },
  { id: 'example', label: 'Give an example' },
  { id: 'quiz_me', label: 'Quiz me' },
  { id: 'summarize', label: 'Summarize' },
];

function buildTertiaryExperience(
  learnerType: Exclude<LearnerExperienceType, 'shs'>,
  workspaceTagline: string,
  extraLabels?: Partial<ExperienceConfig['labels']>,
): ExperienceConfig {
  const cat = FALLBACK_CATEGORY_CONFIGS[learnerType];
  return {
    learnerType,
    isShs: false,
    workspaceTagline,
    labels: {
      home: 'Dashboard',
      courseSingular: 'Course',
      coursePlural: 'Courses',
      courseLower: 'course',
      coursePluralLower: 'courses',
      courseHub: 'Open course hub',
      teacher: 'Lecturer',
      term: cat.periodLabel,
      termOptions: cat.defaultPeriods,
      level: cat.levelLabel,
      levelOptions: cat.defaultLevels,
      slides: 'Lecture Slides',
      courseNotes: 'Course Notes',
      examPrep: 'Exams',
      recommendedResources: 'Recommended course resources',
      institution: cat.institutionLabel,
      studentId: cat.studentIdLabel,
      aiQuizMe: 'Quiz me',
      ...extraLabels,
    },
    features: {
      showGpa: cat.showGpa,
      showCourseCode: cat.showCourseCode,
      showCreditHours: cat.showCreditHours,
      showUniversityTimetable: true,
      showCommunity: true,
    },
    nav: TERTIARY_NAV,
    aiQuickActions: TERTIARY_QUICK_ACTIONS,
  };
}

export const EXPERIENCE_CONFIG: Record<LearnerExperienceType, ExperienceConfig> = {
  university: buildTertiaryExperience('university', 'AI Study Workspace', { termOptions: [] }),
  teacher_training: buildTertiaryExperience('teacher_training', 'Teacher Education Workspace', {
    teacher: 'Tutor / Lecturer',
  }),
  nursing_training: buildTertiaryExperience('nursing_training', 'Nursing & Clinical Study Space', {
    teacher: 'Nurse Educator / Preceptor',
    slides: 'Lecture & Clinical Handouts',
  }),
  midwifery_training: buildTertiaryExperience(
    'midwifery_training',
    'Midwifery & Maternal Health Space',
    {
      teacher: 'Midwifery Educator / Preceptor',
      slides: 'Lecture & Clinical Handouts',
    },
  ),
  health_training: buildTertiaryExperience('health_training', 'Health Sciences Study Space', {
    teacher: 'Tutor / Clinical Instructor',
  }),
  other_college: buildTertiaryExperience('other_college', 'College & Professional Study Space'),
  shs: {
    learnerType: 'shs',
    isShs: true,
    workspaceTagline: 'SHS & WASSCE Study Space',
    labels: {
      home: 'Home',
      courseSingular: 'Subject',
      coursePlural: 'Subjects',
      courseLower: 'subject',
      coursePluralLower: 'subjects',
      courseHub: 'Open subject hub',
      teacher: 'Teacher',
      term: 'Term',
      termOptions: ['Term 1', 'Term 2', 'Term 3'],
      level: 'SHS Year',
      levelOptions: ['SHS 1', 'SHS 2', 'SHS 3'],
      slides: 'Class notes and handouts',
      courseNotes: 'Subject notes',
      examPrep: 'Exam Prep (WASSCE)',
      recommendedResources: 'Recommended textbooks and revision resources',
      institution: 'School (optional)',
      studentId: 'Index / Student ID (optional)',
      aiQuizMe: 'Test me',
    },
    features: {
      showGpa: false,
      showCourseCode: false,
      showCreditHours: false,
      showUniversityTimetable: false,
      showCommunity: true,
    },
    nav: {
      mainNav: [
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
            '/focus',
            '/community/videos',
          ],
          children: [
            { to: '/courses', label: 'My Subjects', icon: BookMarked },
            { to: '/notes', label: 'My Notes', icon: BookOpen },
            { to: '/exams', label: 'Exam Prep (WASSCE)', icon: ClipboardCheck },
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
          children: ACCOUNT_NAV,
        },
      ],
      bottomNav: [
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
      ],
      accountNav: ACCOUNT_NAV,
    },
    aiQuickActions: [
      { id: 'explain_simple', label: 'Explain simply' },
      { id: 'example', label: 'Give an example' },
      { id: 'quiz_me', label: 'Test me' },
      { id: 'summarize', label: 'Summarize' },
    ],
  },
};

export function useExperience(): ExperienceConfig {
  const { user } = useAuth();
  const { search } = useLocation();
  const isAdmin = user?.role === 'admin' || user?.role === 'super_admin';
  const previewParam = isAdmin ? new URLSearchParams(search).get('preview') : null;
  const effectiveType: LearnerExperienceType =
    previewParam && (INSTITUTION_CATEGORIES as readonly string[]).includes(previewParam)
      ? (previewParam as LearnerExperienceType)
      : user?.learnerType &&
          (INSTITUTION_CATEGORIES as readonly string[]).includes(user.learnerType)
        ? user.learnerType
        : 'university';
  return EXPERIENCE_CONFIG[effectiveType];
}
