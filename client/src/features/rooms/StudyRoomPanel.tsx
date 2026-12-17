import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Flag,
  Hand,
  Headphones,
  LayoutGrid,
  Lock,
  Maximize2,
  MessageSquare,
  Mic,
  MicOff,
  Minimize2,
  MonitorOff,
  MonitorUp,
  PhoneOff,
  Pin,
  PinOff,
  RefreshCcw,
  Shield,
  ShieldAlert,
  Timer,
  Unlock,
  UserMinus,
  Users,
  UserSquare2,
  Video,
  VideoOff,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../../app/AuthContext';
import {
  AnimatedCount,
  AnimatePresence,
  Avatar,
  Badge,
  Button,
  Card,
  Modal,
  motion,
  MOTION_EASE,
  roomTileVariants,
  SpeakingBars,
  Textarea,
  cn,
  useToast,
} from '../../design';
import { ApiError } from '../../lib/apiClient';
import { blockCommunityUser } from '../community/communityApi';
import { PreJoinScreen, type PreJoinSelection } from './PreJoinScreen';
import {
  fetchGroupRoomStatus,
  moderateEndRoom,
  moderateLockRoom,
  moderateRemoveRoomParticipant,
  moderateRoomParticipantMedia,
  reportRoomParticipant,
  type RoomReportReason,
} from './roomsApi';
import { isScreenShareSupported } from './rtcClient';
import { useStudyRoom, type MergedRoomParticipant } from './StudyRoomContext';

function useIsDesktop(breakpointPx = 768): boolean {
  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia(`(min-width: ${breakpointPx}px)`).matches
      : true,
  );

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia(`(min-width: ${breakpointPx}px)`);
    const update = () => setIsDesktop(mq.matches);
    update();
    mq.addEventListener?.('change', update);
    return () => mq.removeEventListener?.('change', update);
  }, [breakpointPx]);

  return isDesktop;
}

function VideoTrackView({
  track,
  label,
  mirrored = false,
  contain = false,
}: {
  track?: {
    attach: (el: HTMLMediaElement) => HTMLMediaElement;
    detach: (el?: HTMLMediaElement) => HTMLMediaElement[];
  };
  label: string;
  mirrored?: boolean;
  contain?: boolean;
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
        'h-full w-full bg-black/90',
        contain ? 'object-contain' : 'object-cover',
        mirrored && '-scale-x-100',
      )}
    />
  );
}

function ParticipantTile({
  participant,
  isPinned,
  isModerator,
  dataSaver,
  compact = false,
  busyAction,
  onPinToggle,
  onMinimizeSelf,
  onVisibilityChange,
  onReport,
  onModMedia,
  onModRemove,
}: {
  participant: MergedRoomParticipant;
  isPinned: boolean;
  isModerator: boolean;
  dataSaver: boolean;
  compact?: boolean;
  busyAction: string | null;
  onPinToggle: () => void;
  onMinimizeSelf?: () => void;
  onVisibilityChange: (visible: boolean) => void;
  onReport: () => void;
  onModMedia: (source: 'audio' | 'camera' | 'screen_share') => void;
  onModRemove: () => void;
}) {
  const tileRef = useRef<HTMLDivElement | null>(null);

  // Pause remote camera subscription automatically when a tile scrolls off-screen
  useEffect(() => {
    const el = tileRef.current;
    if (!el || participant.isLocal || typeof IntersectionObserver === 'undefined') return;
    const obs = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) onVisibilityChange(entry.isIntersecting);
      },
      { threshold: 0.1 },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [participant.isLocal, onVisibilityChange]);

  const showLiveVideo = Boolean(
    participant.videoEnabled && participant.videoElementTrack && !dataSaver,
  );

  return (
    <motion.div
      ref={tileRef}
      layout="position"
      variants={roomTileVariants}
      initial="initial"
      animate="animate"
      exit="exit"
      data-testid={`room-tile-${participant.userId}`}
      className={cn(
        'group relative flex aspect-video w-full flex-col justify-between overflow-hidden rounded-2xl border transition-[border-color,box-shadow] duration-fast',
        participant.isSpeaking
          ? 'border-2 border-success shadow-md ring-2 ring-success/35'
          : 'border-line/80 bg-surface2/80',
        compact && 'min-w-[160px] shrink-0 snap-start',
      )}
    >
      <AnimatePresence mode="wait" initial={false}>
        {showLiveVideo ? (
          <motion.div
            key="video"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.12, ease: MOTION_EASE }}
            className="h-full w-full"
          >
            <VideoTrackView
              track={participant.videoElementTrack}
              label={`${participant.name} live camera`}
              mirrored={participant.isLocal}
            />
          </motion.div>
        ) : (
          <motion.div
            key="avatar"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.12, ease: MOTION_EASE }}
            className="flex h-full w-full flex-col items-center justify-center gap-2 bg-surface2/70 p-3"
          >
            <div
              className={cn(
                'rounded-full p-1 transition-[box-shadow] duration-fast',
                participant.isSpeaking && 'ring-4 ring-success/70',
              )}
            >
              <Avatar
                name={participant.name}
                src={participant.avatarUrl}
                size={compact ? 'md' : 'lg'}
              />
            </div>
            {!compact ? (
              <span className="text-[11px] font-semibold text-muted">
                {dataSaver && participant.videoEnabled
                  ? 'Video paused (Data saver)'
                  : participant.isSpeaking
                    ? 'Speaking…'
                    : 'Camera off'}
              </span>
            ) : null}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Top overlay: badges & quick tile controls */}
      <div className="pointer-events-none absolute inset-x-2 top-2 flex items-start justify-between gap-1.5">
        <div className="flex flex-wrap items-center gap-1">
          {participant.role === 'owner' || participant.role === 'moderator' ? (
            <span className="rounded-full bg-black/70 px-2 py-0.5 text-[10px] font-bold text-white">
              {participant.role === 'owner' ? 'Host' : 'Mod'}
            </span>
          ) : null}
          {participant.handRaised ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-warning px-2 py-0.5 text-[10px] font-bold text-black">
              <Hand className="h-3 w-3" aria-hidden="true" /> Hand up
            </span>
          ) : null}
          {isPinned ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-primary-600 px-2 py-0.5 text-[10px] font-bold text-white">
              <Pin className="h-3 w-3" aria-hidden="true" /> Pinned
            </span>
          ) : null}
        </div>

        <div className="pointer-events-auto flex items-center gap-1">
          <button
            type="button"
            onClick={onPinToggle}
            aria-label={isPinned ? `Unpin ${participant.name}` : `Pin ${participant.name}`}
            title={isPinned ? 'Unpin tile' : 'Pin tile'}
            className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-black/65 text-white transition hover:bg-black/85 focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            {isPinned ? (
              <PinOff className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Pin className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>

          {participant.isLocal && onMinimizeSelf ? (
            <button
              type="button"
              onClick={onMinimizeSelf}
              aria-label="Minimize self view"
              title="Minimize self view"
              className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-black/65 text-white transition hover:bg-black/85"
            >
              <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          ) : null}

          {!participant.isLocal ? (
            <>
              {isModerator ? (
                <>
                  <button
                    type="button"
                    disabled={busyAction === `audio:${participant.userId}`}
                    onClick={() => onModMedia('audio')}
                    aria-label={`Mute ${participant.name}`}
                    title={`Mute ${participant.name}`}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-black/65 text-white transition hover:bg-black/85"
                  >
                    <MicOff className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  {participant.videoEnabled ? (
                    <button
                      type="button"
                      disabled={busyAction === `camera:${participant.userId}`}
                      onClick={() => onModMedia('camera')}
                      aria-label={`Turn off ${participant.name}'s camera`}
                      title="Turn off camera"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-black/65 text-white transition hover:bg-black/85"
                    >
                      <VideoOff className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  ) : null}
                  {participant.screenSharing ? (
                    <button
                      type="button"
                      disabled={busyAction === `screen_share:${participant.userId}`}
                      onClick={() => onModMedia('screen_share')}
                      aria-label={`Stop ${participant.name}'s screen share`}
                      title="Stop screen share"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-dangerFill/90 text-onPrimary transition hover:bg-dangerFill"
                    >
                      <MonitorOff className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  ) : null}
                  {participant.role !== 'owner' ? (
                    <button
                      type="button"
                      disabled={busyAction === `remove:${participant.userId}`}
                      onClick={onModRemove}
                      aria-label={`Remove ${participant.name}`}
                      title="Remove from room"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-dangerFill/85 text-onPrimary transition hover:bg-dangerFill"
                    >
                      <UserMinus className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  ) : null}
                </>
              ) : null}
              <button
                type="button"
                onClick={onReport}
                aria-label={`Report or block ${participant.name}`}
                title={`Report or block ${participant.name}`}
                className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-black/65 text-white transition hover:bg-danger"
              >
                <Flag className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </>
          ) : null}
        </div>
      </div>

      {/* Bottom overlay: name + mic status + live speaking bars */}
      <div className="pointer-events-none absolute inset-x-2 bottom-2 flex items-center justify-between gap-2">
        <span className="inline-flex max-w-[85%] items-center gap-1.5 truncate rounded-full bg-black/70 px-2.5 py-1 text-xs font-semibold text-white">
          {participant.audioMuted ? (
            <MicOff className="h-3.5 w-3.5 shrink-0 text-danger" aria-hidden="true" />
          ) : (
            <Mic
              className={cn(
                'h-3.5 w-3.5 shrink-0',
                participant.isSpeaking ? 'text-success' : 'text-white',
              )}
              aria-hidden="true"
            />
          )}
          <span className="truncate">
            {participant.name}
            {participant.isLocal ? ' (You)' : ''}
          </span>
          <SpeakingBars active={participant.isSpeaking && !participant.audioMuted} />
        </span>
      </div>
    </motion.div>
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
  onFocusChat?: () => void;
  autoOpenJoin?: boolean;
}

export function StudyRoomPanel({
  groupId,
  groupName,
  groupPath,
  focusTitle,
  focusRemainingSec,
  onStartFocus,
  onFocusChat,
  autoOpenJoin = false,
}: StudyRoomPanelProps) {
  const { user } = useAuth();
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
    pinnedUserId,
    selfViewMinimized,
    weakConnectionPausedVideo,
    mediaError,
    pendingMobileVideoConfirm,
    joinRoom,
    leaveRoom,
    toggleMic,
    toggleCamera,
    flipCamera,
    cancelMobileVideoConfirm,
    toggleScreenShare,
    toggleHandRaised,
    toggleDataSaver,
    switchToAudioOnly,
    setViewMode,
    setPinnedUserId,
    setSelfViewMinimized,
    setTileVisibility,
    clearMediaError,
    dismissWeakConnectionNotice,
  } = useStudyRoom();

  const isDesktop = useIsDesktop(768);
  const [rulesModalOpen, setRulesModalOpen] = useState(false);
  const [preJoinOpen, setPreJoinOpen] = useState(false);
  const [mobileFullscreen, setMobileFullscreen] = useState(true);
  const [peopleDrawerOpen, setPeopleDrawerOpen] = useState(false);
  const [privacyExpanded, setPrivacyExpanded] = useState(false);
  const [reportTarget, setReportTarget] = useState<MergedRoomParticipant | null>(null);
  const [reportReason, setReportReason] = useState<RoomReportReason>('harassment');
  const [reportNote, setReportNote] = useState('');
  const [reportAlsoBlock, setReportAlsoBlock] = useState(false);
  const [submittingReport, setSubmittingReport] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const autoOpenedRef = useRef(false);

  const statusQuery = useQuery({
    queryKey: ['community', 'group-room', groupId],
    queryFn: () => fetchGroupRoomStatus(groupId),
    refetchInterval: 20_000,
    retry: false,
  });

  const status = statusQuery.data;
  const isConnectedHere = activeRoom?.groupId === groupId;
  const screenShareCapable = isScreenShareSupported();

  const openJoinFlow = () => {
    if (status && !status.rulesAccepted) {
      setRulesModalOpen(true);
      return;
    }
    setPreJoinOpen(true);
  };

  const executeJoin = async (selection: PreJoinSelection, acceptRules?: boolean) => {
    try {
      await joinRoom({
        groupId,
        groupPath,
        mode: selection.cameraEnabled ? 'video' : 'audio',
        acceptRules,
        initialMicEnabled: selection.micEnabled,
        initialCameraEnabled: selection.cameraEnabled,
        audioOnlyMode: selection.audioOnlyMode,
        micDeviceId: selection.micDeviceId,
        cameraDeviceId: selection.cameraDeviceId,
        speakerDeviceId: selection.speakerDeviceId,
      });
      setPreJoinOpen(false);
      setRulesModalOpen(false);
      setMobileFullscreen(true);
      void statusQuery.refetch();
    } catch (err) {
      if (err instanceof ApiError) {
        const details = err.details as { reason?: string } | undefined;
        if (details?.reason === 'ROOM_RULES_REQUIRED') {
          setPreJoinOpen(false);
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
    if (autoOpenJoin && status?.available && !isConnectedHere && !autoOpenedRef.current) {
      autoOpenedRef.current = true;
      if (!status.rulesAccepted) setRulesModalOpen(true);
      else setPreJoinOpen(true);
    }
  }, [autoOpenJoin, status?.available, status?.rulesAccepted, isConnectedHere]);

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
          ? `Moderators notified and ${reportTarget.name} has been blocked.`
          : 'LearnSpace moderators received the room context (no video stored).',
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
        description: 'They cannot interact with you or join rooms you moderate.',
      });
    } catch (err) {
      toast.show({
        kind: 'error',
        title: 'Could not block user',
        description: err instanceof ApiError ? err.message : 'Please try again.',
      });
    }
  };

  const handleModMedia = async (
    p: MergedRoomParticipant,
    source: 'audio' | 'camera' | 'screen_share',
  ) => {
    if (!activeRoom) return;
    setBusyAction(`${source}:${p.userId}`);
    try {
      await moderateRoomParticipantMedia(activeRoom.roomId, p.userId, source, true);
      toast.show({
        kind: 'success',
        title:
          source === 'audio'
            ? `Muted ${p.name}`
            : source === 'camera'
              ? `Turned off ${p.name}'s camera`
              : `Stopped ${p.name}'s screen share`,
      });
    } catch (err) {
      toast.show({
        kind: 'error',
        title: 'Moderation action failed',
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
      toast.show({ kind: 'success', title: res.isLocked ? 'Room locked' : 'Room unlocked' });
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

  // Launcher card when not connected to this group's room
  if (!isConnectedHere) {
    const activeCount = status?.room?.activeCount ?? 0;
    const activeCamCount = status?.activeCameraCount ?? 0;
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
                {status?.videoAllowed ? (
                  <Video className="h-5 w-5" aria-hidden="true" />
                ) : (
                  <Headphones className="h-5 w-5" aria-hidden="true" />
                )}
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-display text-sm font-bold text-fg">
                    {status?.videoAllowed ? 'Live Voice & Video Room' : 'Live Voice Study Room'}
                  </h2>
                  {activeCount > 0 ? (
                    <Badge tone="success">
                      {activeCount} live{activeCamCount > 0 ? ` · ${activeCamCount} cam` : ''}
                    </Badge>
                  ) : (
                    <Badge tone="neutral">
                      {status?.videoAllowed ? 'Voice & Video' : 'Voice only'}
                    </Badge>
                  )}
                  <Badge tone="neutral" className="text-[11px]">
                    Not recorded
                  </Badge>
                </div>
                <p className="mt-0.5 text-xs font-medium text-muted">
                  {status?.unavailableReason
                    ? status.unavailableReason
                    : status?.videoAllowed
                      ? 'Preview your camera and mic before joining (both off by default). Chat stays right beside you.'
                      : (status?.videoBlockedReason ??
                        'Join with your microphone muted by default. Group chat stays right beside you.')}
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
                onClick={openJoinFlow}
                className="min-h-[44px] px-4 font-bold"
              >
                {status?.videoAllowed ? (
                  <Video className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Headphones className="h-4 w-4" aria-hidden="true" />
                )}
                {activeCount > 0 ? 'Join study room' : 'Start study room'}
              </Button>
            </div>
          </div>

          {mediaError ? (
            <MediaErrorBox error={mediaError} onDismiss={clearMediaError} onRetry={openJoinFlow} />
          ) : null}
        </Card>

        <RulesModal
          open={rulesModalOpen}
          rules={status?.rules ?? []}
          privacyNote={status?.privacyNote ?? ''}
          retentionDays={status?.logRetentionDays ?? 30}
          groupName={groupName}
          onClose={() => setRulesModalOpen(false)}
          onAccept={() => {
            setRulesModalOpen(false);
            setPreJoinOpen(true);
          }}
        />

        <PreJoinScreen
          open={preJoinOpen}
          groupName={groupName}
          userName={user?.name ?? 'Student'}
          userAvatarUrl={user?.avatarUrl}
          videoAllowed={Boolean(status?.videoAllowed)}
          videoBlockedReason={status?.videoBlockedReason}
          activeCount={activeCount}
          activeCameraCount={activeCamCount}
          maxVideoParticipants={status?.maxVideoParticipants ?? 8}
          joining={connectionState === 'joining'}
          onClose={() => setPreJoinOpen(false)}
          onJoin={(sel) => void executeJoin(sel, !status?.rulesAccepted)}
        />
      </>
    );
  }

  // Active Room Stage Calculations
  const screenSharer = participants.find((p) => p.screenSharing && p.screenElementTrack);
  const pinnedParticipant = pinnedUserId
    ? participants.find((p) => p.userId === pinnedUserId)
    : undefined;
  const featuredSpeaker =
    pinnedParticipant ??
    participants.find((p) => p.isSpeaking) ??
    participants.find((p) => p.videoEnabled) ??
    participants[0];

  const selfParticipant = participants.find((p) => p.isLocal);
  const visibleGridParticipants = selfViewMinimized
    ? participants.filter((p) => !p.isLocal)
    : participants;

  // On mobile grid, show up to 4 visible tiles and put extras in a swipeable strip
  const primaryMobileTiles = visibleGridParticipants.slice(0, 4);
  const overflowMobileTiles = visibleGridParticipants.slice(4);

  const renderTile = (p: MergedRoomParticipant, compact = false) => (
    <ParticipantTile
      key={p.userId}
      participant={p}
      compact={compact}
      isPinned={pinnedUserId === p.userId}
      isModerator={activeRoom.isModerator}
      dataSaver={dataSaver}
      busyAction={busyAction}
      onPinToggle={() => {
        const nextPin = pinnedUserId === p.userId ? null : p.userId;
        setPinnedUserId(nextPin);
        if (nextPin) setViewMode('speaker');
      }}
      onMinimizeSelf={p.isLocal ? () => setSelfViewMinimized(true) : undefined}
      onVisibilityChange={(vis) => setTileVisibility(p.userId, vis)}
      onReport={() => setReportTarget(p)}
      onModMedia={(src) => void handleModMedia(p, src)}
      onModRemove={() => void handleModRemove(p)}
    />
  );

  const roomInner = (
    <div className="flex h-full flex-col gap-3">
      {/* Header Strip */}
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
            {connectionState === 'reconnecting' ? 'Reconnecting…' : 'Live Study Room'}
          </span>

          <Badge tone="neutral" className="inline-flex items-center gap-1 font-semibold">
            <AnimatedCount value={participants.length} />/{activeRoom.maxParticipants} members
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
            This room is not recorded · Do not record without consent
          </button>

          {activeRoom.isLocked ? (
            <Badge tone="warning" className="inline-flex items-center gap-1">
              <Lock className="h-3 w-3" aria-hidden="true" /> Locked
            </Badge>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {/* Layout switcher (Grid / Speaker) */}
          <div className="inline-flex rounded-full border border-line bg-surface p-0.5">
            <button
              type="button"
              onClick={() => {
                setViewMode('grid');
                setPinnedUserId(null);
              }}
              aria-pressed={viewMode === 'grid'}
              className={cn(
                'inline-flex min-h-[34px] items-center gap-1 rounded-full px-2.5 text-xs font-semibold transition',
                viewMode === 'grid' ? 'bg-primary-600 text-onPrimary' : 'text-fg hover:bg-surface2',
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
                'inline-flex min-h-[34px] items-center gap-1 rounded-full px-2.5 text-xs font-semibold transition',
                viewMode === 'speaker'
                  ? 'bg-primary-600 text-onPrimary'
                  : 'text-fg hover:bg-surface2',
              )}
            >
              <UserSquare2 className="h-3.5 w-3.5" aria-hidden="true" />
              Speaker
            </button>
          </div>

          <Button
            size="sm"
            variant={dataSaver ? 'primary' : 'secondary'}
            pill
            onClick={() => void toggleDataSaver()}
            aria-pressed={dataSaver}
            className="min-h-[36px]"
          >
            Data saver: {dataSaver ? 'On' : 'Off'}
          </Button>

          {!dataSaver ? (
            <Button
              size="sm"
              variant="ghost"
              pill
              onClick={() => void switchToAudioOnly()}
              className="min-h-[36px]"
            >
              Audio only
            </Button>
          ) : null}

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
              className="min-h-[36px]"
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
                className="min-h-[36px]"
              >
                {activeRoom.isLocked ? (
                  <Unlock className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {activeRoom.isLocked ? 'Unlock' : 'Lock'}
              </Button>
              <Button
                size="sm"
                variant="danger"
                pill
                disabled={busyAction === 'end'}
                onClick={() => void handleEndRoom()}
                className="min-h-[36px]"
              >
                End room
              </Button>
            </>
          ) : null}
        </div>
      </div>

      {/* Expandable privacy notice */}
      <AnimatePresence initial={false}>
        {privacyExpanded ? (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.12, ease: MOTION_EASE }}
            className="rounded-xl border border-line bg-surface2/80 p-3 text-xs font-medium text-fg"
          >
            <p>{activeRoom.privacyNote}</p>
            <p className="mt-1 text-muted">
              Attendance log retention: {activeRoom.logRetentionDays} days. Never record or
              screenshot without consent.
            </p>
          </motion.div>
        ) : null}
      </AnimatePresence>

      {/* Screen sharing active banner */}
      <AnimatePresence initial={false}>
        {screenSharing ? (
          <motion.div
            role="status"
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.12, ease: MOTION_EASE }}
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-primary-500/40 bg-primary-600/15 px-3.5 py-2 text-xs font-bold text-fg"
          >
            <span className="inline-flex items-center gap-2">
              <MonitorUp
                className="h-4 w-4 text-primary-600 dark:text-primary-400"
                aria-hidden="true"
              />
              You are sharing your screen
            </span>
            <Button size="sm" variant="danger" pill onClick={() => void toggleScreenShare()}>
              <MonitorOff className="h-3.5 w-3.5" aria-hidden="true" />
              Stop sharing
            </Button>
          </motion.div>
        ) : null}
      </AnimatePresence>

      {/* Weak connection auto-fallback notice */}
      {weakConnectionPausedVideo ? (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-warning/40 bg-warning/15 px-3.5 py-2 text-xs font-semibold text-fg"
        >
          <span>Your connection is weak, video paused. Voice stays active.</span>
          <button
            type="button"
            onClick={dismissWeakConnectionNotice}
            className="rounded px-2 py-0.5 text-xs underline"
          >
            Dismiss
          </button>
        </div>
      ) : null}

      {/* Video cap / switch banner (voice still active) */}
      {!activeRoom.canUseVideo && activeRoom.videoBlockedReason ? (
        <div
          role="status"
          className="rounded-xl border border-line bg-surface2/70 px-3.5 py-2 text-xs font-semibold text-fg"
        >
          {activeRoom.videoBlockedReason}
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
            onClick={() =>
              void executeJoin(
                { micEnabled: !micMuted, cameraEnabled: cameraOn, audioOnlyMode: dataSaver },
                true,
              )
            }
          >
            Reconnect now
          </Button>
        </div>
      ) : null}

      {mediaError ? (
        <MediaErrorBox
          error={mediaError}
          onDismiss={clearMediaError}
          onRetry={() => void toggleCamera(false)}
        />
      ) : null}

      {/* Main Stage: Screen Share OR Speaker View OR Unified Participant Tile Grid */}
      <div className="min-h-0 flex-1 overflow-y-auto">
        {screenSharer ? (
          <motion.div
            key="stage-screen"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.12, ease: MOTION_EASE }}
            className="grid gap-3 lg:grid-cols-4"
          >
            <div className="relative aspect-video overflow-hidden rounded-2xl border border-line bg-black lg:col-span-3">
              <VideoTrackView
                track={screenSharer.screenElementTrack}
                label={`${screenSharer.name} shared screen`}
                contain
              />
              <div className="absolute inset-x-3 bottom-3 flex items-center justify-between gap-2">
                <span className="rounded-full bg-black/75 px-3 py-1 text-xs font-bold text-white">
                  {screenSharer.name} is sharing their screen
                </span>
                {activeRoom.isModerator && !screenSharer.isLocal ? (
                  <Button
                    size="sm"
                    variant="danger"
                    pill
                    onClick={() => void handleModMedia(screenSharer, 'screen_share')}
                  >
                    Stop share
                  </Button>
                ) : null}
              </div>
            </div>
            <div className="flex gap-2 overflow-x-auto pb-1 lg:flex-col lg:overflow-x-visible lg:overflow-y-auto">
              <AnimatePresence mode="popLayout">
                {visibleGridParticipants.map((p) => renderTile(p, true))}
              </AnimatePresence>
            </div>
          </motion.div>
        ) : viewMode === 'speaker' && featuredSpeaker ? (
          <motion.div
            key="stage-speaker"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.12, ease: MOTION_EASE }}
            className="grid gap-3 lg:grid-cols-4"
          >
            <div className="lg:col-span-3">{renderTile(featuredSpeaker, false)}</div>
            <div className="flex gap-2 overflow-x-auto pb-1 lg:flex-col lg:overflow-x-visible lg:overflow-y-auto">
              <AnimatePresence mode="popLayout">
                {visibleGridParticipants
                  .filter((p) => p.userId !== featuredSpeaker.userId)
                  .map((p) => renderTile(p, true))}
              </AnimatePresence>
            </div>
          </motion.div>
        ) : isDesktop ? (
          <motion.div
            key="stage-grid-desktop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.12, ease: MOTION_EASE }}
            className={cn(
              'grid gap-3',
              visibleGridParticipants.length <= 1
                ? 'mx-auto max-w-xl grid-cols-1'
                : visibleGridParticipants.length <= 4
                  ? 'grid-cols-2'
                  : 'grid-cols-2 lg:grid-cols-3 xl:grid-cols-4',
            )}
          >
            <AnimatePresence mode="popLayout">
              {visibleGridParticipants.map((p) => renderTile(p, false))}
            </AnimatePresence>
          </motion.div>
        ) : (
          /* Mobile grid: up to 4 visible tiles + swipeable strip for extras */
          <motion.div
            key="stage-grid-mobile"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.12, ease: MOTION_EASE }}
            className="space-y-2.5"
          >
            <div
              className={cn(
                'grid gap-2',
                primaryMobileTiles.length <= 1 ? 'grid-cols-1' : 'grid-cols-2',
              )}
            >
              <AnimatePresence mode="popLayout">
                {primaryMobileTiles.map((p) => renderTile(p, false))}
              </AnimatePresence>
            </div>
            {overflowMobileTiles.length > 0 ? (
              <div
                aria-label="More participants"
                className="flex snap-x gap-2 overflow-x-auto pb-1"
              >
                <AnimatePresence mode="popLayout">
                  {overflowMobileTiles.map((p) => renderTile(p, true))}
                </AnimatePresence>
              </div>
            ) : null}
          </motion.div>
        )}

        {/* Minimized Self-View restore pill */}
        {selfViewMinimized && selfParticipant ? (
          <div className="mt-2 flex justify-end">
            <button
              type="button"
              onClick={() => setSelfViewMinimized(false)}
              className="inline-flex min-h-[38px] items-center gap-2 rounded-full border border-line bg-surface px-3 text-xs font-bold text-fg shadow-sm hover:bg-surface2"
            >
              <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
              Show self view ({cameraOn ? 'Camera on' : 'Camera off'})
            </button>
          </div>
        ) : null}
      </div>

      {/* Collapsible People Drawer */}
      <AnimatePresence initial={false}>
        {peopleDrawerOpen ? (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 6 }}
            transition={{ duration: 0.12, ease: MOTION_EASE }}
            className="rounded-xl border border-line bg-surface2/70 p-3"
          >
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-bold text-fg">
                Participants ({participants.length})
              </span>
              <button
                type="button"
                onClick={() => setPeopleDrawerOpen(false)}
                aria-label="Close participants list"
                className="rounded p-1 text-muted hover:text-fg"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
            <div className="max-h-40 space-y-1.5 overflow-y-auto text-xs">
              {participants.map((p) => (
                <div
                  key={p.userId}
                  className="flex items-center justify-between gap-2 rounded-lg bg-surface px-2.5 py-1.5"
                >
                  <span className="inline-flex items-center gap-1.5 font-semibold text-fg">
                    {p.name}
                    {p.isLocal ? ' (You)' : ''}
                    <SpeakingBars active={p.isSpeaking && !p.audioMuted} />
                  </span>
                  <div className="flex items-center gap-1.5 text-[11px] text-muted">
                    <span>{p.audioMuted ? 'Muted' : 'Mic on'}</span>
                    <span>·</span>
                    <span>{p.videoEnabled ? 'Cam on' : 'Cam off'}</span>
                  </div>
                </div>
              ))}
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>

      {/* Bottom Thumb-Friendly Controls Bar (Icons + Labels, 44px+ targets) */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line/70 pt-3">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant={micMuted ? 'secondary' : 'primary'}
            pill
            onClick={() => void toggleMic()}
            aria-pressed={!micMuted}
            className="min-h-[44px] px-3.5 font-bold"
          >
            {micMuted ? (
              <MicOff className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Mic className="h-4 w-4" aria-hidden="true" />
            )}
            {micMuted ? 'Unmute' : 'Mute'}
          </Button>

          <Button
            variant={cameraOn ? 'primary' : 'secondary'}
            pill
            disabled={!activeRoom.canUseVideo && !cameraOn}
            title={activeRoom.videoBlockedReason ?? undefined}
            onClick={() => void toggleCamera(false)}
            aria-pressed={cameraOn}
            className="min-h-[44px] px-3.5 font-bold"
          >
            {cameraOn ? (
              <Video className="h-4 w-4" aria-hidden="true" />
            ) : (
              <VideoOff className="h-4 w-4" aria-hidden="true" />
            )}
            {cameraOn ? 'Camera on' : 'Camera'}
          </Button>

          {cameraOn ? (
            <Button
              variant="secondary"
              pill
              onClick={() => void flipCamera()}
              aria-label="Switch front or back camera"
              className="min-h-[44px] px-3 md:hidden"
            >
              <RefreshCcw className="h-4 w-4" aria-hidden="true" />
              Flip
            </Button>
          ) : null}

          {activeRoom.canScreenShare && screenShareCapable ? (
            <Button
              variant={screenSharing ? 'primary' : 'secondary'}
              pill
              onClick={() => void toggleScreenShare()}
              aria-pressed={screenSharing}
              className="min-h-[44px] px-3.5"
            >
              {screenSharing ? (
                <MonitorOff className="h-4 w-4" aria-hidden="true" />
              ) : (
                <MonitorUp className="h-4 w-4" aria-hidden="true" />
              )}
              {screenSharing ? 'Stop share' : 'Share screen'}
            </Button>
          ) : null}

          <Button
            variant={handRaised ? 'primary' : 'secondary'}
            pill
            onClick={() => void toggleHandRaised()}
            aria-pressed={handRaised}
            className="min-h-[44px] px-3.5"
          >
            <Hand className="h-4 w-4" aria-hidden="true" />
            {handRaised ? 'Lower hand' : 'Raise hand'}
          </Button>

          <Button
            variant={peopleDrawerOpen ? 'primary' : 'secondary'}
            pill
            onClick={() => setPeopleDrawerOpen((v) => !v)}
            aria-pressed={peopleDrawerOpen}
            className="min-h-[44px] px-3.5"
          >
            <Users className="h-4 w-4" aria-hidden="true" />
            People ({participants.length})
          </Button>

          {onFocusChat ? (
            <Button
              variant="secondary"
              pill
              onClick={() => {
                setMobileFullscreen(false);
                onFocusChat();
              }}
              className="min-h-[44px] px-3.5"
            >
              <MessageSquare className="h-4 w-4" aria-hidden="true" />
              Chat
            </Button>
          ) : null}
        </div>

        <Button
          variant="danger"
          pill
          onClick={() => void leaveRoom()}
          className="min-h-[44px] px-5 font-bold"
        >
          <PhoneOff className="h-4 w-4" aria-hidden="true" />
          Leave
        </Button>
      </div>
    </div>
  );

  return (
    <>
      {isDesktop ? (
        /* Desktop: single mounted glass panel alongside/above chat */
        <Card className="p-4 sm:p-5">{roomInner}</Card>
      ) : (
        /* Mobile: single mounted full-screen room with minimize to chat toggle */
        <div>
          {!mobileFullscreen ? (
            <Card className="p-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-success" aria-hidden="true" />
                  <span className="text-xs font-bold text-fg">
                    Live Room · {participants.length} in room
                  </span>
                </div>
                <Button size="sm" variant="primary" pill onClick={() => setMobileFullscreen(true)}>
                  Open room
                </Button>
              </div>
            </Card>
          ) : (
            <div
              role="dialog"
              aria-label={`${groupName} live study room`}
              className="glass-card fixed inset-0 z-50 flex flex-col overflow-hidden bg-surface/95 p-3 pb-5"
            >
              <div className="mb-2 flex items-center justify-between">
                <span className="truncate text-sm font-bold text-fg">{groupName}</span>
                <button
                  type="button"
                  aria-label="Minimize to group chat"
                  onClick={() => setMobileFullscreen(false)}
                  className="inline-flex h-10 items-center gap-1 rounded-full border border-line bg-surface px-3 text-xs font-semibold text-fg"
                >
                  <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                  Chat
                </button>
              </div>
              <div className="min-h-0 flex-1">{roomInner}</div>
            </div>
          )}
        </div>
      )}

      {/* Mobile Data Video Confirmation Modal */}
      <Modal
        open={pendingMobileVideoConfirm}
        onClose={cancelMobileVideoConfirm}
        title="Turn on video on mobile data?"
      >
        <div className="space-y-4 text-sm text-fg">
          <p>
            <strong>Video uses more data. Use Wi-Fi if you can.</strong> Video on mobile data is
            capped at <strong>360p (15 fps)</strong> to save bandwidth, or you can stay audio-only.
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
              Reports go to the admin moderation queue with group, timestamp, and participants. No
              video or audio content is stored.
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
                'Camera use is always optional — never pressure anyone to turn on their camera.',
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
            I agree · Continue to preview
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
