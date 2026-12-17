import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Archive,
  ArchiveRestore,
  BookMarked,
  BookOpen,
  CalendarCheck,
  Clock,
  Edit3,
  FileText,
  GraduationCap,
  Layers,
  Plus,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../app/AuthContext';
import { useAppPath } from '../../app/basePath';
import {
  Badge,
  Button,
  EmptyState,
  ErrorState,
  GlassCard,
  motion,
  MOTION_SPRING,
  Skeleton,
  StaggerContainer,
  StaggerItem,
  useToast,
} from '../../design';
import { DEFAULT_SUBJECT_COLOR } from '../../design/palette';
import { ApiError } from '../../lib/apiClient';
import { CourseFormModal } from './CourseFormModal';
import { DeleteCourseModal } from './DeleteCourseModal';
import { ShsSubjectPickerModal } from './ShsSubjectPickerModal';
import {
  createCourse,
  deleteCourse,
  formatStudyDuration,
  listCourses,
  updateCourse,
  type CourseMutationPayload,
  type CourseSummary,
} from './coursesApi';

function invalidateCourseDependents(qc: ReturnType<typeof useQueryClient>) {
  return Promise.all([
    qc.invalidateQueries({ queryKey: ['courses'] }),
    qc.invalidateQueries({ queryKey: ['notes'] }),
    qc.invalidateQueries({ queryKey: ['documents'] }),
    qc.invalidateQueries({ queryKey: ['tasks'] }),
    qc.invalidateQueries({ queryKey: ['decks'] }),
    qc.invalidateQueries({ queryKey: ['quizzes'] }),
    qc.invalidateQueries({ queryKey: ['conversations'] }),
    qc.invalidateQueries({ queryKey: ['study-sessions'] }),
    qc.invalidateQueries({ queryKey: ['dashboard'] }),
  ]);
}

export function CoursesPage() {
  const { user } = useAuth();
  const isShs = user?.learnerType === 'shs';
  const path = useAppPath();
  const toast = useToast();
  const qc = useQueryClient();

  const [tab, setTab] = useState<'active' | 'archived'>('active');
  const [search, setSearch] = useState('');
  const [semesterFilter, setSemesterFilter] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [shsPickerOpen, setShsPickerOpen] = useState(false);
  const [editingCourse, setEditingCourse] = useState<CourseSummary | null>(null);
  const [deletingCourse, setDeletingCourse] = useState<CourseSummary | null>(null);

  const coursesQuery = useQuery({
    queryKey: ['courses', 'all'],
    queryFn: () => listCourses({ archived: 'all' }),
    staleTime: 30_000,
    refetchInterval: (query) => {
      const data = query.state.data;
      if (!Array.isArray(data)) return false;
      const hasPending = data.some(
        (c) => c.recommendationJobStatus === 'queued' || c.recommendationJobStatus === 'running',
      );
      return hasPending ? 4_000 : false;
    },
  });

  const allCourses = useMemo(() => coursesQuery.data ?? [], [coursesQuery.data]);

  const semesters = useMemo(() => {
    const set = new Set<string>();
    for (const c of allCourses) {
      if (c.semester?.trim()) set.add(c.semester.trim());
    }
    return Array.from(set).sort();
  }, [allCourses]);

  const filteredCourses = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allCourses.filter((c) => {
      const isArchived = Boolean(c.archivedAt);
      if (tab === 'active' && isArchived) return false;
      if (tab === 'archived' && !isArchived) return false;
      if (semesterFilter && c.semester !== semesterFilter) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        (c.code?.toLowerCase().includes(q) ?? false) ||
        (c.lecturer?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [allCourses, tab, semesterFilter, search]);

  const activeCount = allCourses.filter((c) => !c.archivedAt).length;
  const archivedCount = allCourses.filter((c) => Boolean(c.archivedAt)).length;

  const handleSaveCourse = async (payload: CourseMutationPayload) => {
    try {
      if (editingCourse) {
        await updateCourse(editingCourse.id, payload);
        toast.show({ kind: 'success', title: 'Course updated' });
      } else {
        await createCourse(payload);
        toast.show({ kind: 'success', title: 'Course created' });
      }
      await invalidateCourseDependents(qc);
    } catch (err) {
      throw new Error(err instanceof ApiError ? err.message : 'Could not save course.');
    }
  };

  const handleToggleArchive = async (course: CourseSummary) => {
    const nextArchived = !course.archivedAt;
    try {
      await updateCourse(course.id, { archived: nextArchived });
      await invalidateCourseDependents(qc);
      toast.show({
        kind: 'success',
        title: nextArchived ? 'Course archived' : 'Course restored',
      });
    } catch (err) {
      toast.show({
        kind: 'error',
        title: 'Update failed',
        description: err instanceof ApiError ? err.message : 'Please try again.',
      });
    }
  };

  const handleDeleteCourse = async (courseId: string, mode: 'unassign' | 'delete') => {
    try {
      await deleteCourse(courseId, mode);
      await invalidateCourseDependents(qc);
      toast.show({
        kind: 'success',
        title: mode === 'delete' ? 'Course and linked items deleted' : 'Course deleted',
      });
    } catch (err) {
      throw new Error(err instanceof ApiError ? err.message : 'Delete failed.');
    }
  };

  return (
    <div className="mx-auto w-full max-w-7xl space-y-6">
      {/* Header Banner */}
      <div className="app-hero-glass specular-rim flex flex-col gap-4 rounded-[28px] p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div className="flex items-start gap-3.5">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-highlightYellow text-onYellow shadow-sm">
            <BookMarked className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-fg sm:text-3xl">
              {isShs ? 'Subjects' : 'Courses'}
            </h1>
            <p className="mt-0.5 text-sm text-muted">
              {isShs
                ? `Organize your ${user?.schoolYear ?? 'SHS'} subjects, track linked study materials, and monitor your progress.`
                : 'Organize your semester modules, track linked study materials, and monitor course progress.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {isShs ? (
            <Button
              type="button"
              variant="whiteOutline"
              className="rounded-full px-4"
              onClick={() => setShsPickerOpen(true)}
            >
              <BookMarked className="h-4 w-4" aria-hidden="true" />
              Pick SHS Subjects
            </Button>
          ) : null}
          <Button
            type="button"
            variant="yellow"
            className="rounded-full px-5"
            onClick={() => {
              setEditingCourse(null);
              setFormOpen(true);
            }}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            {isShs ? 'Add subject' : 'Add course'}
          </Button>
        </div>
      </div>

      {/* Filters & Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Course status"
          className="liquid-glass-subcard inline-flex rounded-full p-1"
        >
          {(
            [
              { id: 'active', label: `Active (${activeCount})` },
              { id: 'archived', label: `Archived (${archivedCount})` },
            ] as const
          ).map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTab(item.id)}
                className={`relative rounded-full px-4 py-1.5 text-sm font-semibold transition-colors duration-fast ${
                  active ? 'text-onPrimary dark:text-onYellow' : 'text-muted hover:text-fg'
                }`}
              >
                {active ? (
                  <motion.span
                    layoutId="courses-status-tab"
                    transition={MOTION_SPRING}
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 rounded-full bg-primary-900 shadow-sm dark:bg-highlightYellow"
                  />
                ) : null}
                <span className="relative z-10">{item.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex w-full flex-col gap-2.5 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center">
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-muted sm:top-3" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, code, lecturer..."
              aria-label="Search courses"
              className="liquid-glass-subcard h-11 w-full rounded-full pl-10 pr-4 text-base text-fg placeholder:text-muted/80 transition-colors focus:border-primary-500 focus:outline-none sm:h-10 sm:text-sm"
            />
          </div>

          {semesters.length > 0 ? (
            <select
              aria-label="Filter by semester"
              value={semesterFilter}
              onChange={(e) => setSemesterFilter(e.target.value)}
              className="liquid-glass-subcard h-11 w-full rounded-full px-4 text-base text-fg transition-colors focus:border-primary-500 focus:outline-none sm:h-10 sm:w-auto sm:text-sm"
            >
              <option value="">All semesters</option>
              {semesters.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          ) : null}
        </div>
      </div>

      {/* Course Cards Grid */}
      {coursesQuery.isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Skeleton className="h-48 rounded-2xl" />
          <Skeleton className="h-48 rounded-2xl" />
          <Skeleton className="h-48 rounded-2xl" />
        </div>
      ) : coursesQuery.isError ? (
        <ErrorState
          title="Could not load courses"
          message="Check your connection and try again."
          onRetry={() => void coursesQuery.refetch()}
        />
      ) : filteredCourses.length === 0 ? (
        <GlassCard className="p-8">
          <EmptyState
            icon={BookMarked}
            title={
              tab === 'archived'
                ? 'No archived courses'
                : search || semesterFilter
                  ? 'No matching courses'
                  : 'No courses yet'
            }
            description={
              tab === 'archived'
                ? 'Completed courses you archive will appear here for reference.'
                : 'Add your courses to organize notes, lecture documents, tasks, flashcards, and study time.'
            }
            action={
              tab === 'active' && !search && !semesterFilter ? (
                <Button
                  type="button"
                  onClick={() => {
                    setEditingCourse(null);
                    setFormOpen(true);
                  }}
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Add your first course
                </Button>
              ) : undefined
            }
          />
        </GlassCard>
      ) : (
        <StaggerContainer className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filteredCourses.map((course) => {
            const accent = course.color ?? DEFAULT_SUBJECT_COLOR;
            return (
              <StaggerItem key={course.id} className="flex">
                <GlassCard className="group relative flex w-full flex-col justify-between overflow-hidden rounded-[24px] p-5 transition-[transform,border-color,box-shadow] duration-base ease-soft hover:-translate-y-0.5 hover:border-primary-400/60 hover:shadow-lg">
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 top-0 h-1"
                    style={{ backgroundColor: accent }}
                  />

                  <div>
                    <div className="flex items-start justify-between gap-2 pt-1">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {course.code ? (
                            <Badge tone="primary" className="font-semibold">
                              {course.code}
                            </Badge>
                          ) : null}
                          {course.enrollmentStatus === 'planned' ? (
                            <Badge tone="yellow">Planned</Badge>
                          ) : null}
                          {course.creditHours !== null ? (
                            <Badge tone="neutral">{course.creditHours} cr</Badge>
                          ) : null}
                          {course.semester ? <Badge tone="neutral">{course.semester}</Badge> : null}
                          {course.recommendationJobStatus === 'queued' ||
                          course.recommendationJobStatus === 'running' ? (
                            <Badge tone="primary" className="inline-flex items-center gap-1">
                              <Sparkles className="h-3 w-3 animate-pulse" aria-hidden="true" />
                              Finding resources...
                            </Badge>
                          ) : (course.recommendationCount ?? 0) > 0 ? (
                            <Badge tone="success" className="inline-flex items-center gap-1">
                              <Sparkles className="h-3 w-3" aria-hidden="true" />
                              Resources ({course.recommendationCount})
                            </Badge>
                          ) : null}
                        </div>

                        <Link
                          to={path(`/courses/${course.id}`)}
                          className="mt-2 block font-display text-base font-semibold text-fg transition-colors hover:text-primary-600 dark:hover:text-primary-400"
                        >
                          {course.name}
                        </Link>
                      </div>

                      <div className="flex shrink-0 items-center gap-0.5">
                        <button
                          type="button"
                          aria-label={`Edit ${course.name}`}
                          onClick={() => {
                            setEditingCourse(course);
                            setFormOpen(true);
                          }}
                          className="rounded-lg p-1.5 text-muted transition-colors hover:bg-surface2 hover:text-fg"
                        >
                          <Edit3 className="h-4 w-4" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          aria-label={
                            course.archivedAt ? `Restore ${course.name}` : `Archive ${course.name}`
                          }
                          onClick={() => void handleToggleArchive(course)}
                          className="rounded-lg p-1.5 text-muted transition-colors hover:bg-surface2 hover:text-fg"
                        >
                          {course.archivedAt ? (
                            <ArchiveRestore className="h-4 w-4" aria-hidden="true" />
                          ) : (
                            <Archive className="h-4 w-4" aria-hidden="true" />
                          )}
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete ${course.name}`}
                          onClick={() => setDeletingCourse(course)}
                          className="rounded-lg p-1.5 text-muted transition-colors hover:bg-surface2 hover:text-danger"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    {course.lecturer || course.level ? (
                      <p className="mt-1.5 truncate text-xs text-muted">
                        {[course.lecturer, course.level].filter(Boolean).join(' · ')}
                      </p>
                    ) : null}

                    {course.notes ? (
                      <p className="mt-2 line-clamp-2 text-xs text-muted/90">{course.notes}</p>
                    ) : null}
                  </div>

                  <div className="mt-4 space-y-3 pt-1">
                    <div className="liquid-glass-subcard grid grid-cols-3 gap-2 rounded-2xl p-3 text-xs text-muted">
                      <span className="inline-flex items-center gap-1" title="Notes">
                        <BookOpen className="h-3.5 w-3.5 text-primary-600 dark:text-primary-400" />
                        {course.noteCount} notes
                      </span>
                      <span className="inline-flex items-center gap-1" title="Documents">
                        <FileText className="h-3.5 w-3.5 text-primary-600 dark:text-primary-400" />
                        {course.documentCount} docs
                      </span>
                      <span className="inline-flex items-center gap-1" title="Tasks">
                        <CalendarCheck className="h-3.5 w-3.5 text-success dark:text-success" />
                        {course.taskCount} tasks
                      </span>
                      <span className="inline-flex items-center gap-1" title="Flashcard decks">
                        <Layers className="h-3.5 w-3.5 text-primary-600 dark:text-primary-400" />
                        {course.deckCount} decks
                      </span>
                      <span className="inline-flex items-center gap-1" title="Quizzes">
                        <GraduationCap className="h-3.5 w-3.5 text-highlightYellowText dark:text-highlightYellowText" />
                        {course.quizCount} quizzes
                      </span>
                      <span className="inline-flex items-center gap-1" title="Focus time">
                        <Clock className="h-3.5 w-3.5 text-primary-600 dark:text-primary-400" />
                        {formatStudyDuration(course.studySeconds)}
                      </span>
                    </div>

                    <Link
                      to={path(`/courses/${course.id}`)}
                      className="liquid-glass-subcard inline-flex w-full items-center justify-center rounded-full py-2.5 text-xs font-semibold text-fg transition-all hover:border-primary-400 hover:bg-primary-50/70 hover:text-primary-700 dark:hover:border-highlightYellow/60 dark:hover:bg-onPrimary/[0.12] dark:hover:text-onPrimary"
                    >
                      {isShs ? 'Open subject hub' : 'Open course hub'}
                    </Link>
                  </div>
                </GlassCard>
              </StaggerItem>
            );
          })}
        </StaggerContainer>
      )}

      <CourseFormModal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        course={editingCourse}
        onSubmit={handleSaveCourse}
      />

      <DeleteCourseModal
        course={deletingCourse}
        onClose={() => setDeletingCourse(null)}
        onConfirm={handleDeleteCourse}
      />

      <ShsSubjectPickerModal open={shsPickerOpen} onClose={() => setShsPickerOpen(false)} />
    </div>
  );
}
