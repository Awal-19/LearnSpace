import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useAuth } from '../../app/AuthContext';
import { useToast } from '../../design';
import { ApiError } from '../../lib/apiClient';
import {
  heartbeatStudyRoom,
  joinOrStartGroupRoom,
  leaveStudyRoom,
  refreshStudyRoomToken,
  type JoinRoomResponse,
  type RoomParticipantSummary,
} from './roomsApi';
import {
  classifyMediaError,
  connectRtcSession,
  isLikelyMobileData,
  type LiveRtcParticipant,
  type MediaFailureInfo,
  type RtcClientSession,
} from './rtcClient';

export type RoomConnectionState = 'idle' | 'joining' | 'connected' | 'reconnecting' | 'error';

export interface ActiveRoomSession {
  roomId: string;
  groupId: string;
  groupName: string;
  groupPath: string;
  learnerScope: 'university' | 'shs';
  provider: string;
  mode: 'audio' | 'video';
  isLocked: boolean;
  isModerator: boolean;
  canUseVideo: boolean;
  videoBlockedReason: string | null;
  canScreenShare: boolean;
  privacyNote: string;
  logRetentionDays: number;
  maxParticipants: number;
  maxVideoParticipants: number;
}

export interface MergedRoomParticipant {
  userId: string;
  name: string;
  avatarUrl: string | null;
  role: 'owner' | 'moderator' | 'member';
  isLocal: boolean;
  isSpeaking: boolean;
  audioMuted: boolean;
  mutedByMod: boolean;
  videoEnabled: boolean;
  screenSharing: boolean;
  handRaised: boolean;
  connectionQuality: LiveRtcParticipant['connectionQuality'];
  videoElementTrack?: LiveRtcParticipant['videoElementTrack'];
  screenElementTrack?: LiveRtcParticipant['screenElementTrack'];
}

export interface JoinRoomOptions {
  groupId: string;
  groupPath: string;
  mode?: 'audio' | 'video';
  acceptRules?: boolean;
  initialMicEnabled?: boolean;
  initialCameraEnabled?: boolean;
  audioOnlyMode?: boolean;
  micDeviceId?: string;
  cameraDeviceId?: string;
  speakerDeviceId?: string;
}

interface StudyRoomContextValue {
  activeRoom: ActiveRoomSession | null;
  connectionState: RoomConnectionState;
  participants: MergedRoomParticipant[];
  micMuted: boolean;
  cameraOn: boolean;
  facingMode: 'user' | 'environment';
  screenSharing: boolean;
  handRaised: boolean;
  dataSaver: boolean;
  viewMode: 'grid' | 'speaker';
  pinnedUserId: string | null;
  selfViewMinimized: boolean;
  weakConnectionPausedVideo: boolean;
  mediaError: MediaFailureInfo | null;
  pendingMobileVideoConfirm: boolean;
  announcement: string;
  joinRoom: (params: JoinRoomOptions) => Promise<JoinRoomResponse | null>;
  leaveRoom: () => Promise<void>;
  toggleMic: () => Promise<void>;
  toggleCamera: (confirmedMobileData?: boolean) => Promise<void>;
  flipCamera: () => Promise<void>;
  cancelMobileVideoConfirm: () => void;
  toggleScreenShare: () => Promise<void>;
  toggleHandRaised: () => Promise<void>;
  toggleDataSaver: () => Promise<void>;
  switchToAudioOnly: () => Promise<void>;
  setViewMode: (mode: 'grid' | 'speaker') => void;
  setPinnedUserId: (userId: string | null) => void;
  setSelfViewMinimized: (minimized: boolean) => void;
  setTileVisibility: (identity: string, visible: boolean) => void;
  clearMediaError: () => void;
  dismissWeakConnectionNotice: () => void;
  syncServerParticipants: (
    roomId: string,
    serverList: RoomParticipantSummary[],
    isLocked?: boolean,
  ) => void;
  handleModerationMediaEvent: (
    source: 'audio' | 'camera' | 'screen_share',
    muted: boolean,
  ) => Promise<void>;
  handleForcedRemoval: (reason: string) => Promise<void>;
}

const StudyRoomContext = createContext<StudyRoomContextValue | null>(null);

export function StudyRoomProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const toast = useToast();

  const [activeRoom, setActiveRoom] = useState<ActiveRoomSession | null>(null);
  const [connectionState, setConnectionState] = useState<RoomConnectionState>('idle');
  const [rtcParticipants, setRtcParticipants] = useState<LiveRtcParticipant[]>([]);
  const [serverParticipants, setServerParticipants] = useState<RoomParticipantSummary[]>([]);
  const [micMuted, setMicMuted] = useState(true);
  const [cameraOn, setCameraOn] = useState(false);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [screenSharing, setScreenSharing] = useState(false);
  const [handRaised, setHandRaised] = useState(false);
  const [dataSaver, setDataSaver] = useState(false);
  const [viewMode, setViewMode] = useState<'grid' | 'speaker'>('grid');
  const [pinnedUserId, setPinnedUserId] = useState<string | null>(null);
  const [selfViewMinimized, setSelfViewMinimized] = useState(false);
  const [weakConnectionPausedVideo, setWeakConnectionPausedVideo] = useState(false);
  const [mediaError, setMediaError] = useState<MediaFailureInfo | null>(null);
  const [pendingMobileVideoConfirm, setPendingMobileVideoConfirm] = useState(false);
  const [announcement, setAnnouncement] = useState('');

  const sessionRef = useRef<RtcClientSession | null>(null);
  const activeRoomRef = useRef<ActiveRoomSession | null>(null);
  const handRaisedRef = useRef(false);
  const cameraOnRef = useRef(false);
  const screenSharingRef = useRef(false);

  activeRoomRef.current = activeRoom;
  handRaisedRef.current = handRaised;
  cameraOnRef.current = cameraOn;
  screenSharingRef.current = screenSharing;

  const teardownLocal = useCallback(async () => {
    const sess = sessionRef.current;
    sessionRef.current = null;
    if (sess) {
      await sess.disconnect().catch(() => undefined);
    }
    setActiveRoom(null);
    setConnectionState('idle');
    setRtcParticipants([]);
    setServerParticipants([]);
    setMicMuted(true);
    setCameraOn(false);
    setFacingMode('user');
    setScreenSharing(false);
    setHandRaised(false);
    setPinnedUserId(null);
    setSelfViewMinimized(false);
    setWeakConnectionPausedVideo(false);
    setPendingMobileVideoConfirm(false);
  }, []);

  const leaveRoom = useCallback(async () => {
    const roomId = activeRoomRef.current?.roomId;
    await teardownLocal();
    if (roomId) {
      await leaveStudyRoom(roomId).catch(() => undefined);
    }
    setAnnouncement('You left the study room.');
  }, [teardownLocal]);

  const handleForcedRemoval = useCallback(
    async (reason: string) => {
      await teardownLocal();
      setAnnouncement(reason);
      toast.show({
        kind: 'info',
        title: 'Disconnected from study room',
        description: reason,
      });
    },
    [teardownLocal, toast],
  );

  const handleModerationMediaEvent = useCallback(
    async (source: 'audio' | 'camera' | 'screen_share', muted: boolean) => {
      const sess = sessionRef.current;
      if (!sess || !muted) return;
      if (source === 'audio') {
        await sess.setMicEnabled(false).catch(() => undefined);
        setMicMuted(true);
        toast.show({ kind: 'info', title: 'A room moderator muted your microphone' });
      } else if (source === 'camera') {
        await sess.setCameraEnabled(false).catch(() => undefined);
        setCameraOn(false);
        toast.show({ kind: 'info', title: 'A room moderator turned off your camera' });
      } else if (source === 'screen_share') {
        await sess.setScreenShareEnabled(false).catch(() => undefined);
        setScreenSharing(false);
        toast.show({ kind: 'info', title: 'A room moderator stopped your screen share' });
      }
    },
    [toast],
  );

  useEffect(() => {
    if (!user && activeRoomRef.current) {
      void teardownLocal();
    }
  }, [user, teardownLocal]);

  // Periodic heartbeat (30s) & short-lived token refresh (4.5 min)
  useEffect(() => {
    if (!activeRoom || connectionState !== 'connected') return;
    const roomId = activeRoom.roomId;

    const hb = window.setInterval(() => {
      void heartbeatStudyRoom(roomId, {
        usedVideo: cameraOnRef.current || screenSharingRef.current,
        cameraEnabled: cameraOnRef.current,
        screenSharing: screenSharingRef.current,
        handRaised: handRaisedRef.current,
      })
        .then((res) => {
          if (res.videoAllowed === false && cameraOnRef.current) {
            void sessionRef.current?.setCameraEnabled(false).catch(() => undefined);
            setCameraOn(false);
            setActiveRoom((prev) =>
              prev
                ? {
                    ...prev,
                    canUseVideo: false,
                    videoBlockedReason: res.videoBlockedReason ?? 'Video limit reached.',
                  }
                : prev,
            );
            toast.show({
              kind: 'info',
              title: 'Video paused — voice stays active',
              description: res.videoBlockedReason ?? 'Video quota reached.',
            });
          }
        })
        .catch(() => undefined);
    }, 30_000);

    const refresh = window.setInterval(() => {
      void refreshStudyRoomToken(roomId, cameraOnRef.current ? 'video' : 'audio')
        .then((res) => {
          if (res.token) {
            sessionRef.current?.updateToken?.(res.token);
          }
          if (typeof res.canUseVideo === 'boolean') {
            setActiveRoom((prev) =>
              prev
                ? {
                    ...prev,
                    canUseVideo: res.canUseVideo!,
                    videoBlockedReason: res.videoBlockedReason ?? null,
                    canScreenShare: res.canScreenShare ?? prev.canScreenShare,
                  }
                : prev,
            );
          }
        })
        .catch((err) => {
          if (
            err instanceof ApiError &&
            (err.status === 403 || err.status === 429 || err.status === 404)
          ) {
            void handleForcedRemoval(err.message);
          }
        });
    }, 270_000);

    return () => {
      window.clearInterval(hb);
      window.clearInterval(refresh);
    };
  }, [activeRoom, connectionState, handleForcedRemoval, toast]);

  const joinRoom = useCallback(
    async ({
      groupId,
      groupPath,
      mode = 'audio',
      acceptRules,
      initialMicEnabled = false,
      initialCameraEnabled = false,
      audioOnlyMode = false,
      micDeviceId,
      cameraDeviceId,
      speakerDeviceId,
    }: JoinRoomOptions): Promise<JoinRoomResponse | null> => {
      if (!user) return null;

      if (activeRoomRef.current && activeRoomRef.current.groupId !== groupId) {
        await leaveRoom();
      }

      setMediaError(null);
      setWeakConnectionPausedVideo(false);
      setConnectionState('joining');

      try {
        const joined = await joinOrStartGroupRoom(groupId, {
          mode: initialCameraEnabled ? 'video' : mode,
          acceptRules,
        });

        const shouldStartCamera = Boolean(
          initialCameraEnabled && joined.canUseVideo && !audioOnlyMode,
        );

        const rtc = await connectRtcSession({
          provider: joined.provider,
          roomId: joined.roomId,
          serverUrl: joined.serverUrl,
          token: joined.token,
          iceServers: joined.iceServers,
          localIdentity: user.id,
          localName: user.name,
          initialMicEnabled,
          initialCameraEnabled: shouldStartCamera,
          micDeviceId,
          cameraDeviceId,
          speakerDeviceId,
          callbacks: {
            onParticipantsChanged: (list) => {
              setRtcParticipants(list);
              const me = list.find((p) => p.isLocal);
              if (me) {
                setMicMuted(me.audioMuted);
                setCameraOn(me.videoEnabled);
                setScreenSharing(me.screenSharing);
              }
            },
            onConnectionStateChanged: (st) => {
              if (st === 'connected') setConnectionState('connected');
              else if (st === 'reconnecting') {
                setConnectionState('reconnecting');
                setAnnouncement('Connection dropped. Reconnecting to study room.');
              } else if (st === 'disconnected') {
                setConnectionState('idle');
              }
            },
            onPoorConnectionFallback: () => {
              setCameraOn(false);
              setWeakConnectionPausedVideo(true);
              setAnnouncement('Your connection is weak, video paused.');
              toast.show({
                kind: 'info',
                title: 'Your connection is weak, video paused',
                description: 'Voice stays active automatically until your network stabilizes.',
              });
            },
            onParticipantEvent: (ev, name) => {
              setAnnouncement(
                ev === 'joined' ? `${name} joined the study room.` : `${name} left the study room.`,
              );
            },
            onError: (info) => {
              setMediaError(info);
            },
          },
        });

        sessionRef.current = rtc;
        const enableDataSaver = Boolean(audioOnlyMode);
        setDataSaver(enableDataSaver);
        if (enableDataSaver) {
          await rtc.setDataSaver(true).catch(() => undefined);
        }

        if (shouldStartCamera) {
          void heartbeatStudyRoom(joined.roomId, {
            usedVideo: true,
            cameraEnabled: true,
          }).catch(() => undefined);
        }

        setActiveRoom({
          roomId: joined.roomId,
          groupId: joined.groupId,
          groupName: joined.groupName,
          groupPath,
          learnerScope: joined.learnerScope,
          provider: joined.provider,
          mode: joined.mode,
          isLocked: joined.isLocked,
          isModerator: joined.isModerator,
          canUseVideo: joined.canUseVideo,
          videoBlockedReason: joined.videoBlockedReason ?? null,
          canScreenShare: joined.canScreenShare,
          privacyNote: joined.privacyNote,
          logRetentionDays: joined.logRetentionDays,
          maxParticipants: joined.maxParticipants,
          maxVideoParticipants: joined.maxVideoParticipants ?? 8,
        });
        setServerParticipants(joined.participants);
        setMicMuted(!initialMicEnabled);
        setCameraOn(shouldStartCamera);
        setScreenSharing(false);
        setHandRaised(false);
        setConnectionState('connected');

        if (joined.videoBlockedReason && !joined.canUseVideo) {
          toast.show({
            kind: 'info',
            title: 'Joined audio-only',
            description: joined.videoBlockedReason,
          });
        }

        setAnnouncement(`Joined ${joined.groupName} study room. This room is not recorded.`);
        return joined;
      } catch (err) {
        setConnectionState('error');
        if (err instanceof ApiError) {
          throw err;
        }
        setMediaError(classifyMediaError(err, 'microphone'));
        return null;
      }
    },
    [user, leaveRoom, toast],
  );

  const toggleMic = useCallback(async () => {
    const sess = sessionRef.current;
    if (!sess) return;
    const nextEnabled = micMuted;
    setMediaError(null);
    try {
      await sess.setMicEnabled(nextEnabled);
      setMicMuted(!nextEnabled);
      setAnnouncement(nextEnabled ? 'Microphone unmuted.' : 'Microphone muted.');
    } catch {
      // surfaced via callback
    }
  }, [micMuted]);

  const toggleCamera = useCallback(
    async (confirmedMobileData = false) => {
      const sess = sessionRef.current;
      const room = activeRoomRef.current;
      if (!sess || !room) return;
      if (!room.canUseVideo) {
        toast.show({
          kind: 'info',
          title: 'Camera unavailable',
          description:
            room.videoBlockedReason ?? 'Video is currently disabled for this study room.',
        });
        return;
      }

      if (!cameraOn && !confirmedMobileData && isLikelyMobileData()) {
        setPendingMobileVideoConfirm(true);
        return;
      }
      setPendingMobileVideoConfirm(false);
      setMediaError(null);
      const nextEnabled = !cameraOn;
      try {
        if (nextEnabled) {
          // Verify server camera slot & video quota before publishing
          const check = await heartbeatStudyRoom(room.roomId, {
            usedVideo: true,
            cameraEnabled: true,
          });
          if (check.videoAllowed === false) {
            setActiveRoom((prev) =>
              prev
                ? {
                    ...prev,
                    canUseVideo: false,
                    videoBlockedReason: check.videoBlockedReason ?? 'Video limit reached.',
                  }
                : prev,
            );
            toast.show({
              kind: 'info',
              title: 'Camera paused — voice stays open',
              description: check.videoBlockedReason ?? 'Video limit reached.',
            });
            return;
          }
          if (dataSaver) {
            await sess.setDataSaver(false);
            setDataSaver(false);
          }
          setWeakConnectionPausedVideo(false);
        } else {
          void heartbeatStudyRoom(room.roomId, { cameraEnabled: false }).catch(() => undefined);
        }

        await sess.setCameraEnabled(nextEnabled, { facingMode });
        setCameraOn(nextEnabled);
        setAnnouncement(nextEnabled ? 'Camera turned on.' : 'Camera turned off.');
      } catch {
        // surfaced via callback
      }
    },
    [cameraOn, dataSaver, facingMode, toast],
  );

  const flipCamera = useCallback(async () => {
    const sess = sessionRef.current;
    if (!sess || !cameraOn) return;
    const nextFacing = facingMode === 'user' ? 'environment' : 'user';
    try {
      await sess.switchCameraFacing(nextFacing);
      setFacingMode(nextFacing);
      setAnnouncement(
        nextFacing === 'environment' ? 'Switched to back camera.' : 'Switched to front camera.',
      );
    } catch {
      // surfaced via callback
    }
  }, [cameraOn, facingMode]);

  const toggleScreenShare = useCallback(async () => {
    const sess = sessionRef.current;
    const room = activeRoomRef.current;
    if (!sess || !room || !room.canScreenShare) return;
    setMediaError(null);
    const nextEnabled = !screenSharing;
    try {
      if (nextEnabled) {
        // Enforce single sharer at a time on backend
        await heartbeatStudyRoom(room.roomId, { usedVideo: true, screenSharing: true });
      } else {
        void heartbeatStudyRoom(room.roomId, { screenSharing: false }).catch(() => undefined);
      }
      await sess.setScreenShareEnabled(nextEnabled);
      setScreenSharing(nextEnabled);
      setAnnouncement(nextEnabled ? 'You are sharing your screen.' : 'Screen sharing stopped.');
    } catch (err) {
      if (err instanceof ApiError) {
        toast.show({ kind: 'info', title: 'Cannot share screen', description: err.message });
      }
    }
  }, [screenSharing, toast]);

  const toggleHandRaised = useCallback(async () => {
    const room = activeRoomRef.current;
    if (!room) return;
    const next = !handRaised;
    setHandRaised(next);
    setAnnouncement(next ? 'Hand raised.' : 'Hand lowered.');
    await heartbeatStudyRoom(room.roomId, { handRaised: next }).catch(() => undefined);
  }, [handRaised]);

  const toggleDataSaver = useCallback(async () => {
    const next = !dataSaver;
    setDataSaver(next);
    if (sessionRef.current) {
      await sessionRef.current.setDataSaver(next).catch(() => undefined);
      if (next && cameraOn) {
        setCameraOn(false);
        if (activeRoomRef.current) {
          void heartbeatStudyRoom(activeRoomRef.current.roomId, { cameraEnabled: false }).catch(
            () => undefined,
          );
        }
      }
    }
    setAnnouncement(
      next ? 'Data saver mode enabled. Incoming video paused.' : 'Data saver mode turned off.',
    );
  }, [dataSaver, cameraOn]);

  const switchToAudioOnly = useCallback(async () => {
    setDataSaver(true);
    if (sessionRef.current) {
      await sessionRef.current.setDataSaver(true).catch(() => undefined);
      setCameraOn(false);
    }
    if (activeRoomRef.current) {
      void heartbeatStudyRoom(activeRoomRef.current.roomId, { cameraEnabled: false }).catch(
        () => undefined,
      );
    }
    setAnnouncement('Switched to audio-only mode.');
  }, []);

  const setTileVisibility = useCallback((identity: string, visible: boolean) => {
    sessionRef.current?.setTileVisibility(identity, visible);
  }, []);

  const syncServerParticipants = useCallback(
    (roomId: string, serverList: RoomParticipantSummary[], isLocked?: boolean) => {
      if (activeRoomRef.current?.roomId !== roomId) return;
      setServerParticipants(serverList);
      if (typeof isLocked === 'boolean') {
        setActiveRoom((prev) => (prev ? { ...prev, isLocked } : prev));
      }
    },
    [],
  );

  const participants = useMemo<MergedRoomParticipant[]>(() => {
    const byId = new Map<string, MergedRoomParticipant>();
    for (const sp of serverParticipants) {
      byId.set(sp.userId, {
        userId: sp.userId,
        name: sp.name,
        avatarUrl: sp.avatarUrl,
        role: sp.role,
        isLocal: sp.userId === user?.id,
        isSpeaking: false,
        audioMuted: true,
        mutedByMod: sp.mutedByMod,
        videoEnabled: sp.cameraEnabled,
        screenSharing: sp.screenSharing,
        handRaised: sp.userId === user?.id ? handRaised : sp.handRaised,
        connectionQuality: 'good',
      });
    }
    for (const rp of rtcParticipants) {
      const existing = byId.get(rp.identity);
      byId.set(rp.identity, {
        userId: rp.identity,
        name: existing?.name ?? rp.name,
        avatarUrl: existing?.avatarUrl ?? (rp.isLocal ? (user?.avatarUrl ?? null) : null),
        role: existing?.role ?? 'member',
        isLocal: rp.isLocal,
        isSpeaking: rp.isSpeaking,
        audioMuted: rp.audioMuted,
        mutedByMod: existing?.mutedByMod ?? false,
        videoEnabled: rp.videoEnabled,
        screenSharing: rp.screenSharing,
        handRaised: rp.isLocal ? handRaised : (existing?.handRaised ?? false),
        connectionQuality: rp.connectionQuality,
        videoElementTrack: rp.videoElementTrack,
        screenElementTrack: rp.screenElementTrack,
      });
    }
    return Array.from(byId.values());
  }, [serverParticipants, rtcParticipants, user, handRaised]);

  const value = useMemo<StudyRoomContextValue>(
    () => ({
      activeRoom,
      connectionState,
      participants,
      micMuted,
      cameraOn,
      facingMode,
      screenSharing,
      handRaised,
      dataSaver,
      viewMode,
      pinnedUserId,
      selfViewMinimized,
      weakConnectionPausedVideo,
      mediaError,
      pendingMobileVideoConfirm,
      announcement,
      joinRoom,
      leaveRoom,
      toggleMic,
      toggleCamera,
      flipCamera,
      cancelMobileVideoConfirm: () => setPendingMobileVideoConfirm(false),
      toggleScreenShare,
      toggleHandRaised,
      toggleDataSaver,
      switchToAudioOnly,
      setViewMode,
      setPinnedUserId,
      setSelfViewMinimized,
      setTileVisibility,
      clearMediaError: () => setMediaError(null),
      dismissWeakConnectionNotice: () => setWeakConnectionPausedVideo(false),
      syncServerParticipants,
      handleModerationMediaEvent,
      handleForcedRemoval,
    }),
    [
      activeRoom,
      connectionState,
      participants,
      micMuted,
      cameraOn,
      facingMode,
      screenSharing,
      handRaised,
      dataSaver,
      viewMode,
      pinnedUserId,
      selfViewMinimized,
      weakConnectionPausedVideo,
      mediaError,
      pendingMobileVideoConfirm,
      announcement,
      joinRoom,
      leaveRoom,
      toggleMic,
      toggleCamera,
      flipCamera,
      toggleScreenShare,
      toggleHandRaised,
      toggleDataSaver,
      switchToAudioOnly,
      setTileVisibility,
      syncServerParticipants,
      handleModerationMediaEvent,
      handleForcedRemoval,
    ],
  );

  return (
    <StudyRoomContext.Provider value={value}>
      {children}
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {announcement}
      </div>
    </StudyRoomContext.Provider>
  );
}

export function useStudyRoom(): StudyRoomContextValue {
  const ctx = useContext(StudyRoomContext);
  if (!ctx) {
    throw new Error('useStudyRoom must be used within StudyRoomProvider');
  }
  return ctx;
}
