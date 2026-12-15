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
  canScreenShare: boolean;
  privacyNote: string;
  logRetentionDays: number;
  maxParticipants: number;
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

interface StudyRoomContextValue {
  activeRoom: ActiveRoomSession | null;
  connectionState: RoomConnectionState;
  participants: MergedRoomParticipant[];
  micMuted: boolean;
  cameraOn: boolean;
  screenSharing: boolean;
  handRaised: boolean;
  dataSaver: boolean;
  viewMode: 'grid' | 'speaker';
  mediaError: MediaFailureInfo | null;
  pendingMobileVideoConfirm: boolean;
  announcement: string;
  joinRoom: (params: {
    groupId: string;
    groupPath: string;
    mode?: 'audio' | 'video';
    acceptRules?: boolean;
  }) => Promise<JoinRoomResponse | null>;
  leaveRoom: () => Promise<void>;
  toggleMic: () => Promise<void>;
  toggleCamera: (confirmedMobileData?: boolean) => Promise<void>;
  cancelMobileVideoConfirm: () => void;
  toggleScreenShare: () => Promise<void>;
  toggleHandRaised: () => Promise<void>;
  toggleDataSaver: () => Promise<void>;
  setViewMode: (mode: 'grid' | 'speaker') => void;
  clearMediaError: () => void;
  syncServerParticipants: (
    roomId: string,
    serverList: RoomParticipantSummary[],
    isLocked?: boolean,
  ) => void;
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
  const [screenSharing, setScreenSharing] = useState(false);
  const [handRaised, setHandRaised] = useState(false);
  const [dataSaver, setDataSaver] = useState(() => isLikelyMobileData());
  const [viewMode, setViewMode] = useState<'grid' | 'speaker'>('grid');
  const [mediaError, setMediaError] = useState<MediaFailureInfo | null>(null);
  const [pendingMobileVideoConfirm, setPendingMobileVideoConfirm] = useState(false);
  const [announcement, setAnnouncement] = useState('');

  const sessionRef = useRef<RtcClientSession | null>(null);
  const activeRoomRef = useRef<ActiveRoomSession | null>(null);
  const handRaisedRef = useRef(false);
  const cameraOnRef = useRef(false);

  activeRoomRef.current = activeRoom;
  handRaisedRef.current = handRaised;
  cameraOnRef.current = cameraOn;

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
    setScreenSharing(false);
    setHandRaised(false);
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

  // Clean up if user logs out
  useEffect(() => {
    if (!user && activeRoomRef.current) {
      void teardownLocal();
    }
  }, [user, teardownLocal]);

  // Periodic heartbeat (every 30s) & short-lived token refresh (every 4.5 min)
  useEffect(() => {
    if (!activeRoom || connectionState !== 'connected') return;
    const roomId = activeRoom.roomId;

    const hb = window.setInterval(() => {
      void heartbeatStudyRoom(roomId, {
        usedVideo: cameraOnRef.current,
        handRaised: handRaisedRef.current,
      }).catch(() => undefined);
    }, 30_000);

    const refresh = window.setInterval(() => {
      void refreshStudyRoomToken(roomId, cameraOnRef.current ? 'video' : 'audio').catch((err) => {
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
  }, [activeRoom, connectionState, handleForcedRemoval]);

  const joinRoom = useCallback(
    async ({
      groupId,
      groupPath,
      mode = 'audio',
      acceptRules,
    }: {
      groupId: string;
      groupPath: string;
      mode?: 'audio' | 'video';
      acceptRules?: boolean;
    }): Promise<JoinRoomResponse | null> => {
      if (!user) return null;

      // If already in a different group's room, leave it cleanly first
      if (activeRoomRef.current && activeRoomRef.current.groupId !== groupId) {
        await leaveRoom();
      }

      setMediaError(null);
      setConnectionState('joining');

      try {
        const joined = await joinOrStartGroupRoom(groupId, { mode, acceptRules });

        const rtc = await connectRtcSession({
          provider: joined.provider,
          serverUrl: joined.serverUrl,
          token: joined.token,
          localIdentity: user.id,
          localName: user.name,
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
              setAnnouncement('Poor connection detected. Switched to audio-only mode.');
              toast.show({
                kind: 'info',
                title: 'Switched to audio-only',
                description:
                  'Your connection slowed down, so video was paused to keep voice clear.',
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
        if (dataSaver) {
          await rtc.setDataSaver(true).catch(() => undefined);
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
          canScreenShare: joined.canScreenShare,
          privacyNote: joined.privacyNote,
          logRetentionDays: joined.logRetentionDays,
          maxParticipants: joined.maxParticipants,
        });
        setServerParticipants(joined.participants);
        setMicMuted(true);
        setCameraOn(false);
        setScreenSharing(false);
        setHandRaised(false);
        setConnectionState('connected');
        setAnnouncement(
          `Joined ${joined.groupName} voice room with your microphone muted. This room is not recorded.`,
        );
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
    [user, leaveRoom, dataSaver, toast],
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
      // Media error already surfaced via callback
    }
  }, [micMuted]);

  const toggleCamera = useCallback(
    async (confirmedMobileData = false) => {
      const sess = sessionRef.current;
      const room = activeRoomRef.current;
      if (!sess || !room || !room.canUseVideo) return;

      if (!cameraOn && !confirmedMobileData && isLikelyMobileData()) {
        setPendingMobileVideoConfirm(true);
        return;
      }
      setPendingMobileVideoConfirm(false);
      setMediaError(null);
      const nextEnabled = !cameraOn;
      try {
        if (nextEnabled && dataSaver) {
          await sess.setDataSaver(false);
          setDataSaver(false);
        }
        await sess.setCameraEnabled(nextEnabled);
        setCameraOn(nextEnabled);
        void heartbeatStudyRoom(room.roomId, { usedVideo: nextEnabled }).catch(() => undefined);
        setAnnouncement(nextEnabled ? 'Camera turned on (360p).' : 'Camera turned off.');
      } catch {
        // Error surfaced via callback
      }
    },
    [cameraOn, dataSaver],
  );

  const toggleScreenShare = useCallback(async () => {
    const sess = sessionRef.current;
    const room = activeRoomRef.current;
    if (!sess || !room || !room.canScreenShare) return;
    setMediaError(null);
    const nextEnabled = !screenSharing;
    try {
      await sess.setScreenShareEnabled(nextEnabled);
      setScreenSharing(nextEnabled);
      if (nextEnabled) setViewMode('speaker');
      setAnnouncement(nextEnabled ? 'Screen sharing started.' : 'Screen sharing stopped.');
    } catch {
      // Error surfaced via callback
    }
  }, [screenSharing]);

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
      if (next) setCameraOn(false);
    }
    setAnnouncement(next ? 'Data saver mode enabled (audio only).' : 'Data saver mode turned off.');
  }, [dataSaver]);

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
        videoEnabled: false,
        screenSharing: false,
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
      screenSharing,
      handRaised,
      dataSaver,
      viewMode,
      mediaError,
      pendingMobileVideoConfirm,
      announcement,
      joinRoom,
      leaveRoom,
      toggleMic,
      toggleCamera,
      cancelMobileVideoConfirm: () => setPendingMobileVideoConfirm(false),
      toggleScreenShare,
      toggleHandRaised,
      toggleDataSaver,
      setViewMode,
      clearMediaError: () => setMediaError(null),
      syncServerParticipants,
      handleForcedRemoval,
    }),
    [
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
      announcement,
      joinRoom,
      leaveRoom,
      toggleMic,
      toggleCamera,
      toggleScreenShare,
      toggleHandRaised,
      toggleDataSaver,
      syncServerParticipants,
      handleForcedRemoval,
    ],
  );

  return (
    <StudyRoomContext.Provider value={value}>
      {children}
      {/* Screen-reader live region for join/leave/mute/reconnect events */}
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
