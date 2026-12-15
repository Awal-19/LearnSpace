import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Flag,
  Hand,
  Headphones,
  LayoutGrid,
  Lock,
  Mic,
  MicOff,
  MonitorUp,
  PhoneOff,
  Shield,
  ShieldAlert,
  Timer,
  Unlock,
  UserMinus,
  UserSquare2,
  Video,
  VideoOff,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Avatar, Badge, Button, Card, Modal, Textarea, cn, useToast } from '../../design';
import { ApiError } from '../../lib/apiClient';
import { blockCommunityUser } from '../community/communityApi';
import {
  fetchGroupRoomStatus,
  moderateEndRoom,
  moderateLockRoom,
  moderateMuteRoomParticipant,
  moderateRemoveRoomParticipant,
  reportRoomParticipant,
  type RoomReportReason,
} from './roomsApi';
import { useStudyRoom, type MergedRoomParticipant } from './StudyRoomContext';

function VideoTrackView({
  track,
  label,
  mirrored = false,
}: {
  track?: {
    attach: (el: HTMLMediaElement) => HTMLMediaElement;
    detach: (el?: HTMLMediaElement) => HTMLMediaElement[];
  };
  label: string;
  mirrored?: boolean;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const el = videoRef.current;
    if (!el || !track) return;
    track.attach(el);
    return () => {
      track.detach(el);
    };
  }, [track]);

  return (
    <video
      ref={videoRef}
      autoPlay
      playsInline
      muted
      aria-label={label}
      className={cn(
        'h-full w-full rounded-xl bg-black/80 object-cover',
        mirrored && '-scale-x-100',
      )}
    />
  );
}

const REPORT_REASONS: Array<{ value: RoomReportReason; label: string }> = [
  { value: 'harassment', label: 'Harassment or abusive language' },
  { value: 'inappropriate_audio_video', label: 'Inappropriate audio or video' },
  { value: 'recording_without_consent', label: 'Recording or screenshotting without consent' },
  { value: 'sharing_private_details', label: 'Sharing private personal details' },
  { value: 'spam_disruption', label: 'Spam or disrupting the study session' },
  { value: 'other', label: 'Other safety concern' },
];

export interface StudyRoomPanelProps {
  groupId: string;
  groupName: string;
  groupPath: string;
  focusTitle?: string | null;
  focusRemainingSec: number;
  onStartFocus: () => Promise<void>;
  autoOpenJoin?: boolean;
}

export function StudyRoomPanel({
  groupId,
  groupName,
  groupPath,
  focusTitle,
  focusRemainingSec,
  onStartFocus,
  autoOpenJoin = false,
}: StudyRoomPanelProps) {
  const toast = useToast();
  const qc = useQueryClient();
  const {
    activeRoom,
    connectionState,
    participants,
    micMuted,
    cameraOn,
    screenSharing,
    handRaised,
    dataSaver,
    viewMode,
    mediaError,
    pendingMobileVideoConfirm,
    joinRoom,
    leaveRoom,
    toggleMic,
    toggleCamera,
    cancelMobileVideoConfirm,
    toggleScreenShare,
    toggleHandRaised,
    toggleDataSaver,
    setViewMode,
    clearMediaError,
  } = useStudyRoom();

  const [rulesModalOpen, setRulesModalOpen] = useState(false);
  const [pendingMode, setPendingMode] = useState<'audio' | 'video'>('audio');
  const [mobileSheetExpanded, setMobileSheetExpanded] = useState(true);
  const [privacyExpanded, setPrivacyExpanded] = useState(false);
  const [reportTarget, setReportTarget] = useState<MergedRoomParticipant | null>(null);
  const [reportReason, setReportReason] = useState<RoomReportReason>('harassment');
  const [reportNote, setReportNote] = useState('');
  const [reportAlsoBlock, setReportAlsoBlock] = useState(false);
  const [submittingReport, setSubmittingReport] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const autoJoinedRef = useRef(false);

  const statusQuery = useQuery({
    queryKey: ['community', 'group-room', groupId],
    queryFn: () => fetchGroupRoomStatus(groupId),
    refetchInterval: 20_000,
    retry: false,
  });

  const status = statusQuery.data;
  const isConnectedHere = activeRoom?.groupId === groupId;

  const initiateJoin = async (mode: 'audio' | 'video' = 'audio', acceptRules?: boolean) => {
    if (status && !status.rulesAccepted && !acceptRules) {
      setPendingMode(mode);
      setRulesModalOpen(true);
      return;
    }
    try {
      await joinRoom({ groupId, groupPath, mode, acceptRules });
      setRulesModalOpen(false);
      setMobileSheetExpanded(true);
      void statusQuery.refetch();
    } catch (err) {
      if (err instanceof ApiError) {
        const details = err.details as { reason?: string } | undefined;
        if (details?.reason === 'ROOM_RULES_REQUIRED') {
          setPendingMode(mode);
          setRulesModalOpen(true);
          return;
        }
        toast.show({
          kind: 'error',
          title: 'Could not join study room',
          description: err.message,
        });
      }
    }
  };

  useEffect(() => {
    if (autoOpenJoin && status?.available && !isConnectedHere && !autoJoinedRef.current) {
      autoJoinedRef.current = true;
      void initiateJoin('audio');
    }
  }, [autoOpenJoin, status?.available, isConnectedHere]);

  const handleReportSubmit = async () => {
    if (!activeRoom || !reportTarget) return;
    setSubmittingReport(true);
    try {
      await reportRoomParticipant(activeRoom.roomId, {
        targetUserId: reportTarget.userId,
        reason: reportReason,
        note: reportNote.trim() || undefined,
        alsoBlock: reportAlsoBlock,
      });
      toast.show({
        kind: 'success',
        title: 'Report submitted',
        description: reportAlsoBlock
          ? `Moderators have been notified and ${reportTarget.name} has been blocked.`
          : 'LearnSpace moderators have received the room context and will review promptly.',
      });
      setReportTarget(null);
      setReportNote('');
      setReportAlsoBlock(false);
    } catch (err) {
      toast.show({
        kind: 'error',
        title: 'Could not submit report',
        description: err instanceof ApiError ? err.message : 'Please try again.',
      });
    } finally {
      setSubmittingReport(false);
    }
  };

  const handleQuickBlock = async (p: MergedRoomParticipant) => {
    try {
      await blockCommunityUser(p.userId);
      toast.show({
        kind: 'success',
        title: `${p.name} blocked`,
        description: 'They will not be able to interact with you or join rooms you moderate.',
      });
    } catch (err) {
      toast.show({
        kind: 'error',
        title: 'Could not block user',
        description: err instanceof ApiError ? err.message : 'Please try again.',
      });
    }
  };

  const handleModMute = async (p: MergedRoomParticipant) => {
    if (!activeRoom) return;
    setBusyAction(`mute:${p.userId}`);
    try {
      await moderateMuteRoomParticipant(activeRoom.roomId, p.userId, true);
      toast.show({ kind: 'success', title: `Muted ${p.name}` });
    } catch (err) {
      toast.show({
        kind: 'error',
        title: 'Mute failed',
        description: err instanceof ApiError ? err.message : 'Try again.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleModRemove = async (p: MergedRoomParticipant) => {
    if (!activeRoom) return;
    setBusyAction(`remove:${p.userId}`);
    try {
      await moderateRemoveRoomParticipant(
        activeRoom.roomId,
        p.userId,
        'Removed by study group moderator',
        true,
      );
      toast.show({
        kind: 'success',
        title: `Removed ${p.name}`,
        description: 'They have been disconnected and cannot rejoin this group’s room.',
      });
      void statusQuery.refetch();
    } catch (err) {
      toast.show({
        kind: 'error',
        title: 'Remove failed',
        description: err instanceof ApiError ? err.message : 'Try again.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleToggleLock = async () => {
    if (!activeRoom) return;
    setBusyAction('lock');
    try {
      const res = await moderateLockRoom(activeRoom.roomId, !activeRoom.isLocked);
      toast.show({
        kind: 'success',
        title: res.isLocked ? 'Room locked' : 'Room unlocked',
      });
      void statusQuery.refetch();
      void qc.invalidateQueries({ queryKey: ['community', 'group-room', groupId] });
    } catch (err) {
      toast.show({
        kind: 'error',
        title: 'Could not update lock state',
        description: err instanceof ApiError ? err.message : 'Try again.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleEndRoom = async () => {
    if (!activeRoom) return;
    setBusyAction('end');
    try {
      await moderateEndRoom(activeRoom.roomId, 'Ended by moderator');
      await leaveRoom();
      toast.show({ kind: 'info', title: 'Study room ended for everyone' });
      void statusQuery.refetch();
    } catch (err) {
      toast.show({
        kind: 'error',
        title: 'Could not end room',
        description: err instanceof ApiError ? err.message : 'Try again.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const videoParticipants = participants.filter((p) => p.videoEnabled || p.screenSharing);
  const activeSpeaker =
    videoParticipants.find((p) => p.screenSharing) ??
    videoParticipants.find((p) => p.isSpeaking) ??
    videoParticipants[0];

  // Compact launcher card when not connected to this group's room
  if (!isConnectedHere) {
    const activeCount = status?.room?.activeCount ?? 0;
    return (
      <>
        <Card className="p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <div
                className={cn(
                  'flex h-11 w-11 shrink-0 items-center justify-center rounded-xl',
                  activeCount > 0
                    ? 'bg-success/15 text-success'
                    : 'bg-primary-500/15 text-primary-600 dark:text-primary-400',
                )}
              >
                <Headphones className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-display text-sm font-bold text-fg">Live Voice Study Room</h2>
                  {activeCount > 0 ? (
                    <Badge tone="success">{activeCount} studying live</Badge>
                  ) : (
                    <Badge tone="neutral">Audio first</Badge>
                  )}
                  <Badge tone="neutral" className="text-[11px]">
                    Not recorded
                  </Badge>
                </div>
                <p className="mt-0.5 text-xs font-medium text-muted">
                  {status?.unavailableReason
                    ? status.unavailableReason
                    : activeCount > 0
                      ? 'Join with your microphone muted by default. Group chat stays right beside you.'
                      : 'Start a live voice room for group members. Audio-only by default to save mobile data.'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                variant="primary"
                pill
                disabled={
                  statusQuery.isLoading || !status?.available || connectionState === 'joining'
                }
                loading={connectionState === 'joining'}
                onClick={() => void initiateJoin('audio')}
                className="min-h-[44px] px-4"
              >
                <Headphones className="h-4 w-4" aria-hidden="true" />
                {activeCount > 0 ? 'Join voice room' : 'Voice room'}
              </Button>
            </div>
          </div>

          {mediaError ? (
            <MediaErrorBox
              error={mediaError}
              onDismiss={clearMediaError}
              onRetry={() => void initiateJoin('audio')}
            />
          ) : null}
        </Card>

        <RulesModal
          open={rulesModalOpen}
          rules={status?.rules ?? []}
          privacyNote={status?.privacyNote ?? ''}
          retentionDays={status?.logRetentionDays ?? 30}
          groupName={groupName}
          onClose={() => setRulesModalOpen(false)}
          onAccept={() => void initiateJoin(pendingMode, true)}
        />
      </>
    );
  }

  // Active room UI (desktop full panel + phone bottom sheet with 44px+ Mute & Leave buttons)
  const roomContent = (
    <div className="flex flex-col gap-3">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line/70 pb-3">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold',
              connectionState === 'reconnecting'
                ? 'bg-warning/20 text-warning'
                : 'bg-success/15 text-success',
            )}
          >
            {connectionState === 'reconnecting' ? (
              <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Wifi className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {connectionState === 'reconnecting' ? 'Reconnecting…' : 'Live Voice Room'}
          </span>

          <Badge tone="neutral" className="font-semibold">
            {participants.length}/{activeRoom.maxParticipants} members
          </Badge>

          <button
            type="button"
            onClick={() => setPrivacyExpanded((v) => !v)}
            className="inline-flex items-center gap-1 rounded-full border border-line bg-surface px-2.5 py-1 text-xs font-semibold text-fg transition hover:bg-surface2"
          >
            <Shield
              className="h-3.5 w-3.5 text-primary-600 dark:text-primary-400"
              aria-hidden="true"
            />
            This room is not recorded
          </button>

          {activeRoom.isLocked ? (
            <Badge tone="warning" className="inline-flex items-center gap-1">
              <Lock className="h-3 w-3" aria-hidden="true" />
              Locked
            </Badge>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Shared focus timer ("Study together") */}
          {focusRemainingSec > 0 ? (
            <Badge tone="success" className="inline-flex items-center gap-1.5 px-3 py-1 font-bold">
              <Timer className="h-3.5 w-3.5" aria-hidden="true" />
              {focusTitle ?? 'Study together'}: {Math.floor(focusRemainingSec / 60)}:
              {String(focusRemainingSec % 60).padStart(2, '0')}
            </Badge>
          ) : (
            <Button
              size="sm"
              variant="secondary"
              pill
              onClick={() => void onStartFocus()}
              className="min-h-[38px]"
            >
              <Timer className="h-3.5 w-3.5" aria-hidden="true" />
              Study together (25m)
            </Button>
          )}

          {activeRoom.isModerator ? (
            <>
              <Button
                size="sm"
                variant="secondary"
                pill
                disabled={busyAction === 'lock'}
                onClick={() => void handleToggleLock()}
                className="min-h-[38px]"
              >
                {activeRoom.isLocked ? (
                  <Unlock className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {activeRoom.isLocked ? 'Unlock' : 'Lock room'}
              </Button>
              <Button
                size="sm"
                variant="danger"
                pill
                disabled={busyAction === 'end'}
                onClick={() => void handleEndRoom()}
                className="min-h-[38px]"
              >
                End room
              </Button>
            </>
          ) : null}
        </div>
      </div>

      {/* Expandable plain-language privacy note */}
      {privacyExpanded ? (
        <div className="rounded-xl border border-line bg-surface2/80 p-3 text-xs font-medium text-fg">
          <p>{activeRoom.privacyNote}</p>
          <p className="mt-1 text-muted">
            Attendance log retention: {activeRoom.logRetentionDays} days. Audio and video streams
            are never recorded or transcribed.
          </p>
        </div>
      ) : null}

      {/* Reconnecting alert */}
      {connectionState === 'reconnecting' ? (
        <div
          role="alert"
          className="flex items-center justify-between gap-2 rounded-xl border border-warning/40 bg-warning/15 px-3 py-2 text-xs font-semibold text-fg"
        >
          <span>Connection dropped. Trying to reconnect automatically…</span>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => void initiateJoin(cameraOn ? 'video' : 'audio', true)}
          >
            Reconnect now
          </Button>
        </div>
      ) : null}

      {mediaError ? (
        <MediaErrorBox
          error={mediaError}
          onDismiss={clearMediaError}
          onRetry={() => void toggleMic()}
        />
      ) : null}

      {/* Phase 2 Video & Screen Share Stage (University groups only when video tracks exist) */}
      {videoParticipants.length > 0 && !dataSaver ? (
        <div className="space-y-2 rounded-2xl border border-line/70 bg-surface2/50 p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-fg">Video Stage · 360p Adaptive</span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                aria-pressed={viewMode === 'grid'}
                className={cn(
                  'inline-flex min-h-[34px] items-center gap-1 rounded-lg px-2.5 text-xs font-semibold transition',
                  viewMode === 'grid'
                    ? 'bg-primary-600 text-onPrimary'
                    : 'bg-surface text-fg hover:bg-surface2',
                )}
              >
                <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
                Grid
              </button>
              <button
                type="button"
                onClick={() => setViewMode('speaker')}
                aria-pressed={viewMode === 'speaker'}
                className={cn(
                  'inline-flex min-h-[34px] items-center gap-1 rounded-lg px-2.5 text-xs font-semibold transition',
                  viewMode === 'speaker'
                    ? 'bg-primary-600 text-onPrimary'
                    : 'bg-surface text-fg hover:bg-surface2',
                )}
              >
                <UserSquare2 className="h-3.5 w-3.5" aria-hidden="true" />
                Speaker
              </button>
            </div>
          </div>

          {viewMode === 'speaker' && activeSpeaker ? (
            <div className="space-y-2">
              <div className="relative aspect-video w-full overflow-hidden rounded-xl border border-line bg-black">
                <VideoTrackView
                  track={activeSpeaker.screenElementTrack ?? activeSpeaker.videoElementTrack}
                  label={`${activeSpeaker.name} ${activeSpeaker.screenSharing ? 'screen share' : 'camera'}`}
                  mirrored={activeSpeaker.isLocal && !activeSpeaker.screenSharing}
                />
                <span className="absolute bottom-2 left-2 rounded-full bg-black/70 px-2.5 py-0.5 text-xs font-semibold text-white">
                  {activeSpeaker.name}
                  {activeSpeaker.screenSharing ? ' (Sharing screen)' : ''}
                </span>
              </div>
              {videoParticipants.length > 1 ? (
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                  {videoParticipants
                    .filter((p) => p.userId !== activeSpeaker.userId)
                    .map((p) => (
                      <div
                        key={p.userId}
                        className="relative aspect-video overflow-hidden rounded-lg border border-line bg-black"
                      >
                        <VideoTrackView
                          track={p.videoElementTrack}
                          label={`${p.name} camera`}
                          mirrored={p.isLocal}
                        />
                        <span className="absolute bottom-1 left-1 truncate rounded bg-black/70 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                          {p.name}
                        </span>
                      </div>
                    ))}
                </div>
              ) : null}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {videoParticipants.map((p) => (
                <div
                  key={p.userId}
                  className={cn(
                    'relative aspect-video overflow-hidden rounded-xl border bg-black',
                    p.isSpeaking ? 'border-2 border-success' : 'border-line',
                  )}
                >
                  <VideoTrackView
                    track={p.screenElementTrack ?? p.videoElementTrack}
                    label={`${p.name} video`}
                    mirrored={p.isLocal && !p.screenSharing}
                  />
                  <span className="absolute bottom-2 left-2 rounded-full bg-black/70 px-2.5 py-0.5 text-xs font-semibold text-white">
                    {p.name}
                    {p.screenSharing ? ' (Screen)' : ''}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : null}

      {/* Participants List */}
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {participants.map((p) => (
          <div
            key={p.userId}
            className={cn(
              'flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 transition',
              p.isSpeaking
                ? 'border-success bg-success/10 shadow-sm'
                : 'border-line/70 bg-surface/80',
            )}
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <div
                className={cn('relative rounded-full p-0.5', p.isSpeaking && 'ring-2 ring-success')}
              >
                <Avatar name={p.name} src={p.avatarUrl} size="sm" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="truncate text-xs font-bold text-fg">
                    {p.name}
                    {p.isLocal ? ' (You)' : ''}
                  </span>
                  {p.role === 'owner' || p.role === 'moderator' ? (
                    <Badge tone="neutral" className="text-[10px]">
                      {p.role === 'owner' ? 'Host' : 'Mod'}
                    </Badge>
                  ) : null}
                </div>
                <div className="mt-0.5 flex items-center gap-1.5 text-[11px] font-medium text-muted">
                  {p.audioMuted ? (
                    <span className="inline-flex items-center gap-0.5">
                      <MicOff className="h-3 w-3" aria-hidden="true" /> Muted
                    </span>
                  ) : p.isSpeaking ? (
                    <span className="inline-flex items-center gap-0.5 font-semibold text-success">
                      <Mic className="h-3 w-3" aria-hidden="true" /> Speaking
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-0.5">
                      <Mic className="h-3 w-3" aria-hidden="true" /> Mic on
                    </span>
                  )}
                  {p.handRaised ? (
                    <span className="inline-flex items-center gap-0.5 font-semibold text-warning">
                      · <Hand className="h-3 w-3" aria-hidden="true" /> Hand up
                    </span>
                  ) : null}
                </div>
              </div>
            </div>

            {!p.isLocal ? (
              <div className="flex shrink-0 items-center gap-1">
                {activeRoom.isModerator ? (
                  <>
                    <button
                      type="button"
                      onClick={() => void handleModMute(p)}
                      disabled={busyAction === `mute:${p.userId}`}
                      aria-label={`Mute ${p.name}`}
                      title={`Mute ${p.name}`}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-line bg-surface text-fg transition hover:bg-surface2"
                    >
                      <MicOff className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    {p.role !== 'owner' ? (
                      <button
                        type="button"
                        onClick={() => void handleModRemove(p)}
                        disabled={busyAction === `remove:${p.userId}`}
                        aria-label={`Remove and ban ${p.name}`}
                        title={`Remove ${p.name} from room`}
                        className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-danger/40 bg-danger/10 text-danger transition hover:bg-danger/20"
                      >
                        <UserMinus className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    ) : null}
                  </>
                ) : null}
                <button
                  type="button"
                  onClick={() => setReportTarget(p)}
                  aria-label={`Report or block ${p.name}`}
                  title={`Report or block ${p.name}`}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-line bg-surface text-muted transition hover:bg-surface2 hover:text-danger"
                >
                  <Flag className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            ) : null}
          </div>
        ))}
      </div>

      {/* Controls Bar (all 44px+ tap targets) */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line/70 pt-3">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant={micMuted ? 'secondary' : 'primary'}
            pill
            onClick={() => void toggleMic()}
            aria-pressed={!micMuted}
            className="min-h-[44px] px-4 font-bold"
          >
            {micMuted ? (
              <MicOff className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Mic className="h-4 w-4" aria-hidden="true" />
            )}
            {micMuted ? 'Unmute' : 'Mute'}
          </Button>

          <Button
            variant={handRaised ? 'primary' : 'secondary'}
            pill
            onClick={() => void toggleHandRaised()}
            aria-pressed={handRaised}
            className="min-h-[44px] px-4"
          >
            <Hand className="h-4 w-4" aria-hidden="true" />
            {handRaised ? 'Lower hand' : 'Raise hand'}
          </Button>

          {activeRoom.canUseVideo ? (
            <Button
              variant={cameraOn ? 'primary' : 'secondary'}
              pill
              onClick={() => void toggleCamera(false)}
              aria-pressed={cameraOn}
              className="min-h-[44px] px-4"
            >
              {cameraOn ? (
                <Video className="h-4 w-4" aria-hidden="true" />
              ) : (
                <VideoOff className="h-4 w-4" aria-hidden="true" />
              )}
              {cameraOn ? 'Camera on' : 'Camera'}
            </Button>
          ) : null}

          {activeRoom.canScreenShare ? (
            <Button
              variant={screenSharing ? 'primary' : 'secondary'}
              pill
              onClick={() => void toggleScreenShare()}
              aria-pressed={screenSharing}
              className="min-h-[44px] px-4"
            >
              <MonitorUp className="h-4 w-4" aria-hidden="true" />
              {screenSharing ? 'Stop sharing' : 'Share screen'}
            </Button>
          ) : null}

          <Button
            variant={dataSaver ? 'primary' : 'secondary'}
            pill
            onClick={() => void toggleDataSaver()}
            aria-pressed={dataSaver}
            className="min-h-[44px] px-4"
          >
            Data saver: {dataSaver ? 'On' : 'Off'}
          </Button>
        </div>

        <Button
          variant="danger"
          pill
          onClick={() => void leaveRoom()}
          className="min-h-[44px] px-5 font-bold"
        >
          <PhoneOff className="h-4 w-4" aria-hidden="true" />
          Leave room
        </Button>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop: inline full glass card alongside/above group chat */}
      <Card className="hidden p-4 sm:p-5 md:block">{roomContent}</Card>

      {/* Mobile: sticky bottom sheet with big 44px+ Mute & Leave controls */}
      <div className="md:hidden">
        <Card className="p-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full bg-success" aria-hidden="true" />
              <span className="text-xs font-bold text-fg">
                Live Voice Room · {participants.length} in room
              </span>
            </div>
            <button
              type="button"
              onClick={() => setMobileSheetExpanded((v) => !v)}
              className="inline-flex min-h-[38px] items-center gap-1 rounded-full border border-line bg-surface px-3 text-xs font-semibold text-fg"
            >
              {mobileSheetExpanded ? (
                <>
                  Hide sheet <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                </>
              ) : (
                <>
                  Open room <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                </>
              )}
            </button>
          </div>
        </Card>

        {mobileSheetExpanded ? (
          <div
            role="region"
            aria-label="Mobile live study room sheet"
            className="glass-card fixed inset-x-2 bottom-[74px] z-40 max-h-[72vh] overflow-y-auto rounded-2xl border border-line p-4 shadow-2xl"
          >
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wide text-muted">
                {groupName} · Live Room
              </span>
              <button
                type="button"
                aria-label="Minimize room sheet"
                onClick={() => setMobileSheetExpanded(false)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-line bg-surface text-fg"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            {roomContent}
          </div>
        ) : null}
      </div>

      {/* Mobile Data Video Warning Modal */}
      <Modal
        open={pendingMobileVideoConfirm}
        onClose={cancelMobileVideoConfirm}
        title="Turn on video on mobile data?"
      >
        <div className="space-y-4 text-sm text-fg">
          <p>
            You appear to be on a mobile or limited data connection. Video is capped at{' '}
            <strong>360p</strong> to save data, but voice-only uses much less bandwidth.
          </p>
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="secondary" pill onClick={cancelMobileVideoConfirm}>
              Stay audio-only
            </Button>
            <Button variant="primary" pill onClick={() => void toggleCamera(true)}>
              Turn on 360p video
            </Button>
          </div>
        </div>
      </Modal>

      {/* In-Room Report & Block Modal */}
      <Modal
        open={Boolean(reportTarget)}
        onClose={() => setReportTarget(null)}
        title={reportTarget ? `Report or block ${reportTarget.name}` : 'Report participant'}
      >
        {reportTarget ? (
          <div className="space-y-4">
            <p className="text-xs font-medium text-muted">
              Your report goes straight to the LearnSpace moderation queue with room context (group,
              time, and participant list).
            </p>
            <div className="space-y-1.5">
              <label htmlFor="room-report-reason" className="block text-xs font-bold text-fg">
                Reason
              </label>
              <select
                id="room-report-reason"
                value={reportReason}
                onChange={(e) => setReportReason(e.target.value as RoomReportReason)}
                className="h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm font-medium text-fg focus:border-primary-500 focus:outline-none"
              >
                {REPORT_REASONS.map((r) => (
                  <option key={r.value} value={r.value}>
                    {r.label}
                  </option>
                ))}
              </select>
            </div>
            <Textarea
              label="Optional details"
              value={reportNote}
              onChange={(e) => setReportNote(e.target.value)}
              placeholder="Briefly describe what happened..."
              rows={3}
            />
            <label className="flex min-h-[40px] cursor-pointer items-center gap-2 text-xs font-semibold text-fg">
              <input
                type="checkbox"
                checked={reportAlsoBlock}
                onChange={(e) => setReportAlsoBlock(e.target.checked)}
                className="h-4 w-4 rounded border-line"
              />
              Also block {reportTarget.name}
            </label>
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <Button
                variant="secondary"
                size="sm"
                pill
                onClick={async () => {
                  await handleQuickBlock(reportTarget);
                  setReportTarget(null);
                }}
              >
                Block only
              </Button>
              <div className="flex items-center gap-2">
                <Button variant="ghost" size="sm" onClick={() => setReportTarget(null)}>
                  Cancel
                </Button>
                <Button
                  variant="danger"
                  size="sm"
                  pill
                  loading={submittingReport}
                  onClick={() => void handleReportSubmit()}
                >
                  <ShieldAlert className="h-4 w-4" aria-hidden="true" />
                  Submit report
                </Button>
              </div>
            </div>
          </div>
        ) : null}
      </Modal>
    </>
  );
}

function RulesModal({
  open,
  rules,
  privacyNote,
  retentionDays,
  groupName,
  onClose,
  onAccept,
}: {
  open: boolean;
  rules: string[];
  privacyNote: string;
  retentionDays: number;
  groupName: string;
  onClose: () => void;
  onAccept: () => void;
}) {
  return (
    <Modal open={open} onClose={onClose} title={`Community rules for ${groupName} live room`}>
      <div className="space-y-4">
        <p className="text-sm font-medium text-fg">
          Before joining your first live study room on LearnSpace, please agree to these safety
          rules:
        </p>
        <ul className="space-y-2 rounded-xl border border-line bg-surface2/60 p-3.5 text-sm font-medium text-fg">
          {(rules.length > 0
            ? rules
            : [
                'Be respectful and stay focused on studying together.',
                'No harassment, hate speech, bullying, or disruptive behaviour.',
                'No recording, screen-capturing, or screenshots without clear consent.',
                'Do not share private personal details (phone numbers, addresses, passwords).',
              ]
          ).map((rule) => (
            <li key={rule} className="flex items-start gap-2">
              <Shield
                className="mt-0.5 h-4 w-4 shrink-0 text-primary-600 dark:text-primary-400"
                aria-hidden="true"
              />
              <span>{rule}</span>
            </li>
          ))}
        </ul>
        <div className="rounded-xl border border-line bg-surface p-3 text-xs font-medium text-muted">
          <p className="font-bold text-fg">Privacy & no-recording notice</p>
          <p className="mt-1">
            {privacyNote ||
              'This room is not recorded and no transcripts are stored. Join/leave attendance logs are kept for a limited retention period for safety investigations only.'}{' '}
            (Retention window: {retentionDays} days.)
          </p>
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="secondary" pill onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" pill onClick={onAccept} className="min-h-[44px] px-5">
            I agree · Join muted
          </Button>
        </div>
      </div>
    </Modal>
  );
}

function MediaErrorBox({
  error,
  onDismiss,
  onRetry,
}: {
  error: {
    title: string;
    message: string;
    steps?: Array<{ platform: string; instruction: string }>;
  };
  onDismiss: () => void;
  onRetry: () => void;
}) {
  return (
    <div
      role="alert"
      className="mt-3 rounded-xl border border-danger/40 bg-danger/10 p-3.5 text-xs text-fg"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-start gap-2">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-danger" aria-hidden="true" />
          <div>
            <p className="font-bold text-fg">{error.title}</p>
            <p className="mt-0.5 font-medium text-muted">{error.message}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss error"
          className="rounded p-1 text-muted hover:bg-surface2 hover:text-fg"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
      {error.steps && error.steps.length > 0 ? (
        <ul className="mt-2.5 space-y-1.5 rounded-lg border border-line bg-surface/90 p-2.5">
          {error.steps.map((s) => (
            <li key={s.platform} className="text-[11px] font-medium text-fg">
              <strong>{s.platform}:</strong> {s.instruction}
            </li>
          ))}
        </ul>
      ) : null}
      <div className="mt-2.5">
        <Button size="sm" variant="secondary" pill onClick={onRetry}>
          Try again
        </Button>
      </div>
    </div>
  );
}
