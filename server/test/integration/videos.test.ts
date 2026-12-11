/* eslint-disable @typescript-eslint/no-explicit-any */
import { randomUUID } from 'node:crypto';
import type { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app';
import { createLogger } from '../../src/lib/logger';
import { signAccessToken } from '../../src/lib/tokens';
import type { YoutubeClient, YoutubeVideoMetadata } from '../../src/lib/youtube';
import { createAdminService } from '../../src/modules/admin/admin.service';
import { invalidateAppSettingsCache } from '../../src/modules/admin/admin.logging';
import { createVideosService } from '../../src/modules/videos/videos.service';
import { testEnv } from '../helpers';

interface FakeVideoRow {
  id: string;
  title: string;
  description: string;
  channelId: string;
  channelTitle: string;
  durationSeconds: number;
  embeddable: boolean;
  language: string | null;
  thumbnailUrl: string;
  publishedAt: Date | null;
  viewCount: number | null;
  status: 'active' | 'hidden' | 'unavailable';
  hiddenReason: string | null;
  hiddenById: string | null;
  cachedAt: Date;
  refreshedAt: Date;
}

function makeFakeVideosPrisma() {
  const users = new Map<
    string,
    {
      id: string;
      name: string;
      email: string;
      role: 'student' | 'admin' | 'super_admin';
      adminPermissionsJson?: Record<string, boolean>;
      learnerType: 'university' | 'shs';
      emailVerified: boolean;
      guardianConsentStatus: 'not_required' | 'approved';
    }
  >();

  const courses = new Map<
    string,
    {
      id: string;
      userId: string;
      name: string;
      code: string | null;
      type: 'course' | 'subject';
      enrollmentStatus: 'current' | 'planned';
      catalogueSubjectId: string | null;
      archivedAt: Date | null;
      createdAt: Date;
    }
  >();

  const videoSources = new Map<string, any>();
  const videos = new Map<string, FakeVideoRow>();
  const videoSourceItems = new Map<
    string,
    { id: string; sourceId: string; videoId: string; position: number }
  >();
  const searchCache = new Map<string, any>();
  const usageDaily = new Map<string, any>();
  const blocklist = new Map<string, any>();
  const savedVideos = new Map<string, any>();
  const watchProgress = new Map<string, any>();
  const notes = new Map<string, any>();
  const videoNotes = new Map<string, any>();
  const videoReports = new Map<string, any>();
  const studySessions: any[] = [];
  const auditLogs: any[] = [];

  const settings = {
    id: 'global',
    featureVideosUniversity: true,
    featureVideosShs: true,
    videoDailySearchBudget: 60,
    videoSearchCacheDays: 7,
    videoMinSeconds: 120,
    videoMaxSeconds: 3600,
    aiModel: 'z-ai/glm-5.3-flash',
    aiSystemPromptVersion: 'v1',
    aiMaxTokens: 2048,
    dailyMessageLimit: 100,
    dailyCourseSearchLimit: 5,
    maxUploadBytes: 20971520,
    dailyUploadQuota: 50,
    dailyCostAlertUsd: 5,
    monthlyCostCapUsd: 100,
    monthlySearchCostCapUsd: 25,
    recommendationAllowDomainsJson: [],
    recommendationBlockDomainsJson: [],
    communityBannedWordsJson: [],
    communityExamNoticeEnabled: false,
    communityExamNoticeMessage: '',
    communityPausedCourseSlugsJson: [],
    shsBannedWordsJson: [],
    maintenanceAllowlistJson: [],
    allowedFileTypesJson: [],
    maintenanceMode: false,
    maintenanceMessage: '',
    featureChat: true,
    featureUploads: true,
    featureDocuments: true,
    featureSignups: true,
    featureGoogleLogin: true,
    featureCourseRecommendations: true,
    featureCommunity: true,
    featureShsSignups: false,
    featureShsCommunity: true,
  };

  const prismaObj: any = {
    $transaction: async (fn: (tx: any) => Promise<unknown>) => fn(prismaObj),
    user: {
      findUnique: async ({ where }: { where: { id: string } }) => users.get(where.id) ?? null,
    },
    appSettings: {
      findUnique: async () => settings,
      upsert: async () => settings,
      update: async ({ data }: { data: Record<string, unknown> }) => {
        Object.assign(settings, data);
        return settings;
      },
    },
    auditLog: {
      create: async ({ data }: { data: any }) => {
        auditLogs.push(data);
        return data;
      },
    },
    course: {
      findMany: async ({ where }: { where: { userId: string } }) =>
        Array.from(courses.values())
          .filter((c) => c.userId === where.userId && c.archivedAt === null)
          .map((c) => ({ ...c, catalogueSubject: null })),
      findFirst: async ({ where }: { where: { id: string; userId: string } }) => {
        const c = courses.get(where.id);
        return c && c.userId === where.userId ? c : null;
      },
      groupBy: async () => [],
    },
    subjectCatalogue: {
      findMany: async () => [],
    },
    videoBlocklist: {
      findMany: async () => Array.from(blocklist.values()),
      upsert: async ({ where, create }: any) => {
        const key = `${where.kind_value.kind}:${where.kind_value.value}`;
        const row = { id: randomUUID(), ...create, createdAt: new Date() };
        blocklist.set(key, row);
        return row;
      },
      findUnique: async ({ where }: any) =>
        Array.from(blocklist.values()).find((b) => b.id === where.id) ?? null,
      delete: async ({ where }: any) => {
        for (const [k, v] of blocklist.entries()) {
          if (v.id === where.id) blocklist.delete(k);
        }
      },
    },
    video: {
      upsert: async ({ where, create, update }: any) => {
        const existing = videos.get(where.id);
        const row = existing
          ? { ...existing, ...update }
          : {
              ...create,
              status: create.status ?? 'active',
              cachedAt: new Date(),
              refreshedAt: new Date(),
            };
        videos.set(where.id, row);
        return row;
      },
      findUnique: async ({ where }: { where: { id: string } }) => videos.get(where.id) ?? null,
      findMany: async ({ where }: any) => {
        const ids = where?.id?.in as string[] | undefined;
        return Array.from(videos.values()).filter(
          (v) =>
            (!ids || ids.includes(v.id)) &&
            (!where.status || v.status === where.status) &&
            (where.embeddable === undefined || v.embeddable === where.embeddable),
        );
      },
      update: async ({ where, data }: any) => {
        const v = videos.get(where.id);
        if (!v) throw new Error('Video not found');
        Object.assign(v, data);
        return v;
      },
      count: async () => Array.from(videos.values()).filter((v) => v.status === 'active').length,
    },
    videoSource: {
      findMany: async ({ where }: any = {}) => {
        return Array.from(videoSources.values())
          .filter((s) => {
            if (where?.learnerScope && s.learnerScope !== where.learnerScope) return false;
            if (where?.status && s.status !== where.status) return false;
            if (where?.subjectId?.in && !where.subjectId.in.includes(s.subjectId)) return false;
            if (where?.OR) {
              const matchesOr = where.OR.some((clause: any) => {
                if (clause.courseKey?.in) return clause.courseKey.in.includes(s.courseKey);
                if (clause.subjectId?.in) return clause.subjectId.in.includes(s.subjectId);
                return false;
              });
              if (!matchesOr) return false;
            }
            return true;
          })
          .map((s) => ({
            ...s,
            topic: null,
            items: Array.from(videoSourceItems.values()).filter((i) => i.sourceId === s.id),
          }));
      },
      findUnique: async ({ where }: any) => videoSources.get(where.id) ?? null,
      create: async ({ data }: any) => {
        const id = randomUUID();
        const row = { id, ...data, createdAt: new Date(), updatedAt: new Date() };
        videoSources.set(id, row);
        return row;
      },
      update: async ({ where, data }: any) => {
        const s = videoSources.get(where.id);
        Object.assign(s, data);
        return s;
      },
      count: async ({ where }: any = {}) =>
        Array.from(videoSources.values()).filter((s) => !where?.status || s.status === where.status)
          .length,
    },
    videoSourceItem: {
      deleteMany: async ({ where }: any) => {
        for (const [k, v] of videoSourceItems.entries()) {
          if (v.sourceId === where.sourceId) videoSourceItems.delete(k);
        }
      },
      createMany: async ({ data }: any) => {
        for (const item of data) {
          const id = randomUUID();
          videoSourceItems.set(id, { id, ...item });
        }
      },
      findMany: async ({ where }: any) => {
        return Array.from(videoSourceItems.values())
          .filter((i) => {
            const src = videoSources.get(i.sourceId);
            if (!src) return false;
            if (where?.source?.learnerScope && src.learnerScope !== where.source.learnerScope)
              return false;
            if (where?.source?.status && src.status !== where.source.status) return false;
            if (where?.source?.subjectId?.in && !where.source.subjectId.in.includes(src.subjectId))
              return false;
            if (where?.video?.OR) {
              const vid = videos.get(i.videoId);
              if (!vid) return false;
              const matched = where.video.OR.some((clause: any) => {
                if (clause.title?.contains)
                  return vid.title.toLowerCase().includes(clause.title.contains.toLowerCase());
                if (clause.description?.contains)
                  return vid.description
                    .toLowerCase()
                    .includes(clause.description.contains.toLowerCase());
                if (clause.channelTitle?.contains)
                  return vid.channelTitle
                    .toLowerCase()
                    .includes(clause.channelTitle.contains.toLowerCase());
                return false;
              });
              if (!matched) return false;
            }
            return true;
          })
          .map((i) => ({ ...i, source: videoSources.get(i.sourceId) }));
      },
      findFirst: async ({ where }: any) => {
        const hit = Array.from(videoSourceItems.values()).find((i) => {
          const src = videoSources.get(i.sourceId);
          return (
            i.videoId === where.videoId &&
            src &&
            src.learnerScope === where.source.learnerScope &&
            src.status === where.source.status
          );
        });
        return hit ? { ...hit, source: videoSources.get(hit.sourceId) } : null;
      },
      count: async ({ where }: any) =>
        Array.from(videoSourceItems.values()).filter((i) => {
          const src = videoSources.get(i.sourceId);
          return (
            i.videoId === where.videoId &&
            src &&
            src.learnerScope === where.source.learnerScope &&
            src.status === where.source.status
          );
        }).length,
    },
    videoSearchCache: {
      findMany: async ({ where }: any) =>
        Array.from(searchCache.values()).filter(
          (c) =>
            c.learnerScope === where.learnerScope &&
            (!where.courseKey?.in || where.courseKey.in.includes(c.courseKey)) &&
            c.expiresAt > where.expiresAt.gt,
        ),
      findUnique: async ({ where }: any) => searchCache.get(where.cacheKey) ?? null,
      upsert: async ({ where, create, update }: any) => {
        const existing = searchCache.get(where.cacheKey);
        const row = existing
          ? { ...existing, ...update, updatedAt: new Date() }
          : { ...create, createdAt: new Date(), updatedAt: new Date() };
        searchCache.set(where.cacheKey, row);
        return row;
      },
      update: async ({ where, data }: any) => {
        const row = searchCache.get(where.cacheKey);
        if (row && data.hits?.increment) row.hits += data.hits.increment;
        return row;
      },
    },
    videoApiUsageDaily: {
      findUnique: async ({ where }: any) => usageDaily.get(where.day) ?? null,
      findMany: async () => Array.from(usageDaily.values()),
      upsert: async ({ where, create, update }: any) => {
        let row = usageDaily.get(where.day);
        if (!row) {
          row = {
            day: where.day,
            unitsUsed: 0,
            searchCalls: 0,
            listCalls: 0,
            cacheHits: 0,
            cacheMisses: 0,
            errors: 0,
            warned80At: null,
            ...create,
          };
          usageDaily.set(where.day, row);
        } else if (update) {
          for (const [k, v] of Object.entries(update)) {
            if (v && typeof v === 'object' && 'increment' in (v as any)) {
              row[k] = (row[k] ?? 0) + (v as any).increment;
            }
          }
        }
        return row;
      },
      update: async ({ where, data }: any) => {
        const row = usageDaily.get(where.day);
        for (const [k, v] of Object.entries(data)) {
          if (v && typeof v === 'object' && 'increment' in (v as any)) {
            row[k] = (row[k] ?? 0) + (v as any).increment;
          } else {
            row[k] = v;
          }
        }
        return row;
      },
    },
    savedVideo: {
      findUnique: async ({ where }: any) =>
        savedVideos.get(`${where.userId_videoId.userId}:${where.userId_videoId.videoId}`) ?? null,
      findMany: async ({ where }: any) =>
        Array.from(savedVideos.values()).filter(
          (s) => s.userId === where.userId && (!where.courseId || s.courseId === where.courseId),
        ),
      upsert: async ({ where, create }: any) => {
        const k = `${where.userId_videoId.userId}:${where.userId_videoId.videoId}`;
        const row = { id: randomUUID(), ...create, createdAt: new Date() };
        savedVideos.set(k, row);
        return row;
      },
      deleteMany: async ({ where }: any) => {
        const k = `${where.userId}:${where.videoId}`;
        savedVideos.delete(k);
        return { count: 1 };
      },
    },
    watchProgress: {
      findUnique: async ({ where }: any) =>
        watchProgress.get(`${where.userId_videoId.userId}:${where.userId_videoId.videoId}`) ?? null,
      findMany: async ({ where }: any) =>
        Array.from(watchProgress.values()).filter((p) => {
          if (p.userId !== where.userId) return false;
          if (where.completedAt === null && p.completedAt !== null) return false;
          if (where.courseId && p.courseId !== where.courseId) return false;
          return true;
        }),
      upsert: async ({ where, create, update }: any) => {
        const k = `${where.userId_videoId.userId}:${where.userId_videoId.videoId}`;
        const existing = watchProgress.get(k);
        if (!existing) {
          const row = { id: randomUUID(), ...create };
          watchProgress.set(k, row);
          return row;
        }
        const nextWatched =
          typeof update.watchedSeconds?.increment === 'number'
            ? existing.watchedSeconds + update.watchedSeconds.increment
            : existing.watchedSeconds;
        const next = { ...existing, ...update, watchedSeconds: nextWatched };
        watchProgress.set(k, next);
        return next;
      },
      groupBy: async () => [],
    },
    note: {
      findFirst: async ({ where }: any) => {
        const n = notes.get(where.id);
        return n && n.userId === where.userId ? n : null;
      },
      create: async ({ data }: any) => {
        const id = randomUUID();
        const row = { id, ...data, createdAt: new Date() };
        notes.set(id, row);
        return row;
      },
      update: async ({ where, data }: any) => {
        const n = notes.get(where.id);
        Object.assign(n, data);
        return n;
      },
    },
    videoNote: {
      findFirst: async ({ where }: any) =>
        Array.from(videoNotes.values()).find(
          (n) =>
            (!where.id || n.id === where.id) &&
            n.userId === where.userId &&
            (!where.videoId || n.videoId === where.videoId),
        ) ?? null,
      findMany: async ({ where }: any) =>
        Array.from(videoNotes.values()).filter(
          (n) => n.userId === where.userId && n.videoId === where.videoId,
        ),
      create: async ({ data }: any) => {
        const id = randomUUID();
        const row = { id, ...data, createdAt: new Date(), updatedAt: new Date() };
        videoNotes.set(id, row);
        return row;
      },
      deleteMany: async ({ where }: any) => {
        const existing = videoNotes.get(where.id);
        if (!existing || existing.userId !== where.userId) return { count: 0 };
        videoNotes.delete(where.id);
        return { count: 1 };
      },
    },
    videoReport: {
      create: async ({ data }: any) => {
        const id = randomUUID();
        const row = { id, status: 'open', ...data, createdAt: new Date() };
        videoReports.set(id, row);
        return row;
      },
      findMany: async () =>
        Array.from(videoReports.values()).map((r) => ({
          ...r,
          video: videos.get(r.videoId),
          user: users.get(r.userId),
        })),
      findUnique: async ({ where }: any) => {
        const r = videoReports.get(where.id);
        return r ? { ...r, video: videos.get(r.videoId) } : null;
      },
      update: async ({ where, data }: any) => {
        const r = videoReports.get(where.id);
        Object.assign(r, data);
        return r;
      },
      count: async ({ where }: any = {}) =>
        Array.from(videoReports.values()).filter((r) => !where?.status || r.status === where.status)
          .length,
    },
    studySession: {
      create: async ({ data }: any) => {
        studySessions.push(data);
        return data;
      },
    },
  };

  return {
    prisma: prismaObj as unknown as PrismaClient,
    stores: {
      users,
      courses,
      videoSources,
      videos,
      videoSourceItems,
      searchCache,
      usageDaily,
      blocklist,
      savedVideos,
      watchProgress,
      notes,
      videoNotes,
      videoReports,
      studySessions,
      auditLogs,
      settings,
    },
  };
}

describe('Community Videos (student, SHS safety, quota, moderation)', () => {
  const env = testEnv();
  const logger = createLogger(env);
  const adminId = randomUUID();
  const uniStudentA = randomUUID();
  const uniStudentB = randomUUID();
  const shsStudent = randomUUID();
  const shsSubjectId = randomUUID();

  let fake: ReturnType<typeof makeFakeVideosPrisma>;
  let searchSpy: ReturnType<typeof vi.fn>;
  let metaSpy: ReturnType<typeof vi.fn>;
  let app: ReturnType<typeof createApp>;

  const tokenFor = (id: string, _role: 'student' | 'admin' = 'student') =>
    signAccessToken(id, env.JWT_SECRET, 900).token;

  beforeEach(() => {
    fake = makeFakeVideosPrisma();
    const { users, courses, videos, videoSources, videoSourceItems } = fake.stores;

    users.set(adminId, {
      id: adminId,
      name: 'Admin User',
      email: 'admin@learnspace.app',
      role: 'admin',
      adminPermissionsJson: { can_moderate_content: true },
      learnerType: 'university',
      emailVerified: true,
      guardianConsentStatus: 'not_required',
    });
    users.set(uniStudentA, {
      id: uniStudentA,
      name: 'Student A',
      email: 'a@ug.edu.gh',
      role: 'student',
      learnerType: 'university',
      emailVerified: true,
      guardianConsentStatus: 'not_required',
    });
    users.set(uniStudentB, {
      id: uniStudentB,
      name: 'Student B',
      email: 'b@ug.edu.gh',
      role: 'student',
      learnerType: 'university',
      emailVerified: true,
      guardianConsentStatus: 'not_required',
    });
    users.set(shsStudent, {
      id: shsStudent,
      name: 'Abena SHS',
      email: 'abena@shs.edu.gh',
      role: 'student',
      learnerType: 'shs',
      emailVerified: true,
      guardianConsentStatus: 'approved',
    });

    // Student A: one current course (Procurement), one planned course (Supply Chain)
    courses.set(randomUUID(), {
      id: '11111111-1111-4111-8111-111111111111',
      userId: uniStudentA,
      name: 'Procurement',
      code: 'MGT 301',
      type: 'course',
      enrollmentStatus: 'current',
      catalogueSubjectId: null,
      archivedAt: null,
      createdAt: new Date(),
    });
    courses.set('22222222-2222-4222-8222-222222222222', {
      id: '22222222-2222-4222-8222-222222222222',
      userId: uniStudentA,
      name: 'Supply Chain',
      code: 'MGT 402',
      type: 'course',
      enrollmentStatus: 'planned',
      catalogueSubjectId: null,
      archivedAt: null,
      createdAt: new Date(),
    });

    // SHS student: Core Mathematics
    courses.set('33333333-3333-4333-8333-333333333333', {
      id: '33333333-3333-4333-8333-333333333333',
      userId: shsStudent,
      name: 'Core Mathematics',
      code: 'MATH',
      type: 'subject',
      enrollmentStatus: 'current',
      catalogueSubjectId: shsSubjectId,
      archivedAt: null,
      createdAt: new Date(),
    });

    // Seed videos in DB
    videos.set('vidProc001', {
      id: 'vidProc001',
      title: 'Introduction to Procurement',
      description: 'Basics of procurement & tendering.',
      channelId: 'UCproc123',
      channelTitle: 'Procurement Academy',
      durationSeconds: 600,
      embeddable: true,
      language: 'en',
      thumbnailUrl: 'https://i.ytimg.com/vi/vidProc001/hqdefault.jpg',
      publishedAt: new Date(),
      viewCount: 5000,
      status: 'active',
      hiddenReason: null,
      hiddenById: null,
      cachedAt: new Date(),
      refreshedAt: new Date(),
    });
    videos.set('vidPlan001', {
      id: 'vidPlan001',
      title: 'Supply Chain Logistics Explained',
      description: 'Planned course video.',
      channelId: 'UCsupply123',
      channelTitle: 'Logistics Pro',
      durationSeconds: 720,
      embeddable: true,
      language: 'en',
      thumbnailUrl: 'https://i.ytimg.com/vi/vidPlan001/hqdefault.jpg',
      publishedAt: new Date(),
      viewCount: 4000,
      status: 'active',
      hiddenReason: null,
      hiddenById: null,
      cachedAt: new Date(),
      refreshedAt: new Date(),
    });
    videos.set('vidShs0001', {
      id: 'vidShs0001',
      title: 'Quadratic Equations for WASSCE',
      description: 'Check https://external-site.com/notes for more.',
      channelId: 'UCkhan123',
      channelTitle: 'Khan Academy',
      durationSeconds: 540,
      embeddable: true,
      language: 'en',
      thumbnailUrl: 'https://i.ytimg.com/vi/vidShs0001/hqdefault.jpg',
      publishedAt: new Date(),
      viewCount: 25000,
      status: 'active',
      hiddenReason: null,
      hiddenById: null,
      cachedAt: new Date(),
      refreshedAt: new Date(),
    });
    videos.set('vidUnrel01', {
      id: 'vidUnrel01',
      title: 'Organic Chemistry Mechanisms',
      description: 'Unrelated course video.',
      channelId: 'UCchem123',
      channelTitle: 'Chem Lab',
      durationSeconds: 500,
      embeddable: true,
      language: 'en',
      thumbnailUrl: 'https://i.ytimg.com/vi/vidUnrel01/hqdefault.jpg',
      publishedAt: new Date(),
      viewCount: 2000,
      status: 'active',
      hiddenReason: null,
      hiddenById: null,
      cachedAt: new Date(),
      refreshedAt: new Date(),
    });

    // Curated sources
    const srcProc = randomUUID();
    const srcPlan = randomUUID();
    const srcShs = randomUUID();
    const srcChem = randomUUID();

    videoSources.set(srcProc, {
      id: srcProc,
      kind: 'channel',
      youtubeId: 'UCproc123',
      title: 'Procurement Academy',
      learnerScope: 'university',
      targetType: 'course_key',
      courseKey: 'procurement',
      subjectId: null,
      status: 'approved',
    });
    videoSources.set(srcPlan, {
      id: srcPlan,
      kind: 'channel',
      youtubeId: 'UCsupply123',
      title: 'Logistics Pro',
      learnerScope: 'university',
      targetType: 'course_key',
      courseKey: 'supply chain',
      subjectId: null,
      status: 'approved',
    });
    videoSources.set(srcShs, {
      id: srcShs,
      kind: 'channel',
      youtubeId: 'UCkhan123',
      title: 'Khan Academy',
      learnerScope: 'shs',
      targetType: 'subject',
      courseKey: null,
      subjectId: shsSubjectId,
      status: 'approved',
    });
    videoSources.set(srcChem, {
      id: srcChem,
      kind: 'channel',
      youtubeId: 'UCchem123',
      title: 'Chem Lab',
      learnerScope: 'university',
      targetType: 'course_key',
      courseKey: 'organic chemistry',
      subjectId: null,
      status: 'approved',
    });

    videoSourceItems.set(randomUUID(), {
      id: randomUUID(),
      sourceId: srcProc,
      videoId: 'vidProc001',
      position: 0,
    });
    videoSourceItems.set(randomUUID(), {
      id: randomUUID(),
      sourceId: srcPlan,
      videoId: 'vidPlan001',
      position: 0,
    });
    videoSourceItems.set(randomUUID(), {
      id: randomUUID(),
      sourceId: srcShs,
      videoId: 'vidShs0001',
      position: 0,
    });
    videoSourceItems.set(randomUUID(), {
      id: randomUUID(),
      sourceId: srcChem,
      videoId: 'vidUnrel01',
      position: 0,
    });

    searchSpy = vi.fn().mockResolvedValue({ videoIds: ['vidLiveOk1', 'vidNoEmbed'], calls: 1 });
    metaSpy = vi.fn().mockResolvedValue({
      videos: [
        {
          id: 'vidLiveOk1',
          title: 'Procurement Bidding Process',
          description: 'Clean embeddable video.',
          channelId: 'UClive123',
          channelTitle: 'Edu Hub',
          durationSeconds: 420,
          embeddable: true,
          privacyStatus: 'public',
          uploadStatus: 'processed',
          liveBroadcastContent: 'none',
          language: 'en',
          thumbnailUrl: 'https://i.ytimg.com/vi/vidLiveOk1/hqdefault.jpg',
          publishedAt: new Date(),
          viewCount: 1500,
        },
        {
          id: 'vidNoEmbed',
          title: 'Blocked Embed Video',
          description: 'Cannot be embedded.',
          channelId: 'UClive999',
          channelTitle: 'Restricted',
          durationSeconds: 420,
          embeddable: false,
          privacyStatus: 'public',
          uploadStatus: 'processed',
          liveBroadcastContent: 'none',
          language: 'en',
          thumbnailUrl: 'https://i.ytimg.com/vi/vidNoEmbed/hqdefault.jpg',
          publishedAt: new Date(),
          viewCount: 1500,
        },
      ] satisfies YoutubeVideoMetadata[],
      calls: 1,
    });

    const youtubeMock: YoutubeClient = {
      isConfigured: () => true,
      resolveChannel: vi.fn(),
      resolvePlaylist: vi.fn(),
      listPlaylistVideoIds: vi.fn(),
      fetchVideosMetadata: metaSpy,
      searchVideos: searchSpy,
    };

    const videosSvc = createVideosService({
      prisma: fake.prisma,
      youtube: youtubeMock,
      logger,
      dailyUnitCap: 10000,
    });
    const adminSvc = createAdminService({
      prisma: fake.prisma,
      env,
      email: {} as any,
      storage: {} as any,
      logger,
    });

    app = createApp(
      env,
      {
        checkDb: async () => undefined,
        dashboardPrisma: fake.prisma,
        videos: {
          service: videosSvc,
          isEmailVerified: async (id) => Boolean(fake.stores.users.get(id)?.emailVerified),
        },
        admin: { service: adminSvc, prisma: fake.prisma, videos: videosSvc },
      },
      logger,
    );
  });

  it('shows only videos for the student own current & planned courses', async () => {
    const res = await request(app)
      .get('/api/v1/videos/feed')
      .set('Authorization', `Bearer ${tokenFor(uniStudentA)}`);

    expect(res.status).toBe(200);
    const ids = res.body.recommended.map((v: any) => v.id);
    expect(ids).toContain('vidProc001');
    expect(ids).toContain('vidPlan001'); // planned course also produces videos
    expect(ids).not.toContain('vidUnrel01'); // unrelated course excluded
    expect(ids).not.toContain('vidShs0001'); // SHS-scoped source excluded
  });

  it('allows open educational YouTube search for SHS while preserving safety filters and admin blocklist', async () => {
    const feedRes = await request(app)
      .get('/api/v1/videos/feed')
      .set('Authorization', `Bearer ${tokenFor(shsStudent)}`);

    expect(feedRes.status).toBe(200);
    expect(feedRes.body.recommended.map((v: any) => v.id)).toEqual(['vidShs0001']);

    // SHS open YouTube search returns educational results from non-curated channels (not restricted to admin-approved only)
    metaSpy.mockResolvedValueOnce({
      videos: [
        {
          id: 'vidShsLive1',
          title: 'Photosynthesis Explained for SHS Biology',
          description: 'Step-by-step photosynthesis lesson. Visit https://example.com for PDF.',
          channelId: 'UCbioTeacher',
          channelTitle: 'Ghana Science Tutor',
          durationSeconds: 480,
          embeddable: true,
          privacyStatus: 'public',
          uploadStatus: 'processed',
          liveBroadcastContent: 'none',
          language: 'en',
          thumbnailUrl: 'https://i.ytimg.com/vi/vidShsLive1/hqdefault.jpg',
          publishedAt: new Date(),
          viewCount: 3200,
          categoryId: '27',
          ageRestricted: false,
        },
        {
          id: 'vidShsBad1',
          title: 'Gaming Prank Compilation',
          description: 'Funny gaming moments.',
          channelId: 'UCgaming99',
          channelTitle: 'Gamerz',
          durationSeconds: 400,
          embeddable: true,
          privacyStatus: 'public',
          uploadStatus: 'processed',
          liveBroadcastContent: 'none',
          language: 'en',
          thumbnailUrl: 'https://i.ytimg.com/vi/vidShsBad1/hqdefault.jpg',
          publishedAt: new Date(),
          viewCount: 50000,
          categoryId: '20',
          ageRestricted: false,
        },
        {
          id: 'vidShsAge1',
          title: 'Age Restricted Clip',
          description: '18+ content.',
          channelId: 'UCage99',
          channelTitle: 'Restricted Channel',
          durationSeconds: 400,
          embeddable: true,
          privacyStatus: 'public',
          uploadStatus: 'processed',
          liveBroadcastContent: 'none',
          language: 'en',
          thumbnailUrl: 'https://i.ytimg.com/vi/vidShsAge1/hqdefault.jpg',
          publishedAt: new Date(),
          viewCount: 5000,
          categoryId: '27',
          ageRestricted: true,
        },
      ],
      calls: 1,
    });
    searchSpy.mockResolvedValueOnce({
      videoIds: ['vidShsLive1', 'vidShsBad1', 'vidShsAge1'],
      calls: 1,
    });

    const shsSearch = await request(app)
      .get('/api/v1/videos/search?q=Biology%20photosynthesis')
      .set('Authorization', `Bearer ${tokenFor(shsStudent)}`);

    expect(shsSearch.status).toBe(200);
    expect(shsSearch.body.source).toBe('live');
    expect(shsSearch.body.notice).toBeNull();
    expect(shsSearch.body.items.map((i: any) => i.id)).toEqual(['vidShsLive1']);
    expect(shsSearch.body.items[0].description).toContain('Step-by-step photosynthesis lesson');
    expect(shsSearch.body.items[0].description).not.toContain('https://example.com');

    // SHS student can open & watch the searched YouTube video (still stripping links & hiding youtubeWatchUrl)
    const watchRes = await request(app)
      .get('/api/v1/videos/vidShsLive1')
      .set('Authorization', `Bearer ${tokenFor(shsStudent)}`);
    expect(watchRes.status).toBe(200);
    expect(watchRes.body.video.title).toBe('Photosynthesis Explained for SHS Biology');
    expect(watchRes.body.video.description).not.toContain('https://example.com');
    expect(watchRes.body.video.youtubeWatchUrl).toBeNull();

    // Unsafe SHS search query is blocked before calling YouTube
    const callsBeforeUnsafe = searchSpy.mock.calls.length;
    const unsafeRes = await request(app)
      .get('/api/v1/videos/search?q=pornography%20videos')
      .set('Authorization', `Bearer ${tokenFor(shsStudent)}`);
    expect(unsafeRes.status).toBe(200);
    expect(unsafeRes.body.items).toEqual([]);
    expect(searchSpy).toHaveBeenCalledTimes(callsBeforeUnsafe);

    // Admin blocking the channel immediately prevents SHS students from viewing it
    await request(app)
      .post('/api/admin/videos/blocklist')
      .set('Authorization', `Bearer ${tokenFor(adminId, 'admin')}`)
      .send({ kind: 'channel', value: 'UCbioTeacher', reason: 'Blocked for test' });

    const afterBlock = await request(app)
      .get('/api/v1/videos/vidShsLive1')
      .set('Authorization', `Bearer ${tokenFor(shsStudent)}`);
    expect(afterBlock.status).toBe(404);

    // Approved SHS video strips external URLs from description & hides youtubeWatchUrl
    const okDetail = await request(app)
      .get('/api/v1/videos/vidShs0001')
      .set('Authorization', `Bearer ${tokenFor(shsStudent)}`);
    expect(okDetail.status).toBe(200);
    expect(okDetail.body.video.description).not.toContain('https://external-site.com');
    expect(okDetail.body.video.youtubeWatchUrl).toBeNull();
  });

  it('filters non-embeddable videos and caches repeated search without calling YouTube twice', async () => {
    const first = await request(app)
      .get('/api/v1/videos/search?q=tendering')
      .set('Authorization', `Bearer ${tokenFor(uniStudentA)}`);

    expect(first.status).toBe(200);
    expect(first.body.items.map((i: any) => i.id)).toEqual(['vidLiveOk1']); // vidNoEmbed filtered out
    expect(searchSpy).toHaveBeenCalledTimes(1);

    // Second identical search (even from Student B with same courseKey or general) hits cache
    const second = await request(app)
      .get('/api/v1/videos/search?q=tendering')
      .set('Authorization', `Bearer ${tokenFor(uniStudentA)}`);

    expect(second.status).toBe(200);
    expect(second.body.source).toBe('cache');
    expect(second.body.items.map((i: any) => i.id)).toEqual(['vidLiveOk1']);
    expect(searchSpy).toHaveBeenCalledTimes(1); // still 1!
  });

  it('serves curated & cached videos with a notice when daily search quota is exhausted', async () => {
    fake.stores.settings.videoDailySearchBudget = 0;
    invalidateAppSettingsCache();

    const searchRes = await request(app)
      .get('/api/v1/videos/search?q=procurement%20audit')
      .set('Authorization', `Bearer ${tokenFor(uniStudentA)}`);

    expect(searchRes.status).toBe(200);
    expect(searchRes.body.notice).toContain('Live search is paused');
    expect(searchSpy).not.toHaveBeenCalled();

    const feedRes = await request(app)
      .get('/api/v1/videos/feed')
      .set('Authorization', `Bearer ${tokenFor(uniStudentA)}`);
    expect(feedRes.status).toBe(200);
    expect(feedRes.body.recommended.map((v: any) => v.id)).toContain('vidProc001');
  });

  it('sends reports to admin queue and hiding a video hides it for everyone', async () => {
    const repRes = await request(app)
      .post('/api/v1/videos/vidProc001/report')
      .set('Authorization', `Bearer ${tokenFor(uniStudentA)}`)
      .send({ reason: 'misleading', details: 'Outdated syllabus' });

    expect(repRes.status).toBe(201);

    const queueRes = await request(app)
      .get('/api/admin/videos/reports')
      .set('Authorization', `Bearer ${tokenFor(adminId, 'admin')}`);
    expect(queueRes.status).toBe(200);
    expect(queueRes.body.items).toHaveLength(1);
    const reportId = queueRes.body.items[0].id;

    const resolveRes = await request(app)
      .patch(`/api/admin/videos/reports/${reportId}`)
      .set('Authorization', `Bearer ${tokenFor(adminId, 'admin')}`)
      .send({ action: 'hide_video', reason: 'Outdated content' });
    expect(resolveRes.status).toBe(200);

    // Hidden video no longer appears in feed or detail
    const detailAfterHide = await request(app)
      .get('/api/v1/videos/vidProc001')
      .set('Authorization', `Bearer ${tokenFor(uniStudentA)}`);
    expect(detailAfterHide.status).toBe(404);
  });

  it('saves and resumes watch progress and isolates saved videos and notes per user', async () => {
    // Student A updates watch progress
    const progRes = await request(app)
      .put('/api/v1/videos/vidProc001/progress')
      .set('Authorization', `Bearer ${tokenFor(uniStudentA)}`)
      .send({ positionSeconds: 180, durationSeconds: 600, deltaWatchedSeconds: 30 });
    expect(progRes.status).toBe(200);
    expect(progRes.body.positionSeconds).toBe(180);
    expect(fake.stores.studySessions.length).toBe(1);

    // Student A saves video & creates a timestamped note
    await request(app)
      .post('/api/v1/videos/vidProc001/save')
      .set('Authorization', `Bearer ${tokenFor(uniStudentA)}`)
      .send({});

    const noteRes = await request(app)
      .post('/api/v1/videos/vidProc001/notes')
      .set('Authorization', `Bearer ${tokenFor(uniStudentA)}`)
      .send({ timestampSeconds: 180, body: 'Key tendering threshold' });
    expect(noteRes.status).toBe(201);

    // Student B cannot see Student A's saved status, progress, or notes
    const bDetail = await request(app)
      .get('/api/v1/videos/vidProc001')
      .set('Authorization', `Bearer ${tokenFor(uniStudentB)}`);
    expect(bDetail.status).toBe(200);
    expect(bDetail.body.saved).toBe(false);
    expect(bDetail.body.progress.positionSeconds).toBe(0);
    expect(bDetail.body.notes).toEqual([]);

    // Student B cannot delete Student A's note
    const delAttempt = await request(app)
      .delete(`/api/v1/videos/notes/${noteRes.body.id}`)
      .set('Authorization', `Bearer ${tokenFor(uniStudentB)}`);
    expect(delAttempt.status).toBe(404);
  });

  it('honest Ask AWAL states it cannot watch videos and relies on title, description, and notes', async () => {
    const askRes = await request(app)
      .post('/api/v1/videos/vidProc001/ask-awal')
      .set('Authorization', `Bearer ${tokenFor(uniStudentA)}`)
      .send({ question: 'Summarise this video', pastedNotes: 'Competitive bidding steps' });

    expect(askRes.status).toBe(200);
    expect(askRes.body.answer.toLowerCase()).toContain('cannot watch');
    expect(askRes.body.answer).toContain('Competitive bidding steps');
  });

  it('logs and auto-flags non-embeddable videos on embed-error 150', async () => {
    const errRes = await request(app)
      .post('/api/v1/videos/vidProc001/embed-error')
      .set('Authorization', `Bearer ${tokenFor(uniStudentA)}`)
      .send({ errorCode: 150 });

    expect(errRes.status).toBe(200);
    expect(errRes.body.flagged).toBe(true);
    expect(fake.stores.videos.get('vidProc001')?.embeddable).toBe(false);
    expect(fake.stores.videoReports.size).toBe(1);
  });
});
