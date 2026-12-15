import { request } from '../../lib/apiClient';

export interface RoomParticipantSummary {
  userId: string;
  name: string;
  avatarUrl: string | null;
  role: 'owner' | 'moderator' | 'member';
  joinedAt: string;
  usedVideo: boolean;
  cameraEnabled: boolean;
  screenSharing: boolean;
  handRaised: boolean;
  mutedByMod: boolean;
}

export interface GroupRoomStatus {
  available: boolean;
  unavailableReason: string | null;
  voiceAllowed: boolean;
  videoAllowed: boolean;
  videoBlockedReason: string | null;
  screenShareAllowed: boolean;
  rulesAccepted: boolean;
  rules: string[];
  privacyNote: string;
  logRetentionDays: number;
  maxAudioParticipants: number;
  maxVideoParticipants: number;
  activeCameraCount: number;
  dailyVideoMinutesRemaining: number;
  userRole: 'owner' | 'moderator' | 'member';
  isModerator: boolean;
  learnerScope: 'university' | 'shs';
  room: {
    id: string;
    groupId: string;
    mode: 'audio' | 'video';
    isLocked: boolean;
    recordingEnabled: false;
    activeCount: number;
    activeCameraCount: number;
    startedAt: string;
    participants: RoomParticipantSummary[];
  } | null;
}

export interface JoinRoomResponse {
  roomId: string;
  groupId: string;
  groupName: string;
  learnerScope: 'university' | 'shs';
  provider: string;
  serverUrl: string;
  roomName: string;
  token: string;
  expiresAt: string;
  ttlSeconds: number;
  mode: 'audio' | 'video';
  isLocked: boolean;
  isModerator: boolean;
  canUseVideo: boolean;
  videoBlockedReason: string | null;
  canScreenShare: boolean;
  recordingEnabled: false;
  privacyNote: string;
  logRetentionDays: number;
  maxParticipants: number;
  maxVideoParticipants: number;
  activeCameraCount: number;
  participants: RoomParticipantSummary[];
  iceServers?: Array<{ urls: string | string[]; username?: string; credential?: string }>;
}

export interface ScheduledRoomSession {
  id: string;
  groupId: string;
  groupName: string;
  title: string;
  courseId: string | null;
  courseLabel: string | null;
  description: string | null;
  startsAt: string;
  durationMinutes: number;
  reminderMinutes: number;
  creator: { id: string; name: string };
  joinPath: string;
}

export type RoomReportReason =
  | 'harassment'
  | 'inappropriate_audio_video'
  | 'recording_without_consent'
  | 'sharing_private_details'
  | 'spam_disruption'
  | 'other';

export function fetchGroupRoomStatus(groupId: string): Promise<GroupRoomStatus> {
  return request<GroupRoomStatus>(`/community/groups/${groupId}/room`);
}

export function joinOrStartGroupRoom(
  groupId: string,
  body: { mode?: 'audio' | 'video'; acceptRules?: boolean } = {},
): Promise<JoinRoomResponse> {
  return request<JoinRoomResponse>(`/community/groups/${groupId}/room/join`, {
    method: 'POST',
    body,
  });
}

export function refreshStudyRoomToken(
  roomId: string,
  mode?: 'audio' | 'video',
): Promise<{
  token: string;
  expiresAt: string;
  ttlSeconds: number;
  serverUrl: string;
  canUseVideo?: boolean;
  videoBlockedReason?: string | null;
  canScreenShare?: boolean;
}> {
  return request(`/community/rooms/${roomId}/token`, {
    method: 'POST',
    body: mode ? { mode } : {},
  });
}

export function heartbeatStudyRoom(
  roomId: string,
  body: {
    usedVideo?: boolean;
    cameraEnabled?: boolean;
    screenSharing?: boolean;
    handRaised?: boolean;
  },
): Promise<{
  ok: boolean;
  durationMinutes: number;
  videoAllowed?: boolean;
  videoBlockedReason?: string | null;
}> {
  return request(`/community/rooms/${roomId}/heartbeat`, {
    method: 'POST',
    body,
  });
}

export function leaveStudyRoom(roomId: string): Promise<{ ok: boolean; activeCount?: number }> {
  return request(`/community/rooms/${roomId}/leave`, {
    method: 'POST',
  });
}

export function moderateMuteRoomParticipant(
  roomId: string,
  userId: string,
  muted = true,
): Promise<{ ok: boolean }> {
  return request(`/community/rooms/${roomId}/mute`, {
    method: 'POST',
    body: { userId, muted },
  });
}

export function moderateRoomParticipantMedia(
  roomId: string,
  userId: string,
  source: 'audio' | 'camera' | 'screen_share',
  muted = true,
): Promise<{ ok: boolean }> {
  return request(`/community/rooms/${roomId}/moderate-media`, {
    method: 'POST',
    body: { userId, source, muted },
  });
}

export function moderateRemoveRoomParticipant(
  roomId: string,
  userId: string,
  reason?: string,
  ban = true,
): Promise<{ ok: boolean }> {
  return request(`/community/rooms/${roomId}/remove`, {
    method: 'POST',
    body: { userId, reason, ban },
  });
}

export function moderateLockRoom(
  roomId: string,
  locked: boolean,
): Promise<{ ok: boolean; isLocked: boolean }> {
  return request(`/community/rooms/${roomId}/lock`, {
    method: 'POST',
    body: { locked },
  });
}

export function moderateEndRoom(roomId: string, reason?: string): Promise<{ ok: boolean }> {
  return request(`/community/rooms/${roomId}/end`, {
    method: 'POST',
    body: reason ? { reason } : {},
  });
}

export function reportRoomParticipant(
  roomId: string,
  body: {
    targetUserId: string;
    reason: RoomReportReason;
    note?: string;
    alsoBlock?: boolean;
  },
): Promise<{ reportId: string; blocked: boolean }> {
  return request(`/community/rooms/${roomId}/report`, {
    method: 'POST',
    body,
  });
}

export function listGroupRoomSessions(groupId: string): Promise<{ items: ScheduledRoomSession[] }> {
  return request(`/community/groups/${groupId}/sessions`);
}

export function createGroupRoomSession(
  groupId: string,
  body: {
    title: string;
    courseId?: string | null;
    courseLabel?: string | null;
    description?: string | null;
    startsAt: string;
    durationMinutes: number;
    reminderMinutes: number;
  },
): Promise<ScheduledRoomSession> {
  return request(`/community/groups/${groupId}/sessions`, {
    method: 'POST',
    body,
  });
}

export function cancelGroupRoomSession(sessionId: string): Promise<{ ok: boolean }> {
  return request(`/community/room-sessions/${sessionId}`, {
    method: 'DELETE',
  });
}

export function listUpcomingRoomSessions(): Promise<{ items: ScheduledRoomSession[] }> {
  return request('/community/room-sessions/upcoming');
}
