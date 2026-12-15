import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Ban,
  Headphones,
  Lock,
  PhoneOff,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { useState } from 'react';
import { Badge, Button, Card, ErrorState, Input, Modal, Skeleton, useToast } from '../../design';
import { ApiError } from '../../lib/apiClient';
import {
  adminEndLiveRoom,
  adminSuspendUserFromRooms,
  adminUnsuspendUserFromRooms,
  fetchAdminLiveRoomsOverview,
  resolveAdminCommunityReport,
  updateAdminLiveRoomsSettings,
} from './adminApi';

export function AdminLiveRoomsPage() {
  const toast = useToast();
  const qc = useQueryClient();

  const [savingSwitch, setSavingSwitch] = useState<string | null>(null);
  const [suspendTarget, setSuspendTarget] = useState<{
    id: string;
    name: string;
    email: string;
  } | null>(null);
  const [suspendHours, setSuspendHours] = useState('168');
  const [suspendReason, setSuspendReason] = useState('');
  const [submittingSuspend, setSubmittingSuspend] = useState(false);

  const [endRoomTarget, setEndRoomTarget] = useState<{ id: string; groupName: string } | null>(
    null,
  );
  const [endReason, setEndReason] = useState('Ended by administrator for policy review');
  const [endingRoom, setEndingRoom] = useState(false);

  const overviewQuery = useQuery({
    queryKey: ['admin', 'live-rooms'],
    queryFn: fetchAdminLiveRoomsOverview,
    refetchInterval: 15_000,
  });

  if (overviewQuery.isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-24 rounded-2xl" />
        <Skeleton className="h-64 rounded-2xl" />
      </div>
    );
  }

  if (overviewQuery.isError || !overviewQuery.data) {
    return (
      <ErrorState
        title="Could not load Live Rooms dashboard"
        message={
          overviewQuery.error instanceof ApiError
            ? overviewQuery.error.message
            : 'Please try again.'
        }
        onRetry={() => void overviewQuery.refetch()}
      />
    );
  }

  const data = overviewQuery.data;

  const toggleSetting = async (
    key:
      | 'featureUniVoiceRooms'
      | 'featureUniVideoRooms'
      | 'featureUniScreenShare'
      | 'featureShsVoiceRooms'
      | 'featureShsVideoRooms',
    nextVal: boolean,
  ) => {
    setSavingSwitch(key);
    try {
      await updateAdminLiveRoomsSettings({ [key]: nextVal });
      await qc.invalidateQueries({ queryKey: ['admin', 'live-rooms'] });
      toast.show({
        kind: 'success',
        title: 'Live room setting updated',
        description: 'Change written to the audit log.',
      });
    } catch (err) {
      toast.show({
        kind: 'error',
        title: 'Update failed',
        description: err instanceof ApiError ? err.message : 'Please try again.',
      });
    } finally {
      setSavingSwitch(null);
    }
  };

  const handleEndRoom = async () => {
    if (!endRoomTarget || !endReason.trim()) return;
    setEndingRoom(true);
    try {
      await adminEndLiveRoom(endRoomTarget.id, endReason.trim());
      setEndRoomTarget(null);
      await qc.invalidateQueries({ queryKey: ['admin', 'live-rooms'] });
      toast.show({
        kind: 'success',
        title: `Ended room for ${endRoomTarget.groupName}`,
        description: 'Recorded in the admin audit log.',
      });
    } catch (err) {
      toast.show({
        kind: 'error',
        title: 'Could not end room',
        description: err instanceof ApiError ? err.message : 'Try again.',
      });
    } finally {
      setEndingRoom(false);
    }
  };

  const handleSuspendUser = async () => {
    if (!suspendTarget || !suspendReason.trim()) return;
    setSubmittingSuspend(true);
    try {
      await adminSuspendUserFromRooms({
        userId: suspendTarget.id,
        durationHours: Math.max(1, Number(suspendHours) || 168),
        reason: suspendReason.trim(),
      });
      setSuspendTarget(null);
      setSuspendReason('');
      await qc.invalidateQueries({ queryKey: ['admin', 'live-rooms'] });
      toast.show({
        kind: 'success',
        title: `${suspendTarget.name} suspended from live rooms`,
        description: 'Disconnected from active rooms and logged in Audit Log.',
      });
    } catch (err) {
      toast.show({
        kind: 'error',
        title: 'Suspension failed',
        description: err instanceof ApiError ? err.message : 'Try again.',
      });
    } finally {
      setSubmittingSuspend(false);
    }
  };

  const handleUnsuspend = async (userId: string, name: string) => {
    try {
      await adminUnsuspendUserFromRooms(userId, 'Lifted by administrator');
      await qc.invalidateQueries({ queryKey: ['admin', 'live-rooms'] });
      toast.show({ kind: 'success', title: `Restored room access for ${name}` });
    } catch (err) {
      toast.show({
        kind: 'error',
        title: 'Could not lift suspension',
        description: err instanceof ApiError ? err.message : 'Try again.',
      });
    }
  };

  const handleResolveReport = async (reportId: string, action: 'dismiss' | 'warn' | 'suspend') => {
    try {
      await resolveAdminCommunityReport(reportId, {
        action,
        reviewNote: `Reviewed from Live Rooms console (${action})`,
      });
      await qc.invalidateQueries({ queryKey: ['admin', 'live-rooms'] });
      toast.show({ kind: 'success', title: `Report marked as ${action}` });
    } catch (err) {
      toast.show({
        kind: 'error',
        title: 'Could not resolve report',
        description: err instanceof ApiError ? err.message : 'Try again.',
      });
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-display text-2xl font-bold text-fg">Live Study Rooms</h1>
            <Badge tone={data.providerConfigured ? 'success' : 'warning'}>
              Provider: {data.provider} ({data.providerConfigured ? 'Configured' : 'Not configured'}
              )
            </Badge>
            <Badge tone="neutral">No recording by design</Badge>
          </div>
          <p className="mt-1 text-sm font-medium text-muted">
            Monitor active voice & video study rooms, monthly minutes and cost, safety reports, and
            University vs SHS controls. Every admin action is written to the Audit Log.
          </p>
        </div>

        <Button size="sm" variant="secondary" pill onClick={() => void overviewQuery.refetch()}>
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          Refresh
        </Button>
      </div>

      {/* KPI Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-4">
          <p className="text-xs font-bold uppercase tracking-wide text-muted">Active Rooms</p>
          <p className="mt-1 font-display text-2xl font-bold text-fg">{data.activeRooms.length}</p>
          <p className="mt-0.5 text-xs font-medium text-muted">
            {data.activeRooms.reduce((sum, r) => sum + r.activeCount, 0)} active participants
          </p>
        </Card>

        <Card className="p-4">
          <p className="text-xs font-bold uppercase tracking-wide text-muted">
            Audio & Video Minutes ({data.usage.month})
          </p>
          <p className="mt-1 font-display text-2xl font-bold text-fg">
            {data.usage.totalMinutes.toLocaleString()} / {data.usage.monthlyCap.toLocaleString()}
          </p>
          <p className="mt-0.5 text-xs font-medium text-muted">
            Audio: {data.usage.audioMinutes.toLocaleString()}m · Video:{' '}
            {data.usage.videoMinutes.toLocaleString()} /{' '}
            {data.usage.monthlyVideoCap.toLocaleString()}m ({data.usage.videoPercentUsed}%)
          </p>
        </Card>

        <Card className="p-4">
          <p className="text-xs font-bold uppercase tracking-wide text-muted">Estimated Cost</p>
          <p className="mt-1 font-display text-2xl font-bold text-fg">
            ${data.usage.estimatedCostUsd.toFixed(2)}
          </p>
          <p className="mt-0.5 text-xs font-medium text-muted">
            {data.usage.videoAutoPaused
              ? 'Video auto-paused (monthly cap hit) · Voice active'
              : data.usage.videoAlert80Sent
                ? '80% video cap alert sent'
                : 'Auto-pauses video at 100% cap (voice stays on)'}
          </p>
        </Card>

        <Card className="p-4">
          <p className="text-xs font-bold uppercase tracking-wide text-muted">Room Reports</p>
          <p className="mt-1 font-display text-2xl font-bold text-fg">
            {data.reports.filter((r) => r.status === 'open').length} open
          </p>
          <p className="mt-0.5 text-xs font-medium text-muted">
            {data.suspendedUsers.length} users currently suspended from rooms
          </p>
        </Card>
      </div>

      {/* Feature Switches (University & SHS Separate) */}
      <Card className="space-y-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-bold text-fg">
              University & SHS Feature Switches
            </h2>
            <p className="text-xs font-medium text-muted">
              University and SHS rooms are strictly isolated. SHS rooms are OFF by default and
              require an approved teacher moderator present + verified guardian consent for
              under-18s.
            </p>
          </div>
          <Badge tone="neutral">
            Limits: {data.settings.roomMaxAudioParticipants} audio /{' '}
            {data.settings.roomMaxVideoParticipants} cameras ·{' '}
            {data.settings.roomDailyUserVideoMinutes}m video/day/user ·{' '}
            {data.settings.roomLogRetentionDays}d logs
          </Badge>
        </div>

        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {(
            [
              {
                key: 'featureUniVoiceRooms',
                label: 'University — Voice Rooms',
                desc: 'Audio study rooms inside University study groups.',
                value: data.settings.featureUniVoiceRooms,
              },
              {
                key: 'featureUniVideoRooms',
                label: 'University — Video (Cameras)',
                desc: 'Optional 360p (720p Wi-Fi) camera tiles for University groups. Turn off anytime for cost or safety.',
                value: data.settings.featureUniVideoRooms,
              },
              {
                key: 'featureUniScreenShare',
                label: 'University — Screen Share',
                desc: 'Separate switch for screen sharing slides or notes (University groups only).',
                value: data.settings.featureUniScreenShare,
              },
              {
                key: 'featureShsVoiceRooms',
                label: 'SHS — Voice Rooms (Off by default)',
                desc: 'Requires SHS-only space, approved teacher moderator present, and guardian consent for under-18s.',
                value: data.settings.featureShsVoiceRooms,
              },
              {
                key: 'featureShsVideoRooms',
                label: 'SHS — Video (Off by default)',
                desc: 'Independent of University settings. Screen sharing is permanently disabled for SHS.',
                value: data.settings.featureShsVideoRooms,
              },
            ] as const
          ).map((item) => (
            <div
              key={item.key}
              className="flex items-center justify-between gap-3 rounded-xl border border-line bg-surface2/50 p-3.5"
            >
              <div>
                <p className="text-sm font-bold text-fg">{item.label}</p>
                <p className="mt-0.5 text-xs font-medium text-muted">{item.desc}</p>
              </div>
              <Button
                size="sm"
                pill
                variant={item.value ? 'primary' : 'secondary'}
                loading={savingSwitch === item.key}
                onClick={() => void toggleSetting(item.key, !item.value)}
                className="min-h-[40px] shrink-0"
              >
                {item.value ? 'Enabled' : 'Disabled'}
              </Button>
            </div>
          ))}
        </div>
      </Card>

      {/* Active Rooms Table */}
      <Card className="space-y-3 p-5">
        <div className="flex items-center gap-2">
          <Headphones
            className="h-4 w-4 text-primary-600 dark:text-primary-400"
            aria-hidden="true"
          />
          <h2 className="font-display text-base font-bold text-fg">
            Active Rooms ({data.activeRooms.length})
          </h2>
        </div>

        {data.activeRooms.length === 0 ? (
          <p className="text-sm font-medium text-muted">
            No live study rooms are running right now.
          </p>
        ) : (
          <div className="space-y-3">
            {data.activeRooms.map((r) => (
              <div key={r.id} className="rounded-xl border border-line bg-surface2/50 p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-fg">{r.groupName}</span>
                      <Badge tone={r.learnerScope === 'shs' ? 'warning' : 'neutral'}>
                        {r.learnerScope.toUpperCase()}
                      </Badge>
                      <Badge tone="success">{r.activeCount} active</Badge>
                      <Badge tone="neutral">{r.mode}</Badge>
                      {r.isLocked ? (
                        <Badge tone="warning" className="inline-flex items-center gap-1">
                          <Lock className="h-3 w-3" aria-hidden="true" /> Locked
                        </Badge>
                      ) : null}
                    </div>
                    <p className="mt-1 text-xs font-medium text-muted">
                      Started {new Date(r.startedAt).toLocaleString()} by {r.createdBy.name} ·{' '}
                      {r.totalParticipantMinutes} participant-minutes logged
                    </p>
                  </div>

                  <Button
                    size="sm"
                    variant="danger"
                    pill
                    onClick={() => setEndRoomTarget({ id: r.id, groupName: r.groupName })}
                  >
                    <PhoneOff className="h-3.5 w-3.5" aria-hidden="true" />
                    End room
                  </Button>
                </div>

                {r.participants.length > 0 ? (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {r.participants.map((p) => (
                      <div
                        key={p.userId}
                        className="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1 text-xs font-semibold text-fg"
                      >
                        <Users className="h-3 w-3 text-muted" aria-hidden="true" />
                        <span>{p.name}</span>
                        <button
                          type="button"
                          onClick={() =>
                            setSuspendTarget({ id: p.userId, name: p.name, email: p.email })
                          }
                          className="text-danger hover:underline"
                        >
                          Suspend
                        </button>
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Room Safety Reports Queue */}
      <Card className="space-y-3 p-5">
        <div className="flex items-center gap-2">
          <ShieldAlert className="h-4 w-4 text-danger" aria-hidden="true" />
          <h2 className="font-display text-base font-bold text-fg">
            Room Safety Reports ({data.reports.length})
          </h2>
        </div>

        {data.reports.length === 0 ? (
          <p className="text-sm font-medium text-muted">No reports from live study rooms.</p>
        ) : (
          <div className="space-y-3">
            {data.reports.map((rep) => (
              <div
                key={rep.id}
                className="rounded-xl border border-line bg-surface2/50 p-3.5 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={rep.status === 'open' ? 'danger' : 'neutral'}>{rep.status}</Badge>
                    <Badge tone={rep.priority === 'high' ? 'danger' : 'neutral'}>
                      {rep.learnerScope.toUpperCase()} · {rep.priority}
                    </Badge>
                    <span className="font-medium text-muted">
                      {new Date(rep.createdAt).toLocaleString()}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {rep.targetUser ? (
                      <Button
                        size="sm"
                        variant="danger"
                        pill
                        onClick={() => setSuspendTarget(rep.targetUser!)}
                      >
                        <Ban className="h-3.5 w-3.5" aria-hidden="true" />
                        Suspend from rooms
                      </Button>
                    ) : null}
                    {rep.status === 'open' ? (
                      <>
                        <Button
                          size="sm"
                          variant="secondary"
                          pill
                          onClick={() => void handleResolveReport(rep.id, 'warn')}
                        >
                          Warn
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => void handleResolveReport(rep.id, 'dismiss')}
                        >
                          Dismiss
                        </Button>
                      </>
                    ) : null}
                  </div>
                </div>
                <p className="mt-2 font-semibold text-fg">{rep.reason}</p>
                <p className="mt-1 text-muted">
                  Reporter: {rep.reporter?.name ?? 'Unknown'} → Reported:{' '}
                  <strong>{rep.targetUser?.name ?? 'Unknown'}</strong>
                </p>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Suspended Room Users */}
      {data.suspendedUsers.length > 0 ? (
        <Card className="space-y-3 p-5">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-warning" aria-hidden="true" />
            <h2 className="font-display text-base font-bold text-fg">
              Users Suspended from Live Rooms
            </h2>
          </div>
          <div className="space-y-2">
            {data.suspendedUsers.map((u) => (
              <div
                key={u.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface2/50 px-3.5 py-2.5 text-xs"
              >
                <div>
                  <p className="font-bold text-fg">
                    {u.name} ({u.email})
                  </p>
                  <p className="text-muted">
                    Until{' '}
                    {u.roomsSuspendedUntil
                      ? new Date(u.roomsSuspendedUntil).toLocaleString()
                      : 'indefinitely'}{' '}
                    · {u.roomsSuspendedReason ?? 'No reason provided'}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  pill
                  onClick={() => void handleUnsuspend(u.id, u.name)}
                >
                  Restore access
                </Button>
              </div>
            ))}
          </div>
        </Card>
      ) : null}

      {/* End Room Confirmation Modal */}
      <Modal
        open={Boolean(endRoomTarget)}
        onClose={() => setEndRoomTarget(null)}
        title={endRoomTarget ? `End live room: ${endRoomTarget.groupName}` : 'End room'}
      >
        <div className="space-y-4">
          <p className="text-sm font-medium text-muted">
            All participants will be immediately disconnected and this action will be recorded in
            the Audit Log.
          </p>
          <Input
            label="Reason"
            value={endReason}
            onChange={(e) => setEndReason(e.target.value)}
            required
          />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" pill onClick={() => setEndRoomTarget(null)}>
              Cancel
            </Button>
            <Button variant="danger" pill loading={endingRoom} onClick={() => void handleEndRoom()}>
              End room now
            </Button>
          </div>
        </div>
      </Modal>

      {/* Suspend User From Rooms Modal */}
      <Modal
        open={Boolean(suspendTarget)}
        onClose={() => setSuspendTarget(null)}
        title={suspendTarget ? `Suspend ${suspendTarget.name} from live rooms` : 'Suspend user'}
      >
        <div className="space-y-4">
          <div className="flex items-start gap-2 rounded-xl border border-warning/40 bg-warning/10 p-3 text-xs font-medium text-fg">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
            <span>
              This removes the user from any active room immediately and blocks new room tokens
              until the suspension expires.
            </span>
          </div>
          <Input
            label="Duration (hours)"
            type="number"
            min={1}
            max={8760}
            value={suspendHours}
            onChange={(e) => setSuspendHours(e.target.value)}
          />
          <Input
            label="Reason (required for audit log)"
            value={suspendReason}
            onChange={(e) => setSuspendReason(e.target.value)}
            placeholder="e.g. Repeated harassment reported in study room"
            required
          />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" pill onClick={() => setSuspendTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              pill
              loading={submittingSuspend}
              onClick={() => void handleSuspendUser()}
            >
              Suspend from rooms
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
