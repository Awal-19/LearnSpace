import { randomBytes } from 'node:crypto';
import type { LearnerType, PrismaClient, StudyGroupMemberRole } from '@prisma/client';
import type { Logger } from 'pino';
import type { Env } from '../../config/env';
import { AppError } from '../../lib/errors';
import {
  getAppSettings,
  invalidateAppSettingsCache,
  recordActivityEvent,
  recordAuditLog,
  recordUsageEvent,
} from '../admin/admin.logging';
import type { CommunityRealtimeHub } from '../community/community.realtime';
import { sanitizeCommunityText } from '../community/community.safety';
import {
  RtcUnavailableError,
  type RtcProviderAdapter,
  type RtcTrackModerationSource,
} from './rtc.adapter';
import {
  buildIceServers,
  createWebRtcSignalingHub,
  verifyWebRtcRoomToken,
  type RtcIceServerConfig,
  type WebRtcSignalingHub,
} from './webrtc.signaling';
import type {
  AdminUpdateRoomSettingsInput,
  CreateRoomSessionInput,
  HeartbeatRoomInput,
  JoinRoomInput,
  RefreshTokenInput,
  WebRtcSignalInput,
} from './rooms.schemas';

export const ROOM_PRIVACY_NOTE =
  'This room is not recorded and no transcripts are stored. For safety and abuse investigations, LearnSpace keeps a short join/leave attendance log (who joined, when, and which group) for a limited retention period and deletes it automatically afterwards. Never audio or video content.';

export const ROOM_COMMUNITY_RULES = [
  'Be respectful and stay focused on studying together.',
  'Camera use is always optional — never pressure anyone to turn on their camera.',
  'No harassment, hate speech, bullying, or disruptive behaviour.',
  'No recording, screen-capturing, or taking screenshots of other members without their clear consent.',
  'Do not share private personal details (phone numbers, home addresses, passwords, or financial info).',
];

const MAX_ROOMS_PER_GROUP_PER_DAY = 12;
const MAX_ROOMS_PER_USER_PER_DAY = 6;
const STALE_PARTICIPANT_MS = 95_000;
const AUDIO_COST_PER_MIN_USD = 0.00099;
const VIDEO_COST_PER_MIN_USD = 0.004;

export function estimateRoomCostUsd(audioMinutes: number, videoMinutes: number): number {
  return Number(
    (audioMinutes * AUDIO_COST_PER_MIN_USD + videoMinutes * VIDEO_COST_PER_MIN_USD).toFixed(4),
  );
}

function utcDayDate(d = new Date()): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

function monthKey(d = new Date()): string {
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

function startOfMonthUtc(d = new Date()): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
}

function generateUnguessableRoomName(): string {
  return `lr_${randomBytes(18).toString('hex')}`;
}

export interface RoomParticipantSummary {
  userId: string;
  name: string;
  avatarUrl: string | null;
  role: StudyGroupMemberRole;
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
  userRole: StudyGroupMemberRole;
  isModerator: boolean;
  learnerScope: LearnerType;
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

export interface JoinRoomResult {
  roomId: string;
  groupId: string;
  groupName: string;
  learnerScope: LearnerType;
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
  iceServers: RtcIceServerConfig[];
}

export interface RoomsServiceDeps {
  prisma: PrismaClient;
  rtc: RtcProviderAdapter;
  realtime: CommunityRealtimeHub;
  signaling?: WebRtcSignalingHub;
  env: Env;
  logger: Logger;
}

export function createRoomsService({
  prisma,
  rtc,
  realtime,
  signaling: providedSignaling,
  env,
  logger,
}: RoomsServiceDeps) {
  const signaling = providedSignaling ?? createWebRtcSignalingHub();
  async function loadUserOrThrow(userId: string) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        name: true,
        avatarUrl: true,
        emailVerified: true,
        status: true,
        role: true,
        learnerType: true,
        ageGroup: true,
        guardianConsentStatus: true,
        roomsSuspendedUntil: true,
        roomsSuspendedReason: true,
        roomRulesAcceptedAt: true,
        isApprovedTeacherMod: true,
      },
    });
    if (!user) throw new AppError('UNAUTHENTICATED', 'User account not found');
    if (!user.emailVerified) {
      throw new AppError('EMAIL_NOT_VERIFIED', 'Your account needs to be verified');
    }
    if (user.status !== 'active') {
      throw new AppError('ACCOUNT_SUSPENDED', 'Your account is suspended');
    }
    if (user.roomsSuspendedUntil && user.roomsSuspendedUntil.getTime() > Date.now()) {
      throw new AppError(
        'FORBIDDEN',
        `You are temporarily suspended from live study rooms until ${user.roomsSuspendedUntil.toISOString()}.`,
        {
          reason: 'ROOM_SUSPENDED',
          suspendedUntil: user.roomsSuspendedUntil.toISOString(),
        },
      );
    }
    return user;
  }

  async function loadGroupAndMembership(userId: string, groupId: string) {
    const group = await prisma.studyGroup.findUnique({
      where: { id: groupId },
      include: {
        community: {
          select: {
            id: true,
            displayName: true,
            learnerScope: true,
            isPaused: true,
          },
        },
        members: {
          select: {
            userId: true,
            role: true,
            muted: true,
          },
        },
      },
    });
    if (!group) throw new AppError('NOT_FOUND', 'Study group not found');

    const membership = group.members.find((m) => m.userId === userId);
    if (!membership) {
      throw new AppError('FORBIDDEN', 'You are not a member of this group');
    }
    if (membership.muted) {
      throw new AppError('FORBIDDEN', 'You are currently muted in this study group');
    }
    if (group.community.isPaused) {
      throw new AppError('FORBIDDEN', 'This community is currently paused by moderators');
    }
    return { group, membership };
  }

  async function assertNotBannedOrBlocked(userId: string, groupId: string, moderatorIds: string[]) {
    const ban = await prisma.studyRoomBan.findUnique({
      where: { groupId_userId: { groupId, userId } },
    });
    if (ban) {
      throw new AppError(
        'FORBIDDEN',
        'You have been removed from this group’s live study rooms and cannot rejoin',
        {
          reason: 'ROOM_BANNED',
        },
      );
    }

    const otherMods = moderatorIds.filter((id) => id !== userId);
    if (otherMods.length > 0) {
      const block = await prisma.userBlock.findFirst({
        where: {
          OR: [
            { blockerId: { in: otherMods }, blockedId: userId },
            { blockerId: userId, blockedId: { in: otherMods } },
          ],
        },
      });
      if (block) {
        throw new AppError(
          'FORBIDDEN',
          'You cannot join this room because a block is active with a room moderator',
          { reason: 'MODERATOR_BLOCKED' },
        );
      }
    }
  }

  async function getMonthlyMinutesUsed(now = new Date()): Promise<{
    audioMinutes: number;
    videoMinutes: number;
    totalMinutes: number;
  }> {
    const agg = await prisma.studyRoomUsageDaily.aggregate({
      where: { day: { gte: startOfMonthUtc(now) } },
      _sum: { audioMinutes: true, videoMinutes: true },
    });
    const audioMinutes = agg._sum.audioMinutes ?? 0;
    const videoMinutes = agg._sum.videoMinutes ?? 0;
    return { audioMinutes, videoMinutes, totalMinutes: audioMinutes + videoMinutes };
  }

  async function maybeSendMonthlyCap80Alert(
    totalMinutes: number,
    cap: number,
    sentMonth: string | null,
  ) {
    const currentMonth = monthKey();
    if (cap <= 0 || sentMonth === currentMonth) return;
    if (totalMinutes < Math.floor(cap * 0.8)) return;

    try {
      await prisma.appSettings.update({
        where: { id: 'global' },
        data: { roomMonthlyAlertSentMonth: currentMonth },
      });
      invalidateAppSettingsCache();

      const admins = await prisma.user.findMany({
        where: { role: { in: ['admin', 'super_admin'] }, status: 'active' },
        select: { id: true },
      });
      for (const adm of admins) {
        await prisma.notification
          .create({
            data: {
              userId: adm.id,
              type: 'system',
              title: 'Live study rooms reached 80% of monthly cap',
              body: `Monthly usage is at ${totalMinutes.toLocaleString()} / ${cap.toLocaleString()} participant-minutes. New rooms will automatically pause at 100%.`,
              occurrenceKey: `room-cap-80:${currentMonth}`,
              actionUrl: '/admin/live-rooms',
            },
          })
          .catch(() => undefined);
      }
    } catch (err) {
      logger.warn({ err }, 'Failed to dispatch 80% monthly room cap alert');
    }
  }

  async function cleanupStaleParticipants(roomId: string) {
    const cutoff = new Date(Date.now() - STALE_PARTICIPANT_MS);
    const stale = await prisma.studyRoomParticipantLog.findMany({
      where: { roomId, leftAt: null, lastHeartbeatAt: { lt: cutoff } },
    });
    if (stale.length === 0) return;

    const now = new Date();
    for (const row of stale) {
      const mins = Math.max(1, Math.round((now.getTime() - row.joinedAt.getTime()) / 60_000));
      const delta = Math.max(0, mins - row.durationMinutes);
      await prisma.studyRoomParticipantLog.update({
        where: { id: row.id },
        data: { leftAt: now, durationMinutes: mins },
      });
      if (delta > 0) {
        await recordMinutesUsage(row.userId, roomId, delta, row.usedVideo);
      }
    }
    const remaining = await prisma.studyRoomParticipantLog.count({
      where: { roomId, leftAt: null },
    });
    await prisma.studyRoom.update({
      where: { id: roomId },
      data: { activeCount: remaining },
    });
  }

  async function recordMinutesUsage(
    userId: string,
    roomId: string,
    minutesDelta: number,
    usedVideo: boolean,
  ) {
    if (minutesDelta <= 0) return;
    const day = utcDayDate();
    const audioInc = usedVideo ? 0 : minutesDelta;
    const videoInc = usedVideo ? minutesDelta : 0;

    await prisma.studyRoomUsageDaily.upsert({
      where: { userId_day: { userId, day } },
      create: {
        userId,
        day,
        audioMinutes: audioInc,
        videoMinutes: videoInc,
        roomsCreated: 0,
      },
      update: {
        audioMinutes: { increment: audioInc },
        videoMinutes: { increment: videoInc },
      },
    });

    await prisma.studyRoom
      .update({
        where: { id: roomId },
        data: { totalParticipantMinutes: { increment: minutesDelta } },
      })
      .catch(() => undefined);

    await recordUsageEvent(prisma, {
      userId,
      feature: 'live_room',
      model: `${rtc.providerName}:${usedVideo ? 'video' : 'audio'}`,
      tokensIn: minutesDelta,
      tokensOut: 0,
      durationMs: minutesDelta * 60_000,
      status: 'success',
      route: '/community/rooms',
    });

    // Patch exact USD cost for live room minutes (recordUsageEvent uses token formula by default)
    const costUsd = estimateRoomCostUsd(audioInc, videoInc);
    if (costUsd > 0 && prisma.usageEvent?.findFirst) {
      const latest = await prisma.usageEvent
        .findFirst({
          where: { userId, feature: 'live_room' },
          orderBy: { createdAt: 'desc' },
          select: { id: true },
        })
        .catch(() => null);
      if (latest) {
        await prisma.usageEvent
          .update({ where: { id: latest.id }, data: { costUsd } })
          .catch(() => undefined);
      }
    }

    const settings = await getAppSettings(prisma);
    const monthly = await getMonthlyMinutesUsed();
    await maybeSendMonthlyCap80Alert(
      monthly.totalMinutes,
      settings.roomMonthlyMinutesCap,
      settings.roomMonthlyAlertSentMonth,
    );
    await maybeSendMonthlyVideoCap80Alert(
      monthly.videoMinutes,
      settings.roomMonthlyVideoMinutesCap,
      settings.roomMonthlyVideoAlertSentMonth,
    );
  }

  async function maybeSendMonthlyVideoCap80Alert(
    videoMinutes: number,
    videoCap: number,
    sentMonth: string | null,
  ) {
    const currentMonth = monthKey();
    if (videoCap <= 0 || sentMonth === currentMonth) return;
    if (videoMinutes < Math.floor(videoCap * 0.8)) return;

    try {
      await prisma.appSettings.update({
        where: { id: 'global' },
        data: { roomMonthlyVideoAlertSentMonth: currentMonth },
      });
      invalidateAppSettingsCache();

      const admins = await prisma.user.findMany({
        where: { role: { in: ['admin', 'super_admin'] }, status: 'active' },
        select: { id: true },
      });
      for (const adm of admins) {
        await prisma.notification
          .create({
            data: {
              userId: adm.id,
              type: 'system',
              title: 'Live study room video reached 80% of monthly cap',
              body: `Monthly video usage is at ${videoMinutes.toLocaleString()} / ${videoCap.toLocaleString()} participant-minutes. New video will auto-pause at 100% while voice remains active.`,
              occurrenceKey: `room-video-cap-80:${currentMonth}`,
              actionUrl: '/admin/live-rooms',
            },
          })
          .catch(() => undefined);
      }
    } catch (err) {
      logger.warn({ err }, 'Failed to dispatch 80% monthly video cap alert');
    }
  }

  async function listActiveParticipantsForRoom(
    roomId: string,
    groupMembers: Array<{ userId: string; role: StudyGroupMemberRole }>,
  ): Promise<RoomParticipantSummary[]> {
    const roleMap = new Map(groupMembers.map((m) => [m.userId, m.role]));
    const logs = await prisma.studyRoomParticipantLog.findMany({
      where: { roomId, leftAt: null },
      orderBy: { joinedAt: 'asc' },
      include: {
        user: { select: { id: true, name: true, avatarUrl: true } },
      },
    });
    const byUser = new Map<string, RoomParticipantSummary>();
    for (const l of logs) {
      byUser.set(l.userId, {
        userId: l.userId,
        name: l.user.name,
        avatarUrl: l.user.avatarUrl,
        role: roleMap.get(l.userId) ?? 'member',
        joinedAt: l.joinedAt.toISOString(),
        usedVideo: l.usedVideo,
        cameraEnabled: Boolean(l.cameraEnabled),
        screenSharing: Boolean(l.screenSharing),
        handRaised: l.handRaised,
        mutedByMod: l.mutedByMod,
      });
    }
    return Array.from(byUser.values());
  }

  function evaluateAccessPolicy(params: {
    user: Awaited<ReturnType<typeof loadUserOrThrow>>;
    group: Awaited<ReturnType<typeof loadGroupAndMembership>>['group'];
    settings: Awaited<ReturnType<typeof getAppSettings>>;
    activeRoomParticipants: RoomParticipantSummary[];
    requestedMode: 'audio' | 'video';
  }): {
    voiceAllowed: boolean;
    videoAllowed: boolean;
    screenShareAllowed: boolean;
    blockReason: string | null;
  } {
    const { user, group, settings, activeRoomParticipants, requestedMode } = params;
    const scope = group.community.learnerScope;

    // Strict separation: University and SHS users can NEVER share a room
    if (user.learnerType !== scope) {
      return {
        voiceAllowed: false,
        videoAllowed: false,
        screenShareAllowed: false,
        blockReason:
          'University and SHS accounts are strictly separated and cannot share a study room.',
      };
    }

    if (scope === 'shs') {
      if (!settings.featureShsVoiceRooms) {
        return {
          voiceAllowed: false,
          videoAllowed: false,
          screenShareAllowed: false,
          blockReason: 'Rooms are switched off for now',
        };
      }
      if (user.ageGroup === 'under_18' && user.guardianConsentStatus !== 'given') {
        return {
          voiceAllowed: false,
          videoAllowed: false,
          screenShareAllowed: false,
          blockReason:
            'Verified guardian consent is required for under-18 SHS learners before joining live rooms.',
        };
      }
      const assignedTeacherId = group.shsTeacherModId;
      if (!assignedTeacherId) {
        return {
          voiceAllowed: false,
          videoAllowed: false,
          screenShareAllowed: false,
          blockReason:
            'SHS live rooms require an approved teacher moderator assigned to this study space.',
        };
      }
      const isJoiningAsApprovedTeacher = user.id === assignedTeacherId && user.isApprovedTeacherMod;
      const teacherPresent = activeRoomParticipants.some((p) => p.userId === assignedTeacherId);
      if (!isJoiningAsApprovedTeacher && !teacherPresent) {
        return {
          voiceAllowed: false,
          videoAllowed: false,
          screenShareAllowed: false,
          blockReason:
            'An approved teacher moderator must open and remain present in this SHS study room before students can join.',
        };
      }
      const shsVideoAllowed = Boolean(settings.featureShsVideoRooms);
      if (requestedMode === 'video' && !shsVideoAllowed) {
        return {
          voiceAllowed: true,
          videoAllowed: false,
          screenShareAllowed: false,
          blockReason: 'Video is disabled for SHS study rooms.',
        };
      }
      // Screen sharing is NEVER allowed in SHS rooms
      return {
        voiceAllowed: true,
        videoAllowed: shsVideoAllowed,
        screenShareAllowed: false,
        blockReason: null,
      };
    }

    // University scope
    if (!settings.featureUniVoiceRooms) {
      return {
        voiceAllowed: false,
        videoAllowed: false,
        screenShareAllowed: false,
        blockReason: 'Rooms are switched off for now',
      };
    }
    const videoAllowed = Boolean(settings.featureUniVideoRooms);
    const screenShareAllowed = Boolean(settings.featureUniScreenShare);
    if (requestedMode === 'video' && !videoAllowed) {
      return {
        voiceAllowed: true,
        videoAllowed: false,
        screenShareAllowed,
        blockReason: null,
      };
    }
    return {
      voiceAllowed: true,
      videoAllowed,
      screenShareAllowed,
      blockReason: null,
    };
  }

  function evaluateVideoQuota(params: {
    videoAllowedByPolicy: boolean;
    learnerScope: LearnerType;
    monthlyVideoMinutes: number;
    monthlyVideoCap: number;
    userDailyVideoMinutes: number;
    userDailyVideoCap: number;
    activeCameraCount: number;
    maxVideoParticipants: number;
    alreadyCameraOn: boolean;
  }): { canUseVideo: boolean; videoBlockedReason: string | null } {
    if (!params.videoAllowedByPolicy) {
      return {
        canUseVideo: false,
        videoBlockedReason:
          params.learnerScope === 'shs'
            ? 'Video is disabled for SHS study rooms.'
            : 'Video is currently turned off by administrators — voice rooms remain available.',
      };
    }
    if (params.monthlyVideoCap > 0 && params.monthlyVideoMinutes >= params.monthlyVideoCap) {
      return {
        canUseVideo: false,
        videoBlockedReason:
          'Monthly video allowance reached — voice rooms are still open while video is paused.',
      };
    }
    if (params.userDailyVideoCap > 0 && params.userDailyVideoMinutes >= params.userDailyVideoCap) {
      return {
        canUseVideo: false,
        videoBlockedReason: `You reached your daily video limit (${params.userDailyVideoCap} min). Voice stays open.`,
      };
    }
    if (!params.alreadyCameraOn && params.activeCameraCount >= params.maxVideoParticipants) {
      return {
        canUseVideo: false,
        videoBlockedReason: `Camera limit reached (${params.maxVideoParticipants} active cameras). You can study in audio-only mode.`,
      };
    }
    return { canUseVideo: true, videoBlockedReason: null };
  }

  return {
    async getGroupRoomStatus(userId: string, groupId: string): Promise<GroupRoomStatus> {
      const user = await loadUserOrThrow(userId);
      const { group, membership } = await loadGroupAndMembership(userId, groupId);
      const settings = await getAppSettings(prisma);

      const activeRoom = await prisma.studyRoom.findFirst({
        where: { groupId, status: 'active' },
        orderBy: { startedAt: 'desc' },
      });

      let participants: RoomParticipantSummary[] = [];
      if (activeRoom) {
        await cleanupStaleParticipants(activeRoom.id);
        participants = await listActiveParticipantsForRoom(activeRoom.id, group.members);
      }

      const policy = evaluateAccessPolicy({
        user,
        group,
        settings,
        activeRoomParticipants: participants,
        requestedMode: 'audio',
      });

      const monthly = await getMonthlyMinutesUsed();
      const monthlyCapHit = monthly.totalMinutes >= settings.roomMonthlyMinutesCap;
      const providerReady = rtc.isConfigured();
      const today = utcDayDate();
      const userDaily = await prisma.studyRoomUsageDaily.findUnique({
        where: { userId_day: { userId, day: today } },
      });
      const activeCameraCount = participants.filter((p) => p.cameraEnabled).length;
      const alreadyCameraOn = participants.some((p) => p.userId === userId && p.cameraEnabled);
      const videoQuota = evaluateVideoQuota({
        videoAllowedByPolicy: policy.videoAllowed,
        learnerScope: group.community.learnerScope,
        monthlyVideoMinutes: monthly.videoMinutes,
        monthlyVideoCap: settings.roomMonthlyVideoMinutesCap,
        userDailyVideoMinutes: userDaily?.videoMinutes ?? 0,
        userDailyVideoCap: settings.roomDailyUserVideoMinutes,
        activeCameraCount,
        maxVideoParticipants: settings.roomMaxVideoParticipants,
        alreadyCameraOn,
      });

      let unavailableReason: string | null = policy.blockReason;
      if (!unavailableReason && !providerReady) {
        unavailableReason = 'Rooms are temporarily unavailable';
      } else if (!unavailableReason && monthlyCapHit) {
        unavailableReason =
          'Monthly study room capacity has been reached. New rooms are paused until next month.';
      }

      return {
        available: providerReady && !monthlyCapHit && policy.voiceAllowed,
        unavailableReason,
        voiceAllowed: policy.voiceAllowed,
        videoAllowed: videoQuota.canUseVideo,
        videoBlockedReason: videoQuota.videoBlockedReason,
        screenShareAllowed: policy.screenShareAllowed,
        rulesAccepted: Boolean(user.roomRulesAcceptedAt),
        rules: ROOM_COMMUNITY_RULES,
        privacyNote: ROOM_PRIVACY_NOTE,
        logRetentionDays: settings.roomLogRetentionDays,
        maxAudioParticipants: settings.roomMaxAudioParticipants,
        maxVideoParticipants: settings.roomMaxVideoParticipants,
        activeCameraCount,
        dailyVideoMinutesRemaining: Math.max(
          0,
          settings.roomDailyUserVideoMinutes - (userDaily?.videoMinutes ?? 0),
        ),
        userRole: membership.role,
        isModerator: membership.role === 'owner' || membership.role === 'moderator',
        learnerScope: group.community.learnerScope,
        room: activeRoom
          ? {
              id: activeRoom.id,
              groupId: activeRoom.groupId,
              mode: activeRoom.mode,
              isLocked: activeRoom.isLocked,
              recordingEnabled: false,
              activeCount: participants.length,
              activeCameraCount,
              startedAt: activeRoom.startedAt.toISOString(),
              participants,
            }
          : null,
      };
    },

    async joinOrStartRoom(
      userId: string,
      groupId: string,
      input: JoinRoomInput,
      requestId?: string,
    ): Promise<JoinRoomResult> {
      const user = await loadUserOrThrow(userId);
      const { group, membership } = await loadGroupAndMembership(userId, groupId);
      const isModerator = membership.role === 'owner' || membership.role === 'moderator';
      const moderatorIds = group.members
        .filter((m) => m.role === 'owner' || m.role === 'moderator')
        .map((m) => m.userId);

      await assertNotBannedOrBlocked(userId, groupId, moderatorIds);

      const settings = await getAppSettings(prisma);

      // Check existing active room for this group before evaluating policy
      let room = await prisma.studyRoom.findFirst({
        where: { groupId, status: 'active' },
        orderBy: { startedAt: 'desc' },
      });

      let participants: RoomParticipantSummary[] = [];
      if (room) {
        await cleanupStaleParticipants(room.id);
        participants = await listActiveParticipantsForRoom(room.id, group.members);
      }

      const policy = evaluateAccessPolicy({
        user,
        group,
        settings,
        activeRoomParticipants: participants,
        requestedMode: input.mode,
      });

      if (!policy.voiceAllowed || policy.blockReason) {
        if (
          user.ageGroup === 'under_18' &&
          user.guardianConsentStatus !== 'given' &&
          group.community.learnerScope === 'shs'
        ) {
          throw new AppError(
            'GUARDIAN_CONSENT_REQUIRED',
            policy.blockReason ?? 'Guardian consent required',
          );
        }
        throw new AppError('FORBIDDEN', policy.blockReason ?? 'Rooms are switched off for now');
      }

      if (!rtc.isConfigured()) {
        const health = await rtc.checkHealth({ runRoundTrip: false }).catch(() => null);
        const missing = health?.envVars.filter((v) => v.required && !v.present).map((v) => v.name);
        const detail =
          missing && missing.length > 0
            ? `[${rtc.providerName}:missing_env] Missing required variable(s): ${missing.join(', ')}`
            : `[${rtc.providerName}:invalid_url] ${health?.urlCheck.detail ?? 'RTC provider is not configured'}`;
        logger.error(
          { requestId, groupId, userId, provider: rtc.providerName, detail },
          'Study room join blocked: provider not configured',
        );
        throw new AppError(
          'ROOMS_UNAVAILABLE',
          'Rooms are temporarily unavailable',
          undefined,
          detail,
        );
      }

      // First-join community rules acknowledgement
      if (!user.roomRulesAcceptedAt) {
        if (!input.acceptRules) {
          throw new AppError(
            'FORBIDDEN',
            'Please review and accept the live study room community rules before joining.',
            {
              reason: 'ROOM_RULES_REQUIRED',
              rules: ROOM_COMMUNITY_RULES,
              privacyNote: ROOM_PRIVACY_NOTE,
            },
          );
        }
        await prisma.user.update({
          where: { id: userId },
          data: { roomRulesAcceptedAt: new Date() },
        });
      }

      // Quota checks: global monthly minutes cap + per-user daily minutes cap
      const monthly = await getMonthlyMinutesUsed();
      if (monthly.totalMinutes >= settings.roomMonthlyMinutesCap) {
        throw new AppError(
          'ROOM_LIMIT_EXCEEDED',
          'Monthly study room minutes limit has been reached. Rooms are paused until next month.',
          { reason: 'MONTHLY_CAP_REACHED' },
        );
      }

      const today = utcDayDate();
      const userDaily = await prisma.studyRoomUsageDaily.findUnique({
        where: { userId_day: { userId, day: today } },
      });
      const usedToday = (userDaily?.audioMinutes ?? 0) + (userDaily?.videoMinutes ?? 0);
      if (usedToday >= settings.roomDailyUserMinutes) {
        throw new AppError(
          'ROOM_LIMIT_EXCEEDED',
          `You have reached your daily study room limit of ${settings.roomDailyUserMinutes} minutes.`,
          { reason: 'DAILY_USER_CAP_REACHED' },
        );
      }

      const alreadyInRoom = participants.some((p) => p.userId === userId);
      const activeCameraCount = participants.filter((p) => p.cameraEnabled).length;
      const alreadyCameraOn = participants.some((p) => p.userId === userId && p.cameraEnabled);
      const videoQuota = evaluateVideoQuota({
        videoAllowedByPolicy: policy.videoAllowed,
        learnerScope: group.community.learnerScope,
        monthlyVideoMinutes: monthly.videoMinutes,
        monthlyVideoCap: settings.roomMonthlyVideoMinutesCap,
        userDailyVideoMinutes: userDaily?.videoMinutes ?? 0,
        userDailyVideoCap: settings.roomDailyUserVideoMinutes,
        activeCameraCount,
        maxVideoParticipants: settings.roomMaxVideoParticipants,
        alreadyCameraOn,
      });

      const effectiveMode: 'audio' | 'video' =
        input.mode === 'video' && videoQuota.canUseVideo ? 'video' : (room?.mode ?? 'audio');
      // Rooms always admit up to maxAudioParticipants (20); camera publishing is capped at maxVideoParticipants (8)
      const maxParticipants = settings.roomMaxAudioParticipants;

      if (!room) {
        // Rate limits on creating new rooms per group & per user per day
        const startOfDay = utcDayDate();
        const groupRoomsToday = await prisma.studyRoom.count({
          where: { groupId, startedAt: { gte: startOfDay } },
        });
        if (groupRoomsToday >= MAX_ROOMS_PER_GROUP_PER_DAY) {
          throw new AppError(
            'ROOM_LIMIT_EXCEEDED',
            'This study group has reached its daily limit for creating new rooms.',
          );
        }
        if ((userDaily?.roomsCreated ?? 0) >= MAX_ROOMS_PER_USER_PER_DAY) {
          throw new AppError(
            'ROOM_LIMIT_EXCEEDED',
            'You have reached your daily limit for starting new study rooms.',
          );
        }

        const providerRoomName = generateUnguessableRoomName();
        let createdProvider: string = rtc.providerName;
        try {
          const createdInfo = await rtc.createRoom({
            roomName: providerRoomName,
            maxParticipants,
            emptyTimeoutSeconds: 300,
            requestId,
            metadata: {
              groupId,
              learnerScope: group.community.learnerScope,
              recordingEnabled: false,
            },
          });
          createdProvider = createdInfo.provider;
        } catch (err) {
          if (err instanceof RtcUnavailableError) {
            const detail = `[${rtc.providerName}:${err.category}] ${err.reason}`;
            logger.error(
              {
                requestId,
                groupId,
                userId,
                provider: rtc.providerName,
                category: err.category,
                httpStatus: err.httpStatus,
                providerCode: err.providerCode,
                reason: err.reason,
              },
              'Study room creation failed at RTC provider',
            );
            throw new AppError(
              'ROOMS_UNAVAILABLE',
              'Rooms are temporarily unavailable',
              undefined,
              detail,
            );
          }
          throw err;
        }

        room = await prisma.studyRoom.create({
          data: {
            groupId,
            providerRoomName,
            learnerScope: group.community.learnerScope,
            provider: createdProvider,
            status: 'active',
            mode: effectiveMode,
            isLocked: false,
            recordingEnabled: false,
            createdById: userId,
            activeCount: 1,
            peakParticipants: 1,
          },
        });

        await prisma.studyRoomUsageDaily.upsert({
          where: { userId_day: { userId, day: today } },
          create: { userId, day: today, audioMinutes: 0, videoMinutes: 0, roomsCreated: 1 },
          update: { roomsCreated: { increment: 1 } },
        });
      } else {
        if (room.isLocked && !isModerator && !alreadyInRoom) {
          throw new AppError('FORBIDDEN', 'This study room is locked by a moderator', {
            reason: 'ROOM_LOCKED',
          });
        }
        if (!alreadyInRoom && participants.length >= maxParticipants) {
          throw new AppError(
            'ROOM_LIMIT_EXCEEDED',
            `This study room is full (${maxParticipants} participants maximum).`,
            { reason: 'ROOM_FULL', maxParticipants },
          );
        }
        if (effectiveMode === 'video' && room.mode !== 'video') {
          room = await prisma.studyRoom.update({
            where: { id: room.id },
            data: { mode: 'video' },
          });
        }
      }

      // Issue short-lived RTC token (default 7 minutes, clamped 2-10 min)
      let issued;
      try {
        issued = await rtc.issueToken({
          roomName: room.providerRoomName,
          identity: user.id,
          name: user.name,
          canPublishAudio: true,
          canPublishVideo: videoQuota.canUseVideo,
          canPublishScreen: policy.screenShareAllowed,
          canSubscribe: true,
          isModerator,
          ttlSeconds: env.RTC_TOKEN_TTL_SECONDS,
          requestId,
          preferredProvider: room.provider,
          metadata: {
            role: membership.role,
            avatarUrl: user.avatarUrl,
            learnerScope: group.community.learnerScope,
          },
        });
      } catch (err) {
        if (err instanceof RtcUnavailableError) {
          const detail = `[${rtc.providerName}:${err.category}] ${err.reason}`;
          logger.error(
            {
              requestId,
              groupId,
              roomId: room.id,
              userId,
              provider: rtc.providerName,
              category: err.category,
              reason: err.reason,
            },
            'Study room token issuance failed at RTC provider',
          );
          throw new AppError(
            'ROOMS_UNAVAILABLE',
            'Rooms are temporarily unavailable',
            undefined,
            detail,
          );
        }
        throw err;
      }

      // Log join event (retention bounded; never audio/video)
      const existingOpenLog = await prisma.studyRoomParticipantLog.findFirst({
        where: { roomId: room.id, userId, leftAt: null },
      });
      const expiresAt = new Date(Date.now() + settings.roomLogRetentionDays * 24 * 60 * 60 * 1000);
      if (!existingOpenLog) {
        await prisma.studyRoomParticipantLog.create({
          data: {
            roomId: room.id,
            groupId,
            userId,
            usedVideo: effectiveMode === 'video',
            expiresAt,
          },
        });
      } else {
        await prisma.studyRoomParticipantLog.update({
          where: { id: existingOpenLog.id },
          data: {
            lastHeartbeatAt: new Date(),
            usedVideo: existingOpenLog.usedVideo || effectiveMode === 'video',
          },
        });
      }

      participants = await listActiveParticipantsForRoom(room.id, group.members);
      await prisma.studyRoom.update({
        where: { id: room.id },
        data: {
          activeCount: participants.length,
          peakParticipants: Math.max(room.peakParticipants, participants.length),
        },
      });

      realtime.publish(groupId, 'room_updated', {
        roomId: room.id,
        activeCount: participants.length,
        mode: room.mode,
        isLocked: room.isLocked,
        participants,
        event: 'joined',
        actorId: userId,
        actorName: user.name,
      });

      await recordActivityEvent(prisma, {
        userId,
        action: 'study_room_joined',
        metadata: { groupId, roomId: room.id, mode: effectiveMode },
      });

      return {
        roomId: room.id,
        groupId,
        groupName: group.name,
        learnerScope: group.community.learnerScope,
        provider: issued.provider,
        serverUrl: issued.serverUrl,
        roomName: issued.roomName,
        token: issued.token,
        expiresAt: issued.expiresAt,
        ttlSeconds: issued.ttlSeconds,
        mode: room.mode,
        isLocked: room.isLocked,
        isModerator,
        canUseVideo: videoQuota.canUseVideo,
        videoBlockedReason: videoQuota.videoBlockedReason,
        canScreenShare: policy.screenShareAllowed,
        recordingEnabled: false,
        privacyNote: ROOM_PRIVACY_NOTE,
        logRetentionDays: settings.roomLogRetentionDays,
        maxParticipants,
        maxVideoParticipants: settings.roomMaxVideoParticipants,
        activeCameraCount: participants.filter((p) => p.cameraEnabled).length,
        participants,
        iceServers: issued.iceServers ?? buildIceServers(env),
      };
    },

    async refreshRoomToken(
      userId: string,
      roomId: string,
      input: RefreshTokenInput,
      requestId?: string,
    ) {
      const user = await loadUserOrThrow(userId);
      const room = await prisma.studyRoom.findUnique({ where: { id: roomId } });
      if (!room || room.status !== 'active') {
        throw new AppError('NOT_FOUND', 'Study room has ended or does not exist');
      }
      const { group, membership } = await loadGroupAndMembership(userId, room.groupId);
      const moderatorIds = group.members
        .filter((m) => m.role === 'owner' || m.role === 'moderator')
        .map((m) => m.userId);
      await assertNotBannedOrBlocked(userId, room.groupId, moderatorIds);

      if (!rtc.isConfigured()) {
        throw new AppError(
          'ROOMS_UNAVAILABLE',
          'Rooms are temporarily unavailable',
          undefined,
          `[${rtc.providerName}:missing_env] RTC provider not configured during token refresh`,
        );
      }

      const settings = await getAppSettings(prisma);
      const participants = await listActiveParticipantsForRoom(room.id, group.members);
      const policy = evaluateAccessPolicy({
        user,
        group,
        settings,
        activeRoomParticipants: participants,
        requestedMode: input.mode ?? room.mode,
      });
      if (!policy.voiceAllowed || policy.blockReason) {
        throw new AppError('FORBIDDEN', policy.blockReason ?? 'Access revoked');
      }

      const monthly = await getMonthlyMinutesUsed();
      if (monthly.totalMinutes >= settings.roomMonthlyMinutesCap) {
        throw new AppError('ROOM_LIMIT_EXCEEDED', 'Monthly study room cap reached');
      }

      const today = utcDayDate();
      const userDaily = await prisma.studyRoomUsageDaily.findUnique({
        where: { userId_day: { userId, day: today } },
      });
      if (
        (userDaily?.audioMinutes ?? 0) + (userDaily?.videoMinutes ?? 0) >=
        settings.roomDailyUserMinutes
      ) {
        throw new AppError('ROOM_LIMIT_EXCEEDED', 'Daily study room minutes limit reached');
      }

      const isModerator = membership.role === 'owner' || membership.role === 'moderator';
      const activeCameraCount = participants.filter((p) => p.cameraEnabled).length;
      const alreadyCameraOn = participants.some((p) => p.userId === userId && p.cameraEnabled);
      const videoQuota = evaluateVideoQuota({
        videoAllowedByPolicy: policy.videoAllowed,
        learnerScope: group.community.learnerScope,
        monthlyVideoMinutes: monthly.videoMinutes,
        monthlyVideoCap: settings.roomMonthlyVideoMinutesCap,
        userDailyVideoMinutes: userDaily?.videoMinutes ?? 0,
        userDailyVideoCap: settings.roomDailyUserVideoMinutes,
        activeCameraCount,
        maxVideoParticipants: settings.roomMaxVideoParticipants,
        alreadyCameraOn,
      });

      let issued;
      try {
        issued = await rtc.issueToken({
          roomName: room.providerRoomName,
          identity: user.id,
          name: user.name,
          canPublishAudio: true,
          canPublishVideo: videoQuota.canUseVideo,
          canPublishScreen: policy.screenShareAllowed,
          canSubscribe: true,
          isModerator,
          ttlSeconds: env.RTC_TOKEN_TTL_SECONDS,
          requestId,
          preferredProvider: room.provider,
          metadata: {
            role: membership.role,
            avatarUrl: user.avatarUrl,
            learnerScope: group.community.learnerScope,
          },
        });
      } catch (err) {
        if (err instanceof RtcUnavailableError) {
          const detail = `[${rtc.providerName}:${err.category}] ${err.reason}`;
          throw new AppError(
            'ROOMS_UNAVAILABLE',
            'Rooms are temporarily unavailable',
            undefined,
            detail,
          );
        }
        throw err;
      }

      return {
        token: issued.token,
        expiresAt: issued.expiresAt,
        ttlSeconds: issued.ttlSeconds,
        serverUrl: issued.serverUrl,
        canUseVideo: videoQuota.canUseVideo,
        videoBlockedReason: videoQuota.videoBlockedReason,
        canScreenShare: policy.screenShareAllowed,
        iceServers: issued.iceServers ?? buildIceServers(env),
      };
    },

    async authorizeSignalingStream(roomId: string, token: string) {
      if (!token) {
        throw new AppError('UNAUTHENTICATED', 'Missing room signalling token');
      }
      const verified = verifyWebRtcRoomToken(env.JWT_SECRET, token);
      if (!verified.valid || !verified.payload) {
        throw new AppError(
          'UNAUTHENTICATED',
          verified.expired ? 'Room signalling token expired' : 'Invalid room signalling token',
        );
      }
      const room = await prisma.studyRoom.findUnique({ where: { id: roomId } });
      if (!room || room.status !== 'active' || room.providerRoomName !== verified.payload.room) {
        throw new AppError('NOT_FOUND', 'Study room has ended or does not exist');
      }
      const user = await loadUserOrThrow(verified.payload.sub);
      const { group } = await loadGroupAndMembership(user.id, room.groupId);
      const moderatorIds = group.members
        .filter((m) => m.role === 'owner' || m.role === 'moderator')
        .map((m) => m.userId);
      await assertNotBannedOrBlocked(user.id, room.groupId, moderatorIds);

      return {
        roomId: room.id,
        userId: user.id,
        name: user.name,
        signaling,
      };
    },

    async relayWebRtcSignal(userId: string, roomId: string, input: WebRtcSignalInput) {
      const room = await prisma.studyRoom.findUnique({ where: { id: roomId } });
      if (!room || room.status !== 'active') {
        throw new AppError('NOT_FOUND', 'Study room has ended');
      }
      const openLog = await prisma.studyRoomParticipantLog.findFirst({
        where: { roomId, userId, leftAt: null },
      });
      if (!openLog) {
        throw new AppError('FORBIDDEN', 'You are not currently in this study room');
      }
      const user = await loadUserOrThrow(userId);
      const result = signaling.relaySignal(roomId, userId, user.name, input);
      return { ok: true, ...result };
    },

    async heartbeatRoom(userId: string, roomId: string, input: HeartbeatRoomInput) {
      const room = await prisma.studyRoom.findUnique({ where: { id: roomId } });
      if (!room || room.status !== 'active') {
        throw new AppError('NOT_FOUND', 'Study room has ended');
      }

      const openLog = await prisma.studyRoomParticipantLog.findFirst({
        where: { roomId, userId, leftAt: null },
        orderBy: { joinedAt: 'desc' },
      });
      if (!openLog) {
        throw new AppError('FORBIDDEN', 'You are not currently in this room');
      }

      const now = new Date();
      const elapsedMinutes = Math.max(
        0,
        Math.floor((now.getTime() - openLog.joinedAt.getTime()) / 60_000),
      );
      const delta = Math.max(0, elapsedMinutes - openLog.durationMinutes);
      const isVideoActive = Boolean(input.cameraEnabled || input.usedVideo || input.screenSharing);
      const nextUsedVideo = Boolean(openLog.usedVideo || isVideoActive);
      const settings = await getAppSettings(prisma);

      // Enforce single screen sharer at a time
      if (input.screenSharing === true && !openLog.screenSharing) {
        const existingSharer = await prisma.studyRoomParticipantLog.findFirst({
          where: { roomId, leftAt: null, screenSharing: true },
        });
        if (existingSharer && existingSharer.userId !== userId) {
          throw new AppError(
            'CONFLICT',
            'Another participant is currently sharing their screen. Ask them to stop first.',
          );
        }
      }

      // Enforce simultaneous active camera cap (8) & video quotas when turning camera on
      let videoBlockedReason: string | null = null;
      let effectiveCameraEnabled =
        typeof input.cameraEnabled === 'boolean' ? input.cameraEnabled : openLog.cameraEnabled;

      if (input.cameraEnabled === true && !openLog.cameraEnabled) {
        const monthly = await getMonthlyMinutesUsed();
        const today = utcDayDate();
        const userDaily = await prisma.studyRoomUsageDaily.findUnique({
          where: { userId_day: { userId, day: today } },
        });
        const currentCameras = await prisma.studyRoomParticipantLog.count({
          where: { roomId, leftAt: null, cameraEnabled: true },
        });
        const check = evaluateVideoQuota({
          videoAllowedByPolicy:
            room.learnerScope === 'shs'
              ? settings.featureShsVideoRooms
              : settings.featureUniVideoRooms,
          learnerScope: room.learnerScope,
          monthlyVideoMinutes: monthly.videoMinutes,
          monthlyVideoCap: settings.roomMonthlyVideoMinutesCap,
          userDailyVideoMinutes: userDaily?.videoMinutes ?? 0,
          userDailyVideoCap: settings.roomDailyUserVideoMinutes,
          activeCameraCount: currentCameras,
          maxVideoParticipants: settings.roomMaxVideoParticipants,
          alreadyCameraOn: false,
        });
        if (!check.canUseVideo) {
          effectiveCameraEnabled = false;
          videoBlockedReason = check.videoBlockedReason;
          if (rtc.muteParticipantTrack) {
            await rtc.muteParticipantTrack(room.providerRoomName, userId, 'camera', true);
          }
        }
      }

      await prisma.studyRoomParticipantLog.update({
        where: { id: openLog.id },
        data: {
          lastHeartbeatAt: now,
          usedVideo: nextUsedVideo,
          cameraEnabled: effectiveCameraEnabled,
          ...(typeof input.screenSharing === 'boolean'
            ? { screenSharing: input.screenSharing }
            : {}),
          ...(typeof input.handRaised === 'boolean' ? { handRaised: input.handRaised } : {}),
          durationMinutes: Math.max(openLog.durationMinutes, elapsedMinutes),
        },
      });

      if (delta > 0) {
        await recordMinutesUsage(userId, roomId, delta, isVideoActive);
      }

      const stateChanged =
        (typeof input.handRaised === 'boolean' && input.handRaised !== openLog.handRaised) ||
        effectiveCameraEnabled !== openLog.cameraEnabled ||
        (typeof input.screenSharing === 'boolean' && input.screenSharing !== openLog.screenSharing);

      if (stateChanged) {
        const group = await prisma.studyGroup.findUnique({
          where: { id: room.groupId },
          include: { members: { select: { userId: true, role: true } } },
        });
        if (group) {
          const participants = await listActiveParticipantsForRoom(room.id, group.members);
          realtime.publish(room.groupId, 'room_updated', {
            roomId: room.id,
            activeCount: participants.length,
            mode: room.mode,
            isLocked: room.isLocked,
            participants,
            event:
              typeof input.handRaised === 'boolean' && input.handRaised !== openLog.handRaised
                ? input.handRaised
                  ? 'hand_raised'
                  : 'hand_lowered'
                : 'media_updated',
            actorId: userId,
          });
        }
      }

      return {
        ok: true,
        durationMinutes: Math.max(openLog.durationMinutes, elapsedMinutes),
        videoAllowed: !videoBlockedReason,
        videoBlockedReason,
      };
    },

    async leaveRoom(userId: string, roomId: string) {
      const room = await prisma.studyRoom.findUnique({ where: { id: roomId } });
      if (!room) return { ok: true };

      const openLogs = await prisma.studyRoomParticipantLog.findMany({
        where: { roomId, userId, leftAt: null },
      });
      const now = new Date();
      for (const row of openLogs) {
        const mins = Math.max(1, Math.round((now.getTime() - row.joinedAt.getTime()) / 60_000));
        const delta = Math.max(0, mins - row.durationMinutes);
        await prisma.studyRoomParticipantLog.update({
          where: { id: row.id },
          data: { leftAt: now, durationMinutes: mins, handRaised: false },
        });
        if (delta > 0) {
          await recordMinutesUsage(userId, roomId, delta, row.usedVideo);
        }
      }

      const group = await prisma.studyGroup.findUnique({
        where: { id: room.groupId },
        include: { members: { select: { userId: true, role: true } } },
      });
      const participants = group ? await listActiveParticipantsForRoom(room.id, group.members) : [];

      signaling.disconnectPeer(roomId, userId, 'Left study room');

      if (participants.length === 0 && room.status === 'active') {
        await prisma.studyRoom.update({
          where: { id: room.id },
          data: { status: 'ended', activeCount: 0, endedAt: now, endReason: 'empty' },
        });
        await rtc.endRoom(room.providerRoomName).catch(() => undefined);
        signaling.endRoom(roomId, 'Room empty');
      } else {
        await prisma.studyRoom.update({
          where: { id: room.id },
          data: { activeCount: participants.length },
        });
      }

      realtime.publish(room.groupId, 'room_updated', {
        roomId: room.id,
        activeCount: participants.length,
        mode: room.mode,
        isLocked: room.isLocked,
        participants,
        event: 'left',
        actorId: userId,
      });

      return { ok: true, activeCount: participants.length };
    },

    async moderateMuteParticipant(
      actorId: string,
      roomId: string,
      targetUserId: string,
      muted: boolean,
    ) {
      return this.moderateParticipantMedia(actorId, roomId, targetUserId, 'audio', muted);
    },

    async moderateParticipantMedia(
      actorId: string,
      roomId: string,
      targetUserId: string,
      source: RtcTrackModerationSource,
      muted: boolean,
    ) {
      const room = await prisma.studyRoom.findUnique({ where: { id: roomId } });
      if (!room || room.status !== 'active')
        throw new AppError('NOT_FOUND', 'Study room not found');
      const { group, membership } = await loadGroupAndMembership(actorId, room.groupId);
      if (membership.role !== 'owner' && membership.role !== 'moderator') {
        throw new AppError(
          'FORBIDDEN',
          'Only group owners and moderators can moderate participant media',
        );
      }

      if (rtc.muteParticipantTrack) {
        await rtc.muteParticipantTrack(room.providerRoomName, targetUserId, source, muted);
      } else if (source === 'audio' && rtc.muteParticipantAudio) {
        await rtc.muteParticipantAudio(room.providerRoomName, targetUserId, muted);
      }

      const logPatch: Record<string, boolean> = {};
      if (source === 'audio') logPatch.mutedByMod = muted;
      if (source === 'camera' && muted) logPatch.cameraEnabled = false;
      if (source === 'screen_share' && muted) logPatch.screenSharing = false;

      if (Object.keys(logPatch).length > 0) {
        await prisma.studyRoomParticipantLog.updateMany({
          where: { roomId, userId: targetUserId, leftAt: null },
          data: logPatch,
        });
      }

      const participants = await listActiveParticipantsForRoom(room.id, group.members);
      realtime.publish(room.groupId, 'room_participant_media_moderated', {
        roomId,
        targetUserId,
        source,
        muted,
        byUserId: actorId,
        participants,
      });
      if (source === 'audio') {
        realtime.publish(room.groupId, 'room_participant_muted', {
          roomId,
          targetUserId,
          muted,
          byUserId: actorId,
          participants,
        });
      }

      await recordAuditLog(prisma, {
        actorId,
        action: `room.participant_${source}_${muted ? 'muted' : 'unmuted'}`,
        targetType: 'study_room',
        targetId: roomId,
        metadata: { groupId: room.groupId, targetUserId, source, muted },
      });

      return { ok: true };
    },

    async moderateRemoveParticipant(
      actorId: string,
      roomId: string,
      targetUserId: string,
      reason?: string,
      ban = true,
    ) {
      const room = await prisma.studyRoom.findUnique({ where: { id: roomId } });
      if (!room || room.status !== 'active')
        throw new AppError('NOT_FOUND', 'Study room not found');
      const { group, membership } = await loadGroupAndMembership(actorId, room.groupId);
      if (membership.role !== 'owner' && membership.role !== 'moderator') {
        throw new AppError('FORBIDDEN', 'Only group owners and moderators can remove participants');
      }
      if (targetUserId === actorId) {
        throw new AppError('VALIDATION_ERROR', 'You cannot remove yourself; use Leave instead');
      }
      const targetMember = group.members.find((m) => m.userId === targetUserId);
      if (targetMember?.role === 'owner') {
        throw new AppError('FORBIDDEN', 'The group owner cannot be removed from the room');
      }

      await rtc.removeParticipant(room.providerRoomName, targetUserId);
      signaling.disconnectPeer(roomId, targetUserId, reason ?? 'Removed by room moderator');

      const now = new Date();
      await prisma.studyRoomParticipantLog.updateMany({
        where: { roomId, userId: targetUserId, leftAt: null },
        data: { leftAt: now },
      });

      if (ban) {
        await prisma.studyRoomBan.upsert({
          where: { groupId_userId: { groupId: room.groupId, userId: targetUserId } },
          create: {
            groupId: room.groupId,
            userId: targetUserId,
            bannedById: actorId,
            reason: reason ? sanitizeCommunityText(reason, 400) : 'Removed by room moderator',
          },
          update: {
            bannedById: actorId,
            reason: reason ? sanitizeCommunityText(reason, 400) : 'Removed by room moderator',
          },
        });
      }

      const participants = await listActiveParticipantsForRoom(room.id, group.members);
      await prisma.studyRoom.update({
        where: { id: room.id },
        data: { activeCount: participants.length },
      });

      realtime.publish(room.groupId, 'room_participant_removed', {
        roomId,
        targetUserId,
        banned: ban,
        byUserId: actorId,
        participants,
      });

      await recordAuditLog(prisma, {
        actorId,
        action: 'room.participant_removed',
        targetType: 'study_room',
        targetId: roomId,
        reason: reason ?? 'Removed by group moderator',
        metadata: { groupId: room.groupId, targetUserId, ban },
      });

      return { ok: true };
    },

    async moderateLockRoom(actorId: string, roomId: string, locked: boolean) {
      const room = await prisma.studyRoom.findUnique({ where: { id: roomId } });
      if (!room || room.status !== 'active')
        throw new AppError('NOT_FOUND', 'Study room not found');
      const { group, membership } = await loadGroupAndMembership(actorId, room.groupId);
      if (membership.role !== 'owner' && membership.role !== 'moderator') {
        throw new AppError(
          'FORBIDDEN',
          'Only group owners and moderators can lock or unlock the room',
        );
      }

      const updated = await prisma.studyRoom.update({
        where: { id: roomId },
        data: { isLocked: locked },
      });

      const participants = await listActiveParticipantsForRoom(room.id, group.members);
      realtime.publish(room.groupId, 'room_updated', {
        roomId: room.id,
        activeCount: participants.length,
        mode: updated.mode,
        isLocked: updated.isLocked,
        participants,
        event: locked ? 'locked' : 'unlocked',
        actorId,
      });

      return { ok: true, isLocked: updated.isLocked };
    },

    async moderateEndRoom(actorId: string, roomId: string, reason?: string) {
      const room = await prisma.studyRoom.findUnique({ where: { id: roomId } });
      if (!room) throw new AppError('NOT_FOUND', 'Study room not found');
      const { membership } = await loadGroupAndMembership(actorId, room.groupId);
      if (membership.role !== 'owner' && membership.role !== 'moderator') {
        throw new AppError('FORBIDDEN', 'Only group owners and moderators can end the room');
      }

      const now = new Date();
      await rtc.endRoom(room.providerRoomName).catch(() => undefined);
      signaling.endRoom(roomId, reason ?? 'Ended by moderator');
      await prisma.studyRoomParticipantLog.updateMany({
        where: { roomId, leftAt: null },
        data: { leftAt: now },
      });
      await prisma.studyRoom.update({
        where: { id: roomId },
        data: {
          status: 'ended',
          activeCount: 0,
          endedAt: now,
          endedById: actorId,
          endReason: reason ? sanitizeCommunityText(reason, 240) : 'Ended by moderator',
        },
      });

      realtime.publish(room.groupId, 'room_ended', {
        roomId,
        byUserId: actorId,
        reason: reason ?? 'Ended by moderator',
      });

      return { ok: true };
    },

    async reportInRoom(
      reporterId: string,
      roomId: string,
      input: { targetUserId: string; reason: string; note?: string; alsoBlock?: boolean },
    ) {
      const user = await loadUserOrThrow(reporterId);
      const room = await prisma.studyRoom.findUnique({ where: { id: roomId } });
      if (!room) throw new AppError('NOT_FOUND', 'Study room not found');
      const { group } = await loadGroupAndMembership(reporterId, room.groupId);

      if (input.targetUserId === reporterId) {
        throw new AppError('VALIDATION_ERROR', 'You cannot report yourself');
      }

      const participants = await listActiveParticipantsForRoom(room.id, group.members);
      const participantNames = participants
        .map((p) => `${p.name} (${p.userId.slice(0, 8)})`)
        .join(', ');
      const contextSummary = [
        `[Live Room Report: ${input.reason}]`,
        `Group: ${group.name} (${group.id})`,
        `Room: ${room.id}`,
        `Time: ${new Date().toISOString()}`,
        participantNames ? `Participants: ${participantNames}` : null,
        input.note ? `Note: ${sanitizeCommunityText(input.note, 320)}` : null,
      ]
        .filter(Boolean)
        .join(' | ')
        .slice(0, 600);

      const report = await prisma.communityReport.create({
        data: {
          reporterId,
          targetType: 'room',
          targetId: room.id,
          targetUserId: input.targetUserId,
          learnerScope: group.community.learnerScope,
          priority: group.community.learnerScope === 'shs' ? 'high' : 'normal',
          reason: contextSummary,
        },
      });

      if (input.alsoBlock) {
        await prisma.userBlock.upsert({
          where: {
            blockerId_blockedId: { blockerId: reporterId, blockedId: input.targetUserId },
          },
          create: { blockerId: reporterId, blockedId: input.targetUserId },
          update: {},
        });
      }

      await recordActivityEvent(prisma, {
        userId: user.id,
        action: 'study_room_report_filed',
        metadata: { roomId, groupId: group.id, reportId: report.id },
      });

      return { reportId: report.id, blocked: Boolean(input.alsoBlock) };
    },

    // ---------------------------------------------------------------- Scheduled Study Sessions

    async createScheduledSession(userId: string, groupId: string, input: CreateRoomSessionInput) {
      await loadUserOrThrow(userId);
      const { group } = await loadGroupAndMembership(userId, groupId);
      const startsAt = new Date(input.startsAt);
      if (Number.isNaN(startsAt.getTime()) || startsAt.getTime() < Date.now() - 60_000) {
        throw new AppError('VALIDATION_ERROR', 'Scheduled session must start in the future');
      }

      let courseLabel = input.courseLabel ? sanitizeCommunityText(input.courseLabel, 120) : null;
      if (input.courseId && !courseLabel) {
        const course = await prisma.course.findFirst({
          where: { id: input.courseId, userId },
          select: { name: true, code: true },
        });
        if (course) {
          courseLabel = course.code ? `${course.code} — ${course.name}` : course.name;
        }
      }

      const session = await prisma.studyRoomSession.create({
        data: {
          groupId,
          creatorId: userId,
          courseId: input.courseId ?? null,
          title: sanitizeCommunityText(input.title, 160),
          courseLabel: courseLabel ?? group.community.displayName,
          description: input.description ? sanitizeCommunityText(input.description, 600) : null,
          startsAt,
          durationMinutes: input.durationMinutes,
          reminderMinutes: input.reminderMinutes,
        },
        include: {
          creator: { select: { id: true, name: true } },
        },
      });

      // Notify all group members about the newly scheduled study session
      const targetPath =
        group.community.learnerScope === 'shs'
          ? `/shs/community/groups/${groupId}?joinRoom=1`
          : `/community/groups/${groupId}?joinRoom=1`;

      for (const m of group.members) {
        if (m.userId === userId) continue;
        await prisma.notification
          .create({
            data: {
              userId: m.userId,
              type: 'study_session_reminder',
              title: `Study session scheduled: ${session.title}`,
              body: `${group.name} · ${startsAt.toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}`,
              studySessionId: session.id,
              actionUrl: targetPath,
              occurrenceKey: `session-created:${session.id}`,
            },
          })
          .catch(() => undefined);
      }

      realtime.publish(groupId, 'room_session_scheduled', {
        sessionId: session.id,
        title: session.title,
        startsAt: session.startsAt.toISOString(),
      });

      return {
        id: session.id,
        groupId: session.groupId,
        groupName: group.name,
        title: session.title,
        courseId: session.courseId,
        courseLabel: session.courseLabel,
        description: session.description,
        startsAt: session.startsAt.toISOString(),
        durationMinutes: session.durationMinutes,
        reminderMinutes: session.reminderMinutes,
        creator: session.creator,
        joinPath: targetPath,
      };
    },

    async listGroupSessions(userId: string, groupId: string) {
      await loadUserOrThrow(userId);
      const { group } = await loadGroupAndMembership(userId, groupId);
      const cutoff = new Date(Date.now() - 2 * 3600_000);
      const rows = await prisma.studyRoomSession.findMany({
        where: { groupId, cancelledAt: null, startsAt: { gte: cutoff } },
        orderBy: { startsAt: 'asc' },
        take: 25,
        include: { creator: { select: { id: true, name: true } } },
      });
      const joinPath =
        group.community.learnerScope === 'shs'
          ? `/shs/community/groups/${groupId}?joinRoom=1`
          : `/community/groups/${groupId}?joinRoom=1`;
      return {
        items: rows.map((s) => ({
          id: s.id,
          groupId: s.groupId,
          groupName: group.name,
          title: s.title,
          courseId: s.courseId,
          courseLabel: s.courseLabel,
          description: s.description,
          startsAt: s.startsAt.toISOString(),
          durationMinutes: s.durationMinutes,
          reminderMinutes: s.reminderMinutes,
          creator: s.creator,
          joinPath,
        })),
      };
    },

    async listMyUpcomingSessions(userId: string) {
      const user = await loadUserOrThrow(userId);
      const memberships = await prisma.studyGroupMember.findMany({
        where: { userId },
        select: { groupId: true },
      });
      const groupIds = memberships.map((m) => m.groupId);
      if (groupIds.length === 0) return { items: [] };

      const cutoff = new Date(Date.now() - 2 * 3600_000);
      const rows = await prisma.studyRoomSession.findMany({
        where: {
          groupId: { in: groupIds },
          cancelledAt: null,
          startsAt: { gte: cutoff },
        },
        orderBy: { startsAt: 'asc' },
        take: 30,
        include: {
          creator: { select: { id: true, name: true } },
          group: {
            select: {
              id: true,
              name: true,
              community: { select: { learnerScope: true, displayName: true } },
            },
          },
        },
      });

      return {
        items: rows
          .filter((r) => r.group.community.learnerScope === user.learnerType)
          .map((s) => ({
            id: s.id,
            groupId: s.groupId,
            groupName: s.group.name,
            title: s.title,
            courseId: s.courseId,
            courseLabel: s.courseLabel ?? s.group.community.displayName,
            description: s.description,
            startsAt: s.startsAt.toISOString(),
            durationMinutes: s.durationMinutes,
            reminderMinutes: s.reminderMinutes,
            creator: s.creator,
            joinPath:
              s.group.community.learnerScope === 'shs'
                ? `/shs/community/groups/${s.groupId}?joinRoom=1`
                : `/community/groups/${s.groupId}?joinRoom=1`,
          })),
      };
    },

    async cancelScheduledSession(userId: string, sessionId: string) {
      await loadUserOrThrow(userId);
      const session = await prisma.studyRoomSession.findUnique({ where: { id: sessionId } });
      if (!session) throw new AppError('NOT_FOUND', 'Scheduled session not found');
      const { membership } = await loadGroupAndMembership(userId, session.groupId);
      const canCancel =
        session.creatorId === userId ||
        membership.role === 'owner' ||
        membership.role === 'moderator';
      if (!canCancel) {
        throw new AppError(
          'FORBIDDEN',
          'Only the creator or a group moderator can cancel this session',
        );
      }
      await prisma.studyRoomSession.update({
        where: { id: sessionId },
        data: { cancelledAt: new Date() },
      });
      return { ok: true };
    },

    async processDueSessionReminders(now = new Date()): Promise<number> {
      const lookahead = new Date(now.getTime() + 24 * 3600_000);
      const candidates = await prisma.studyRoomSession.findMany({
        where: {
          cancelledAt: null,
          reminderSentAt: null,
          startsAt: { gte: now, lte: lookahead },
        },
        include: {
          group: {
            include: {
              community: { select: { learnerScope: true } },
              members: { select: { userId: true } },
            },
          },
        },
      });

      let sent = 0;
      for (const s of candidates) {
        const remindAtMs = s.startsAt.getTime() - s.reminderMinutes * 60_000;
        if (now.getTime() < remindAtMs) continue;

        const targetPath =
          s.group.community.learnerScope === 'shs'
            ? `/shs/community/groups/${s.groupId}?joinRoom=1`
            : `/community/groups/${s.groupId}?joinRoom=1`;

        for (const m of s.group.members) {
          await prisma.notification
            .create({
              data: {
                userId: m.userId,
                type: 'study_session_reminder',
                title: `Starting soon: ${s.title}`,
                body: `Your ${s.group.name} study room starts in ${s.reminderMinutes} minutes. Tap to join.`,
                studySessionId: s.id,
                actionUrl: targetPath,
                occurrenceKey: `session-reminder:${s.id}`,
              },
            })
            .catch(() => undefined);
          sent += 1;
        }
        await prisma.studyRoomSession.update({
          where: { id: s.id },
          data: { reminderSentAt: now },
        });
      }
      return sent;
    },

    async purgeExpiredLogs(now = new Date()): Promise<number> {
      const res = await prisma.studyRoomParticipantLog.deleteMany({
        where: { expiresAt: { lt: now } },
      });
      return res.count;
    },

    // ---------------------------------------------------------------- Admin Live Rooms

    async getAdminOverview() {
      const settings = await getAppSettings(prisma);
      const activeRooms = await prisma.studyRoom.findMany({
        where: { status: 'active' },
        orderBy: { startedAt: 'desc' },
        include: {
          group: { select: { id: true, name: true } },
          createdBy: { select: { id: true, name: true, email: true } },
          logs: {
            where: { leftAt: null },
            include: { user: { select: { id: true, name: true, email: true } } },
          },
        },
      });

      const monthly = await getMonthlyMinutesUsed();
      const estimatedCostUsd = estimateRoomCostUsd(monthly.audioMinutes, monthly.videoMinutes);

      const reports = await prisma.communityReport.findMany({
        where: { targetType: 'room' },
        orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
        take: 40,
        include: {
          reporter: { select: { id: true, name: true, email: true } },
          targetUser: { select: { id: true, name: true, email: true, roomsSuspendedUntil: true } },
        },
      });

      const suspendedUsers = await prisma.user.findMany({
        where: { roomsSuspendedUntil: { gt: new Date() } },
        orderBy: { roomsSuspendedUntil: 'asc' },
        take: 30,
        select: {
          id: true,
          name: true,
          email: true,
          learnerType: true,
          roomsSuspendedUntil: true,
          roomsSuspendedReason: true,
        },
      });

      return {
        provider: rtc.providerName,
        providerConfigured: rtc.isConfigured(),
        recordingDisabledByDesign: true,
        settings: {
          featureUniVoiceRooms: settings.featureUniVoiceRooms,
          featureUniVideoRooms: settings.featureUniVideoRooms,
          featureUniScreenShare: settings.featureUniScreenShare,
          featureShsVoiceRooms: settings.featureShsVoiceRooms,
          featureShsVideoRooms: settings.featureShsVideoRooms,
          roomMaxAudioParticipants: settings.roomMaxAudioParticipants,
          roomMaxVideoParticipants: settings.roomMaxVideoParticipants,
          roomDailyUserMinutes: settings.roomDailyUserMinutes,
          roomDailyUserVideoMinutes: settings.roomDailyUserVideoMinutes,
          roomMonthlyMinutesCap: settings.roomMonthlyMinutesCap,
          roomMonthlyVideoMinutesCap: settings.roomMonthlyVideoMinutesCap,
          roomLogRetentionDays: settings.roomLogRetentionDays,
        },
        usage: {
          month: monthKey(),
          audioMinutes: monthly.audioMinutes,
          videoMinutes: monthly.videoMinutes,
          totalMinutes: monthly.totalMinutes,
          monthlyCap: settings.roomMonthlyMinutesCap,
          monthlyVideoCap: settings.roomMonthlyVideoMinutesCap,
          percentUsed:
            settings.roomMonthlyMinutesCap > 0
              ? Math.min(
                  100,
                  Math.round((monthly.totalMinutes / settings.roomMonthlyMinutesCap) * 100),
                )
              : 0,
          videoPercentUsed:
            settings.roomMonthlyVideoMinutesCap > 0
              ? Math.min(
                  100,
                  Math.round((monthly.videoMinutes / settings.roomMonthlyVideoMinutesCap) * 100),
                )
              : 0,
          alert80Sent: settings.roomMonthlyAlertSentMonth === monthKey(),
          videoAlert80Sent: settings.roomMonthlyVideoAlertSentMonth === monthKey(),
          videoAutoPaused:
            settings.roomMonthlyVideoMinutesCap > 0 &&
            monthly.videoMinutes >= settings.roomMonthlyVideoMinutesCap,
          estimatedCostUsd,
        },
        activeRooms: activeRooms.map((r) => ({
          id: r.id,
          groupId: r.groupId,
          groupName: r.group.name,
          learnerScope: r.learnerScope,
          mode: r.mode,
          isLocked: r.isLocked,
          activeCount: r.logs.length,
          peakParticipants: r.peakParticipants,
          totalParticipantMinutes: r.totalParticipantMinutes,
          startedAt: r.startedAt.toISOString(),
          createdBy: r.createdBy,
          participants: r.logs.map((l) => ({
            userId: l.user.id,
            name: l.user.name,
            email: l.user.email,
            joinedAt: l.joinedAt.toISOString(),
            usedVideo: l.usedVideo,
          })),
        })),
        reports: reports.map((rep) => ({
          id: rep.id,
          roomId: rep.targetId,
          status: rep.status,
          priority: rep.priority,
          learnerScope: rep.learnerScope,
          reason: rep.reason,
          reviewNote: rep.reviewNote,
          createdAt: rep.createdAt.toISOString(),
          reporter: rep.reporter,
          targetUser: rep.targetUser,
        })),
        suspendedUsers: suspendedUsers.map((u) => ({
          ...u,
          roomsSuspendedUntil: u.roomsSuspendedUntil?.toISOString() ?? null,
        })),
      };
    },

    async adminUpdateSettings(
      adminId: string,
      patch: AdminUpdateRoomSettingsInput,
      reqMeta?: { ip?: string | null; userAgent?: string | null },
    ) {
      const before = await getAppSettings(prisma);
      const updated = await prisma.appSettings.upsert({
        where: { id: 'global' },
        create: { id: 'global', ...patch, updatedById: adminId },
        update: { ...patch, updatedById: adminId },
      });
      invalidateAppSettingsCache();

      await recordAuditLog(prisma, {
        actorId: adminId,
        action: 'admin.live_rooms.settings_updated',
        targetType: 'app_settings',
        targetId: 'global',
        before: {
          featureUniVoiceRooms: before.featureUniVoiceRooms,
          featureUniVideoRooms: before.featureUniVideoRooms,
          featureUniScreenShare: before.featureUniScreenShare,
          featureShsVoiceRooms: before.featureShsVoiceRooms,
          featureShsVideoRooms: before.featureShsVideoRooms,
          roomMaxAudioParticipants: before.roomMaxAudioParticipants,
          roomMaxVideoParticipants: before.roomMaxVideoParticipants,
          roomDailyUserMinutes: before.roomDailyUserMinutes,
          roomDailyUserVideoMinutes: before.roomDailyUserVideoMinutes,
          roomMonthlyMinutesCap: before.roomMonthlyMinutesCap,
          roomMonthlyVideoMinutesCap: before.roomMonthlyVideoMinutesCap,
          roomLogRetentionDays: before.roomLogRetentionDays,
        },
        after: patch,
        ip: reqMeta?.ip,
        userAgent: reqMeta?.userAgent,
      });

      return updated;
    },

    async adminEndRoom(
      adminId: string,
      roomId: string,
      reason: string,
      reqMeta?: { ip?: string | null; userAgent?: string | null },
    ) {
      const room = await prisma.studyRoom.findUnique({ where: { id: roomId } });
      if (!room) throw new AppError('NOT_FOUND', 'Study room not found');

      const now = new Date();
      await rtc.endRoom(room.providerRoomName).catch(() => undefined);
      signaling.endRoom(roomId, 'Ended by LearnSpace moderator');
      await prisma.studyRoomParticipantLog.updateMany({
        where: { roomId, leftAt: null },
        data: { leftAt: now },
      });
      await prisma.studyRoom.update({
        where: { id: roomId },
        data: {
          status: 'ended',
          activeCount: 0,
          endedAt: now,
          endedById: adminId,
          endReason: sanitizeCommunityText(reason, 240),
        },
      });

      realtime.publish(room.groupId, 'room_ended', {
        roomId,
        byUserId: adminId,
        reason: 'Ended by LearnSpace moderator',
      });

      await recordAuditLog(prisma, {
        actorId: adminId,
        action: 'admin.live_rooms.end_room',
        targetType: 'study_room',
        targetId: roomId,
        reason,
        metadata: { groupId: room.groupId, learnerScope: room.learnerScope },
        ip: reqMeta?.ip,
        userAgent: reqMeta?.userAgent,
      });

      return { ok: true };
    },

    async adminSuspendUserFromRooms(
      adminId: string,
      targetUserId: string,
      durationHours: number,
      reason: string,
      reqMeta?: { ip?: string | null; userAgent?: string | null },
    ) {
      const until = new Date(Date.now() + durationHours * 3600_000);
      await prisma.user.update({
        where: { id: targetUserId },
        data: {
          roomsSuspendedUntil: until,
          roomsSuspendedReason: sanitizeCommunityText(reason, 500),
        },
      });

      // Kick from any active rooms immediately
      const activeLogs = await prisma.studyRoomParticipantLog.findMany({
        where: { userId: targetUserId, leftAt: null },
        include: { room: true },
      });
      const now = new Date();
      for (const log of activeLogs) {
        if (log.room.status === 'active') {
          await rtc
            .removeParticipant(log.room.providerRoomName, targetUserId)
            .catch(() => undefined);
          signaling.disconnectPeer(log.room.id, targetUserId, 'Suspended from live study rooms');
          await prisma.studyRoomParticipantLog.update({
            where: { id: log.id },
            data: { leftAt: now },
          });
          realtime.publish(log.room.groupId, 'room_participant_removed', {
            roomId: log.room.id,
            targetUserId,
            banned: true,
            byUserId: adminId,
          });
        }
      }

      await recordAuditLog(prisma, {
        actorId: adminId,
        action: 'admin.live_rooms.suspend_user',
        targetType: 'user',
        targetId: targetUserId,
        reason,
        metadata: { durationHours, suspendedUntil: until.toISOString() },
        ip: reqMeta?.ip,
        userAgent: reqMeta?.userAgent,
      });

      return { ok: true, suspendedUntil: until.toISOString() };
    },

    async adminUnsuspendUserFromRooms(
      adminId: string,
      targetUserId: string,
      reason?: string,
      reqMeta?: { ip?: string | null; userAgent?: string | null },
    ) {
      await prisma.user.update({
        where: { id: targetUserId },
        data: {
          roomsSuspendedUntil: null,
          roomsSuspendedReason: null,
        },
      });

      await recordAuditLog(prisma, {
        actorId: adminId,
        action: 'admin.live_rooms.unsuspend_user',
        targetType: 'user',
        targetId: targetUserId,
        reason: reason ?? 'Room suspension lifted',
        ip: reqMeta?.ip,
        userAgent: reqMeta?.userAgent,
      });

      return { ok: true };
    },

    async getLiveRoomsHealth(runRoundTrip = false) {
      const [settings, providerHealth] = await Promise.all([
        getAppSettings(prisma),
        rtc.checkHealth({ runRoundTrip }),
      ]);

      const recentRoomErrors = prisma.errorLog?.findMany
        ? await prisma.errorLog
            .findMany({
              where: { code: 'ROOMS_UNAVAILABLE' },
              orderBy: { createdAt: 'desc' },
              take: 10,
              select: {
                id: true,
                route: true,
                statusCode: true,
                code: true,
                message: true,
                requestId: true,
                createdAt: true,
              },
            })
            .catch(() => [])
        : [];

      const switchesEnabled = Boolean(settings.featureUniVoiceRooms);
      const switchesCheck = {
        status: switchesEnabled ? ('ok' as const) : ('warn' as const),
        detail: switchesEnabled
          ? `University voice enabled · Video ${settings.featureUniVideoRooms ? 'enabled' : 'off'} · Screen share ${settings.featureUniScreenShare ? 'enabled' : 'off'} · SHS voice ${settings.featureShsVoiceRooms ? 'enabled' : 'off'}`
          : 'University voice rooms switch is currently turned OFF.',
        switches: {
          featureUniVoiceRooms: settings.featureUniVoiceRooms,
          featureUniVideoRooms: settings.featureUniVideoRooms,
          featureUniScreenShare: settings.featureUniScreenShare,
          featureShsVoiceRooms: settings.featureShsVoiceRooms,
          featureShsVideoRooms: settings.featureShsVideoRooms,
        },
      };

      const overall: 'healthy' | 'degraded' | 'unhealthy' =
        providerHealth.overall === 'unhealthy'
          ? 'unhealthy'
          : providerHealth.overall === 'degraded' || switchesCheck.status === 'warn'
            ? 'degraded'
            : 'healthy';

      return {
        overall,
        checkedAt: providerHealth.checkedAt,
        provider: providerHealth.provider,
        ...(providerHealth.fallbackActive ? { fallbackActive: true } : {}),
        switchesCheck,
        envVars: providerHealth.envVars,
        urlCheck: providerHealth.urlCheck,
        authCheck: providerHealth.authCheck,
        roundTripCheck: providerHealth.roundTripCheck,
        ...(providerHealth.livekitDiagnostics
          ? { livekitDiagnostics: providerHealth.livekitDiagnostics }
          : {}),
        recentRoomErrors: recentRoomErrors.map((e) => ({
          ...e,
          createdAt: e.createdAt.toISOString(),
        })),
      };
    },
  };
}

export type RoomsService = ReturnType<typeof createRoomsService>;
