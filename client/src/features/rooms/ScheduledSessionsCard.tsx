import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarClock, Headphones, Plus, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Badge, Button, Card, Input, Modal, Textarea, useToast } from '../../design';
import { ApiError } from '../../lib/apiClient';
import { CourseSelect } from '../courses/CourseSelect';
import { listCourses } from '../courses/coursesApi';
import { cancelGroupRoomSession, createGroupRoomSession, listGroupRoomSessions } from './roomsApi';

export function ScheduledSessionsCard({
  groupId,
  defaultCourseLabel,
  canModerate,
  currentUserId,
  onJoinNow,
}: {
  groupId: string;
  defaultCourseLabel?: string;
  canModerate: boolean;
  currentUserId?: string;
  onJoinNow?: () => void;
}) {
  const toast = useToast();
  const qc = useQueryClient();
  const [modalOpen, setModalOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [courseId, setCourseId] = useState('');
  const [startsLocal, setStartsLocal] = useState('');
  const [durationMinutes, setDurationMinutes] = useState('60');
  const [reminderMinutes, setReminderMinutes] = useState('15');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);

  const coursesQuery = useQuery({
    queryKey: ['courses', 'active'],
    queryFn: () => listCourses({ archived: 'active' }).catch(() => []),
  });

  const sessionsQuery = useQuery({
    queryKey: ['community', 'group-sessions', groupId],
    queryFn: () => listGroupRoomSessions(groupId),
  });

  const sessions = sessionsQuery.data?.items ?? [];

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !startsLocal) return;
    setSaving(true);
    try {
      await createGroupRoomSession(groupId, {
        title: title.trim(),
        courseId: courseId || null,
        courseLabel: courseId ? null : (defaultCourseLabel ?? null),
        description: description.trim() || null,
        startsAt: new Date(startsLocal).toISOString(),
        durationMinutes: Number(durationMinutes) || 60,
        reminderMinutes: Number(reminderMinutes) || 15,
      });
      setTitle('');
      setCourseId('');
      setStartsLocal('');
      setDescription('');
      setModalOpen(false);
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['community', 'group-sessions', groupId] }),
        qc.invalidateQueries({ queryKey: ['upcoming-room-sessions'] }),
      ]);
      toast.show({
        kind: 'success',
        title: 'Study session scheduled',
        description: 'Group members were notified and will receive a reminder before start.',
      });
    } catch (err) {
      toast.show({
        kind: 'error',
        title: 'Could not schedule session',
        description: err instanceof ApiError ? err.message : 'Please check date and time.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleCancel = async (sessionId: string) => {
    try {
      await cancelGroupRoomSession(sessionId);
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['community', 'group-sessions', groupId] }),
        qc.invalidateQueries({ queryKey: ['upcoming-room-sessions'] }),
      ]);
      toast.show({ kind: 'info', title: 'Session cancelled' });
    } catch (err) {
      toast.show({
        kind: 'error',
        title: 'Could not cancel session',
        description: err instanceof ApiError ? err.message : 'Try again.',
      });
    }
  };

  return (
    <>
      <Card className="space-y-3 p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <CalendarClock
              className="h-4 w-4 text-primary-600 dark:text-primary-400"
              aria-hidden="true"
            />
            <h2 className="font-display text-sm font-bold text-fg">Scheduled Study Sessions</h2>
          </div>
          <Button size="sm" variant="secondary" pill onClick={() => setModalOpen(true)}>
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Schedule
          </Button>
        </div>

        {sessions.length === 0 ? (
          <p className="text-xs font-medium text-muted">
            No upcoming sessions scheduled yet. Schedule one so everyone gets a reminder in Planner.
          </p>
        ) : (
          <div className="space-y-2">
            {sessions.map((s) => {
              const startDt = new Date(s.startsAt);
              const canRemove = canModerate || s.creator.id === currentUserId;
              return (
                <div
                  key={s.id}
                  className="space-y-1.5 rounded-xl border border-line/70 bg-surface2/60 p-2.5 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-bold text-fg">{s.title}</p>
                      <p className="font-medium text-muted">
                        {startDt.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })} ·{' '}
                        {s.durationMinutes} min
                      </p>
                    </div>
                    {canRemove ? (
                      <button
                        type="button"
                        onClick={() => void handleCancel(s.id)}
                        aria-label={`Cancel ${s.title}`}
                        className="rounded p-1 text-muted hover:bg-surface hover:text-danger"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    ) : null}
                  </div>
                  {s.courseLabel ? <Badge tone="neutral">{s.courseLabel}</Badge> : null}
                  {s.description ? <p className="text-[11px] text-muted">{s.description}</p> : null}
                  {onJoinNow ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      pill
                      onClick={onJoinNow}
                      className="mt-1 w-full justify-center"
                    >
                      <Headphones className="h-3.5 w-3.5" aria-hidden="true" />
                      Join room
                    </Button>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </Card>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Schedule a group study session"
      >
        <form onSubmit={handleCreate} className="space-y-3.5">
          <Input
            label="Session title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Past Questions Revision — Chapter 4"
            required
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label="Date & time"
              type="datetime-local"
              value={startsLocal}
              onChange={(e) => setStartsLocal(e.target.value)}
              required
            />
            <div className="space-y-1">
              <label htmlFor="session-duration" className="block text-xs font-semibold text-fg">
                Duration
              </label>
              <select
                id="session-duration"
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(e.target.value)}
                className="h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm font-medium text-fg"
              >
                <option value="30">30 minutes</option>
                <option value="45">45 minutes</option>
                <option value="60">1 hour</option>
                <option value="90">1.5 hours</option>
                <option value="120">2 hours</option>
              </select>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <CourseSelect
              label="Course / subject (optional)"
              courses={coursesQuery.data ?? []}
              value={courseId}
              onChange={setCourseId}
            />
            <div className="space-y-1">
              <label htmlFor="session-reminder" className="block text-xs font-semibold text-fg">
                Reminder before start
              </label>
              <select
                id="session-reminder"
                value={reminderMinutes}
                onChange={(e) => setReminderMinutes(e.target.value)}
                className="h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm font-medium text-fg"
              >
                <option value="10">10 minutes before</option>
                <option value="15">15 minutes before</option>
                <option value="30">30 minutes before</option>
                <option value="60">1 hour before</option>
              </select>
            </div>
          </div>
          <Textarea
            label="Agenda / notes (optional)"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Topics or slides we will review together..."
            rows={2}
          />
          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="secondary" pill onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" pill loading={saving}>
              Schedule session
            </Button>
          </div>
        </form>
      </Modal>
    </>
  );
}
