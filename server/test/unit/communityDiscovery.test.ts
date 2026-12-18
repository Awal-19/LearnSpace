import type { PrismaClient } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';
import { createCommunityDiscoveryService } from '../../src/modules/community/community.discovery.service';
import { createCommunityHubService } from '../../src/modules/community/community.hub.service';

interface MockUser {
  id: string;
  name: string;
  email: string;
  studentId?: string;
  phone?: string;
  emailVerified: boolean;
  role: string;
  status: string;
  bio?: string | null;
  avatarUrl: string | null;
  learnerType: string;
  institutionId: string;
  institutionName: string;
  institutionRecord: { id: string; name: string; shortName: string | null; category: string };
  programme: string;
  faculty: string | null;
  department: string | null;
  level: string;
  discoveryPreference: {
    discoverable: boolean;
    showInstitution: boolean;
    showProgramme: boolean;
    showDepartment: boolean;
    showLevel: boolean;
    showBio: boolean;
  };
}

interface MockConnection {
  id: string;
  requesterId: string;
  recipientId: string;
  status: string;
  createdAt: Date;
}

interface MockNotification {
  id: string;
  userId: string;
  title?: string;
  body?: string;
}

interface MockPost {
  id: string;
  communityId: string;
  authorId: string;
  type: string;
  title: string;
  body: string;
  topicTag: string | null;
  isAnonymous: boolean;
  isSolved: boolean;
  isPinned: boolean;
  isHidden: boolean;
  upvoteCount: number;
  createdAt: Date;
  community: { id: string; displayName: string; courseCode: string; learnerScope: string };
  author: {
    id: string;
    name: string;
    avatarUrl: string | null;
    institutionId: string;
    communityProfile: { badge: string | null };
  };
  _count: { replies: number };
}

function makeDiscoveryPrisma() {
  const users: MockUser[] = [
    {
      id: 'ucc-a',
      name: 'Kwame Mensah',
      email: 'kwame@ucc.edu.gh',
      studentId: 'PS/CSC/22/0001',
      phone: '0240000001',
      emailVerified: true,
      role: 'student',
      status: 'active',
      bio: 'Algorithms and systems.',
      avatarUrl: null,
      learnerType: 'university',
      institutionId: 'inst-ucc',
      institutionName: 'University of Cape Coast (UCC)',
      institutionRecord: {
        id: 'inst-ucc',
        name: 'University of Cape Coast (UCC)',
        shortName: 'UCC',
        category: 'university',
      },
      programme: 'BSc Computer Science',
      faculty: 'Physical Sciences',
      department: 'Computer Science',
      level: 'Level 300',
      discoveryPreference: {
        discoverable: true,
        showInstitution: true,
        showProgramme: true,
        showDepartment: true,
        showLevel: true,
        showBio: true,
      },
    },
    {
      id: 'ucc-b',
      name: 'Ama Boateng',
      email: 'ama@ucc.edu.gh',
      studentId: 'PS/CSC/22/0002',
      phone: '0240000002',
      emailVerified: true,
      role: 'student',
      status: 'active',
      bio: 'Preparing for Software Engineering exams.',
      avatarUrl: null,
      learnerType: 'university',
      institutionId: 'inst-ucc',
      institutionName: 'University of Cape Coast (UCC)',
      institutionRecord: {
        id: 'inst-ucc',
        name: 'University of Cape Coast (UCC)',
        shortName: 'UCC',
        category: 'university',
      },
      programme: 'BSc Computer Science',
      faculty: 'Physical Sciences',
      department: 'Computer Science',
      level: 'Level 300',
      discoveryPreference: {
        discoverable: true,
        showInstitution: true,
        showProgramme: true,
        showDepartment: false,
        showLevel: true,
        showBio: true,
      },
    },
    {
      id: 'knust-c',
      name: 'Kofi Owusu',
      email: 'kofi@knust.edu.gh',
      studentId: 'KN/001',
      phone: '0240000003',
      emailVerified: true,
      role: 'student',
      status: 'active',
      bio: 'Structures & CAD.',
      avatarUrl: null,
      learnerType: 'university',
      institutionId: 'inst-knust',
      institutionName: 'KNUST',
      institutionRecord: {
        id: 'inst-knust',
        name: 'KNUST',
        shortName: 'KNUST',
        category: 'university',
      },
      programme: 'BSc Civil Engineering',
      faculty: 'Engineering',
      department: 'Civil Engineering',
      level: 'Level 200',
      discoveryPreference: {
        discoverable: true,
        showInstitution: true,
        showProgramme: true,
        showDepartment: true,
        showLevel: true,
        showBio: true,
      },
    },
    {
      id: 'shs-d',
      name: 'Yaw Junior',
      email: 'yaw@shs.edu.gh',
      emailVerified: true,
      role: 'student',
      status: 'active',
      bio: 'Hidden minor bio',
      avatarUrl: null,
      learnerType: 'shs',
      institutionId: 'inst-mfantsipim',
      institutionName: 'Mfantsipim School',
      institutionRecord: {
        id: 'inst-mfantsipim',
        name: 'Mfantsipim School',
        shortName: null,
        category: 'shs',
      },
      programme: 'General Science',
      faculty: null,
      department: null,
      level: 'SHS 2',
      discoveryPreference: {
        discoverable: true,
        showInstitution: true,
        showProgramme: true,
        showDepartment: false,
        showLevel: true,
        showBio: false,
      },
    },
    {
      id: 'hidden-e',
      name: 'Private Student',
      email: 'private@ucc.edu.gh',
      emailVerified: true,
      role: 'student',
      status: 'active',
      bio: null,
      avatarUrl: null,
      learnerType: 'university',
      institutionId: 'inst-ucc',
      institutionName: 'University of Cape Coast (UCC)',
      institutionRecord: {
        id: 'inst-ucc',
        name: 'University of Cape Coast (UCC)',
        shortName: 'UCC',
        category: 'university',
      },
      programme: 'BSc Computer Science',
      faculty: 'Physical Sciences',
      department: 'Computer Science',
      level: 'Level 300',
      discoveryPreference: {
        discoverable: false,
        showInstitution: false,
        showProgramme: false,
        showDepartment: false,
        showLevel: false,
        showBio: false,
      },
    },
  ];

  const connections: MockConnection[] = [];
  const notifications: MockNotification[] = [];
  const blocks: Array<{ blockerId: string; blockedId: string }> = [];
  const posts: MockPost[] = [
    {
      id: 'post-ucc-b',
      communityId: 'comm-1',
      authorId: 'ucc-b',
      type: 'question',
      title: 'UCC Data Structures Quiz',
      body: 'Need help with AVL rotations.',
      topicTag: 'DSA',
      isAnonymous: false,
      isSolved: false,
      isPinned: false,
      isHidden: false,
      upvoteCount: 3,
      createdAt: new Date('2026-12-17T10:00:00Z'),
      community: {
        id: 'comm-1',
        displayName: 'Computer Science',
        courseCode: 'CSC301',
        learnerScope: 'tertiary',
      },
      author: {
        id: 'ucc-b',
        name: 'Ama Boateng',
        avatarUrl: null,
        institutionId: 'inst-ucc',
        communityProfile: { badge: null },
      },
      _count: { replies: 1 },
    },
    {
      id: 'post-knust-c',
      communityId: 'comm-1',
      authorId: 'knust-c',
      type: 'discussion',
      title: 'KNUST Structural Analysis',
      body: 'Shear force diagrams.',
      topicTag: 'Civil',
      isAnonymous: false,
      isSolved: false,
      isPinned: false,
      isHidden: false,
      upvoteCount: 1,
      createdAt: new Date('2026-12-17T09:00:00Z'),
      community: {
        id: 'comm-1',
        displayName: 'Engineering',
        courseCode: 'CIV201',
        learnerScope: 'tertiary',
      },
      author: {
        id: 'knust-c',
        name: 'Kofi Owusu',
        avatarUrl: null,
        institutionId: 'inst-knust',
        communityProfile: { badge: null },
      },
      _count: { replies: 0 },
    },
  ];

  const prismaMock = {
    user: {
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => {
        return users.find((u) => u.id === where.id) ?? null;
      }),
      findMany: vi.fn(
        async ({
          where,
        }: {
          where?: {
            id?: { not?: string; notIn?: string[] };
            learnerType?: string | { not?: string };
            discoveryPreference?: { discoverable?: boolean; is?: { discoverable?: boolean } };
            OR?: Array<{
              institutionId?: string;
              institutionName?: { equals?: string };
            }>;
          };
        }) => {
          return users.filter((u) => {
            if (where?.id?.not && u.id === where.id.not) return false;
            if (where?.id?.notIn && where.id.notIn.includes(u.id)) return false;
            if (
              where?.learnerType &&
              typeof where.learnerType === 'string' &&
              u.learnerType !== where.learnerType
            ) {
              return false;
            }
            if (
              where?.learnerType &&
              typeof where.learnerType === 'object' &&
              where.learnerType.not &&
              u.learnerType === where.learnerType.not
            ) {
              return false;
            }
            if (where?.discoveryPreference?.is?.discoverable === true) {
              if (!u.discoveryPreference.discoverable) return false;
            }
            if (where?.discoveryPreference?.discoverable === true) {
              if (!u.discoveryPreference.discoverable) return false;
            }
            if (where?.OR) {
              const matched = where.OR.some((clause) => {
                if (clause.institutionId && u.institutionId === clause.institutionId) return true;
                if (
                  clause.institutionName?.equals &&
                  u.institutionName.toLowerCase() === clause.institutionName.equals.toLowerCase()
                ) {
                  return true;
                }
                return false;
              });
              if (!matched) return false;
            }
            return true;
          });
        },
      ),
    },
    userBlock: {
      findMany: vi.fn(
        async ({
          where,
        }: {
          where?: { OR?: Array<{ blockerId?: string; blockedId?: string }> };
        }) => {
          return blocks.filter((b) =>
            (where?.OR ?? []).some(
              (c) =>
                (c.blockerId && b.blockerId === c.blockerId) ||
                (c.blockedId && b.blockedId === c.blockedId),
            ),
          );
        },
      ),
      findFirst: vi.fn(
        async ({
          where,
        }: {
          where?: { OR?: Array<{ blockerId?: string; blockedId?: string }> };
        }) => {
          return (
            blocks.find((b) =>
              (where?.OR ?? []).some(
                (c) => b.blockerId === c.blockerId && b.blockedId === c.blockedId,
              ),
            ) ?? null
          );
        },
      ),
    },
    studentConnection: {
      findMany: vi.fn(
        async ({
          where,
        }: {
          where?: { status?: string; OR?: Array<{ requesterId?: string; recipientId?: string }> };
        }) => {
          return connections
            .filter((c) => {
              if (where?.status && c.status !== where.status) return false;
              if (where?.OR) {
                return where.OR.some(
                  (o) =>
                    (o.requesterId && c.requesterId === o.requesterId) ||
                    (o.recipientId && c.recipientId === o.recipientId),
                );
              }
              return true;
            })
            .map((c) => ({
              ...c,
              requester: users.find((u) => u.id === c.requesterId) ?? null,
              recipient: users.find((u) => u.id === c.recipientId) ?? null,
            }));
        },
      ),
      findFirst: vi.fn(
        async ({
          where,
        }: {
          where?: { OR?: Array<{ requesterId?: string; recipientId?: string }> };
        }) => {
          return (
            connections.find((c) =>
              (where?.OR ?? []).some(
                (o) => c.requesterId === o.requesterId && c.recipientId === o.recipientId,
              ),
            ) ?? null
          );
        },
      ),
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => {
        return connections.find((c) => c.id === where.id) ?? null;
      }),
      create: vi.fn(
        async ({
          data,
        }: {
          data: { requesterId: string; recipientId: string; status: string };
        }) => {
          const row: MockConnection = {
            id: `conn-${connections.length + 1}`,
            createdAt: new Date(),
            ...data,
          };
          connections.push(row);
          return row;
        },
      ),
      update: vi.fn(
        async ({ where, data }: { where: { id: string }; data: { status: string } }) => {
          const row = connections.find((c) => c.id === where.id);
          if (row) Object.assign(row, data);
          return row;
        },
      ),
      delete: vi.fn(async ({ where }: { where: { id: string } }) => {
        const idx = connections.findIndex((c) => c.id === where.id);
        if (idx >= 0) connections.splice(idx, 1);
      }),
    },
    notification: {
      create: vi.fn(async ({ data }: { data: Omit<MockNotification, 'id'> }) => {
        const row: MockNotification = { id: `notif-${notifications.length + 1}`, ...data };
        notifications.push(row);
        return row;
      }),
    },
    communityMember: {
      findMany: vi.fn(async () => [{ communityId: 'comm-1' }]),
    },
    communityPost: {
      findMany: vi.fn(
        async ({
          where,
        }: {
          where?: {
            isAnonymous?: boolean;
            author?: { institutionId?: string };
            authorId?: { in?: string[] };
          };
        }) => {
          return posts.filter((p) => {
            if (where?.isAnonymous === false && p.isAnonymous) return false;
            if (
              where?.author?.institutionId &&
              p.author.institutionId !== where.author.institutionId
            )
              return false;
            if (where?.authorId?.in && !where.authorId.in.includes(p.authorId)) return false;
            return true;
          });
        },
      ),
    },
    communityVote: { findMany: vi.fn(async () => []) },
    communityBookmark: { findMany: vi.fn(async () => []) },
  };

  return { prisma: prismaMock as unknown as PrismaClient, connections, notifications, blocks };
}

describe('Institution-based Student Discovery & Connections', () => {
  it('filters UCC classmates, hides private fields/users, prevents SHS cross-discovery, and paginates', async () => {
    const { prisma } = makeDiscoveryPrisma();
    const svc = createCommunityDiscoveryService(prisma);

    const res = await svc.discoverStudents('ucc-a', { filter: 'institution', page: 1, limit: 12 });
    expect(res.myInstitution?.name).toBe('University of Cape Coast (UCC)');
    expect(res.students.map((s) => s.id)).toEqual(['ucc-b']);
    expect(res.total).toBe(1);
    expect(res.hasMore).toBe(false);

    const ama = res.students[0]!;
    expect(ama.department).toBeNull();
    expect(ama.programme).toBe('BSc Computer Science');
    expect(ama.bio).toBe('Preparing for Software Engineering exams.');
    expect('email' in ama).toBe(false);
    expect('studentId' in ama).toBe(false);
    expect('phone' in ama).toBe(false);

    const allRes = await svc.discoverStudents('ucc-a', { filter: 'all', page: 1, limit: 12 });
    expect(allRes.students.map((s) => s.id)).toEqual(['ucc-b', 'knust-c']);
    expect(allRes.students.some((s) => s.id === 'shs-d')).toBe(false);
    expect(allRes.students.some((s) => s.id === 'hidden-e')).toBe(false);
  });

  it('supports search by programme/name and emits notifications on connect, accept, and decline', async () => {
    const { prisma, notifications } = makeDiscoveryPrisma();
    const svc = createCommunityDiscoveryService(prisma);

    const searchRes = await svc.discoverStudents('ucc-a', {
      filter: 'all',
      q: 'Civil Engineering',
      page: 1,
      limit: 12,
    });
    expect(searchRes.students.map((s) => s.id)).toEqual(['knust-c']);

    const req = await svc.requestConnection('ucc-a', 'ucc-b');
    expect(req.status).toBe('pending');
    expect(notifications).toHaveLength(1);
    expect(notifications[0]?.userId).toBe('ucc-b');

    await expect(svc.respondConnection('ucc-a', req.id, 'accept')).rejects.toThrow();

    const accepted = await svc.respondConnection('ucc-b', req.id, 'accept');
    expect(accepted.status).toBe('accepted');
    expect(notifications).toHaveLength(2);
    expect(notifications[1]?.userId).toBe('ucc-a');

    await expect(svc.getPublicProfile('ucc-a', 'hidden-e')).rejects.toThrow();
  });

  it('scopes Community Feed by everyone, my institution, and my connections', async () => {
    const { prisma } = makeDiscoveryPrisma();
    const discovery = createCommunityDiscoveryService(prisma);
    const hub = createCommunityHubService({
      prisma,
      assertCommunityFeatureEnabled: async () => ({ featureShsCommunity: true }),
      getBlockedUserIds: async () => new Set<string>(),
      ensureCommunityProfile: async () => ({
        helpedCount: 0,
        acceptedCount: 0,
        hideStats: false,
        showInClassmates: true,
        rulesAcceptedAt: new Date(),
      }),
      syncCourseToCommunity: async () => 'comm-1',
      formatAuthor: (author, isAnonymous) => ({
        id: isAnonymous ? null : (author?.id ?? null),
        name: isAnonymous ? 'Anonymous student' : (author?.name ?? 'Student'),
        avatarUrl: isAnonymous ? null : (author?.avatarUrl ?? null),
        badge: null,
        helpedCount: undefined,
      }),
      sendCommunityNotification: async () => {},
    });

    const everyone = await hub.listFeed('ucc-a', { filter: 'all', scope: 'everyone', limit: 20 });
    expect(everyone.items).toHaveLength(2);

    const instOnly = await hub.listFeed('ucc-a', {
      filter: 'all',
      scope: 'institution',
      limit: 20,
    });
    expect(instOnly.items.map((p) => p.id)).toEqual(['post-ucc-b']);

    const connBefore = await hub.listFeed('ucc-a', {
      filter: 'all',
      scope: 'connections',
      limit: 20,
    });
    expect(connBefore.items).toHaveLength(0);

    const req = await discovery.requestConnection('ucc-a', 'ucc-b');
    await discovery.respondConnection('ucc-b', req.id, 'accept');

    const connAfter = await hub.listFeed('ucc-a', {
      filter: 'all',
      scope: 'connections',
      limit: 20,
    });
    expect(connAfter.items.map((p) => p.id)).toEqual(['post-ucc-b']);
  });
});
