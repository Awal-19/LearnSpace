import type { ConnectionStatus, LearnerType, PrismaClient } from '@prisma/client';
import { AppError } from '../../lib/errors';
import { INSTITUTION_CATEGORIES } from '../institutions/institutionCatalog';

export type DiscoveryFilterMode = 'all' | 'institution' | 'programme' | 'department' | 'level';

export interface DiscoveryPrivacySettings {
  discoverable: boolean;
  showInstitution: boolean;
  showProgramme: boolean;
  showDepartment: boolean;
  showLevel: boolean;
  showAvatar: boolean;
  showBio: boolean;
}

export const DEFAULT_DISCOVERY_PRIVACY: DiscoveryPrivacySettings = {
  discoverable: false,
  showInstitution: true,
  showProgramme: true,
  showDepartment: true,
  showLevel: true,
  showAvatar: true,
  showBio: true,
};

export interface DiscoverStudentCard {
  id: string;
  name: string;
  avatarUrl: string | null;
  learnerType: LearnerType;
  institutionId: string | null;
  institutionName: string | null;
  programme: string | null;
  department: string | null;
  level: string | null;
  bio: string | null;
  connectionStatus: 'none' | 'pending_outgoing' | 'pending_incoming' | 'connected';
  connectionId: string | null;
  canDirectMessage: boolean;
}

export interface PublicStudentProfile extends DiscoverStudentCard {
  isMinorOrShs: boolean;
}

function isMinorOrShs(user: { learnerType: LearnerType; ageGroup?: string | null }): boolean {
  return user.learnerType === 'shs' || user.ageGroup === 'under_18';
}

function normalizePref(
  pref: Partial<DiscoveryPrivacySettings> | null | undefined,
): DiscoveryPrivacySettings {
  return {
    discoverable: Boolean(pref?.discoverable),
    showInstitution: pref?.showInstitution ?? true,
    showProgramme: pref?.showProgramme ?? true,
    showDepartment: pref?.showDepartment ?? true,
    showLevel: pref?.showLevel ?? true,
    showAvatar: pref?.showAvatar ?? true,
    showBio: pref?.showBio ?? true,
  };
}

export function createCommunityDiscoveryService(prisma: PrismaClient) {
  async function getBlockedUserIds(userId: string): Promise<Set<string>> {
    const rows = await prisma.userBlock.findMany({
      where: { OR: [{ blockerId: userId }, { blockedId: userId }] },
      select: { blockerId: true, blockedId: true },
    });
    const blocked = new Set<string>();
    for (const r of rows) {
      if (r.blockerId !== userId) blocked.add(r.blockerId);
      if (r.blockedId !== userId) blocked.add(r.blockedId);
    }
    return blocked;
  }

  async function isBlockedPair(userA: string, userB: string): Promise<boolean> {
    const row = await prisma.userBlock.findFirst({
      where: {
        OR: [
          { blockerId: userA, blockedId: userB },
          { blockerId: userB, blockedId: userA },
        ],
      },
      select: { id: true },
    });
    return Boolean(row);
  }

  async function getConnectionMap(viewerId: string, targetIds: string[]) {
    const map = new Map<string, { status: DiscoverStudentCard['connectionStatus']; id: string }>();
    if (targetIds.length === 0) return map;

    const rows = await prisma.studentConnection.findMany({
      where: {
        status: { in: ['pending', 'accepted'] },
        OR: [
          { requesterId: viewerId, recipientId: { in: targetIds } },
          { recipientId: viewerId, requesterId: { in: targetIds } },
        ],
      },
      select: { id: true, requesterId: true, recipientId: true, status: true },
    });

    for (const r of rows) {
      const otherId = r.requesterId === viewerId ? r.recipientId : r.requesterId;
      let status: DiscoverStudentCard['connectionStatus'] = 'none';
      if (r.status === 'accepted') {
        status = 'connected';
      } else if (r.status === 'pending') {
        status = r.requesterId === viewerId ? 'pending_outgoing' : 'pending_incoming';
      }
      map.set(otherId, { status, id: r.id });
    }
    return map;
  }

  function formatCard(
    u: {
      id: string;
      name: string;
      avatarUrl: string | null;
      learnerType: LearnerType;
      ageGroup: string;
      institutionId: string | null;
      institutionName: string | null;
      university: string | null;
      schoolName: string | null;
      programme: string | null;
      department: string | null;
      level: string | null;
      schoolYear: string | null;
      bio?: string | null;
      discoveryPreference: Partial<DiscoveryPrivacySettings> | null;
    },
    viewerIsMinorOrShs: boolean,
    conn?: { status: DiscoverStudentCard['connectionStatus']; id: string },
  ): DiscoverStudentCard {
    const pref = normalizePref(u.discoveryPreference);
    const rawInst = u.institutionName ?? u.university ?? u.schoolName ?? null;
    const rawLevel = u.level ?? u.schoolYear ?? null;
    const targetMinorOrShs = isMinorOrShs(u);

    return {
      id: u.id,
      name: u.name,
      avatarUrl: pref.showAvatar ? u.avatarUrl : null,
      learnerType: u.learnerType,
      institutionId: pref.showInstitution ? u.institutionId : null,
      institutionName: pref.showInstitution ? rawInst : null,
      programme: pref.showProgramme ? u.programme : null,
      department: pref.showDepartment && u.learnerType !== 'shs' ? u.department : null,
      level: pref.showLevel ? rawLevel : null,
      bio: pref.showBio ? (u.bio ?? null) : null,
      connectionStatus: conn?.status ?? 'none',
      connectionId: conn?.id ?? null,
      canDirectMessage: conn?.status === 'connected' && !viewerIsMinorOrShs && !targetMinorOrShs,
    };
  }

  return {
    async getPrivacySettings(userId: string): Promise<DiscoveryPrivacySettings> {
      const row = await prisma.studentDiscoveryPreference.findUnique({
        where: { userId },
      });
      return normalizePref(row);
    },

    async updatePrivacySettings(
      userId: string,
      input: Partial<DiscoveryPrivacySettings>,
    ): Promise<DiscoveryPrivacySettings> {
      const existing = await prisma.studentDiscoveryPreference.findUnique({
        where: { userId },
      });
      const merged = normalizePref({ ...existing, ...input });
      const saved = await prisma.studentDiscoveryPreference.upsert({
        where: { userId },
        create: { userId, ...merged },
        update: merged,
      });
      return normalizePref(saved);
    },

    async discoverStudents(
      viewerId: string,
      params: {
        q?: string;
        filter?: DiscoveryFilterMode;
        category?: string;
        page?: number;
        limit?: number;
      },
    ) {
      const viewer = await prisma.user.findUnique({
        where: { id: viewerId },
        select: {
          id: true,
          learnerType: true,
          ageGroup: true,
          institutionId: true,
          institutionName: true,
          university: true,
          schoolName: true,
          programme: true,
          department: true,
          level: true,
          schoolYear: true,
        },
      });
      if (!viewer) throw new AppError('UNAUTHENTICATED');

      const viewerMinorOrShs = isMinorOrShs(viewer);
      const blockedIds = await getBlockedUserIds(viewerId);
      const excludeIds = [viewerId, ...Array.from(blockedIds)];
      const page = Math.max(1, params.page ?? 1);
      const limit = Math.min(Math.max(params.limit ?? 24, 1), 60);
      const filterMode: DiscoveryFilterMode = params.filter ?? 'all';
      const q = (params.q ?? '').trim().toLowerCase();

      const validCategory =
        params.category && (INSTITUTION_CATEGORIES as readonly string[]).includes(params.category)
          ? (params.category as LearnerType)
          : undefined;

      // SHS / under-18 safety: restrict discovery strictly to other SHS students (no adults/universities)
      const baseWhere: Record<string, unknown> = {
        id: { notIn: excludeIds },
        status: 'active',
        emailVerified: true,
        role: 'student',
        discoveryPreference: { discoverable: true },
        ...(viewerMinorOrShs
          ? { learnerType: 'shs' }
          : {
              ageGroup: 'adult_18_plus',
              learnerType: validCategory ? validCategory : { not: 'shs' },
            }),
      };

      const candidates = await prisma.user.findMany({
        where: baseWhere,
        select: {
          id: true,
          name: true,
          bio: true,
          avatarUrl: true,
          learnerType: true,
          ageGroup: true,
          institutionId: true,
          institutionName: true,
          university: true,
          schoolName: true,
          programme: true,
          department: true,
          level: true,
          schoolYear: true,
          discoveryPreference: true,
        },
        orderBy: [{ lastActiveAt: 'desc' }, { createdAt: 'desc' }],
        take: 150,
      });

      const viewerInstId = viewer.institutionId;
      const viewerProg = viewer.programme?.trim().toLowerCase() ?? null;
      const viewerDept = viewer.department?.trim().toLowerCase() ?? null;
      const viewerLevel = (viewer.level ?? viewer.schoolYear)?.trim().toLowerCase() ?? null;

      // Server-side privacy-aware filtering (never leaks hidden institution/programme/department/level via filter or search)
      const filtered = candidates.filter((u) => {
        const pref = normalizePref(u.discoveryPreference);
        const instName = (u.institutionName ?? u.university ?? u.schoolName ?? '').toLowerCase();

        if (filterMode === 'institution') {
          if (!viewerInstId || !pref.showInstitution || u.institutionId !== viewerInstId) {
            return false;
          }
        } else if (filterMode === 'programme') {
          if (
            !viewerProg ||
            !pref.showProgramme ||
            (u.programme ?? '').trim().toLowerCase() !== viewerProg
          ) {
            return false;
          }
        } else if (filterMode === 'department') {
          if (
            !viewerDept ||
            !pref.showDepartment ||
            (u.department ?? '').trim().toLowerCase() !== viewerDept
          ) {
            return false;
          }
        } else if (filterMode === 'level') {
          const uLevel = (u.level ?? u.schoolYear ?? '').trim().toLowerCase();
          if (!viewerLevel || !pref.showLevel || uLevel !== viewerLevel) {
            return false;
          }
        }

        if (q) {
          const nameMatch = u.name.toLowerCase().includes(q);
          const instMatch = pref.showInstitution && instName.includes(q);
          const progMatch = pref.showProgramme && (u.programme ?? '').toLowerCase().includes(q);
          if (!nameMatch && !instMatch && !progMatch) return false;
        }
        return true;
      });

      const sameInstCandidates = viewerInstId
        ? candidates.filter((u) => {
            const pref = normalizePref(u.discoveryPreference);
            return pref.showInstitution && u.institutionId === viewerInstId;
          })
        : [];

      const total = filtered.length;
      const offset = (page - 1) * limit;
      const sliced = filtered.slice(offset, offset + limit);
      const hasMore = offset + sliced.length < total;
      const slicedSameInst = sameInstCandidates.slice(0, 12);
      const allTargetIds = Array.from(
        new Set([...sliced.map((u) => u.id), ...slicedSameInst.map((u) => u.id)]),
      );
      const connMap = await getConnectionMap(viewerId, allTargetIds);

      return {
        myInstitution: viewerInstId
          ? {
              id: viewerInstId,
              name: viewer.institutionName ?? viewer.university ?? viewer.schoolName ?? null,
            }
          : null,
        viewerProfile: {
          learnerType: viewer.learnerType,
          programme: viewer.programme,
          department: viewer.department,
          level: viewer.level ?? viewer.schoolYear ?? null,
          isMinorOrShs: viewerMinorOrShs,
        },
        sameInstitution: slicedSameInst.map((u) =>
          formatCard(u, viewerMinorOrShs, connMap.get(u.id)),
        ),
        students: sliced.map((u) => formatCard(u, viewerMinorOrShs, connMap.get(u.id))),
        page,
        total,
        hasMore,
      };
    },

    async getPublicProfile(viewerId: string, targetUserId: string): Promise<PublicStudentProfile> {
      const [viewer, target, blocked, conn] = await Promise.all([
        prisma.user.findUnique({
          where: { id: viewerId },
          select: { id: true, learnerType: true, ageGroup: true },
        }),
        prisma.user.findUnique({
          where: { id: targetUserId },
          select: {
            id: true,
            name: true,
            bio: true,
            avatarUrl: true,
            status: true,
            emailVerified: true,
            role: true,
            learnerType: true,
            ageGroup: true,
            institutionId: true,
            institutionName: true,
            university: true,
            schoolName: true,
            programme: true,
            department: true,
            level: true,
            schoolYear: true,
            discoveryPreference: true,
          },
        }),
        isBlockedPair(viewerId, targetUserId),
        prisma.studentConnection.findFirst({
          where: {
            OR: [
              { requesterId: viewerId, recipientId: targetUserId },
              { requesterId: targetUserId, recipientId: viewerId },
            ],
          },
          select: { id: true, requesterId: true, status: true },
        }),
      ]);

      if (!viewer) throw new AppError('UNAUTHENTICATED');
      if (
        !target ||
        target.status !== 'active' ||
        !target.emailVerified ||
        target.role !== 'student' ||
        blocked
      ) {
        throw new AppError('NOT_FOUND', 'Student profile not found');
      }

      const viewerMinorOrShs = isMinorOrShs(viewer);
      const targetMinorOrShs = isMinorOrShs(target);
      if (viewerMinorOrShs !== targetMinorOrShs && viewer.id !== target.id) {
        throw new AppError('NOT_FOUND', 'Student profile not found');
      }

      const pref = normalizePref(target.discoveryPreference);
      const isConnected = conn?.status === 'accepted';
      if (viewer.id !== target.id && !pref.discoverable && !isConnected) {
        throw new AppError('NOT_FOUND', 'Student profile not found');
      }

      let connectionStatus: DiscoverStudentCard['connectionStatus'] = 'none';
      if (conn?.status === 'accepted') connectionStatus = 'connected';
      else if (conn?.status === 'pending') {
        connectionStatus = conn.requesterId === viewerId ? 'pending_outgoing' : 'pending_incoming';
      }

      const card = formatCard(target, viewerMinorOrShs, {
        status: connectionStatus,
        id: conn?.id ?? '',
      });

      return {
        ...card,
        connectionId: conn?.id ?? null,
        isMinorOrShs: targetMinorOrShs,
      };
    },

    async listConnections(viewerId: string) {
      const [viewer, blockedIds, rows] = await Promise.all([
        prisma.user.findUnique({
          where: { id: viewerId },
          select: { learnerType: true, ageGroup: true },
        }),
        getBlockedUserIds(viewerId),
        prisma.studentConnection.findMany({
          where: {
            status: { in: ['pending', 'accepted'] },
            OR: [{ requesterId: viewerId }, { recipientId: viewerId }],
          },
          include: {
            requester: {
              select: {
                id: true,
                name: true,
                avatarUrl: true,
                learnerType: true,
                ageGroup: true,
                institutionId: true,
                institutionName: true,
                university: true,
                schoolName: true,
                programme: true,
                department: true,
                level: true,
                schoolYear: true,
                discoveryPreference: true,
              },
            },
            recipient: {
              select: {
                id: true,
                name: true,
                avatarUrl: true,
                learnerType: true,
                ageGroup: true,
                institutionId: true,
                institutionName: true,
                university: true,
                schoolName: true,
                programme: true,
                department: true,
                level: true,
                schoolYear: true,
                discoveryPreference: true,
              },
            },
          },
          orderBy: { updatedAt: 'desc' },
        }),
      ]);

      const viewerMinorOrShs = viewer ? isMinorOrShs(viewer) : false;
      const accepted: DiscoverStudentCard[] = [];
      const incoming: DiscoverStudentCard[] = [];
      const outgoing: DiscoverStudentCard[] = [];

      for (const r of rows) {
        const isRequester = r.requesterId === viewerId;
        const other = isRequester ? r.recipient : r.requester;
        if (blockedIds.has(other.id)) continue;

        if (r.status === 'accepted') {
          accepted.push(formatCard(other, viewerMinorOrShs, { status: 'connected', id: r.id }));
        } else if (r.status === 'pending') {
          if (isRequester) {
            outgoing.push(
              formatCard(other, viewerMinorOrShs, { status: 'pending_outgoing', id: r.id }),
            );
          } else {
            incoming.push(
              formatCard(other, viewerMinorOrShs, { status: 'pending_incoming', id: r.id }),
            );
          }
        }
      }

      return { accepted, incoming, outgoing };
    },

    async requestConnection(viewerId: string, targetUserId: string) {
      if (viewerId === targetUserId) {
        throw new AppError('VALIDATION_ERROR', 'You cannot connect with yourself.');
      }
      if (await isBlockedPair(viewerId, targetUserId)) {
        throw new AppError('FORBIDDEN', 'Cannot connect with this user.');
      }

      const [viewer, target] = await Promise.all([
        prisma.user.findUnique({
          where: { id: viewerId },
          select: { id: true, name: true, learnerType: true, ageGroup: true },
        }),
        prisma.user.findUnique({
          where: { id: targetUserId },
          select: {
            id: true,
            status: true,
            emailVerified: true,
            role: true,
            learnerType: true,
            ageGroup: true,
            discoveryPreference: { select: { discoverable: true } },
          },
        }),
      ]);
      if (!viewer) throw new AppError('UNAUTHENTICATED');
      if (
        !target ||
        target.status !== 'active' ||
        !target.emailVerified ||
        target.role !== 'student' ||
        !target.discoveryPreference?.discoverable
      ) {
        throw new AppError('NOT_FOUND', 'Student is not available for connections.');
      }

      if (isMinorOrShs(viewer) !== isMinorOrShs(target)) {
        throw new AppError('FORBIDDEN', 'Cannot connect across SHS and adult tertiary spaces.');
      }

      const existing = await prisma.studentConnection.findFirst({
        where: {
          OR: [
            { requesterId: viewerId, recipientId: targetUserId },
            { requesterId: targetUserId, recipientId: viewerId },
          ],
        },
      });

      if (existing) {
        if (existing.status === 'accepted') {
          throw new AppError('CONFLICT', 'You are already connected.');
        }
        if (existing.status === 'pending') {
          throw new AppError('CONFLICT', 'A connection request is already pending.');
        }
        const reRequested = await prisma.studentConnection.update({
          where: { id: existing.id },
          data: { requesterId: viewerId, recipientId: targetUserId, status: 'pending' },
          select: { id: true, status: true },
        });
        return reRequested;
      }

      const created = await prisma.studentConnection.create({
        data: { requesterId: viewerId, recipientId: targetUserId, status: 'pending' },
        select: { id: true, status: true },
      });

      await prisma.notification
        .create({
          data: {
            userId: targetUserId,
            type: 'system',
            title: 'New connection request',
            body: `${viewer.name} sent you a connection request.`,
            actionUrl: '/community/requests',
          },
        })
        .catch(() => undefined);

      return created;
    },

    async respondConnection(viewerId: string, connectionId: string, action: 'accept' | 'decline') {
      const conn = await prisma.studentConnection.findUnique({ where: { id: connectionId } });
      if (!conn || conn.recipientId !== viewerId || conn.status !== 'pending') {
        throw new AppError('NOT_FOUND', 'Connection request not found.');
      }
      const nextStatus: ConnectionStatus = action === 'accept' ? 'accepted' : 'declined';
      const updated = await prisma.studentConnection.update({
        where: { id: connectionId },
        data: { status: nextStatus },
        select: { id: true, status: true },
      });

      const recipient = await prisma.user
        .findUnique({ where: { id: viewerId }, select: { name: true } })
        .catch(() => null);
      await prisma.notification
        .create({
          data: {
            userId: conn.requesterId,
            type: 'system',
            title: action === 'accept' ? 'Connection accepted' : 'Connection request declined',
            body:
              action === 'accept'
                ? `${recipient?.name ?? 'A student'} accepted your connection request.`
                : `${recipient?.name ?? 'A student'} declined your connection request.`,
            actionUrl: action === 'accept' ? '/community/connections' : '/community/discover',
          },
        })
        .catch(() => undefined);

      return updated;
    },

    async cancelOrRemoveConnection(viewerId: string, connectionId: string) {
      const conn = await prisma.studentConnection.findUnique({ where: { id: connectionId } });
      if (!conn || (conn.requesterId !== viewerId && conn.recipientId !== viewerId)) {
        throw new AppError('NOT_FOUND', 'Connection not found.');
      }
      if (conn.status === 'pending' && conn.requesterId !== viewerId) {
        throw new AppError('FORBIDDEN', 'Only the sender can cancel a pending request.');
      }
      await prisma.studentConnection.delete({ where: { id: connectionId } });
      return { removed: true };
    },
  };
}
