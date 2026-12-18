import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowRight,
  Award,
  BookOpen,
  CalendarClock,
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  Clock,
  FileText,
  Flame,
  GraduationCap,
  Layers,
  MapPin,
  MessageSquare,
  Timer,
  Trophy,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../app/AuthContext';
import { useAppPath } from '../../app/basePath';
import { useExperience } from '../../app/experience';
import { ShsDashboardPage } from '../shs/ShsDashboardPage';
import {
  AnimatedProgressBar,
  Avatar,
  Badge,
  Button,
  Card,
  ErrorState,
  GlassCard,
  Skeleton,
  StaggerContainer,
  StaggerItem,
  VerifiedBadge,
} from '../../design';
import { DEFAULT_SUBJECT_COLOR } from '../../design/palette';
import { request } from '../../lib/apiClient';
import { buildDashboardGreeting } from './greeting';
import {
  formatCountdownMinutes,
  formatMinutes,
  type TimetableType,
} from '../timetable/timetableApi';
import { EXAM_TYPE_LABELS, formatExamCountdown, type ExamType } from '../exams/examsApi';
import { getGpaOverview } from '../gpa/gpaApi';
import { ProgressAnalyticsSection } from './ProgressAnalyticsSection';

interface DashboardTask {
  id: string;
  title: string;
  dueAt: string | null;
  priority: 'low' | 'medium' | 'high';
  status: 'todo' | 'done';
}

interface DashboardClassSlot {
  id: string;
  courseId: string;
  courseName: string;
  courseCode: string | null;
  courseColor: string | null;
  lecturer: string | null;
  dayOfWeek: number;
  startMinute: number;
  endMinute: number;
  venue: string | null;
  type: TimetableType;
}

interface DashboardNextClass extends DashboardClassSlot {
  status: 'in_progress' | 'upcoming';
  startsInMinutes: number;
  endsInMinutes: number;
  dayOffset: number;
  dayLabel: string;
}

interface DashboardExamItem {
  id: string;
  courseId: string;
  courseName: string;
  courseCode: string | null;
  courseColor: string | null;
  title: string;
  examType: ExamType;
  startsAt: string;
  durationMinutes: number | null;
  venue: string | null;
  weightPercent: number | null;
  topics: string[];
}

interface DashboardResponse {
  greetingName: string;
  isFirstVisit?: boolean;
  lastLoginAt?: string | null;
  onboardingCompleted?: boolean;
  onboardingSteps?: {
    hasCourse: boolean;
    hasNote: boolean;
    hasDocument: boolean;
    hasChat: boolean;
    hasTask: boolean;
  };
  timezone?: string;
  todayTasks: DashboardTask[];
  overdueCount: number;
  upcoming: DashboardTask[];
  todayClasses?: DashboardClassSlot[];
  nextClass?: DashboardNextClass | null;
  upcomingExams?: DashboardExamItem[];
  nextExam?: DashboardExamItem | null;
  dueFlashcardsCount?: number;
  todayStudyHours?: number;
  todayTasksDoneCount?: number;
  stats: { streakDays: number; hoursLast7Days: number };
  recentConversations: Array<{ id: string; title: string; updatedAt: string }>;
  unreadNotifications: number;
  communitySummary?: {
    communitiesCount: number;
    recentPostsCount: number;
    unansweredQuestions: Array<{
      id: string;
      title: string;
      communityId: string;
      communityName: string;
    }>;
    myGroups: Array<{ id: string; name: string }>;
  };
}

export function DashboardPage() {
  const exp = useExperience();
  if (exp.isShs) {
    return <ShsDashboardPage />;
  }
  return <UniversityDashboardPage />;
}

function UniversityDashboardPage() {
  const { user, updateUser } = useAuth();
  const path = useAppPath();
  const qc = useQueryClient();
  const firstVisitAckedRef = useRef(false);
  const [onboardingHidden, setOnboardingHidden] = useState(false);

  const dashQuery = useQuery({
    queryKey: ['dashboard'],
    queryFn: () => request<DashboardResponse>('/dashboard'),
  });

  const gpaQuery = useQuery({
    queryKey: ['gpa', 'overview'],
    queryFn: () => getGpaOverview().catch(() => null),
    staleTime: 60_000,
    retry: false,
  });

  useEffect(() => {
    const data = dashQuery.data;
    if (!data || !data.isFirstVisit || firstVisitAckedRef.current) return;
    firstVisitAckedRef.current = true;
    void request<{ isFirstVisit: false; firstLoginAt: string; lastLoginAt: string }>(
      '/users/me/first-visit',
      {
        method: 'POST',
      },
    )
      .then(() => {
        if (user) {
          updateUser({ ...user, isFirstVisit: false });
        }
      })
      .catch(() => undefined);
  }, [dashQuery.data, updateUser, user]);

  if (dashQuery.isLoading) {
    return (
      <div className="mx-auto w-full max-w-7xl space-y-6">
        <Skeleton className="h-36 w-full rounded-2xl" />
        <div className="grid gap-4 sm:grid-cols-3">
          <Skeleton className="h-28 rounded-2xl" />
          <Skeleton className="h-28 rounded-2xl" />
          <Skeleton className="h-28 rounded-2xl" />
        </div>
        <div className="grid gap-6 md:grid-cols-2">
          <Skeleton className="h-64 rounded-2xl" />
          <Skeleton className="h-64 rounded-2xl" />
        </div>
      </div>
    );
  }

  if (dashQuery.isError || !dashQuery.data) {
    return (
      <ErrorState
        title="Could not load dashboard"
        message="Check your connection and try again."
        onRetry={() => void dashQuery.refetch()}
      />
    );
  }

  const data = dashQuery.data;
  const greetingInfo = buildDashboardGreeting({
    name: data.greetingName || user?.name,
    isFirstVisit: data.isFirstVisit ?? user?.isFirstVisit,
    lastLoginAt: data.lastLoginAt ?? user?.lastLoginAt ?? null,
  });
  const greeting = greetingInfo.heading;
  const doneToday = data.todayTasks.filter((t) => t.status === 'done').length;
  const totalToday = data.todayTasks.length;
  const todayTasksDone = data.todayTasksDoneCount ?? doneToday;
  const todayStudyHours = data.todayStudyHours ?? 0;
  const todayClasses = data.todayClasses ?? [];
  const nextClass = data.nextClass ?? null;
  const upcomingExams = data.upcomingExams ?? [];
  const nextExam = data.nextExam ?? upcomingExams[0] ?? null;
  const dueFlashcardsCount = data.dueFlashcardsCount ?? 0;

  const completeTask = async (id: string) => {
    await request(`/tasks/${id}`, { method: 'PATCH', body: { status: 'done' } });
    await qc.invalidateQueries({ queryKey: ['dashboard'] });
    await qc.invalidateQueries({ queryKey: ['tasks'] });
  };

  const quickTools = [
    {
      to: '/assistant',
      label: 'Assistant',
      desc: 'Chat with AWAL, study docs & practice',
      icon: MessageSquare,
      accent: 'bg-highlightYellow text-onYellow shadow-sm',
      bright: true,
    },
    {
      to: '/assistant?view=documents',
      label: 'Study from Docs',
      desc: 'Past questions, slides & practice sets',
      icon: FileText,
      accent: 'bg-primary-100 text-primary-700 dark:bg-primary-600/25 dark:text-primary-300',
      bright: false,
    },
    {
      to: '/notes',
      label: 'Course Notes',
      desc: 'Organize & search your lecture notes',
      icon: BookOpen,
      accent:
        'border border-line bg-surface text-primary-900 dark:border-onPrimary/25 dark:bg-onPrimary/15 dark:text-onPrimary',
      bright: true,
    },
    {
      to: '/assistant?view=flashcards',
      label: 'Flashcards & Quiz',
      desc: 'Active recall & spaced practice',
      icon: GraduationCap,
      accent: 'bg-primary-50 text-primary-600 dark:bg-primary-400/20 dark:text-primary-300',
      bright: false,
    },
    {
      to: '/planner',
      label: 'Study Planner',
      desc: 'Track deadlines & study tasks',
      icon: CalendarClock,
      accent:
        'bg-yellow-100 text-highlightYellowText dark:bg-highlightYellow/20 dark:text-highlightYellow',
      bright: false,
    },
    {
      to: '/focus',
      label: 'Focus Timer',
      desc: 'Deep work Pomodoro sessions',
      icon: Timer,
      accent: 'bg-coral-100 text-accentRed dark:bg-coral-500/22 dark:text-accentRed',
      bright: true,
    },
  ];

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-5 sm:gap-6">
      {/* Hero Welcome Banner */}
      <Card className="app-hero-glass specular-rim order-1 relative overflow-hidden rounded-[24px] p-4 sm:rounded-[28px] sm:p-7">
        {/* Soft curved translucent RYWB wave ribbons inside right edge */}
        <svg
          aria-hidden="true"
          viewBox="0 0 420 220"
          className="pointer-events-none absolute -right-4 -top-6 z-0 h-[230px] w-[420px] opacity-85 dark:opacity-35"
        >
          <defs>
            <linearGradient id="heroBannerWave" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="rgb(var(--color-primary-400))" stopOpacity="0.22" />
              <stop offset="52%" stopColor="rgb(var(--color-yellow-400))" stopOpacity="0.45" />
              <stop offset="100%" stopColor="rgb(var(--color-coral-500))" stopOpacity="0.32" />
            </linearGradient>
          </defs>
          <path d="M40,220 C120,125 225,135 280,0 L420,0 L420,220 Z" fill="url(#heroBannerWave)" />
          <path
            d="M145,220 C225,130 310,150 385,15 L420,15 L420,220 Z"
            fill="url(#heroBannerWave)"
          />
        </svg>

        <div className="relative z-10 flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-4">
            {user ? (
              <Link
                to={path('/profile')}
                aria-label="Open your profile"
                className="avatar-ring-rywb mt-1 hidden shrink-0 shadow-md transition-transform hover:scale-105 sm:inline-flex"
              >
                <Avatar
                  name={user.name}
                  src={user.avatarUrl}
                  size="lg"
                  className="h-14 w-14 text-lg ring-2 ring-surface dark:ring-primary-950"
                />
              </Link>
            ) : null}
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-1.5 rounded-full border border-yellow-400/60 bg-yellow-100/85 px-3 py-1 text-xs font-semibold text-highlightYellowText shadow-sm dark:border-highlightYellow/40 dark:bg-highlightYellow/15 dark:text-highlightYellow">
                <span>
                  {data.isFirstVisit ? 'Welcome to Your Workspace' : greetingInfo.timeGreeting}
                </span>
              </div>
              <h1 className="flex flex-wrap items-center gap-2 font-display text-2xl font-bold tracking-tight text-fg sm:text-3xl">
                <span>{greeting}</span>
                {user?.emailVerified ? <VerifiedBadge className="h-5 w-5" /> : null}
              </h1>
              <p className="max-w-xl text-sm text-muted">
                {data.isFirstVisit
                  ? greetingInfo.intro
                  : totalToday > 0
                    ? `You have ${totalToday} task${totalToday === 1 ? '' : 's'} scheduled today${data.overdueCount > 0 ? ` and ${data.overdueCount} overdue` : ''}.`
                    : greetingInfo.intro}
              </p>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2.5 sm:flex sm:flex-wrap sm:items-center sm:gap-3">
            <Link to={path('/assistant')} className="w-full sm:w-auto">
              <Button
                size="md"
                variant="yellow"
                className="min-h-[44px] w-full rounded-full px-4 text-xs sm:w-auto sm:px-5 sm:text-sm"
              >
                <MessageSquare className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="truncate">Open Assistant</span>
              </Button>
            </Link>
            <Link to={path('/focus')} className="w-full sm:w-auto">
              <Button
                size="md"
                variant="whiteOutline"
                className="min-h-[44px] w-full rounded-full px-4 text-xs sm:w-auto sm:px-5 sm:text-sm"
              >
                <Timer className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="truncate">Start Focus</span>
              </Button>
            </Link>
          </div>
        </div>
      </Card>

      {!data.onboardingCompleted && !onboardingHidden ? (
        <GlassCard className="order-3 space-y-4 sm:order-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-semibold text-fg">Getting started</h2>
              <p className="text-xs text-muted">
                Complete these quick steps to get the most out of LearnSpace.
              </p>
            </div>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setOnboardingHidden(true);
                void request('/users/me/onboarding-complete', { method: 'POST' })
                  .then(() => qc.invalidateQueries({ queryKey: ['dashboard'] }))
                  .catch(() => undefined);
              }}
            >
              Hide
            </Button>
          </div>
          <AnimatedProgressBar
            percent={
              ([
                Boolean(data.onboardingSteps?.hasCourse),
                Boolean(data.onboardingSteps?.hasNote),
                Boolean(data.onboardingSteps?.hasDocument),
                Boolean(data.onboardingSteps?.hasChat),
                Boolean(data.onboardingSteps?.hasTask),
              ].filter(Boolean).length /
                5) *
              100
            }
            label="Getting started progress"
            barClassName="bg-highlightYellow"
          />
          <StaggerContainer className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
            {(
              [
                ...(user && !user.programme && !user.institutionName
                  ? ([['Complete your academic profile', '/profile', false]] as const)
                  : []),
                ['Add a course', '/courses', Boolean(data.onboardingSteps?.hasCourse)],
                ['Create your first note', '/notes', Boolean(data.onboardingSteps?.hasNote)],
                [
                  'Upload a document',
                  '/assistant?view=documents',
                  Boolean(data.onboardingSteps?.hasDocument),
                ],
                ['Ask AWAL a question', '/assistant', Boolean(data.onboardingSteps?.hasChat)],
                ['Plan a task', '/planner', Boolean(data.onboardingSteps?.hasTask)],
              ] as const
            ).map(([label, to, done]) => (
              <StaggerItem key={label}>
                <Link
                  to={path(to)}
                  className={`flex items-center gap-2.5 rounded-2xl border px-3.5 py-2.5 text-xs font-medium transition-[transform,border-color,box-shadow] duration-fast hover:-translate-y-0.5 ${
                    done
                      ? 'border-yellow-400/65 bg-yellow-100/80 text-highlightYellowText shadow-sm dark:border-highlightYellow/50 dark:bg-highlightYellow/15 dark:text-highlightYellow'
                      : 'liquid-glass-subcard text-fg hover:border-primary-400 dark:text-onPrimary dark:hover:border-onPrimary/40'
                  }`}
                >
                  <CheckCircle2
                    className={`h-4 w-4 shrink-0 ${
                      done
                        ? 'text-yellow-600 dark:text-highlightYellow'
                        : 'text-muted/70 dark:text-onPrimary/65'
                    }`}
                    aria-hidden="true"
                  />
                  <span>{label}</span>
                </Link>
              </StaggerItem>
            ))}
          </StaggerContainer>
        </GlassCard>
      ) : null}

      {/* Daily Summary Card (2-column grid on mobile, 5-column on desktop) */}
      <GlassCard className="order-4 space-y-4 p-4 sm:order-3 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-fg">Daily summary</h2>
            <p className="text-xs text-muted">
              Today&apos;s snapshot across study hours, tasks, flashcards, classes, and exams
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Badge tone="sunrise">
              <Flame className="mr-1 h-3 w-3" aria-hidden="true" />
              {data.stats.streakDays}d streak
            </Badge>
            <Badge tone="whiteGlass">{data.stats.hoursLast7Days}h in 7d</Badge>
          </div>
        </div>

        <StaggerContainer className="grid grid-cols-2 gap-3 sm:gap-3.5 lg:grid-cols-5">
          {/* 1. Hours studied = Blue */}
          <StaggerItem className="flex">
            <Link
              to={path('/focus')}
              className="liquid-glass-subcard flex-1 rounded-2xl p-3.5 transition-[transform,border-color,box-shadow] duration-fast hover:-translate-y-0.5 hover:border-primary-400 hover:shadow-md sm:p-4"
            >
              <div className="flex items-center justify-between text-xs text-muted">
                <span>Hours studied</span>
                <span className="flex h-8 w-8 items-center justify-center rounded-full border border-primary-300/60 bg-primary-100 text-primary-700 dark:border-primary-500/40 dark:bg-primary-600/25 dark:text-primary-300">
                  <Clock className="h-4 w-4" aria-hidden="true" />
                </span>
              </div>
              <p className="mt-2 font-display text-xl font-bold text-fg tabular-nums">
                {todayStudyHours}h today
              </p>
              <p className="mt-0.5 text-[11px] text-muted">
                {data.stats.hoursLast7Days}h over 7 days
              </p>
            </Link>
          </StaggerItem>

          {/* 2. Tasks done = Sun Yellow + brighter white-tinted glass */}
          <StaggerItem className="flex">
            <Link
              to={path('/planner')}
              className="glass-white flex-1 rounded-2xl p-4 transition-[transform,border-color,box-shadow] duration-fast hover:-translate-y-0.5 hover:border-highlightYellow hover:shadow-md"
            >
              <div className="flex items-center justify-between text-xs text-muted">
                <span>Tasks done</span>
                <span className="flex h-8 w-8 items-center justify-center rounded-full border border-yellow-400/50 bg-highlightYellow text-onYellow shadow-sm">
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                </span>
              </div>
              <p className="mt-2 font-display text-xl font-bold text-fg tabular-nums">
                {todayTasksDone} done
              </p>
              <p className="mt-0.5 text-[11px] text-muted">
                {totalToday} open today
                {data.overdueCount > 0 ? (
                  <span className="font-semibold text-accentRed"> · {data.overdueCount} due</span>
                ) : null}
              </p>
              {totalToday + todayTasksDone > 0 ? (
                <AnimatedProgressBar
                  percent={(todayTasksDone / Math.max(1, totalToday + todayTasksDone)) * 100}
                  label="Daily task completion"
                  className="mt-2 h-1.5"
                  barClassName="bg-highlightYellow"
                />
              ) : null}
            </Link>
          </StaggerItem>

          {/* 3. Due flashcards = Sky Blue */}
          <StaggerItem className="flex">
            <Link
              to={path('/assistant?view=flashcards')}
              className="liquid-glass-subcard flex-1 rounded-2xl p-4 transition-[transform,border-color,box-shadow] duration-fast hover:-translate-y-0.5 hover:border-primary-400 hover:shadow-md"
            >
              <div className="flex items-center justify-between text-xs text-muted">
                <span>Due flashcards</span>
                <span className="flex h-8 w-8 items-center justify-center rounded-full border border-primary-300/60 bg-primary-50 text-primary-600 dark:border-primary-400/40 dark:bg-primary-400/20 dark:text-primary-300">
                  <Layers className="h-4 w-4" aria-hidden="true" />
                </span>
              </div>
              <p className="mt-2 font-display text-xl font-bold text-fg tabular-nums">
                {dueFlashcardsCount} due
              </p>
              <p
                className={`mt-0.5 text-[11px] font-medium ${
                  dueFlashcardsCount > 0
                    ? 'text-accentRed'
                    : 'text-primary-600 dark:text-primary-400'
                }`}
              >
                {dueFlashcardsCount > 0 ? 'Review queue →' : 'Caught up'}
              </p>
            </Link>
          </StaggerItem>

          {/* 4. Next class = Crisp White badge + brighter white-tinted glass */}
          <StaggerItem className="flex">
            <Link
              to={path('/timetable')}
              className="glass-white flex-1 rounded-2xl p-4 transition-[transform,border-color,box-shadow] duration-fast hover:-translate-y-0.5 hover:border-primary-400 hover:shadow-md"
            >
              <div className="flex items-center justify-between text-xs text-muted">
                <span>Next class</span>
                <span className="flex h-8 w-8 items-center justify-center rounded-full border border-line bg-surface text-primary-900 shadow-sm dark:border-onPrimary/30 dark:bg-onPrimary/18 dark:text-onPrimary">
                  <CalendarDays className="h-4 w-4" aria-hidden="true" />
                </span>
              </div>
              <p className="mt-2 truncate text-sm font-bold text-fg">
                {nextClass
                  ? nextClass.courseCode
                    ? `${nextClass.courseCode} · ${nextClass.courseName}`
                    : nextClass.courseName
                  : 'No upcoming class'}
              </p>
              <p className="mt-0.5 truncate text-[11px] text-muted">
                {nextClass
                  ? nextClass.status === 'in_progress'
                    ? `In progress · ends ${formatMinutes(nextClass.endMinute)}`
                    : `${nextClass.dayLabel} · ${formatMinutes(nextClass.startMinute)}`
                  : 'Add classes in Timetable'}
              </p>
            </Link>
          </StaggerItem>

          {/* 5. Next exam = Coral Red */}
          <StaggerItem className="col-span-2 flex lg:col-span-1">
            <Link
              to={path('/exams')}
              className="liquid-glass-subcard flex-1 rounded-2xl border-coral-300/75 bg-coral-50/45 p-4 transition-[transform,border-color,box-shadow] duration-fast hover:-translate-y-0.5 hover:border-coral-400 hover:shadow-md dark:border-coral-500/35 dark:bg-gradient-to-b dark:from-coral-500/[0.08] dark:to-transparent"
            >
              <div className="flex items-center justify-between text-xs text-muted">
                <span>Next exam</span>
                <span className="flex h-8 w-8 items-center justify-center rounded-full border border-coral-400/50 bg-accentRedFill text-onPrimary shadow-sm">
                  <CalendarClock className="h-4 w-4" aria-hidden="true" />
                </span>
              </div>
              <p className="mt-2 truncate text-sm font-bold text-fg">
                {nextExam ? nextExam.title : 'No upcoming exam'}
              </p>
              <p className="mt-0.5 truncate text-[11px] font-medium text-accentRed">
                {nextExam
                  ? `${formatExamCountdown(nextExam.startsAt).label}${nextExam.courseCode ? ` · ${nextExam.courseCode}` : ''}`
                  : 'Schedule exams'}
              </p>
            </Link>
          </StaggerItem>
        </StaggerContainer>
      </GlassCard>

      {/* Progress Analytics (date range filter, charts, best study hours, weak topics) */}
      <div className="order-5 sm:order-4">
        <ProgressAnalyticsSection />
      </div>

      {/* Next Class & Today's Schedule */}
      <Card className="order-6 space-y-4 p-4 sm:order-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary-600/10 text-primary-600 dark:bg-primary-500/15 dark:text-primary-400">
              <CalendarDays className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-base font-semibold text-fg">
                Next class &amp; today&apos;s schedule
              </h2>
              {data.timezone ? (
                <p className="text-[11px] text-muted">Shown in {data.timezone}</p>
              ) : null}
            </div>
          </div>
          <Link
            to={path('/timetable')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-primary-600 hover:underline dark:text-primary-400"
          >
            Open timetable
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>

        <div className="grid gap-5 lg:grid-cols-[1.05fr_1fr]">
          {/* Next class spotlight (frosted white-glass, no left-edge bar) */}
          <div className="glass-white flex flex-col justify-between rounded-2xl p-4">
            {nextClass ? (
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                    Next class
                  </span>
                  <Badge tone={nextClass.status === 'in_progress' ? 'success' : 'primary'}>
                    {nextClass.status === 'in_progress'
                      ? `In progress · ends ${formatMinutes(nextClass.endMinute)}`
                      : nextClass.dayOffset === 0
                        ? `Starts ${formatCountdownMinutes(nextClass.startsInMinutes)}`
                        : `${nextClass.dayLabel} · ${formatMinutes(nextClass.startMinute)}`}
                  </Badge>
                </div>

                <div>
                  <Link
                    to={path(`/courses/${nextClass.courseId}`)}
                    className="inline-flex flex-wrap items-center gap-2 font-display text-lg font-bold text-fg transition-colors hover:text-primary-600 dark:hover:text-primary-400"
                  >
                    <span
                      aria-hidden="true"
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: nextClass.courseColor ?? DEFAULT_SUBJECT_COLOR }}
                    />
                    {nextClass.courseCode ? <span>{nextClass.courseCode} ·</span> : null}
                    <span>{nextClass.courseName}</span>
                  </Link>
                  <div className="mt-1.5 flex flex-wrap items-center gap-3 text-xs text-muted">
                    <span className="inline-flex items-center gap-1 font-medium text-fg tabular-nums">
                      <Clock className="h-3.5 w-3.5 text-primary-600 dark:text-primary-400" />
                      {formatMinutes(nextClass.startMinute)} – {formatMinutes(nextClass.endMinute)}
                    </span>
                    <Badge tone="neutral">
                      {nextClass.type.charAt(0).toUpperCase() + nextClass.type.slice(1)}
                    </Badge>
                    {nextClass.venue ? (
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                        {nextClass.venue}
                      </span>
                    ) : null}
                  </div>
                </div>
              </div>
            ) : (
              <div className="py-2 text-center sm:text-left">
                <p className="text-sm font-medium text-fg">No upcoming classes yet</p>
                <p className="mt-1 text-xs text-muted">
                  Add lectures, labs, or tutorials in Timetable to get countdowns and reminders.
                </p>
                <Link
                  to={path('/timetable')}
                  className="mt-2.5 inline-block text-xs font-semibold text-primary-600 hover:underline dark:text-primary-400"
                >
                  Set up weekly timetable
                </Link>
              </div>
            )}
          </div>

          {/* Today's schedule list */}
          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">
              Today&apos;s classes ({todayClasses.length})
            </p>
            {todayClasses.length === 0 ? (
              <div className="rounded-xl border border-dashed border-line bg-surface2/30 p-4 text-center text-xs text-muted">
                No classes scheduled for today.
              </div>
            ) : (
              <div className="divide-y divide-line/80 rounded-xl border border-line/80 bg-surface px-3">
                {todayClasses.map((slot) => {
                  const isHighlighted =
                    nextClass !== null && nextClass.id === slot.id && nextClass.dayOffset === 0;
                  return (
                    <div
                      key={slot.id}
                      className="flex items-center justify-between gap-3 py-2.5 text-xs"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span
                          aria-hidden="true"
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: slot.courseColor ?? DEFAULT_SUBJECT_COLOR }}
                        />
                        <Link
                          to={path(`/courses/${slot.courseId}`)}
                          className={`truncate font-medium hover:text-primary-600 ${
                            isHighlighted
                              ? 'text-primary-700 dark:text-primary-300 font-semibold'
                              : 'text-fg'
                          }`}
                        >
                          {slot.courseCode
                            ? `${slot.courseCode} · ${slot.courseName}`
                            : slot.courseName}
                        </Link>
                      </div>
                      <div className="flex shrink-0 items-center gap-2 text-muted tabular-nums">
                        {slot.venue ? <span className="hidden sm:inline">{slot.venue}</span> : null}
                        <span className="font-medium text-fg">
                          {formatMinutes(slot.startMinute)}–{formatMinutes(slot.endMinute)}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </Card>

      {/* Exam Countdowns */}
      <Card className="order-7 space-y-4 p-4 sm:order-6 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-coral-100 text-accentRed dark:bg-coral-500/20 dark:text-accentRed">
              <CalendarClock className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-base font-semibold text-fg">Upcoming exam countdowns</h2>
              <p className="text-[11px] text-muted">
                Track exam dates and build AI revision schedules into your Planner
              </p>
            </div>
          </div>
          <Link
            to={path('/exams')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-primary-600 hover:underline dark:text-primary-400"
          >
            Open exams &amp; revision
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>

        {upcomingExams.length === 0 ? (
          <div className="rounded-xl border border-dashed border-line bg-surface2/30 p-4 text-center text-xs text-muted">
            No upcoming exams scheduled.{' '}
            <Link
              to={path('/exams')}
              className="font-semibold text-primary-600 hover:underline dark:text-primary-400"
            >
              Add an exam date
            </Link>
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {upcomingExams.map((ex) => {
              const cd = formatExamCountdown(ex.startsAt);
              const accent = ex.courseColor ?? DEFAULT_SUBJECT_COLOR;
              return (
                <Link
                  key={ex.id}
                  to={path(`/courses/${ex.courseId}`)}
                  className="glass-white flex flex-col justify-between gap-2.5 rounded-xl p-3.5 transition-all hover:-translate-y-0.5 hover:border-coral-400"
                >
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <Badge tone={cd.tone === 'danger' ? 'coral' : cd.tone}>{cd.label}</Badge>
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-muted">
                        <span
                          aria-hidden="true"
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: accent }}
                        />
                        {EXAM_TYPE_LABELS[ex.examType] ?? ex.examType}
                        {ex.weightPercent !== null ? ` · ${ex.weightPercent}%` : ''}
                      </span>
                    </div>
                    <p className="truncate text-xs font-semibold text-muted">
                      {ex.courseCode ? `${ex.courseCode} · ${ex.courseName}` : ex.courseName}
                    </p>
                    <p className="truncate text-sm font-bold text-fg">{ex.title}</p>
                  </div>
                  <p className="text-[11px] text-muted">
                    {new Date(ex.startsAt).toLocaleString()}
                    {ex.venue ? ` · ${ex.venue}` : ''}
                  </p>
                </Link>
              );
            })}
          </div>
        )}
      </Card>

      {/* Main Two-Column Activity */}
      <div className="order-9 grid gap-5 sm:order-7 sm:gap-6 lg:grid-cols-2">
        <Card className="flex flex-col justify-between space-y-4 p-4 sm:p-6">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <h2 className="text-base font-semibold text-fg">Today&apos;s tasks</h2>
                {data.overdueCount > 0 ? (
                  <Badge tone="coral">{data.overdueCount} overdue</Badge>
                ) : null}
              </div>
              <Link
                to={path('/planner')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-primary-600 hover:underline dark:text-primary-400"
              >
                Open planner
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>

            {data.todayTasks.length === 0 ? (
              <div className="rounded-xl border border-dashed border-primary-200/80 bg-primary-50/35 p-6 text-center dark:border-line dark:bg-surface2/40">
                <div className="mx-auto mb-2.5 flex h-10 w-10 items-center justify-center rounded-xl bg-primary-50 text-primary-600 shadow-sm dark:bg-primary-500/15 dark:text-primary-400">
                  <CalendarClock className="h-5 w-5" aria-hidden="true" />
                </div>
                <p className="text-sm text-muted">No tasks due today.</p>
                <Link
                  to={path('/planner')}
                  className="mt-1.5 inline-block text-xs font-semibold text-primary-600 hover:underline dark:text-primary-400"
                >
                  Schedule a study task
                </Link>
              </div>
            ) : (
              <div className="divide-y divide-line/80">
                {data.todayTasks.map((t) => (
                  <div
                    key={t.id}
                    className="-mx-2 flex items-center justify-between gap-3 rounded-xl px-2 py-2.5 transition-colors hover:bg-surface2/50"
                  >
                    <button
                      type="button"
                      onClick={() => void completeTask(t.id)}
                      className="group flex min-w-0 items-center gap-2.5 text-left text-sm hover:text-primary-600"
                    >
                      <CheckCircle2
                        className="h-4 w-4 shrink-0 text-muted transition-colors group-hover:text-highlightYellow"
                        aria-hidden="true"
                      />
                      <span className="truncate font-medium">{t.title}</span>
                    </button>
                    <Badge tone={t.priority === 'high' ? 'coral' : 'neutral'}>{t.priority}</Badge>
                  </div>
                ))}
              </div>
            )}
          </div>

          {data.upcoming.length > 0 ? (
            <div className="border-t border-line pt-3">
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">
                Upcoming
              </p>
              <div className="space-y-1.5">
                {data.upcoming.slice(0, 3).map((u) => (
                  <div key={u.id} className="flex items-center justify-between text-xs text-muted">
                    <span className="truncate font-medium text-fg">{u.title}</span>
                    <span>{u.dueAt ? new Date(u.dueAt).toLocaleDateString() : 'Soon'}</span>
                  </div>
                ))}
              </div>
            </div>
          ) : null}
        </Card>

        <Card className="p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-fg">Recent AI chats</h2>
            <Link
              to={path('/assistant')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-primary-600 hover:underline dark:text-primary-400"
            >
              Open Assistant
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          {data.recentConversations.length === 0 ? (
            <div className="rounded-xl border border-dashed border-primary-200/80 bg-primary-50/35 p-6 text-center dark:border-line dark:bg-surface2/40">
              <p className="text-sm text-muted">
                No conversations yet. Ask AWAL anything about your courses!
              </p>
              <Link
                to={path('/assistant')}
                className="mt-2 inline-block text-xs font-semibold text-primary-600 hover:underline dark:text-primary-400"
              >
                Start a conversation
              </Link>
            </div>
          ) : (
            <div className="divide-y divide-line/80">
              {data.recentConversations.map((c) => (
                <Link
                  key={c.id}
                  to={path(`/assistant/${c.id}`)}
                  className="group -mx-2 flex items-center justify-between gap-3 rounded-xl px-2 py-3 text-sm transition-colors hover:bg-primary-50/45 hover:text-primary-600 dark:hover:bg-surface2/50"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary-50 text-primary-600 ring-2 ring-primary-100/70 dark:bg-primary-500/15 dark:text-primary-400 dark:ring-primary-500/10">
                      <MessageSquare className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <span className="truncate font-medium">{c.title}</span>
                  </div>
                  <span className="shrink-0 text-xs text-muted">
                    {new Date(c.updatedAt).toLocaleDateString()}
                  </span>
                </Link>
              ))}
            </div>
          )}
        </Card>
      </div>

      {/* Academic Performance & Recent Grades Summary (full Grades lives under Learning) */}
      <GlassCard className="order-7 space-y-3.5 p-4 sm:order-6 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Award
              className="h-4 w-4 text-primary-600 dark:text-highlightYellow"
              aria-hidden="true"
            />
            <div>
              <h2 className="text-base font-semibold text-fg">Academic Performance &amp; Grades</h2>
              <p className="text-xs text-muted">
                Snapshot of your cumulative GPA and latest results
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link to={path('/community/leaderboard')}>
              <Button size="sm" variant="ghost">
                <Trophy className="h-3.5 w-3.5" aria-hidden="true" />
                Leaderboard
              </Button>
            </Link>
            <Link to={path('/grades')}>
              <Button size="sm" variant="secondary">
                Full Grades
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
            </Link>
          </div>
        </div>

        {gpaQuery.isLoading ? (
          <Skeleton className="h-20 w-full rounded-xl" />
        ) : gpaQuery.data && gpaQuery.data.overview.totalCourses > 0 ? (
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-line/80 bg-surface/85 p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                Current CGPA
              </p>
              <p className="mt-1 font-display text-2xl font-bold text-fg tabular-nums">
                {gpaQuery.data.overview.cgpa !== null
                  ? gpaQuery.data.overview.cgpa.toFixed(2)
                  : '—'}
                <span className="ml-1 text-xs font-medium text-muted">
                  / {gpaQuery.data.activeScale.maxGpa.toFixed(1)}
                </span>
              </p>
              {gpaQuery.data.overview.currentClassLabel ? (
                <Badge tone="success" className="mt-1.5">
                  {gpaQuery.data.overview.currentClassLabel}
                </Badge>
              ) : null}
            </div>

            <div className="rounded-xl border border-line/80 bg-surface/85 p-3.5 sm:col-span-2">
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted">
                Recent Graded Courses ({gpaQuery.data.overview.totalCourses} total)
              </p>
              <div className="grid gap-2 sm:grid-cols-2">
                {gpaQuery.data.overview.semesters
                  .flatMap((sem) => sem.records)
                  .slice(-4)
                  .reverse()
                  .map((rec) => (
                    <div
                      key={rec.id}
                      className="flex items-center justify-between gap-2 rounded-lg bg-surface2/60 px-2.5 py-1.5 text-xs"
                    >
                      <span className="truncate font-medium text-fg">
                        {rec.courseCode || rec.courseTitle}
                      </span>
                      <Badge tone="neutral">{rec.gradeLabel}</Badge>
                    </div>
                  ))}
              </div>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-line bg-surface2/40 px-4 py-3 text-xs text-muted">
            <span>
              Record your semester results under Learning → Grades &amp; Results to track your GPA
              and class standing here.
            </span>
            <Link
              to={path('/grades')}
              className="font-semibold text-primary-600 hover:underline dark:text-primary-400"
            >
              Add grades
            </Link>
          </div>
        )}
      </GlassCard>

      {/* Community Activity Card */}
      {data.communitySummary ? (
        <GlassCard className="order-8 space-y-3 p-4 sm:order-7 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-fg">Course Community</h2>
              <p className="text-xs text-muted">
                {data.communitySummary.recentPostsCount} recent post(s) across{' '}
                {data.communitySummary.communitiesCount} course community(ies)
              </p>
            </div>
            <Link to={path('/community')}>
              <Button size="sm" variant="secondary">
                Open Community
              </Button>
            </Link>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-muted">Unanswered questions to help with</p>
              {data.communitySummary.unansweredQuestions.length === 0 ? (
                <p className="text-xs text-muted">All caught up in your courses!</p>
              ) : (
                <div className="space-y-1">
                  {data.communitySummary.unansweredQuestions.map((q) => (
                    <Link
                      key={q.id}
                      to={path(`/community/courses/${q.communityId}?post=${q.id}`)}
                      className="block truncate rounded-lg bg-surface2/50 px-2.5 py-1.5 text-xs text-fg hover:text-primary-600"
                    >
                      {q.title} · <span className="text-muted">{q.communityName}</span>
                    </Link>
                  ))}
                </div>
              )}
            </div>
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-muted">Your study groups</p>
              {data.communitySummary.myGroups.length === 0 ? (
                <p className="text-xs text-muted">No study groups joined yet.</p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {data.communitySummary.myGroups.map((g) => (
                    <Link
                      key={g.id}
                      to={path(`/community/groups/${g.id}`)}
                      className="rounded-lg border border-line bg-surface2/60 px-2.5 py-1 text-xs font-medium text-fg hover:border-primary-300"
                    >
                      {g.name}
                    </Link>
                  ))}
                </div>
              )}
            </div>
          </div>
        </GlassCard>
      ) : null}

      {/* Quick Launch Learning Hub (2-col grid right under greeting on mobile; bottom section on desktop) */}
      <div className="order-2 space-y-2.5 sm:order-8 sm:space-y-3">
        <div className="flex items-center justify-between px-0.5">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-muted">
            Quick Access &amp; Learning Tools
          </h2>
        </div>
        <StaggerContainer className="grid grid-cols-2 gap-3 sm:gap-3.5 lg:grid-cols-3">
          {quickTools.map((item) => {
            const Icon = item.icon;
            return (
              <StaggerItem key={item.to} className="flex">
                <Link
                  to={path(item.to)}
                  className={`group flex w-full flex-col items-start gap-2.5 rounded-2xl p-3.5 transition-[transform,border-color,box-shadow] duration-fast ease-soft hover:-translate-y-0.5 hover:shadow-md sm:flex-row sm:items-center sm:gap-3.5 sm:p-4 ${
                    item.bright
                      ? 'glass-white hover:border-highlightYellow'
                      : 'border border-line/80 bg-surface/90 shadow-sm hover:border-primary-400 dark:border-onPrimary/14 dark:bg-surface/82'
                  }`}
                >
                  <div className="flex w-full items-center justify-between sm:w-auto">
                    <span
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-transform duration-fast group-hover:scale-105 ${item.accent}`}
                    >
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <ChevronRight
                      className="h-4 w-4 shrink-0 text-muted/60 transition-transform duration-fast group-hover:translate-x-0.5 group-hover:text-primary-600 dark:group-hover:text-primary-400 sm:hidden"
                      aria-hidden="true"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-fg group-hover:text-primary-600 dark:group-hover:text-primary-400">
                      {item.label}
                    </p>
                    <p className="mt-0.5 line-clamp-2 text-xs text-muted">{item.desc}</p>
                  </div>
                  <ChevronRight
                    className="hidden h-4 w-4 shrink-0 text-muted/60 transition-transform duration-fast group-hover:translate-x-0.5 group-hover:text-primary-600 dark:group-hover:text-primary-400 sm:block"
                    aria-hidden="true"
                  />
                </Link>
              </StaggerItem>
            );
          })}
        </StaggerContainer>
      </div>
    </div>
  );
}
