import http from 'node:http';
import type { Response } from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../app';
import { loadEnv, sanitizeLiveKitEnvValue } from '../../config/env';
import { createLogger } from '../../lib/logger';
import { signAccessToken } from '../../lib/tokens';
import { invalidateAppSettingsCache } from '../admin/admin.logging';
import { createCommunityRealtimeHub } from '../community/community.realtime';
import {
  createBuiltInWebRtcAdapter,
  createLiveKitAdapter,
  createMockRtcAdapter,
  createResilientLiveKitAdapter,
  parseLiveKitUrl,
} from './rtc.adapter';
import { createRoomsService } from './rooms.service';
import { createWebRtcSignalingHub } from './webrtc.signaling';

const baseEnv = loadEnv({
  NODE_ENV: 'test',
  DATABASE_URL: 'postgresql://user:pass@localhost:5432/test',
  JWT_SECRET: 'a-very-long-test-secret-that-is-at-least-32-chars',
  RTC_PROVIDER: 'mock',
  RTC_TOKEN_TTL_SECONDS: '300',
});

interface MockUser {
  id: string;
  name: string;
  email: string;
  avatarUrl: string | null;
  emailVerified: boolean;
  status: 'active' | 'suspended';
  role: 'student' | 'admin' | 'super_admin';
  learnerType: 'university' | 'shs';
  ageGroup: 'adult_18_plus' | 'under_18';
  guardianConsentStatus: 'not_required' | 'pending' | 'given' | 'withdrawn';
  roomsSuspendedUntil: Date | null;
  roomsSuspendedReason: string | null;
  roomRulesAcceptedAt: Date | null;
  isApprovedTeacherMod: boolean;
}

interface MockRoom {
  id: string;
  groupId: string;
  providerRoomName: string;
  learnerScope: 'university' | 'shs';
  provider: string;
  status: 'active' | 'ended';
  mode: 'audio' | 'video';
  isLocked: boolean;
  recordingEnabled: boolean;
  createdById: string;
  endedById: string | null;
  endReason: string | null;
  activeCount: number;
  peakParticipants: number;
  totalParticipantMinutes: number;
  startedAt: Date;
  endedAt: Date | null;
}

interface MockLog {
  id: string;
  roomId: string;
  groupId: string;
  userId: string;
  joinedAt: Date;
  leftAt: Date | null;
  lastHeartbeatAt: Date;
  usedVideo: boolean;
  cameraEnabled: boolean;
  screenSharing: boolean;
  handRaised: boolean;
  mutedByMod: boolean;
  durationMinutes: number;
  expiresAt: Date;
}

const IDS = {
  owner: '11111111-1111-4111-8111-111111111111',
  member: '22222222-2222-4222-8222-222222222222',
  outsider: '33333333-3333-4333-8333-333333333333',
  unverified: '44444444-4444-4444-8444-444444444444',
  suspended: '55555555-5555-4555-8555-555555555555',
  blocked: '66666666-6666-4666-8666-666666666666',
  shsStudent: '77777777-7777-4777-8777-777777777777',
  shsTeacher: '88888888-8888-4888-8888-888888888888',
  admin: '99999999-9999-4999-8999-999999999999',
  uniGroup: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  shsGroup: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
};

function createFakePrisma() {
  const users = new Map<string, MockUser>([
    [
      IDS.owner,
      {
        id: IDS.owner,
        name: 'Kwame Owner',
        email: 'owner@uni.edu.gh',
        avatarUrl: null,
        emailVerified: true,
        status: 'active',
        role: 'student',
        learnerType: 'university',
        ageGroup: 'adult_18_plus',
        guardianConsentStatus: 'not_required',
        roomsSuspendedUntil: null,
        roomsSuspendedReason: null,
        roomRulesAcceptedAt: new Date(),
        isApprovedTeacherMod: false,
      },
    ],
    [
      IDS.member,
      {
        id: IDS.member,
        name: 'Ama Member',
        email: 'ama@uni.edu.gh',
        avatarUrl: null,
        emailVerified: true,
        status: 'active',
        role: 'student',
        learnerType: 'university',
        ageGroup: 'adult_18_plus',
        guardianConsentStatus: 'not_required',
        roomsSuspendedUntil: null,
        roomsSuspendedReason: null,
        roomRulesAcceptedAt: new Date(),
        isApprovedTeacherMod: false,
      },
    ],
    [
      IDS.outsider,
      {
        id: IDS.outsider,
        name: 'Kofi Outsider',
        email: 'outsider@uni.edu.gh',
        avatarUrl: null,
        emailVerified: true,
        status: 'active',
        role: 'student',
        learnerType: 'university',
        ageGroup: 'adult_18_plus',
        guardianConsentStatus: 'not_required',
        roomsSuspendedUntil: null,
        roomsSuspendedReason: null,
        roomRulesAcceptedAt: new Date(),
        isApprovedTeacherMod: false,
      },
    ],
    [
      IDS.unverified,
      {
        id: IDS.unverified,
        name: 'Unverified Student',
        email: 'unverified@uni.edu.gh',
        avatarUrl: null,
        emailVerified: false,
        status: 'active',
        role: 'student',
        learnerType: 'university',
        ageGroup: 'adult_18_plus',
        guardianConsentStatus: 'not_required',
        roomsSuspendedUntil: null,
        roomsSuspendedReason: null,
        roomRulesAcceptedAt: new Date(),
        isApprovedTeacherMod: false,
      },
    ],
    [
      IDS.suspended,
      {
        id: IDS.suspended,
        name: 'Suspended Student',
        email: 'suspended@uni.edu.gh',
        avatarUrl: null,
        emailVerified: true,
        status: 'suspended',
        role: 'student',
        learnerType: 'university',
        ageGroup: 'adult_18_plus',
        guardianConsentStatus: 'not_required',
        roomsSuspendedUntil: null,
        roomsSuspendedReason: null,
        roomRulesAcceptedAt: new Date(),
        isApprovedTeacherMod: false,
      },
    ],
    [
      IDS.blocked,
      {
        id: IDS.blocked,
        name: 'Blocked Student',
        email: 'blocked@uni.edu.gh',
        avatarUrl: null,
        emailVerified: true,
        status: 'active',
        role: 'student',
        learnerType: 'university',
        ageGroup: 'adult_18_plus',
        guardianConsentStatus: 'not_required',
        roomsSuspendedUntil: null,
        roomsSuspendedReason: null,
        roomRulesAcceptedAt: new Date(),
        isApprovedTeacherMod: false,
      },
    ],
    [
      IDS.shsStudent,
      {
        id: IDS.shsStudent,
        name: 'Abena SHS',
        email: 'abena@shs.edu.gh',
        avatarUrl: null,
        emailVerified: true,
        status: 'active',
        role: 'student',
        learnerType: 'shs',
        ageGroup: 'under_18',
        guardianConsentStatus: 'pending',
        roomsSuspendedUntil: null,
        roomsSuspendedReason: null,
        roomRulesAcceptedAt: new Date(),
        isApprovedTeacherMod: false,
      },
    ],
    [
      IDS.shsTeacher,
      {
        id: IDS.shsTeacher,
        name: 'Mr. Mensah Teacher',
        email: 'mensah@shs.edu.gh',
        avatarUrl: null,
        emailVerified: true,
        status: 'active',
        role: 'student',
        learnerType: 'shs',
        ageGroup: 'adult_18_plus',
        guardianConsentStatus: 'not_required',
        roomsSuspendedUntil: null,
        roomsSuspendedReason: null,
        roomRulesAcceptedAt: new Date(),
        isApprovedTeacherMod: true,
      },
    ],
    [
      IDS.admin,
      {
        id: IDS.admin,
        name: 'Admin User',
        email: 'admin@learnspace.app',
        avatarUrl: null,
        emailVerified: true,
        status: 'active',
        role: 'super_admin',
        learnerType: 'university',
        ageGroup: 'adult_18_plus',
        guardianConsentStatus: 'not_required',
        roomsSuspendedUntil: null,
        roomsSuspendedReason: null,
        roomRulesAcceptedAt: new Date(),
        isApprovedTeacherMod: false,
      },
    ],
  ]);

  const groups = new Map([
    [
      IDS.uniGroup,
      {
        id: IDS.uniGroup,
        name: 'Algorithms Study Circle',
        shsTeacherModId: null as string | null,
        community: {
          id: 'c1',
          displayName: 'CS 201 Algorithms',
          learnerScope: 'university' as const,
          isPaused: false,
        },
        members: [
          { userId: IDS.owner, role: 'owner' as const, muted: false },
          { userId: IDS.member, role: 'member' as const, muted: false },
          { userId: IDS.unverified, role: 'member' as const, muted: false },
          { userId: IDS.suspended, role: 'member' as const, muted: false },
          { userId: IDS.blocked, role: 'member' as const, muted: false },
          { userId: IDS.shsStudent, role: 'member' as const, muted: false }, // Cross-scope test
        ],
      },
    ],
    [
      IDS.shsGroup,
      {
        id: IDS.shsGroup,
        name: 'SHS Core Maths Circle',
        shsTeacherModId: IDS.shsTeacher,
        community: {
          id: 'c2',
          displayName: 'Core Mathematics',
          learnerScope: 'shs' as const,
          isPaused: false,
        },
        members: [
          { userId: IDS.shsTeacher, role: 'owner' as const, muted: false },
          { userId: IDS.shsStudent, role: 'member' as const, muted: false },
          { userId: IDS.member, role: 'member' as const, muted: false }, // Cross-scope test
        ],
      },
    ],
  ]);

  const settings = {
    id: 'global',
    featureUniVoiceRooms: true,
    featureUniVideoRooms: true,
    featureUniScreenShare: true,
    featureShsVoiceRooms: false,
    featureShsVideoRooms: false,
    roomMaxAudioParticipants: 20,
    roomMaxVideoParticipants: 8,
    roomDailyUserMinutes: 120,
    roomDailyUserVideoMinutes: 45,
    roomMonthlyMinutesCap: 25000,
    roomMonthlyVideoMinutesCap: 6000,
    roomLogRetentionDays: 30,
    roomMonthlyAlertSentMonth: null as string | null,
    roomMonthlyVideoAlertSentMonth: null as string | null,
  };

  const rooms: MockRoom[] = [];
  const logs: MockLog[] = [];
  const bans = new Map<string, { groupId: string; userId: string; reason: string | null }>();
  const blocks: Array<{ blockerId: string; blockedId: string }> = [
    { blockerId: IDS.owner, blockedId: IDS.blocked },
  ];
  const usageDaily = new Map<
    string,
    { userId: string; day: Date; audioMinutes: number; videoMinutes: number; roomsCreated: number }
  >();
  const reports: Array<Record<string, unknown>> = [];
  const auditLogs: Array<Record<string, unknown>> = [];
  const notifications: Array<Record<string, unknown>> = [];
  let seq = 1;

  const nextUuid = () => `00000000-0000-4000-8000-${String(seq++).padStart(12, '0')}`;

  const prisma = {
    _state: {
      users,
      groups,
      settings,
      rooms,
      logs,
      bans,
      blocks,
      usageDaily,
      reports,
      auditLogs,
      notifications,
    },
    appSettings: {
      findUnique: vi.fn(async () => ({ ...settings })),
      upsert: vi.fn(async ({ update }: { update?: Record<string, unknown> }) => {
        Object.assign(settings, update ?? {});
        return { ...settings };
      }),
      update: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        Object.assign(settings, data);
        return { ...settings };
      }),
    },
    user: {
      findUnique: vi.fn(
        async ({ where }: { where: { id: string } }) => users.get(where.id) ?? null,
      ),
      findMany: vi.fn(async ({ where }: { where?: { role?: { in?: string[] } } }) => {
        const all = Array.from(users.values());
        if (where?.role?.in) return all.filter((u) => where.role!.in!.includes(u.role));
        return all;
      }),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: Partial<MockUser> }) => {
        const u = users.get(where.id)!;
        Object.assign(u, data);
        return u;
      }),
    },
    studyGroup: {
      findUnique: vi.fn(
        async ({ where }: { where: { id: string } }) => groups.get(where.id) ?? null,
      ),
    },
    studyRoom: {
      findFirst: vi.fn(
        async ({ where }: { where: { groupId?: string; status?: string } }) =>
          rooms.find(
            (r) =>
              (!where.groupId || r.groupId === where.groupId) &&
              (!where.status || r.status === where.status),
          ) ?? null,
      ),
      findUnique: vi.fn(
        async ({ where }: { where: { id: string } }) =>
          rooms.find((r) => r.id === where.id) ?? null,
      ),
      findMany: vi.fn(async ({ where }: { where?: { status?: string } }) =>
        rooms
          .filter((r) => !where?.status || r.status === where.status)
          .map((r) => ({
            ...r,
            group: { id: r.groupId, name: groups.get(r.groupId)?.name ?? 'Group' },
            createdBy: users.get(r.createdById),
            logs: logs
              .filter((l) => l.roomId === r.id && l.leftAt === null)
              .map((l) => ({ ...l, user: users.get(l.userId) })),
          })),
      ),
      count: vi.fn(
        async ({ where }: { where: { groupId?: string } }) =>
          rooms.filter((r) => !where.groupId || r.groupId === where.groupId).length,
      ),
      create: vi.fn(async ({ data }: { data: Partial<MockRoom> }) => {
        const created: MockRoom = {
          id: nextUuid(),
          groupId: data.groupId!,
          providerRoomName: data.providerRoomName!,
          learnerScope: data.learnerScope ?? 'university',
          provider: data.provider ?? 'mock',
          status: 'active',
          mode: data.mode ?? 'audio',
          isLocked: Boolean(data.isLocked),
          recordingEnabled: false,
          createdById: data.createdById!,
          endedById: null,
          endReason: null,
          activeCount: data.activeCount ?? 1,
          peakParticipants: data.peakParticipants ?? 1,
          totalParticipantMinutes: 0,
          startedAt: new Date(),
          endedAt: null,
        };
        rooms.push(created);
        return created;
      }),
      update: vi.fn(
        async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
          const room = rooms.find((r) => r.id === where.id)!;
          for (const [k, v] of Object.entries(data)) {
            if (v && typeof v === 'object' && 'increment' in (v as Record<string, number>)) {
              const rec = room as unknown as Record<string, number>;
              rec[k] = (rec[k] ?? 0) + (v as { increment: number }).increment;
            } else {
              (room as unknown as Record<string, unknown>)[k] = v;
            }
          }
          return room;
        },
      ),
    },
    studyRoomParticipantLog: {
      findFirst: vi.fn(
        async ({
          where,
        }: {
          where: { roomId?: string; userId?: string; leftAt?: null; screenSharing?: boolean };
        }) =>
          logs.find(
            (l) =>
              (!where.roomId || l.roomId === where.roomId) &&
              (!where.userId || l.userId === where.userId) &&
              (where.leftAt === undefined || l.leftAt === where.leftAt) &&
              (where.screenSharing === undefined || l.screenSharing === where.screenSharing),
          ) ?? null,
      ),
      findMany: vi.fn(
        async ({
          where,
        }: {
          where: {
            roomId?: string;
            userId?: string;
            leftAt?: null;
            lastHeartbeatAt?: { lt?: Date };
          };
        }) =>
          logs
            .filter(
              (l) =>
                (!where.roomId || l.roomId === where.roomId) &&
                (!where.userId || l.userId === where.userId) &&
                (where.leftAt === undefined || l.leftAt === where.leftAt) &&
                (!where.lastHeartbeatAt?.lt || l.lastHeartbeatAt < where.lastHeartbeatAt.lt),
            )
            .map((l) => ({
              ...l,
              user: users.get(l.userId),
              room: rooms.find((r) => r.id === l.roomId),
            })),
      ),
      count: vi.fn(
        async ({ where }: { where: { roomId?: string; leftAt?: null; cameraEnabled?: boolean } }) =>
          logs.filter(
            (l) =>
              (!where.roomId || l.roomId === where.roomId) &&
              l.leftAt === null &&
              (where.cameraEnabled === undefined || l.cameraEnabled === where.cameraEnabled),
          ).length,
      ),
      create: vi.fn(async ({ data }: { data: Partial<MockLog> }) => {
        const row: MockLog = {
          id: nextUuid(),
          roomId: data.roomId!,
          groupId: data.groupId!,
          userId: data.userId!,
          joinedAt: new Date(),
          leftAt: null,
          lastHeartbeatAt: new Date(),
          usedVideo: Boolean(data.usedVideo),
          cameraEnabled: Boolean(data.cameraEnabled),
          screenSharing: Boolean(data.screenSharing),
          handRaised: false,
          mutedByMod: false,
          durationMinutes: 0,
          expiresAt: data.expiresAt!,
        };
        logs.push(row);
        return row;
      }),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: Partial<MockLog> }) => {
        const row = logs.find((l) => l.id === where.id)!;
        Object.assign(row, data);
        return row;
      }),
      updateMany: vi.fn(
        async ({
          where,
          data,
        }: {
          where: { roomId?: string; userId?: string; leftAt?: null };
          data: Partial<MockLog>;
        }) => {
          let count = 0;
          for (const l of logs) {
            if (
              (!where.roomId || l.roomId === where.roomId) &&
              (!where.userId || l.userId === where.userId) &&
              (where.leftAt === undefined || l.leftAt === where.leftAt)
            ) {
              Object.assign(l, data);
              count += 1;
            }
          }
          return { count };
        },
      ),
      deleteMany: vi.fn(async ({ where }: { where: { expiresAt: { lt: Date } } }) => {
        const before = logs.length;
        for (let i = logs.length - 1; i >= 0; i--) {
          if (logs[i]!.expiresAt < where.expiresAt.lt) logs.splice(i, 1);
        }
        return { count: before - logs.length };
      }),
    },
    studyRoomBan: {
      findUnique: vi.fn(
        async ({ where }: { where: { groupId_userId: { groupId: string; userId: string } } }) => {
          const key = `${where.groupId_userId.groupId}:${where.groupId_userId.userId}`;
          return bans.get(key) ?? null;
        },
      ),
      upsert: vi.fn(
        async ({
          create,
        }: {
          create: { groupId: string; userId: string; reason: string | null };
        }) => {
          const key = `${create.groupId}:${create.userId}`;
          bans.set(key, create);
          return create;
        },
      ),
    },
    userBlock: {
      findFirst: vi.fn(
        async ({
          where,
        }: {
          where: {
            OR: Array<{
              blockerId: string | { in: string[] };
              blockedId: string | { in: string[] };
            }>;
          };
        }) => {
          const matches = (cond: string | { in: string[] }, val: string) =>
            typeof cond === 'string' ? cond === val : cond.in.includes(val);
          return (
            blocks.find((b) =>
              where.OR.some(
                (c) => matches(c.blockerId, b.blockerId) && matches(c.blockedId, b.blockedId),
              ),
            ) ?? null
          );
        },
      ),
      upsert: vi.fn(async ({ create }: { create: { blockerId: string; blockedId: string } }) => {
        blocks.push(create);
        return create;
      }),
    },
    studyRoomUsageDaily: {
      aggregate: vi.fn(async () => {
        let audioMinutes = 0;
        let videoMinutes = 0;
        for (const v of usageDaily.values()) {
          audioMinutes += v.audioMinutes;
          videoMinutes += v.videoMinutes;
        }
        return { _sum: { audioMinutes, videoMinutes } };
      }),
      findUnique: vi.fn(
        async ({ where }: { where: { userId_day: { userId: string; day: Date } } }) => {
          const k = `${where.userId_day.userId}:${where.userId_day.day.toISOString().slice(0, 10)}`;
          return usageDaily.get(k) ?? null;
        },
      ),
      upsert: vi.fn(
        async ({
          where,
          create,
          update,
        }: {
          where: { userId_day: { userId: string; day: Date } };
          create: {
            userId: string;
            day: Date;
            audioMinutes: number;
            videoMinutes: number;
            roomsCreated: number;
          };
          update: Record<string, { increment: number }>;
        }) => {
          const k = `${where.userId_day.userId}:${where.userId_day.day.toISOString().slice(0, 10)}`;
          const existing = usageDaily.get(k);
          if (!existing) {
            usageDaily.set(k, { ...create });
            return create;
          }
          if (update.audioMinutes?.increment)
            existing.audioMinutes += update.audioMinutes.increment;
          if (update.videoMinutes?.increment)
            existing.videoMinutes += update.videoMinutes.increment;
          if (update.roomsCreated?.increment)
            existing.roomsCreated += update.roomsCreated.increment;
          return existing;
        },
      ),
    },
    communityReport: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: nextUuid(), status: 'open', createdAt: new Date(), ...data };
        reports.push(row);
        return row;
      }),
      findMany: vi.fn(async () => reports),
    },
    auditLog: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        auditLogs.push(data);
        return data;
      }),
    },
    notification: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        notifications.push(data);
        return data;
      }),
    },
    usageEvent: {
      create: vi.fn(async () => ({ id: nextUuid() })),
      findFirst: vi.fn(async () => null),
    },
    activityEvent: {
      create: vi.fn(async () => ({ id: nextUuid() })),
    },
  };

  return prisma;
}

describe('Live study rooms service & access control', () => {
  let prisma: ReturnType<typeof createFakePrisma>;
  let mockRtc: ReturnType<typeof createMockRtcAdapter>;
  let service: ReturnType<typeof createRoomsService>;

  beforeEach(() => {
    invalidateAppSettingsCache();
    prisma = createFakePrisma();
    mockRtc = createMockRtcAdapter('test-rtc-secret');
    service = createRoomsService({
      prisma: prisma as never,
      rtc: mockRtc,
      realtime: createCommunityRealtimeHub(),
      env: baseEnv,
      logger: createLogger(baseEnv),
    });
  });

  it('issues short-lived tokens with unguessable room names to verified group members only', async () => {
    const joined = await service.joinOrStartRoom(IDS.owner, IDS.uniGroup, { mode: 'audio' });
    expect(joined.provider).toBe('mock');
    expect(joined.recordingEnabled).toBe(false);
    expect(joined.roomName).toMatch(/^lr_[a-f0-9]{36}$/);
    expect(joined.roomName).not.toContain(IDS.uniGroup);

    const verified = mockRtc.verifyMockToken(joined.token);
    expect(verified.valid).toBe(true);
    expect(verified.payload?.recorder).toBe(false);
    expect(verified.payload?.canPublishAudio).toBe(true);

    // Non-member is refused
    await expect(
      service.joinOrStartRoom(IDS.outsider, IDS.uniGroup, { mode: 'audio' }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('refuses unverified, suspended, and moderator-blocked users', async () => {
    await expect(
      service.joinOrStartRoom(IDS.unverified, IDS.uniGroup, { mode: 'audio' }),
    ).rejects.toMatchObject({ code: 'EMAIL_NOT_VERIFIED' });

    await expect(
      service.joinOrStartRoom(IDS.suspended, IDS.uniGroup, { mode: 'audio' }),
    ).rejects.toMatchObject({ code: 'ACCOUNT_SUSPENDED' });

    await expect(
      service.joinOrStartRoom(IDS.blocked, IDS.uniGroup, { mode: 'audio' }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('verifies short-lived tokens expire after TTL', async () => {
    const issued = await mockRtc.issueToken({
      roomName: 'lr_test_expiry',
      identity: IDS.member,
      name: 'Ama',
      canPublishAudio: true,
      canPublishVideo: false,
      canPublishScreen: false,
      canSubscribe: true,
      isModerator: false,
      ttlSeconds: 1,
    });
    expect(mockRtc.verifyMockToken(issued.token).valid).toBe(true);
    await new Promise((r) => setTimeout(r, 1100));
    const after = mockRtc.verifyMockToken(issued.token);
    expect(after.valid).toBe(false);
    expect(after.expired).toBe(true);
  });

  it('prevents removed/banned users from rejoining', async () => {
    const joined = await service.joinOrStartRoom(IDS.owner, IDS.uniGroup, { mode: 'audio' });
    await service.joinOrStartRoom(IDS.member, IDS.uniGroup, { mode: 'audio' });

    await service.moderateRemoveParticipant(
      IDS.owner,
      joined.roomId,
      IDS.member,
      'Disrupting',
      true,
    );

    await expect(
      service.joinOrStartRoom(IDS.member, IDS.uniGroup, { mode: 'audio' }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('enforces monthly cap and participant capacity limits', async () => {
    prisma._state.settings.roomMaxAudioParticipants = 1;
    await service.joinOrStartRoom(IDS.owner, IDS.uniGroup, { mode: 'audio' });

    await expect(
      service.joinOrStartRoom(IDS.member, IDS.uniGroup, { mode: 'audio' }),
    ).rejects.toMatchObject({ code: 'ROOM_LIMIT_EXCEEDED' });

    // Monthly cap blocks new joins
    prisma._state.settings.roomMaxAudioParticipants = 20;
    const today = new Date(
      Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate()),
    );
    prisma._state.usageDaily.set(`${IDS.owner}:${today.toISOString().slice(0, 10)}`, {
      userId: IDS.owner,
      day: today,
      audioMinutes: 25000,
      videoMinutes: 0,
      roomsCreated: 1,
    });

    await expect(
      service.joinOrStartRoom(IDS.member, IDS.uniGroup, { mode: 'audio' }),
    ).rejects.toMatchObject({ code: 'ROOM_LIMIT_EXCEEDED' });
  });

  it('blocks SHS rooms by default, isolates University vs SHS, and enforces teacher-mod & guardian consent when enabled', async () => {
    // Cross-scope strictly blocked (SHS learner in University group & Uni learner in SHS group)
    await expect(
      service.joinOrStartRoom(IDS.shsStudent, IDS.uniGroup, { mode: 'audio' }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(
      service.joinOrStartRoom(IDS.member, IDS.shsGroup, { mode: 'audio' }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });

    // SHS disabled by default
    await expect(
      service.joinOrStartRoom(IDS.shsTeacher, IDS.shsGroup, { mode: 'audio' }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });

    // Enable SHS voice rooms: student still cannot join without guardian consent or teacher present
    prisma._state.settings.featureShsVoiceRooms = true;
    invalidateAppSettingsCache();

    await expect(
      service.joinOrStartRoom(IDS.shsStudent, IDS.shsGroup, { mode: 'audio' }),
    ).rejects.toMatchObject({ code: 'GUARDIAN_CONSENT_REQUIRED' });

    // Give guardian consent, still blocked until approved teacher moderator opens the room
    prisma._state.users.get(IDS.shsStudent)!.guardianConsentStatus = 'given';
    await expect(
      service.joinOrStartRoom(IDS.shsStudent, IDS.shsGroup, { mode: 'audio' }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });

    // Approved teacher opens room -> student can now join audio-only, NEVER screen share
    const teacherJoin = await service.joinOrStartRoom(IDS.shsTeacher, IDS.shsGroup, {
      mode: 'audio',
    });
    expect(teacherJoin.canScreenShare).toBe(false);

    const studentJoin = await service.joinOrStartRoom(IDS.shsStudent, IDS.shsGroup, {
      mode: 'audio',
    });
    expect(studentJoin.canScreenShare).toBe(false);
    expect(studentJoin.canUseVideo).toBe(false);
  });

  it('sends in-room reports with room context to the moderation queue and records admin audit logs', async () => {
    const joined = await service.joinOrStartRoom(IDS.owner, IDS.uniGroup, { mode: 'audio' });
    await service.joinOrStartRoom(IDS.member, IDS.uniGroup, { mode: 'audio' });

    const rep = await service.reportInRoom(IDS.member, joined.roomId, {
      targetUserId: IDS.owner,
      reason: 'harassment',
      note: 'Shouting in room',
      alsoBlock: false,
    });
    expect(rep.reportId).toBeTruthy();
    expect(prisma._state.reports.length).toBe(1);
    expect(String(prisma._state.reports[0]?.reason)).toContain('Algorithms Study Circle');
    expect(String(prisma._state.reports[0]?.reason)).toContain('Participants:');

    // Admin actions write to AuditLog
    await service.adminSuspendUserFromRooms(IDS.admin, IDS.member, 24, 'Policy violation');
    await service.adminEndRoom(IDS.admin, joined.roomId, 'Safety review');
    expect(prisma._state.auditLogs.some((a) => a.action === 'admin.live_rooms.suspend_user')).toBe(
      true,
    );
    expect(prisma._state.auditLogs.some((a) => a.action === 'admin.live_rooms.end_room')).toBe(
      true,
    );

    // Suspended user cannot join again
    await expect(
      service.joinOrStartRoom(IDS.member, IDS.uniGroup, { mode: 'audio' }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('exposes zero recording endpoints on the HTTP router', async () => {
    const app = createApp(baseEnv, {
      checkDb: async () => undefined,
      checkStorage: () => true,
      rooms: {
        service,
        isEmailVerified: async () => true,
      },
    });
    const { token } = signAccessToken(IDS.owner, baseEnv.JWT_SECRET);

    const resRecord = await request(app)
      .post(`/api/v1/community/rooms/${IDS.uniGroup}/record`)
      .set('Authorization', `Bearer ${token}`);
    expect(resRecord.status).toBe(404);

    const resRecording = await request(app)
      .post(`/api/v1/community/rooms/${IDS.uniGroup}/recording/start`)
      .set('Authorization', `Bearer ${token}`);
    expect(resRecording.status).toBe(404);
  });

  it('grants camera & screen share tokens separately, pauses only video at monthly/daily video cap, allows extra audio-only joiners, and lets moderators turn off camera/screen', async () => {
    // Separate screen share switch off keeps camera enabled
    prisma._state.settings.featureUniScreenShare = false;
    invalidateAppSettingsCache();
    const ownerJoin = await service.joinOrStartRoom(IDS.owner, IDS.uniGroup, { mode: 'video' });
    expect(ownerJoin.canUseVideo).toBe(true);
    expect(ownerJoin.canScreenShare).toBe(false);
    const ownerToken = mockRtc.verifyMockToken(ownerJoin.token);
    expect(ownerToken.payload?.canPublishVideo).toBe(true);
    expect(ownerToken.payload?.canPublishScreen).toBe(false);

    // Owner enables camera; set max cameras to 1 -> member joins audio-only automatically!
    await service.heartbeatRoom(IDS.owner, ownerJoin.roomId, {
      cameraEnabled: true,
      usedVideo: true,
    });
    prisma._state.settings.roomMaxVideoParticipants = 1;
    invalidateAppSettingsCache();

    const memberJoin = await service.joinOrStartRoom(IDS.member, IDS.uniGroup, { mode: 'audio' });
    expect(memberJoin.canUseVideo).toBe(false);
    expect(memberJoin.videoBlockedReason).toContain('Camera limit reached');

    // Moderator turns off participant camera & stops screen share
    prisma._state.settings.roomMaxVideoParticipants = 8;
    prisma._state.settings.featureUniScreenShare = true;
    invalidateAppSettingsCache();
    await service.heartbeatRoom(IDS.member, ownerJoin.roomId, {
      cameraEnabled: true,
      screenSharing: true,
      usedVideo: true,
    });
    await service.moderateParticipantMedia(IDS.owner, ownerJoin.roomId, IDS.member, 'camera', true);
    await service.moderateParticipantMedia(
      IDS.owner,
      ownerJoin.roomId,
      IDS.member,
      'screen_share',
      true,
    );
    const memberLog = prisma._state.logs.find((l) => l.userId === IDS.member && !l.leftAt);
    expect(memberLog?.cameraEnabled).toBe(false);
    expect(memberLog?.screenSharing).toBe(false);

    // Monthly video cap reached -> voice stays open while video is paused automatically
    const today = new Date(
      Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate()),
    );
    prisma._state.usageDaily.set(`${IDS.owner}:${today.toISOString().slice(0, 10)}`, {
      userId: IDS.owner,
      day: today,
      audioMinutes: 10,
      videoMinutes: 6000,
      roomsCreated: 1,
    });
    const afterCap = await service.joinOrStartRoom(IDS.member, IDS.uniGroup, { mode: 'audio' });
    expect(afterCap.canUseVideo).toBe(false);
    expect(afterCap.videoBlockedReason).toContain('Monthly video allowance reached');
    expect(mockRtc.verifyMockToken(afterCap.token).payload?.canPublishAudio).toBe(true);
    expect(mockRtc.verifyMockToken(afterCap.token).payload?.canPublishVideo).toBe(false);
  });

  it('returns specific safe messages for non-members, unverified users, and switched-off rooms', async () => {
    await expect(
      service.joinOrStartRoom(IDS.outsider, IDS.uniGroup, { mode: 'audio' }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN', message: 'You are not a member of this group' });

    await expect(
      service.joinOrStartRoom(IDS.unverified, IDS.uniGroup, { mode: 'audio' }),
    ).rejects.toMatchObject({
      code: 'EMAIL_NOT_VERIFIED',
      message: 'Your account needs to be verified',
    });

    prisma._state.settings.featureUniVoiceRooms = false;
    invalidateAppSettingsCache();
    await expect(
      service.joinOrStartRoom(IDS.owner, IDS.uniGroup, { mode: 'audio' }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN', message: 'Rooms are switched off for now' });
  });

  it('reports missing variables, bad URLs, and LiveKit authentication failures accurately in Live Rooms Health', async () => {
    // 1. Missing env vars report presence only (never values)
    const missingEnv = loadEnv({
      NODE_ENV: 'test',
      DATABASE_URL: 'postgresql://user:pass@localhost:5432/test',
      JWT_SECRET: 'a-very-long-test-secret-that-is-at-least-32-chars',
      RTC_PROVIDER: 'livekit',
    });
    const missingAdapter = createLiveKitAdapter(missingEnv, createLogger(missingEnv));
    const missingHealth = await missingAdapter.checkHealth({ runRoundTrip: true });
    expect(missingHealth.overall).toBe('unhealthy');
    expect(missingHealth.envVars.find((v) => v.name === 'LIVEKIT_URL')?.present).toBe(false);
    expect(missingHealth.envVars.find((v) => v.name === 'LIVEKIT_API_KEY')?.present).toBe(false);
    expect(missingHealth.envVars.find((v) => v.name === 'LIVEKIT_API_SECRET')?.present).toBe(false);

    // 2. Dashboard URL caught by URL validator
    const badDashUrl = parseLiveKitUrl('https://cloud.livekit.io/projects/p_12345', true);
    expect(badDashUrl.valid).toBe(false);
    expect(badDashUrl.error).toContain('cloud.livekit.io');

    // 3. Wrong secret -> LiveKit HTTP 401 reported as auth_failed in health & internalDetail (friendly message to student)
    const unauthorizedSrv = http.createServer((_req, res) => {
      res.writeHead(401, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ code: 'unauthenticated', msg: 'could not validate signature' }));
    });
    await new Promise<void>((resolve) => unauthorizedSrv.listen(0, '127.0.0.1', resolve));
    const badPort = (unauthorizedSrv.address() as { port: number }).port;
    try {
      const badSecretEnv = loadEnv({
        NODE_ENV: 'test',
        DATABASE_URL: 'postgresql://user:pass@localhost:5432/test',
        JWT_SECRET: 'a-very-long-test-secret-that-is-at-least-32-chars',
        RTC_PROVIDER: 'livekit',
        LIVEKIT_URL: `ws://127.0.0.1:${badPort}`,
        LIVEKIT_API_KEY: 'APIbadkey',
        LIVEKIT_API_SECRET: 'wrong-secret-never-logged-1234567890',
      });
      const badAdapter = createLiveKitAdapter(badSecretEnv, createLogger(badSecretEnv));
      const badHealth = await badAdapter.checkHealth({ runRoundTrip: true });
      expect(badHealth.overall).toBe('unhealthy');
      expect(badHealth.authCheck.status).toBe('fail');
      expect(badHealth.authCheck.category).toBe('auth_failed');
      expect(badHealth.authCheck.detail).toContain('authentication failed');
      expect(badHealth.authCheck.hint?.toLowerCase()).toContain(
        'the key and secret must come from the same livekit project as the url',
      );
      expect(badHealth.authCheck.detail).not.toContain('wrong-secret-never-logged');
      expect(JSON.stringify(badHealth)).not.toContain('wrong-secret-never-logged');
      expect(JSON.stringify(badHealth)).not.toContain('APIbadkey');
      expect(badHealth.livekitDiagnostics).toMatchObject({
        keyLength: 'APIbadkey'.length,
        keyPrefix: 'APIb',
        secretLength: 'wrong-secret-never-logged-1234567890'.length,
        secretLooksMasked: false,
        urlStartsWithWss: false,
        urlEndsWithLivekitCloud: false,
        projectHost: `127.0.0.1:${badPort}`,
        rawDiffers: {
          LIVEKIT_URL: false,
          LIVEKIT_API_KEY: false,
          LIVEKIT_API_SECRET: false,
          any: false,
        },
      });

      const badSvc = createRoomsService({
        prisma: prisma as never,
        rtc: badAdapter,
        realtime: createCommunityRealtimeHub(),
        env: badSecretEnv,
        logger: createLogger(badSecretEnv),
      });
      await expect(
        badSvc.joinOrStartRoom(IDS.owner, IDS.uniGroup, { mode: 'audio' }, 'req-test-401'),
      ).rejects.toMatchObject({
        code: 'ROOMS_UNAVAILABLE',
        message: 'Rooms are temporarily unavailable',
        internalDetail: expect.stringContaining('[livekit:auth_failed]'),
      });
    } finally {
      await new Promise<void>((resolve) => unauthorizedSrv.close(() => resolve()));
    }

    // 4. Healthy LiveKit Twirp server passes auth + create/delete room round-trip
    const okSrv = http.createServer((req, res) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      if (req.url?.includes('ListRooms')) {
        res.end(JSON.stringify({ rooms: [] }));
      } else if (req.url?.includes('CreateRoom')) {
        res.end(JSON.stringify({ name: 'lr_health_ok', sid: 'RM_test' }));
      } else {
        res.end(JSON.stringify({}));
      }
    });
    await new Promise<void>((resolve) => okSrv.listen(0, '127.0.0.1', resolve));
    const okPort = (okSrv.address() as { port: number }).port;
    try {
      const okEnv = loadEnv({
        NODE_ENV: 'test',
        DATABASE_URL: 'postgresql://user:pass@localhost:5432/test',
        JWT_SECRET: 'a-very-long-test-secret-that-is-at-least-32-chars',
        RTC_PROVIDER: 'livekit',
        LIVEKIT_URL: `ws://127.0.0.1:${okPort}`,
        LIVEKIT_API_KEY: 'APIvalidkey',
        LIVEKIT_API_SECRET: 'valid-secret-never-logged-1234567890',
      });
      const okAdapter = createLiveKitAdapter(okEnv, createLogger(okEnv));
      const okHealth = await okAdapter.checkHealth({ runRoundTrip: true });
      expect(okHealth.overall).toBe('healthy');
      expect(okHealth.authCheck.status).toBe('ok');
      expect(okHealth.roundTripCheck.status).toBe('ok');
    } finally {
      await new Promise<void>((resolve) => okSrv.close(() => resolve()));
    }
  }, 15_000);

  it('trims whitespace, line breaks, and quotes on LiveKit env vars and exposes safe copy-paste diagnostics without leaking secrets', async () => {
    const dirtyUrl = '  "wss://learnspace-demo.livekit.cloud\r\n"  ';
    const dirtyKey = "\n'APIX12345678901'\n";
    const dirtySecret = ' "super-secret-value-never-reveal-123456\n" ';

    expect(sanitizeLiveKitEnvValue(dirtyUrl)).toEqual({
      value: 'wss://learnspace-demo.livekit.cloud',
      rawDiffers: true,
    });

    const dirtyEnv = loadEnv({
      NODE_ENV: 'test',
      DATABASE_URL: 'postgresql://user:pass@localhost:5432/test',
      JWT_SECRET: 'a-very-long-test-secret-that-is-at-least-32-chars',
      RTC_PROVIDER: 'livekit',
      LIVEKIT_URL: dirtyUrl,
      LIVEKIT_API_KEY: dirtyKey,
      LIVEKIT_API_SECRET: dirtySecret,
    });

    expect(dirtyEnv.LIVEKIT_URL).toBe('wss://learnspace-demo.livekit.cloud');
    expect(dirtyEnv.LIVEKIT_API_KEY).toBe('APIX12345678901');
    expect(dirtyEnv.LIVEKIT_API_SECRET).toBe('super-secret-value-never-reveal-123456');
    expect(dirtyEnv.LIVEKIT_ENV_RAW_DIFFERS).toEqual({
      LIVEKIT_URL: true,
      LIVEKIT_API_KEY: true,
      LIVEKIT_API_SECRET: true,
    });

    // Check masked-secret detection (e.g. accidental copy of •••• bullets from LiveKit UI)
    const maskedEnv = loadEnv({
      NODE_ENV: 'test',
      DATABASE_URL: 'postgresql://user:pass@localhost:5432/test',
      JWT_SECRET: 'a-very-long-test-secret-that-is-at-least-32-chars',
      RTC_PROVIDER: 'livekit',
      LIVEKIT_URL: ' "wss://learnspace-mt6hg75a.livekit.cloud" ',
      LIVEKIT_API_KEY: 'APIX6e6t27EJxsC',
      LIVEKIT_API_SECRET: '••••••••••••••••••••••••••••••••',
    });
    const maskedAdapter = createLiveKitAdapter(maskedEnv, createLogger(maskedEnv));
    // Trigger missing/invalid bypass? No — use a local mock 401 server so checkHealth doesn't hit live internet
    const srv401 = http.createServer((_req, res) => {
      res.writeHead(401, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ code: 'unauthenticated', msg: 'invalid token' }));
    });
    await new Promise<void>((resolve) => srv401.listen(0, '127.0.0.1', resolve));
    const port401 = (srv401.address() as { port: number }).port;
    try {
      const localMaskedEnv = loadEnv({
        NODE_ENV: 'test',
        DATABASE_URL: 'postgresql://user:pass@localhost:5432/test',
        JWT_SECRET: 'a-very-long-test-secret-that-is-at-least-32-chars',
        RTC_PROVIDER: 'livekit',
        LIVEKIT_URL: ` "ws://127.0.0.1:${port401}\n" `,
        LIVEKIT_API_KEY: 'APIX6e6t27EJxsC',
        LIVEKIT_API_SECRET: '••••••••••••••••••••••••••••••••',
      });
      const localMaskedAdapter = createLiveKitAdapter(localMaskedEnv, createLogger(localMaskedEnv));
      const report = await localMaskedAdapter.checkHealth({ runRoundTrip: false });
      expect(report.livekitDiagnostics?.keyPrefix).toBe('APIX');
      expect(report.livekitDiagnostics?.keyLength).toBe(15);
      expect(report.livekitDiagnostics?.secretLength).toBe(32);
      expect(report.livekitDiagnostics?.secretLooksMasked).toBe(true);
      expect(report.livekitDiagnostics?.rawDiffers.LIVEKIT_URL).toBe(true);
      expect(report.livekitDiagnostics?.rawDiffers.any).toBe(true);
      expect(report.authCheck.hint).toContain('masked bullet/asterisk');
      expect(JSON.stringify(report)).not.toContain('APIX6e6t27EJxsC');
      expect(JSON.stringify(report)).not.toContain('••••••••••••••••');
    } finally {
      await new Promise<void>((resolve) => srv401.close(() => resolve()));
    }

    // Confirm wss:// + .livekit.cloud booleans directly on cloud-format URL (without live network call by omitting secret)
    const cloudUrlOnlyEnv = loadEnv({
      NODE_ENV: 'test',
      DATABASE_URL: 'postgresql://user:pass@localhost:5432/test',
      JWT_SECRET: 'a-very-long-test-secret-that-is-at-least-32-chars',
      RTC_PROVIDER: 'livekit',
      LIVEKIT_URL: '  "wss://learnspace-mt6hg75a.livekit.cloud"  ',
      LIVEKIT_API_KEY: 'APIX6e6t27EJxsC',
    });
    const cloudReport = await createLiveKitAdapter(
      cloudUrlOnlyEnv,
      createLogger(cloudUrlOnlyEnv),
    ).checkHealth({ runRoundTrip: false });
    expect(cloudReport.livekitDiagnostics).toEqual({
      keyLength: 15,
      keyPrefix: 'APIX',
      secretLength: 0,
      secretLooksMasked: false,
      urlStartsWithWss: true,
      urlEndsWithLivekitCloud: true,
      projectHost: 'learnspace-mt6hg75a.livekit.cloud',
      rawDiffers: {
        LIVEKIT_URL: true,
        LIVEKIT_API_KEY: false,
        LIVEKIT_API_SECRET: false,
        any: true,
      },
    });
    expect(maskedAdapter.isConfigured()).toBe(true);
  });

  it('supports built-in multi-user WebRTC signalling (offer/answer/ICE/media_state) with STUN/TURN and automatic LiveKit 401 fallback', async () => {
    const webrtcEnv = loadEnv({
      NODE_ENV: 'test',
      DATABASE_URL: 'postgresql://user:pass@localhost:5432/test',
      JWT_SECRET: 'a-very-long-test-secret-that-is-at-least-32-chars',
      RTC_PROVIDER: 'webrtc',
      WEBRTC_TURN_URLS: 'turn:relay.example.com:3478,turns:relay.example.com:443',
      WEBRTC_TURN_USERNAME: 'turnuser',
      WEBRTC_TURN_CREDENTIAL: 'turnpass',
    });

    const signaling = createWebRtcSignalingHub();
    const webrtcSvc = createRoomsService({
      prisma: prisma as never,
      rtc: createBuiltInWebRtcAdapter(webrtcEnv),
      realtime: createCommunityRealtimeHub(),
      signaling,
      env: webrtcEnv,
      logger: createLogger(webrtcEnv),
    });

    const joinA = await webrtcSvc.joinOrStartRoom(IDS.owner, IDS.uniGroup, { mode: 'video' });
    const joinB = await webrtcSvc.joinOrStartRoom(IDS.member, IDS.uniGroup, { mode: 'video' });

    expect(joinA.provider).toBe('webrtc');
    expect(joinB.provider).toBe('webrtc');
    expect(joinA.iceServers.some((s) => JSON.stringify(s.urls).includes('stun:'))).toBe(true);
    expect(
      joinA.iceServers.some((s) => JSON.stringify(s.urls).includes('turn:relay.example.com')),
    ).toBe(true);

    // Authorize SSE streams with signed short-lived room tokens; reject invalid token
    const authA = await webrtcSvc.authorizeSignalingStream(joinA.roomId, joinA.token);
    expect(authA.userId).toBe(IDS.owner);
    await expect(
      webrtcSvc.authorizeSignalingStream(joinA.roomId, 'bad.token'),
    ).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });

    // Capture SSE frames for User A and User B
    const framesA: string[] = [];
    const framesB: string[] = [];
    const fakeRes = (sink: string[]) =>
      ({
        writableEnded: false,
        write: (chunk: string) => {
          sink.push(chunk);
          return true;
        },
        end: () => undefined,
      }) as unknown as Response;

    const unsubA = signaling.subscribe(joinA.roomId, IDS.owner, 'Kwame Owner', fakeRes(framesA));

    // User A sends offer BEFORE User B finishes subscribing -> buffered and flushed on B's connect!
    const offerRes = await webrtcSvc.relayWebRtcSignal(IDS.owner, joinA.roomId, {
      type: 'offer',
      targetUserId: IDS.member,
      sdp: { type: 'offer', sdp: 'v=0\r\no=- 1 1 IN IP4 127.0.0.1\r\n' },
    });
    expect(offerRes.queued).toBe(true);

    const unsubB = signaling.subscribe(joinB.roomId, IDS.member, 'Ama Member', fakeRes(framesB));
    expect(framesB.some((f) => f.includes('event: webrtc_peers') && f.includes(IDS.owner))).toBe(
      true,
    );
    expect(
      framesB.some((f) => f.includes('event: webrtc_signal') && f.includes('"type":"offer"')),
    ).toBe(true);
    expect(
      framesA.some((f) => f.includes('event: webrtc_peer_joined') && f.includes(IDS.member)),
    ).toBe(true);

    // User B sends answer + ICE + media_state back to User A
    const ansRes = await webrtcSvc.relayWebRtcSignal(IDS.member, joinB.roomId, {
      type: 'answer',
      targetUserId: IDS.owner,
      sdp: { type: 'answer', sdp: 'v=0\r\no=- 2 2 IN IP4 127.0.0.1\r\n' },
    });
    expect(ansRes.delivered).toBe(true);
    expect(framesA.some((f) => f.includes('"type":"answer"'))).toBe(true);

    await webrtcSvc.relayWebRtcSignal(IDS.member, joinB.roomId, {
      type: 'media_state',
      mediaState: { audioMuted: false, videoEnabled: true, screenSharing: false },
    });
    expect(framesA.some((f) => f.includes('"videoEnabled":true'))).toBe(true);

    // Outsider cannot relay signals into the room
    await expect(
      webrtcSvc.relayWebRtcSignal(IDS.outsider, joinA.roomId, {
        type: 'ice',
        targetUserId: IDS.owner,
        candidate: { candidate: 'candidate:1 1 UDP 123 127.0.0.1 9999 typ host' },
      }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });

    unsubA();
    unsubB();

    // Resilient LiveKit adapter automatically falls back to WebRTC on LiveKit HTTP 401
    const srv401 = http.createServer((_req, res) => {
      res.writeHead(401, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ code: 'unauthenticated', msg: 'invalid token' }));
    });
    await new Promise<void>((resolve) => srv401.listen(0, '127.0.0.1', resolve));
    const port401 = (srv401.address() as { port: number }).port;
    try {
      const badLkEnv = loadEnv({
        NODE_ENV: 'test',
        DATABASE_URL: 'postgresql://user:pass@localhost:5432/test',
        JWT_SECRET: 'a-very-long-test-secret-that-is-at-least-32-chars',
        RTC_PROVIDER: 'livekit',
        LIVEKIT_URL: `ws://127.0.0.1:${port401}`,
        LIVEKIT_API_KEY: 'APIbadkey',
        LIVEKIT_API_SECRET: 'bad-secret-12345',
      });
      const resilient = createResilientLiveKitAdapter(badLkEnv, createLogger(badLkEnv));
      const freshPrisma = createFakePrisma();
      const resilientSvc = createRoomsService({
        prisma: freshPrisma as never,
        rtc: resilient,
        realtime: createCommunityRealtimeHub(),
        env: badLkEnv,
        logger: createLogger(badLkEnv),
      });

      const fallbackJoinA = await resilientSvc.joinOrStartRoom(IDS.owner, IDS.uniGroup, {
        mode: 'video',
      });
      const fallbackJoinB = await resilientSvc.joinOrStartRoom(IDS.member, IDS.uniGroup, {
        mode: 'video',
      });
      expect(fallbackJoinA.provider).toBe('webrtc');
      expect(fallbackJoinB.provider).toBe('webrtc');

      const health = await resilient.checkHealth({ runRoundTrip: false });
      expect(health.fallbackActive).toBe(true);
      expect(health.overall).toBe('degraded');
      expect(health.authCheck.status).toBe('fail');
    } finally {
      await new Promise<void>((resolve) => srv401.close(() => resolve()));
    }
  });
});
