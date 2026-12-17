import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Pause, Play, RotateCcw, Timer, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Button,
  Card,
  EmptyState,
  motion,
  MOTION_SPRING,
  Skeleton,
  useReducedMotion,
  useToast,
} from '../../design';
import { ApiError, request } from '../../lib/apiClient';
import { CourseBadge } from '../courses/CourseBadge';
import { CourseSelect } from '../courses/CourseSelect';
import { listCourses } from '../courses/coursesApi';

type Mode = 'focus' | 'short' | 'long';

interface UserSettings {
  focusMinutes: number;
  shortBreakMinutes: number;
  longBreakMinutes: number;
}

interface StudySession {
  id: string;
  taskId: string | null;
  courseId: string | null;
  startedAt: string;
  durationSeconds: number;
  source: 'pomodoro' | 'manual';
}

interface Task {
  id: string;
  title: string;
  courseId?: string | null;
}

function formatClock(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function FocusPage() {
  const toast = useToast();
  const qc = useQueryClient();

  const settingsQuery = useQuery({
    queryKey: ['users', 'me', 'settings'],
    queryFn: () => request<UserSettings>('/users/me/settings'),
  });

  const focusMin = settingsQuery.data?.focusMinutes ?? 25;
  const shortMin = settingsQuery.data?.shortBreakMinutes ?? 5;
  const longMin = settingsQuery.data?.longBreakMinutes ?? 15;
  const durations = useMemo(
    () => ({
      focus: focusMin * 60,
      short: shortMin * 60,
      long: longMin * 60,
    }),
    [focusMin, shortMin, longMin],
  );

  const [mode, setMode] = useState<Mode>('focus');
  const [remaining, setRemaining] = useState(durations.focus);
  const [running, setRunning] = useState(false);
  const reduced = useReducedMotion();
  const [taskId, setTaskId] = useState('');
  const [courseId, setCourseId] = useState('');
  const [sessionCourseFilter, setSessionCourseFilter] = useState('');
  const [saving, setSaving] = useState(false);

  const coursesQuery = useQuery({
    queryKey: ['courses', 'active'],
    queryFn: () => listCourses({ archived: 'active' }).catch(() => []),
  });
  const courses = useMemo(() => coursesQuery.data ?? [], [coursesQuery.data]);
  const courseById = useMemo(() => new Map(courses.map((c) => [c.id, c])), [courses]);

  const tasksQuery = useQuery({
    queryKey: ['tasks', 'todo-for-focus'],
    queryFn: () => request<{ items: Task[] }>('/tasks?view=all&limit=25'),
  });

  const sessionsQuery = useQuery({
    queryKey: ['study-sessions', sessionCourseFilter],
    queryFn: () => {
      const sp = new URLSearchParams();
      if (sessionCourseFilter) sp.set('courseId', sessionCourseFilter);
      const qs = sp.toString();
      return request<{ items: StudySession[]; totalSeconds: number }>(
        qs ? `/study-sessions?${qs}` : '/study-sessions',
      );
    },
  });

  const startedAtRef = useRef<number | null>(null);
  const targetEndRef = useRef<number | null>(null);
  const runningRef = useRef(running);
  runningRef.current = running;
  const lastDurationsRef = useRef(durations);

  useEffect(() => {
    if (lastDurationsRef.current === durations) return;
    lastDurationsRef.current = durations;
    if (!runningRef.current) {
      setRemaining(durations[mode]);
    }
  }, [durations, mode]);

  const logFocusSession = async (durationSec: number, startedMs: number) => {
    if (mode !== 'focus' || durationSec < 60) return;
    setSaving(true);
    try {
      await request<StudySession>('/study-sessions', {
        method: 'POST',
        body: {
          startedAt: new Date(startedMs).toISOString(),
          durationSeconds: Math.min(14400, Math.round(durationSec)),
          source: 'pomodoro',
          taskId: taskId || null,
          courseId: courseId || null,
        },
      });
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['study-sessions'] }),
        qc.invalidateQueries({ queryKey: ['users', 'me', 'stats'] }),
        qc.invalidateQueries({ queryKey: ['dashboard'] }),
        qc.invalidateQueries({ queryKey: ['courses'] }),
      ]);
      toast.show({
        kind: 'success',
        title: 'Focus session logged',
        description: `${Math.round(durationSec / 60)} minutes added to your study stats.`,
      });
    } catch (err) {
      toast.show({
        kind: 'error',
        title: 'Could not log session',
        description: err instanceof ApiError ? err.message : 'Please try again.',
      });
    } finally {
      setSaving(false);
    }
  };

  const timerStateRef = useRef({ durations, logFocusSession });
  timerStateRef.current = { durations, logFocusSession };

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      if (!targetEndRef.current) return;
      const secs = Math.max(0, Math.ceil((targetEndRef.current - Date.now()) / 1000));
      setRemaining(secs);
      if (secs <= 0) {
        setRunning(false);
        window.clearInterval(id);
        const { durations: curDurations, logFocusSession: logSession } = timerStateRef.current;
        const startedMs = startedAtRef.current ?? Date.now() - curDurations[mode] * 1000;
        startedAtRef.current = null;
        targetEndRef.current = null;
        void logSession(curDurations[mode], startedMs);
        setRemaining(curDurations[mode]);
      }
    }, 500);
    return () => window.clearInterval(id);
  }, [running, mode]);

  const switchMode = (next: Mode) => {
    setRunning(false);
    startedAtRef.current = null;
    targetEndRef.current = null;
    setMode(next);
    setRemaining(durations[next]);
  };

  const handleStart = () => {
    const now = Date.now();
    startedAtRef.current ??= now;
    targetEndRef.current = now + remaining * 1000;
    setRunning(true);
  };

  const handlePause = () => {
    setRunning(false);
    if (targetEndRef.current) {
      setRemaining(Math.max(0, Math.ceil((targetEndRef.current - Date.now()) / 1000)));
    }
    targetEndRef.current = null;
  };

  const handleReset = () => {
    setRunning(false);
    startedAtRef.current = null;
    targetEndRef.current = null;
    setRemaining(durations[mode]);
  };

  const handleFinishEarly = async () => {
    if (mode !== 'focus') return;
    const elapsed = durations.focus - remaining;
    if (elapsed < 60) {
      toast.show({
        kind: 'info',
        title: 'Keep going',
        description: 'Focus for at least 1 minute to log a session.',
      });
      return;
    }
    const startedMs = startedAtRef.current ?? Date.now() - elapsed * 1000;
    handleReset();
    await logFocusSession(elapsed, startedMs);
  };

  const handleDeleteSession = async (id: string) => {
    await request<void>(`/study-sessions/${id}`, { method: 'DELETE' });
    await Promise.all([
      qc.invalidateQueries({ queryKey: ['study-sessions'] }),
      qc.invalidateQueries({ queryKey: ['users', 'me', 'stats'] }),
      qc.invalidateQueries({ queryKey: ['dashboard'] }),
      qc.invalidateQueries({ queryKey: ['courses'] }),
    ]);
  };

  const totalSeconds = Math.max(1, durations[mode]);
  const pctRemaining = Math.max(0, Math.min(1, remaining / totalSeconds));
  const ringRadius = 104;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const strokeOffset = ringCircumference * (1 - pctRemaining);

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <Card className="relative overflow-hidden border-primary-200/80 bg-gradient-to-b from-primary-50/70 via-surface to-surface p-6 text-center dark:border-primary-500/20 dark:from-primary-600/10 sm:p-8 space-y-6">
        <div
          className="inline-flex max-w-full justify-center gap-1 overflow-x-auto rounded-xl border border-line bg-surface2/70 p-1"
          role="tablist"
          aria-label="Timer mode"
        >
          {(
            [
              { id: 'focus', label: 'Focus' },
              { id: 'short', label: 'Short break' },
              { id: 'long', label: 'Long break' },
            ] as const
          ).map((m) => {
            const active = mode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => switchMode(m.id)}
                className={`relative min-h-[38px] shrink-0 whitespace-nowrap rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors duration-fast sm:px-4 sm:text-sm ${
                  active ? 'text-primary-600 dark:text-primary-400' : 'text-muted hover:text-fg'
                }`}
              >
                {active ? (
                  <motion.span
                    layoutId="focus-mode-tab"
                    transition={MOTION_SPRING}
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 rounded-lg bg-surface shadow-sm"
                  />
                ) : null}
                <span className="relative z-10">{m.label}</span>
              </button>
            );
          })}
        </div>

        <div className="relative mx-auto flex h-60 w-60 items-center justify-center">
          {running && !reduced ? (
            <motion.div
              aria-hidden="true"
              animate={{ scale: [0.96, 1.05, 0.96], opacity: [0.22, 0.42, 0.22] }}
              transition={{ duration: 3.4, repeat: Infinity, ease: 'easeInOut' }}
              className="pointer-events-none absolute inset-4 rounded-full blur-2xl"
              style={{
                background:
                  'radial-gradient(circle, rgb(var(--color-primary-500) / 0.35) 0%, transparent 72%)',
              }}
            />
          ) : null}
          <svg className="h-full w-full -rotate-90" viewBox="0 0 240 240" aria-hidden="true">
            <circle
              cx="120"
              cy="120"
              r={ringRadius}
              fill="none"
              stroke="currentColor"
              strokeWidth="10"
              className="text-surface2"
            />
            <circle
              cx="120"
              cy="120"
              r={ringRadius}
              fill="none"
              stroke="currentColor"
              strokeWidth="10"
              strokeLinecap="round"
              strokeDasharray={ringCircumference}
              strokeDashoffset={strokeOffset}
              className="text-primary-600 transition-[stroke-dashoffset] duration-base ease-soft dark:text-primary-400"
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <p
              className="font-mono text-5xl font-bold tracking-tight text-fg tabular-nums sm:text-6xl"
              aria-live="off"
            >
              {formatClock(remaining)}
            </p>
            <span className="mt-1 text-xs font-medium uppercase tracking-wider text-muted">
              {mode === 'focus' ? 'Deep Work' : mode === 'short' ? 'Short Break' : 'Long Break'}
            </span>
          </div>
        </div>

        {mode === 'focus' ? (
          <div className="mx-auto grid max-w-xl gap-3 text-left sm:grid-cols-2">
            <div>
              <label htmlFor="focus-task" className="mb-1.5 block text-xs font-medium text-muted">
                Link to task (optional)
              </label>
              <select
                id="focus-task"
                value={taskId}
                onChange={(e) => {
                  const nextTaskId = e.target.value;
                  setTaskId(nextTaskId);
                  const picked = (tasksQuery.data?.items ?? []).find((t) => t.id === nextTaskId);
                  if (picked?.courseId) setCourseId(picked.courseId);
                }}
                className="h-11 w-full rounded-xl border border-line bg-surface2/50 px-3 text-base text-fg transition-colors focus:border-primary-500 focus:bg-surface focus:outline-none sm:h-10 sm:text-sm"
              >
                <option value="">General study</option>
                {(tasksQuery.data?.items ?? []).map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="focus-course" className="mb-1.5 block text-xs font-medium text-muted">
                Course (optional)
              </label>
              <CourseSelect
                id="focus-course"
                ariaLabel="Course (optional)"
                mode="assign"
                value={courseId}
                onChange={setCourseId}
                courses={courses}
                className="w-full"
              />
            </div>
          </div>
        ) : null}

        <div className="flex flex-wrap justify-center gap-3">
          {running ? (
            <Button type="button" size="lg" variant="secondary" onClick={handlePause}>
              <Pause className="h-4 w-4" aria-hidden="true" />
              Pause
            </Button>
          ) : (
            <Button type="button" size="lg" onClick={handleStart}>
              <Play className="h-4 w-4" aria-hidden="true" />
              Start
            </Button>
          )}
          <Button type="button" size="lg" variant="ghost" onClick={handleReset}>
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            Reset
          </Button>
          {mode === 'focus' ? (
            <Button
              type="button"
              size="lg"
              variant="secondary"
              loading={saving}
              onClick={() => void handleFinishEarly()}
            >
              <Check className="h-4 w-4" aria-hidden="true" />
              Finish &amp; log
            </Button>
          ) : null}
        </div>
      </Card>

      <Card className="p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-fg">Recent focus sessions</h2>
          <div className="flex flex-wrap items-center gap-3">
            <CourseSelect
              ariaLabel="Filter focus sessions by course"
              mode="filter"
              value={sessionCourseFilter}
              onChange={setSessionCourseFilter}
              courses={courses}
              className="h-9 text-xs"
            />
            {sessionsQuery.data ? (
              <span className="text-sm text-muted">
                Total: {Math.round(sessionsQuery.data.totalSeconds / 60)} min
              </span>
            ) : null}
          </div>
        </div>

        {sessionsQuery.isLoading ? (
          <Skeleton className="h-20 w-full" />
        ) : (sessionsQuery.data?.items.length ?? 0) === 0 ? (
          <EmptyState
            icon={Timer}
            title="No focus sessions yet"
            description="Complete a Pomodoro session above to track your real study hours."
          />
        ) : (
          <div className="divide-y divide-line">
            {sessionsQuery.data!.items.slice(0, 10).map((s) => (
              <div key={s.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-medium text-fg">
                      {Math.round(s.durationSeconds / 60)} min focus
                    </p>
                    {s.courseId ? <CourseBadge course={courseById.get(s.courseId)} link /> : null}
                  </div>
                  <p className="text-xs text-muted">{new Date(s.startedAt).toLocaleString()}</p>
                </div>
                <button
                  type="button"
                  aria-label="Delete study session"
                  onClick={() => void handleDeleteSession(s.id)}
                  className="rounded p-1.5 text-muted hover:bg-surface2 hover:text-danger"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
