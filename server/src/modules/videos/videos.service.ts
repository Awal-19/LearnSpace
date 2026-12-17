import { createHash } from 'node:crypto';
import type { LearnerType, PrismaClient, VideoReportReason, VideoSource } from '@prisma/client';
import type { Logger } from 'pino';
import { AppError } from '../../lib/errors';
import type { LLMProvider } from '../../lib/llm/provider';
import {
  YoutubeApiError,
  parseYoutubeSourceInput,
  type YoutubeClient,
  type YoutubeVideoMetadata,
} from '../../lib/youtube';
import { getAppSettings, invalidateAppSettingsCache, recordAuditLog } from '../admin/admin.logging';
import { getYoutubeQuotaDay, recordVideoCacheEvent, reserveYoutubeQuota } from './videos.quota';
import {
  buildShsEducationalQuery,
  isBlockedByList,
  isEducationalPriorityVideo,
  isEligibleVideo,
  isEntertainmentQuery,
  isStrictEducationalVideo,
  isUnsafeVideoQuery,
  NO_EDUCATIONAL_VIDEOS_MESSAGE,
  normalizeCourseKey,
  sanitizeShsDescription,
  sanitizeVideoText,
} from './videos.safety';

export interface VideosServiceDeps {
  prisma: PrismaClient;
  youtube: YoutubeClient;
  llm?: LLMProvider;
  logger: Logger;
  dailyUnitCap: number;
}

export interface VideoCardDto {
  id: string;
  title: string;
  description: string;
  channelId: string;
  channelTitle: string;
  durationSeconds: number;
  thumbnailUrl: string;
  publishedAt: string | null;
  courseId: string | null;
  courseLabel: string | null;
  reason: string;
  sourceType: 'curated' | 'cache' | 'live';
  saved: boolean;
  progressPercent: number;
  positionSeconds: number;
  completed: boolean;
  watchCount: number;
}

export interface StudentCourseChip {
  id: string;
  name: string;
  code: string | null;
  enrollmentStatus: 'current' | 'planned';
  type: 'course' | 'subject';
  courseKey: string;
  subjectId: string | null;
}

function buildSearchCacheKey(
  learnerScope: LearnerType,
  scopeKey: string,
  normalizedQuery: string,
): string {
  const raw = `${learnerScope}|${scopeKey}|${normalizedQuery}`;
  return createHash('sha256').update(raw).digest('hex').slice(0, 64);
}

function formatTimestamp(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function createVideosService(deps: VideosServiceDeps) {
  const { prisma, youtube, llm, logger, dailyUnitCap } = deps;
  const inFlightSearches = new Map<
    string,
    Promise<{ videoIds: string[]; notice: string | null; usedLive: boolean }>
  >();

  async function getBlocklist() {
    return prisma.videoBlocklist.findMany({
      select: { id: true, kind: true, value: true, reason: true, createdAt: true },
      orderBy: { createdAt: 'desc' },
    });
  }

  async function upsertFilteredVideos(
    rawVideos: YoutubeVideoMetadata[],
    opts: {
      isSearchResult?: boolean;
      learnerScope?: LearnerType;
      minSeconds: number;
      maxSeconds: number;
    },
  ): Promise<string[]> {
    const blocklist = await getBlocklist();
    const eligible = rawVideos.filter((v) =>
      isEligibleVideo(v, {
        minSeconds: opts.minSeconds,
        maxSeconds: opts.maxSeconds,
        isSearchResult: opts.isSearchResult,
        learnerScope:
          opts.learnerScope === 'shs' ? 'shs' : opts.learnerScope ? 'university' : undefined,
        blocklist,
      }),
    );

    if (opts.isSearchResult) {
      eligible.sort((a, b) => {
        const aEdu = isEducationalPriorityVideo(a) ? 1 : 0;
        const bEdu = isEducationalPriorityVideo(b) ? 1 : 0;
        return bEdu - aEdu;
      });
    }

    const storedIds: string[] = [];
    for (const v of eligible) {
      const title = sanitizeVideoText(v.title, 240);
      const description = sanitizeVideoText(v.description, 4000);
      const channelTitle = sanitizeVideoText(v.channelTitle, 180);
      await prisma.video.upsert({
        where: { id: v.id },
        create: {
          id: v.id,
          title,
          description,
          channelId: v.channelId,
          channelTitle,
          durationSeconds: v.durationSeconds,
          embeddable: v.embeddable,
          language: v.language?.slice(0, 24) ?? null,
          thumbnailUrl: v.thumbnailUrl,
          publishedAt: v.publishedAt,
          viewCount: v.viewCount,
          status: 'active',
        },
        update: {
          title,
          description,
          channelId: v.channelId,
          channelTitle,
          durationSeconds: v.durationSeconds,
          embeddable: v.embeddable,
          language: v.language?.slice(0, 24) ?? null,
          thumbnailUrl: v.thumbnailUrl,
          publishedAt: v.publishedAt,
          viewCount: v.viewCount,
          refreshedAt: new Date(),
        },
      });
      storedIds.push(v.id);
    }
    return storedIds;
  }

  async function getStudentCoursesAndContext(userId: string) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, learnerType: true, role: true },
    });
    if (!user) throw new AppError('UNAUTHENTICATED');

    const settings = await getAppSettings(prisma);
    const learnerType = user.learnerType;
    const enabled =
      learnerType === 'shs' ? settings.featureVideosShs : settings.featureVideosUniversity;

    const courses = await prisma.course.findMany({
      where: { userId, archivedAt: null },
      select: {
        id: true,
        name: true,
        code: true,
        type: true,
        enrollmentStatus: true,
        communityId: true,
        catalogueSubjectId: true,
        catalogueSubject: {
          select: {
            id: true,
            name: true,
            topics: {
              where: { active: true },
              select: { id: true, title: true },
              orderBy: { sortOrder: 'asc' },
              take: 30,
            },
          },
        },
      },
      orderBy: [{ enrollmentStatus: 'asc' }, { createdAt: 'asc' }],
    });

    const chips: StudentCourseChip[] = courses.map((c) => ({
      id: c.id,
      name: c.name,
      code: c.code,
      enrollmentStatus: c.enrollmentStatus,
      type: c.type,
      courseKey: normalizeCourseKey(c.name),
      subjectId: c.catalogueSubjectId,
    }));

    return { user, settings, enabled, courses, chips };
  }

  async function runLiveSearchWithGuard(input: {
    query: string;
    learnerScope: LearnerType;
    courseKey: string | null;
    subjectId: string | null;
    cacheKey: string;
    settings: Awaited<ReturnType<typeof getAppSettings>>;
    channelId?: string;
    actorId?: string;
  }): Promise<{ videoIds: string[]; notice: string | null; usedLive: boolean }> {
    const existingFlight = inFlightSearches.get(input.cacheKey);
    if (existingFlight) {
      const flightRes = await existingFlight;
      return { videoIds: flightRes.videoIds, notice: flightRes.notice, usedLive: false };
    }

    if (!youtube.isConfigured()) {
      return {
        videoIds: [],
        notice: 'Live YouTube search is unavailable right now. Showing curated and saved videos.',
        usedLive: false,
      };
    }

    const run = async (): Promise<{
      videoIds: string[];
      notice: string | null;
      usedLive: boolean;
    }> => {
      const searchQuota = await reserveYoutubeQuota({
        prisma,
        units: 100,
        kind: 'search',
        dailySearchBudget: input.settings.videoDailySearchBudget,
        dailyUnitCap,
        actorId: input.actorId,
      });

      if (!searchQuota.allowed) {
        return {
          videoIds: [],
          notice: 'Live search is paused for today. Showing curated and saved results.',
          usedLive: false,
        };
      }

      try {
        const searchRes = await youtube.searchVideos(input.query, {
          maxResults: 15,
          channelId: input.channelId,
        });

        let validIds: string[] = [];
        if (searchRes.videoIds.length > 0) {
          const metaQuota = await reserveYoutubeQuota({
            prisma,
            units: 1,
            kind: 'list',
            dailySearchBudget: input.settings.videoDailySearchBudget,
            dailyUnitCap,
            actorId: input.actorId,
          });
          if (metaQuota.allowed) {
            const meta = await youtube.fetchVideosMetadata(searchRes.videoIds);
            validIds = await upsertFilteredVideos(meta.videos, {
              isSearchResult: true,
              learnerScope: input.learnerScope,
              minSeconds: input.settings.videoMinSeconds,
              maxSeconds: input.settings.videoMaxSeconds,
            });
          }
        }

        const cacheDays = Math.min(30, Math.max(1, input.settings.videoSearchCacheDays));
        const expiresAt = new Date(Date.now() + cacheDays * 24 * 60 * 60 * 1000);
        await prisma.videoSearchCache.upsert({
          where: { cacheKey: input.cacheKey },
          create: {
            cacheKey: input.cacheKey,
            learnerScope: input.learnerScope,
            courseKey: input.courseKey,
            subjectId: input.subjectId,
            query: input.query.slice(0, 240),
            videoIdsJson: validIds,
            hits: 0,
            expiresAt,
          },
          update: {
            videoIdsJson: validIds,
            expiresAt,
          },
        });

        return { videoIds: validIds, notice: null, usedLive: true };
      } catch (err) {
        await recordVideoCacheEvent(prisma, 'error');
        if (err instanceof YoutubeApiError && err.isQuotaExceeded) {
          logger.warn({ err }, 'YouTube quota exceeded during search');
          return {
            videoIds: [],
            notice: 'Live search is paused for today. Showing curated and saved results.',
            usedLive: false,
          };
        }
        logger.warn({ err }, 'YouTube search failed, falling back to cached results');
        return {
          videoIds: [],
          notice: 'Could not reach YouTube live search. Showing curated and saved results.',
          usedLive: false,
        };
      }
    };

    const promise = run();
    inFlightSearches.set(input.cacheKey, promise);
    try {
      return await promise;
    } finally {
      inFlightSearches.delete(input.cacheKey);
    }
  }

  async function hydrateVideoCards(input: {
    userId: string;
    learnerScope: LearnerType;
    candidateIds: string[];
    metaByVideoId: Map<
      string,
      {
        courseId: string | null;
        courseLabel: string | null;
        reason: string;
        sourceType: 'curated' | 'cache' | 'live';
      }
    >;
  }): Promise<VideoCardDto[]> {
    if (input.candidateIds.length === 0) return [];

    const blocklist = await getBlocklist();
    const [videos, savedRows, progressRows, watchCountRows] = await Promise.all([
      prisma.video.findMany({
        where: {
          id: { in: input.candidateIds },
          status: 'active',
          embeddable: true,
        },
      }),
      prisma.savedVideo.findMany({
        where: { userId: input.userId, videoId: { in: input.candidateIds } },
        select: { videoId: true },
      }),
      prisma.watchProgress.findMany({
        where: { userId: input.userId, videoId: { in: input.candidateIds } },
        select: { videoId: true, percent: true, positionSeconds: true, completedAt: true },
      }),
      prisma.watchProgress.groupBy({
        by: ['videoId'],
        where: { videoId: { in: input.candidateIds } },
        _count: { videoId: true },
      }),
    ]);

    const savedSet = new Set(savedRows.map((r) => r.videoId));
    const progressMap = new Map(progressRows.map((p) => [p.videoId, p]));
    const watchCountMap = new Map(watchCountRows.map((w) => [w.videoId, w._count.videoId]));
    const videoById = new Map(videos.map((v) => [v.id, v]));

    const cards: VideoCardDto[] = [];
    for (const id of input.candidateIds) {
      const v = videoById.get(id);
      if (!v) continue;
      if (isBlockedByList(v.channelId, v.description, blocklist)) continue;
      if (
        !isStrictEducationalVideo({
          title: v.title,
          description: v.description,
          channelTitle: v.channelTitle,
        })
      ) {
        continue;
      }
      const meta = input.metaByVideoId.get(id);
      const prog = progressMap.get(id);
      const cardDescription =
        input.learnerScope === 'shs'
          ? sanitizeShsDescription(v.description).slice(0, 280)
          : sanitizeVideoText(v.description, 280);
      cards.push({
        id: v.id,
        title: v.title,
        description: cardDescription,
        channelId: v.channelId,
        channelTitle: v.channelTitle,
        durationSeconds: v.durationSeconds,
        thumbnailUrl: v.thumbnailUrl,
        publishedAt: v.publishedAt ? v.publishedAt.toISOString() : null,
        courseId: meta?.courseId ?? null,
        courseLabel: meta?.courseLabel ?? null,
        reason: meta?.reason ?? 'Curated for your workspace',
        sourceType: meta?.sourceType ?? 'curated',
        saved: savedSet.has(id),
        progressPercent: prog?.percent ?? 0,
        positionSeconds: prog?.positionSeconds ?? 0,
        completed: Boolean(prog?.completedAt),
        watchCount: watchCountMap.get(id) ?? 0,
      });
    }
    return cards;
  }

  async function syncSource(
    source: VideoSource,
    actorId?: string | null,
  ): Promise<{ syncedCount: number; error: string | null }> {
    const settings = await getAppSettings(prisma);
    if (!youtube.isConfigured()) {
      const msg = 'YouTube API key not configured';
      await prisma.videoSource.update({ where: { id: source.id }, data: { syncError: msg } });
      return { syncedCount: 0, error: msg };
    }

    try {
      let playlistId = source.kind === 'playlist' ? source.youtubeId : source.uploadsPlaylistId;
      let channelId = source.channelId;
      let channelTitle = source.channelTitle;

      if (source.kind === 'channel' && !playlistId) {
        const quota = await reserveYoutubeQuota({
          prisma,
          units: 1,
          kind: 'list',
          dailySearchBudget: settings.videoDailySearchBudget,
          dailyUnitCap,
          actorId,
        });
        if (!quota.allowed) {
          return { syncedCount: 0, error: 'Daily YouTube API quota reached' };
        }
        const parsed = parseYoutubeSourceInput(source.youtubeId, 'channel') ?? {
          id: source.youtubeId.startsWith('UC') ? source.youtubeId : undefined,
          handle: source.youtubeId.startsWith('@') ? source.youtubeId : undefined,
        };
        const info = await youtube.resolveChannel(parsed);
        if (!info || !info.uploadsPlaylistId) {
          const msg = 'Could not resolve channel uploads playlist';
          await prisma.videoSource.update({ where: { id: source.id }, data: { syncError: msg } });
          return { syncedCount: 0, error: msg };
        }
        playlistId = info.uploadsPlaylistId;
        channelId = info.channelId;
        channelTitle = info.title;
      }

      if (!playlistId) {
        return { syncedCount: 0, error: 'Missing playlist ID' };
      }

      const listQuota = await reserveYoutubeQuota({
        prisma,
        units: 2,
        kind: 'list',
        dailySearchBudget: settings.videoDailySearchBudget,
        dailyUnitCap,
        actorId,
      });
      if (!listQuota.allowed) {
        return { syncedCount: 0, error: 'Daily YouTube API quota reached' };
      }

      const { videoIds } = await youtube.listPlaylistVideoIds(playlistId, 2);
      let syncedIds: string[] = [];

      if (videoIds.length > 0) {
        const metaCalls = Math.ceil(videoIds.length / 50);
        const metaQuota = await reserveYoutubeQuota({
          prisma,
          units: metaCalls,
          kind: 'list',
          dailySearchBudget: settings.videoDailySearchBudget,
          dailyUnitCap,
          actorId,
        });
        if (!metaQuota.allowed) {
          return { syncedCount: 0, error: 'Daily YouTube API quota reached' };
        }
        const { videos } = await youtube.fetchVideosMetadata(videoIds);
        syncedIds = await upsertFilteredVideos(videos, {
          isSearchResult: false,
          minSeconds: settings.videoMinSeconds,
          maxSeconds: settings.videoMaxSeconds,
        });
      }

      await prisma.$transaction(async (tx) => {
        await tx.videoSourceItem.deleteMany({ where: { sourceId: source.id } });
        if (syncedIds.length > 0) {
          await tx.videoSourceItem.createMany({
            data: syncedIds.map((videoId, idx) => ({
              sourceId: source.id,
              videoId,
              position: idx,
            })),
            skipDuplicates: true,
          });
        }
        await tx.videoSource.update({
          where: { id: source.id },
          data: {
            ...(channelId ? { channelId } : {}),
            ...(channelTitle ? { channelTitle } : {}),
            ...(playlistId && source.kind === 'channel' ? { uploadsPlaylistId: playlistId } : {}),
            lastSyncedAt: new Date(),
            syncError: null,
          },
        });
      });

      return { syncedCount: syncedIds.length, error: null };
    } catch (err) {
      const msg = err instanceof Error ? err.message.slice(0, 400) : 'Sync failed';
      await prisma.videoSource.update({
        where: { id: source.id },
        data: { syncError: msg },
      });
      return { syncedCount: 0, error: msg };
    }
  }

  return {
    async getStudentFeed(userId: string, selectedCourseId?: string) {
      const { user, settings, enabled, courses, chips } = await getStudentCoursesAndContext(userId);
      const learnerScope = user.learnerType;

      if (!enabled) {
        return {
          enabled: false,
          learnerType: learnerScope,
          courses: chips,
          recommended: [] as VideoCardDto[],
          continueWatching: [] as VideoCardDto[],
          savedForLater: [] as VideoCardDto[],
          popular: [] as VideoCardDto[],
          notices: ['The Videos section is currently turned off by an administrator.'],
        };
      }

      if (courses.length === 0) {
        return {
          enabled: true,
          learnerType: learnerScope,
          courses: [],
          recommended: [] as VideoCardDto[],
          continueWatching: [] as VideoCardDto[],
          savedForLater: [] as VideoCardDto[],
          popular: [] as VideoCardDto[],
          notices: [],
        };
      }

      const activeCourses = selectedCourseId
        ? courses.filter((c) => c.id === selectedCourseId)
        : courses;
      if (selectedCourseId && activeCourses.length === 0) {
        throw new AppError('NOT_FOUND', 'Course or subject not found');
      }

      const notices: string[] = [];
      const metaByVideoId = new Map<
        string,
        {
          courseId: string | null;
          courseLabel: string | null;
          reason: string;
          sourceType: 'curated' | 'cache' | 'live';
        }
      >();
      const recommendedIds: string[] = [];

      const courseKeys = activeCourses.map((c) => normalizeCourseKey(c.name)).filter(Boolean);
      const subjectIds = activeCourses
        .map((c) => c.catalogueSubjectId)
        .filter((id): id is string => Boolean(id));

      // 1. Curated sources matching user's courses or SHS subjects/topics
      const curatedSources = await prisma.videoSource.findMany({
        where: {
          learnerScope,
          status: 'approved',
          ...(learnerScope === 'shs'
            ? {
                subjectId: {
                  in: subjectIds.length > 0 ? subjectIds : ['00000000-0000-0000-0000-000000000000'],
                },
              }
            : {
                OR: [
                  { courseKey: { in: courseKeys.length > 0 ? courseKeys : ['__none__'] } },
                  ...(subjectIds.length > 0 ? [{ subjectId: { in: subjectIds } }] : []),
                ],
              }),
        },
        include: {
          topic: { select: { title: true } },
          items: {
            orderBy: { position: 'asc' },
            take: 15,
            select: { videoId: true },
          },
        },
      });

      for (const src of curatedSources) {
        const matchedCourse = activeCourses.find((c) =>
          learnerScope === 'shs'
            ? c.catalogueSubjectId === src.subjectId
            : normalizeCourseKey(c.name) === src.courseKey,
        );
        const courseLabel = matchedCourse?.name ?? src.title;
        const reason = src.topic?.title
          ? `Topic: ${src.topic.title}`
          : learnerScope === 'shs'
            ? `Approved for ${courseLabel}`
            : `Matches your course: ${courseLabel}`;

        for (const item of src.items) {
          if (!metaByVideoId.has(item.videoId)) {
            metaByVideoId.set(item.videoId, {
              courseId: matchedCourse?.id ?? null,
              courseLabel,
              reason,
              sourceType: 'curated',
            });
            recommendedIds.push(item.videoId);
          }
        }
      }

      // 2. For University: check shared search cache & run live search backup if < 8 videos for selected/first course
      if (learnerScope === 'university') {
        const now = new Date();
        const cachedRows = await prisma.videoSearchCache.findMany({
          where: {
            learnerScope: 'university',
            courseKey: { in: courseKeys },
            expiresAt: { gt: now },
          },
          orderBy: { updatedAt: 'desc' },
          take: 12,
        });

        for (const row of cachedRows) {
          const matchedCourse = activeCourses.find(
            (c) => normalizeCourseKey(c.name) === row.courseKey,
          );
          const ids = Array.isArray(row.videoIdsJson) ? (row.videoIdsJson as string[]) : [];
          for (const vid of ids) {
            if (typeof vid === 'string' && !metaByVideoId.has(vid)) {
              metaByVideoId.set(vid, {
                courseId: matchedCourse?.id ?? null,
                courseLabel: matchedCourse?.name ?? row.courseKey,
                reason: `Matches your course: ${matchedCourse?.name ?? row.courseKey}`,
                sourceType: 'cache',
              });
              recommendedIds.push(vid);
            }
          }
        }

        // If fewer than 8 videos for the focused/primary course, run backup live search once
        const targetCourse = activeCourses[0];
        if (targetCourse && recommendedIds.length < 8) {
          const cKey = normalizeCourseKey(targetCourse.name);
          const queryText = [targetCourse.code, targetCourse.name, 'lecture tutorial']
            .filter(Boolean)
            .join(' ');
          const cacheKey = buildSearchCacheKey('university', cKey, normalizeCourseKey(queryText));
          const existing = await prisma.videoSearchCache.findUnique({ where: { cacheKey } });
          if (!existing || existing.expiresAt <= now) {
            await recordVideoCacheEvent(prisma, 'miss');
            const live = await runLiveSearchWithGuard({
              query: queryText,
              learnerScope: 'university',
              courseKey: cKey,
              subjectId: null,
              cacheKey,
              settings,
              actorId: userId,
            });
            if (live.notice && !notices.includes(live.notice)) notices.push(live.notice);
            for (const vid of live.videoIds) {
              if (!metaByVideoId.has(vid)) {
                metaByVideoId.set(vid, {
                  courseId: targetCourse.id,
                  courseLabel: targetCourse.name,
                  reason: `Matches your course: ${targetCourse.name}`,
                  sourceType: 'live',
                });
                recommendedIds.push(vid);
              }
            }
          }
        }
      }

      // 3. Continue watching (only videos allowed for this learnerScope)
      const inProgressRows = await prisma.watchProgress.findMany({
        where: {
          userId,
          completedAt: null,
          percent: { gt: 0, lt: 95 },
          ...(selectedCourseId ? { courseId: selectedCourseId } : {}),
        },
        orderBy: { lastWatchedAt: 'desc' },
        take: 12,
      });

      // 4. Saved for later
      const savedRows = await prisma.savedVideo.findMany({
        where: {
          userId,
          ...(selectedCourseId ? { courseId: selectedCourseId } : {}),
        },
        orderBy: { createdAt: 'desc' },
        take: 12,
      });

      const continueIds = inProgressRows.map((r) => r.videoId);
      const savedIds = savedRows.map((r) => r.videoId);

      for (const r of inProgressRows) {
        if (!metaByVideoId.has(r.videoId)) {
          const mc = courses.find((c) => c.id === r.courseId);
          metaByVideoId.set(r.videoId, {
            courseId: mc?.id ?? null,
            courseLabel: mc?.name ?? null,
            reason: mc ? `Continue in ${mc.name}` : 'Resume watching',
            sourceType: 'curated',
          });
        }
      }
      for (const r of savedRows) {
        if (!metaByVideoId.has(r.videoId)) {
          const mc = courses.find((c) => c.id === r.courseId);
          metaByVideoId.set(r.videoId, {
            courseId: mc?.id ?? null,
            courseLabel: mc?.name ?? null,
            reason: mc ? `Saved for ${mc.name}` : 'Saved for later',
            sourceType: 'curated',
          });
        }
      }

      // 5. Popular in your courses (most watched inside LearnSpace among candidate pool)
      const uniqueAllIds = Array.from(new Set([...recommendedIds, ...continueIds, ...savedIds]));
      const allCards = await hydrateVideoCards({
        userId,
        learnerScope,
        candidateIds: uniqueAllIds,
        metaByVideoId,
      });
      const cardMap = new Map(allCards.map((c) => [c.id, c]));

      const recommended = recommendedIds
        .map((id) => cardMap.get(id))
        .filter((c): c is VideoCardDto => Boolean(c))
        .slice(0, 24);
      const continueWatching = continueIds
        .map((id) => cardMap.get(id))
        .filter((c): c is VideoCardDto => Boolean(c));
      const savedForLater = savedIds
        .map((id) => cardMap.get(id))
        .filter((c): c is VideoCardDto => Boolean(c));
      const popular = [...recommended]
        .sort((a, b) => b.watchCount - a.watchCount)
        .filter((c) => c.watchCount > 0)
        .slice(0, 12);

      return {
        enabled: true,
        learnerType: learnerScope,
        courses: chips,
        recommended,
        continueWatching,
        savedForLater,
        popular,
        notices,
      };
    },

    async searchStudentVideos(userId: string, query: string, selectedCourseId?: string) {
      const { user, settings, enabled, courses } = await getStudentCoursesAndContext(userId);
      const learnerScope = user.learnerType;

      if (!enabled) {
        throw new AppError('FORBIDDEN', 'Videos are currently turned off by an administrator.');
      }

      const targetCourse = selectedCourseId
        ? courses.find((c) => c.id === selectedCourseId)
        : undefined;
      if (selectedCourseId && !targetCourse) {
        throw new AppError('NOT_FOUND', 'Course or subject not found');
      }

      const normalizedQ = normalizeCourseKey(query);
      if (normalizedQ.length < 2) {
        return { items: [] as VideoCardDto[], source: 'curated' as const, notice: null };
      }

      if (isUnsafeVideoQuery(query) || isEntertainmentQuery(query)) {
        return {
          items: [] as VideoCardDto[],
          source: 'curated' as const,
          notice: NO_EDUCATIONAL_VIDEOS_MESSAGE,
        };
      }

      // 1. SHS: Prioritize matching admin-approved videos, then serve cached / live open YouTube educational search
      if (learnerScope === 'shs') {
        const subjectIds = targetCourse?.catalogueSubjectId
          ? [targetCourse.catalogueSubjectId]
          : courses.map((c) => c.catalogueSubjectId).filter((id): id is string => Boolean(id));

        const approvedItems = await prisma.videoSourceItem.findMany({
          where: {
            source: {
              learnerScope: 'shs',
              status: 'approved',
              ...(subjectIds.length > 0 ? { subjectId: { in: subjectIds } } : {}),
            },
            video: {
              status: 'active',
              embeddable: true,
              OR: [
                { title: { contains: query.trim(), mode: 'insensitive' } },
                { description: { contains: query.trim(), mode: 'insensitive' } },
                { channelTitle: { contains: query.trim(), mode: 'insensitive' } },
              ],
            },
          },
          include: {
            source: { select: { subjectId: true, title: true } },
          },
          take: 12,
        });

        const metaMap = new Map<
          string,
          {
            courseId: string | null;
            courseLabel: string | null;
            reason: string;
            sourceType: 'curated' | 'cache' | 'live';
          }
        >();
        const mergedIds: string[] = [];
        for (const item of approvedItems) {
          if (!metaMap.has(item.videoId)) {
            const mc = courses.find((c) => c.catalogueSubjectId === item.source.subjectId);
            metaMap.set(item.videoId, {
              courseId: mc?.id ?? null,
              courseLabel: mc?.name ?? item.source.title,
              reason: `Recommended SHS source: ${item.source.title}`,
              sourceType: 'curated',
            });
            mergedIds.push(item.videoId);
          }
        }

        const scopeKey = targetCourse ? normalizeCourseKey(targetCourse.name) : 'shs-general';
        const shsSearchQuery = buildShsEducationalQuery(query, targetCourse?.name ?? null);
        const cacheKey = buildSearchCacheKey('shs', scopeKey, normalizedQ);
        const now = new Date();

        const cached = await prisma.videoSearchCache.findUnique({ where: { cacheKey } });
        if (cached && cached.expiresAt > now) {
          await recordVideoCacheEvent(prisma, 'hit');
          await prisma.videoSearchCache.update({
            where: { cacheKey },
            data: { hits: { increment: 1 } },
          });
          const cachedIds = Array.isArray(cached.videoIdsJson)
            ? (cached.videoIdsJson as string[])
            : [];
          for (const id of cachedIds) {
            if (!metaMap.has(id)) {
              metaMap.set(id, {
                courseId: targetCourse?.id ?? null,
                courseLabel: targetCourse?.name ?? null,
                reason: targetCourse
                  ? `SHS ${targetCourse.name} search: "${query.trim()}"`
                  : `SHS educational match: "${query.trim()}"`,
                sourceType: 'cache',
              });
              mergedIds.push(id);
            }
          }
          const items = await hydrateVideoCards({
            userId,
            learnerScope: 'shs',
            candidateIds: mergedIds,
            metaByVideoId: metaMap,
          });
          return { items, source: 'cache' as const, notice: null };
        }

        await recordVideoCacheEvent(prisma, 'miss');
        const live = await runLiveSearchWithGuard({
          query: shsSearchQuery,
          learnerScope: 'shs',
          courseKey: scopeKey,
          subjectId: targetCourse?.catalogueSubjectId ?? null,
          cacheKey,
          settings,
          actorId: userId,
        });

        for (const id of live.videoIds) {
          if (!metaMap.has(id)) {
            metaMap.set(id, {
              courseId: targetCourse?.id ?? null,
              courseLabel: targetCourse?.name ?? null,
              reason: targetCourse
                ? `SHS ${targetCourse.name} search: "${query.trim()}"`
                : `SHS educational match: "${query.trim()}"`,
              sourceType: 'live',
            });
            mergedIds.push(id);
          }
        }

        const items = await hydrateVideoCards({
          userId,
          learnerScope: 'shs',
          candidateIds: mergedIds,
          metaByVideoId: metaMap,
        });
        return {
          items,
          source: live.usedLive ? ('live' as const) : ('curated' as const),
          notice: live.notice,
        };
      }

      // 2. University: Shared DB cache first, then live search with quota guard
      const uniCourse = targetCourse ?? courses[0];
      const scopeKey = uniCourse ? normalizeCourseKey(uniCourse.name) : 'general';
      const combinedQuery = uniCourse
        ? `${uniCourse.code ? `${uniCourse.code} ` : ''}${uniCourse.name} ${query.trim()}`
        : query.trim();
      const cacheKey = buildSearchCacheKey('university', scopeKey, normalizedQ);
      const now = new Date();

      const cached = await prisma.videoSearchCache.findUnique({ where: { cacheKey } });
      if (cached && cached.expiresAt > now) {
        await recordVideoCacheEvent(prisma, 'hit');
        await prisma.videoSearchCache.update({
          where: { cacheKey },
          data: { hits: { increment: 1 } },
        });
        const cachedIds = Array.isArray(cached.videoIdsJson)
          ? (cached.videoIdsJson as string[])
          : [];
        const metaMap = new Map<
          string,
          {
            courseId: string | null;
            courseLabel: string | null;
            reason: string;
            sourceType: 'curated' | 'cache' | 'live';
          }
        >();
        for (const id of cachedIds) {
          metaMap.set(id, {
            courseId: uniCourse?.id ?? null,
            courseLabel: uniCourse?.name ?? null,
            reason: uniCourse
              ? `Matches your course: ${uniCourse.name}`
              : `Search match: "${query.trim()}"`,
            sourceType: 'cache',
          });
        }
        const items = await hydrateVideoCards({
          userId,
          learnerScope: 'university',
          candidateIds: cachedIds,
          metaByVideoId: metaMap,
        });
        return { items, source: 'cache' as const, notice: null };
      }

      await recordVideoCacheEvent(prisma, 'miss');
      const live = await runLiveSearchWithGuard({
        query: combinedQuery,
        learnerScope: 'university',
        courseKey: scopeKey,
        subjectId: null,
        cacheKey,
        settings,
        actorId: userId,
      });

      const metaMap = new Map<
        string,
        {
          courseId: string | null;
          courseLabel: string | null;
          reason: string;
          sourceType: 'curated' | 'cache' | 'live';
        }
      >();
      for (const id of live.videoIds) {
        metaMap.set(id, {
          courseId: uniCourse?.id ?? null,
          courseLabel: uniCourse?.name ?? null,
          reason: uniCourse
            ? `Matches your course: ${uniCourse.name}`
            : `Search match: "${query.trim()}"`,
          sourceType: 'live',
        });
      }

      const items = await hydrateVideoCards({
        userId,
        learnerScope: 'university',
        candidateIds: live.videoIds,
        metaByVideoId: metaMap,
      });
      return {
        items,
        source: live.usedLive ? ('live' as const) : ('curated' as const),
        notice: live.notice,
      };
    },

    async getVideoDetail(userId: string, videoId: string) {
      const { user, enabled, courses } = await getStudentCoursesAndContext(userId);
      if (!enabled) {
        throw new AppError('FORBIDDEN', 'Videos are currently turned off by an administrator.');
      }

      const video = await prisma.video.findUnique({ where: { id: videoId } });
      if (!video || video.status !== 'active' || !video.embeddable) {
        throw new AppError('NOT_FOUND', 'Video not found or unavailable');
      }

      const blocklist = await getBlocklist();
      if (isBlockedByList(video.channelId, video.description, blocklist)) {
        throw new AppError('NOT_FOUND', 'Video unavailable');
      }

      // SHS content safety: block inappropriate videos while allowing open educational YouTube search results
      if (
        !isStrictEducationalVideo({
          title: video.title,
          description: video.description,
          channelTitle: video.channelTitle,
        })
      ) {
        throw new AppError('NOT_FOUND', 'Video unavailable');
      }

      const [saved, progress, notes, sourceMatch] = await Promise.all([
        prisma.savedVideo.findUnique({
          where: { userId_videoId: { userId, videoId } },
          select: { id: true, courseId: true },
        }),
        prisma.watchProgress.findUnique({
          where: { userId_videoId: { userId, videoId } },
        }),
        prisma.videoNote.findMany({
          where: { userId, videoId },
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            noteId: true,
            timestampSeconds: true,
            body: true,
            createdAt: true,
          },
        }),
        prisma.videoSourceItem.findFirst({
          where: {
            videoId,
            source: { learnerScope: user.learnerType, status: 'approved' },
          },
          include: {
            source: { select: { courseKey: true, subjectId: true, title: true } },
          },
        }),
      ]);

      const matchedCourse =
        courses.find(
          (c) =>
            c.id === saved?.courseId ||
            c.id === progress?.courseId ||
            (sourceMatch?.source.subjectId &&
              c.catalogueSubjectId === sourceMatch.source.subjectId) ||
            (sourceMatch?.source.courseKey &&
              normalizeCourseKey(c.name) === sourceMatch.source.courseKey),
        ) ?? null;

      // Up next & More related educational videos (relevance-ranked, strictly filtered, deduplicated)
      const STOP_WORDS = new Set([
        'the',
        'and',
        'for',
        'with',
        'from',
        'that',
        'this',
        'into',
        'your',
        'about',
        'what',
        'how',
        'why',
        'part',
        'full',
        'intro',
        'introduction',
        'video',
        'class',
        'lesson',
        'tutorial',
        'explained',
        'lecture',
        'basics',
        'guide',
        'learn',
        'study',
      ]);
      const extractKeywords = (text: string): string[] =>
        Array.from(
          new Set(
            text
              .toLowerCase()
              .replace(/[^a-z0-9\s]/g, ' ')
              .split(/\s+/)
              .filter((w) => w.length >= 4 && !STOP_WORDS.has(w)),
          ),
        ).slice(0, 8);

      const titleKeywords = extractKeywords(video.title);
      const descKeywords = extractKeywords(video.description.slice(0, 400));

      const relatedSourceItems = prisma.videoSourceItem?.findMany
        ? await prisma.videoSourceItem.findMany({
            where: {
              videoId: { not: videoId },
              source: {
                learnerScope: user.learnerType,
                status: 'approved',
                ...(matchedCourse?.catalogueSubjectId
                  ? { subjectId: matchedCourse.catalogueSubjectId }
                  : matchedCourse
                    ? { courseKey: normalizeCourseKey(matchedCourse.name) }
                    : {}),
              },
            },
            orderBy: { position: 'asc' },
            take: 24,
            select: {
              videoId: true,
              source: { select: { title: true } },
              video: { select: { title: true, description: true } },
            },
          })
        : [];

      const keywordMatchedVideos =
        titleKeywords.length > 0 && prisma.video?.findMany
          ? await prisma.video.findMany({
              where: {
                id: { not: videoId },
                status: 'active',
                embeddable: true,
                OR: titleKeywords.slice(0, 5).map((kw) => ({
                  title: { contains: kw, mode: 'insensitive' as const },
                })),
              },
              take: 24,
              select: { id: true, title: true, description: true },
            })
          : [];

      const candidateScore = new Map<string, number>();
      const relatedMeta = new Map<
        string,
        {
          courseId: string | null;
          courseLabel: string | null;
          reason: string;
          sourceType: 'curated' | 'cache' | 'live';
        }
      >();

      const scoreText = (title: string, description: string): number => {
        const tLower = title.toLowerCase();
        const dLower = description.toLowerCase();
        let score = 0;
        for (const kw of titleKeywords) {
          if (tLower.includes(kw)) score += 4;
          else if (dLower.includes(kw)) score += 2;
        }
        for (const kw of descKeywords) {
          if (tLower.includes(kw)) score += 1.5;
        }
        return score;
      };

      for (const item of relatedSourceItems) {
        if (!relatedMeta.has(item.videoId)) {
          relatedMeta.set(item.videoId, {
            courseId: matchedCourse?.id ?? null,
            courseLabel: matchedCourse?.name ?? item.source.title,
            reason: matchedCourse ? `Related in ${matchedCourse.name}` : item.source.title,
            sourceType: 'curated',
          });
          candidateScore.set(
            item.videoId,
            6 + scoreText(item.video?.title ?? '', item.video?.description ?? ''),
          );
        }
      }

      for (const kv of keywordMatchedVideos) {
        if (!relatedMeta.has(kv.id)) {
          relatedMeta.set(kv.id, {
            courseId: matchedCourse?.id ?? null,
            courseLabel: matchedCourse?.name ?? null,
            reason: 'Related educational topic',
            sourceType: 'cache',
          });
          candidateScore.set(kv.id, scoreText(kv.title, kv.description));
        }
      }

      const relatedIds = Array.from(candidateScore.entries())
        .sort((a, b) => b[1] - a[1])
        .map(([id]) => id)
        .slice(0, 24);

      const relatedCards = await hydrateVideoCards({
        userId,
        learnerScope: user.learnerType,
        candidateIds: relatedIds,
        metaByVideoId: relatedMeta,
      });

      const communityId =
        (matchedCourse as { communityId?: string | null } | null)?.communityId ?? null;
      const communityQuestions =
        communityId && prisma.communityPost?.findMany
          ? await prisma.communityPost
              .findMany({
                where: {
                  communityId,
                  hidden: false,
                  type: 'question',
                },
                orderBy: { createdAt: 'desc' },
                take: 6,
                include: {
                  author: { select: { name: true } },
                  _count: { select: { replies: true } },
                },
              })
              .then((rows) =>
                rows.map((r) => ({
                  id: r.id,
                  communityId,
                  title: r.title,
                  status: r.status,
                  replyCount: r._count?.replies ?? 0,
                  authorName: r.author?.name ?? 'Student',
                  createdAt: r.createdAt.toISOString(),
                })),
              )
              .catch(() => [])
          : [];

      return {
        video: {
          id: video.id,
          title: video.title,
          description:
            user.learnerType === 'shs'
              ? sanitizeShsDescription(video.description)
              : video.description,
          channelId: video.channelId,
          channelTitle: video.channelTitle,
          durationSeconds: video.durationSeconds,
          thumbnailUrl: video.thumbnailUrl,
          publishedAt: video.publishedAt ? video.publishedAt.toISOString() : null,
          youtubeWatchUrl:
            user.learnerType === 'shs' ? null : `https://www.youtube.com/watch?v=${video.id}`,
        },
        matchedCourse: matchedCourse
          ? {
              id: matchedCourse.id,
              name: matchedCourse.name,
              code: matchedCourse.code,
              communityId,
            }
          : null,
        saved: Boolean(saved),
        progress: progress
          ? {
              positionSeconds: progress.positionSeconds,
              durationSeconds: progress.durationSeconds,
              percent: progress.percent,
              watchedSeconds: progress.watchedSeconds,
              completedAt: progress.completedAt ? progress.completedAt.toISOString() : null,
            }
          : {
              positionSeconds: 0,
              durationSeconds: video.durationSeconds,
              percent: 0,
              watchedSeconds: 0,
              completedAt: null,
            },
        notes,
        upNext: relatedCards.slice(0, 6),
        moreForCourse: relatedCards.slice(6, 12),
        communityQuestions,
        learnerType: user.learnerType,
      };
    },

    async recordEmbedError(userId: string, videoId: string, errorCode: number) {
      logger.warn({ userId, videoId, errorCode }, 'YouTube embed playback error');
      const [user, video] = await Promise.all([
        prisma.user.findUnique({ where: { id: userId }, select: { learnerType: true } }),
        prisma.video.findUnique({ where: { id: videoId }, select: { id: true, embeddable: true } }),
      ]);
      if (!user || !video) return { flagged: false };

      const isEmbedBlocked =
        errorCode === 101 || errorCode === 150 || errorCode === 153 || errorCode === 100;
      if (!isEmbedBlocked) return { flagged: false };

      if (errorCode === 101 || errorCode === 150) {
        await prisma.video
          .update({
            where: { id: videoId },
            data: { embeddable: false },
          })
          .catch(() => undefined);
      }

      await prisma.videoReport
        .create({
          data: {
            userId,
            videoId,
            reason: 'broken',
            details: `Auto-flagged: YouTube player error code ${errorCode}`,
            learnerScope: user.learnerType,
          },
        })
        .catch(() => undefined);

      return { flagged: true };
    },

    async updateProgress(
      userId: string,
      videoId: string,
      input: {
        courseId?: string | null;
        positionSeconds: number;
        durationSeconds: number;
        deltaWatchedSeconds: number;
      },
    ) {
      const video = await prisma.video.findUnique({
        where: { id: videoId },
        select: { id: true, durationSeconds: true, status: true },
      });
      if (!video || video.status !== 'active') {
        throw new AppError('NOT_FOUND', 'Video not found');
      }

      const dur = Math.max(1, input.durationSeconds || video.durationSeconds || 1);
      const pos = Math.min(dur, Math.max(0, input.positionSeconds));
      const percent = Math.min(100, Math.max(0, Math.round((pos / dur) * 100)));
      const completedAt = percent >= 90 ? new Date() : null;

      const existing = await prisma.watchProgress.findUnique({
        where: { userId_videoId: { userId, videoId } },
      });

      const saved = await prisma.watchProgress.upsert({
        where: { userId_videoId: { userId, videoId } },
        create: {
          userId,
          videoId,
          courseId: input.courseId ?? null,
          positionSeconds: pos,
          durationSeconds: dur,
          percent,
          watchedSeconds: input.deltaWatchedSeconds,
          completedAt,
          lastWatchedAt: new Date(),
        },
        update: {
          ...(input.courseId !== undefined ? { courseId: input.courseId } : {}),
          positionSeconds: pos,
          durationSeconds: dur,
          percent: Math.max(existing?.percent ?? 0, percent),
          watchedSeconds: { increment: input.deltaWatchedSeconds },
          completedAt: existing?.completedAt ?? completedAt,
          lastWatchedAt: new Date(),
        },
      });

      if (input.deltaWatchedSeconds >= 10) {
        const now = new Date();
        await prisma.studySession
          .create({
            data: {
              userId,
              courseId: saved.courseId,
              kind: 'focus',
              source: 'video',
              startedAt: new Date(now.getTime() - input.deltaWatchedSeconds * 1000),
              durationSeconds: input.deltaWatchedSeconds,
            },
          })
          .catch(() => undefined);
      }

      return saved;
    },

    async setSavedVideo(userId: string, videoId: string, save: boolean, courseId?: string | null) {
      if (!save) {
        await prisma.savedVideo.deleteMany({ where: { userId, videoId } });
        return { saved: false };
      }
      const video = await prisma.video.findUnique({
        where: { id: videoId },
        select: { id: true, status: true },
      });
      if (!video || video.status !== 'active') {
        throw new AppError('NOT_FOUND', 'Video not found');
      }
      await prisma.savedVideo.upsert({
        where: { userId_videoId: { userId, videoId } },
        create: { userId, videoId, courseId: courseId ?? null },
        update: { ...(courseId !== undefined ? { courseId } : {}) },
      });
      return { saved: true };
    },

    async createVideoNote(
      userId: string,
      videoId: string,
      input: { courseId?: string | null; timestampSeconds?: number | null; body: string },
    ) {
      const video = await prisma.video.findUnique({
        where: { id: videoId },
        select: { id: true, title: true, status: true },
      });
      if (!video || video.status !== 'active') {
        throw new AppError('NOT_FOUND', 'Video not found');
      }

      const existingLink = await prisma.videoNote.findFirst({
        where: { userId, videoId },
        select: { noteId: true },
      });

      const prefix =
        input.timestampSeconds !== null && input.timestampSeconds !== undefined
          ? `[${formatTimestamp(input.timestampSeconds)}] `
          : '';
      const line = `${prefix}${input.body.trim()}`;

      let noteId = existingLink?.noteId;
      if (noteId) {
        const existingNote = await prisma.note.findFirst({
          where: { id: noteId, userId },
          select: { id: true, body: true },
        });
        if (existingNote) {
          await prisma.note.update({
            where: { id: existingNote.id },
            data: {
              body: existingNote.body ? `${existingNote.body}\n\n${line}` : line,
              ...(input.courseId ? { courseId: input.courseId } : {}),
            },
          });
        } else {
          noteId = undefined;
        }
      }

      if (!noteId) {
        const createdNote = await prisma.note.create({
          data: {
            userId,
            courseId: input.courseId ?? null,
            title: `Video Notes: ${video.title}`.slice(0, 200),
            body: line,
          },
          select: { id: true },
        });
        noteId = createdNote.id;
      }

      return prisma.videoNote.create({
        data: {
          userId,
          videoId,
          noteId,
          timestampSeconds: input.timestampSeconds ?? null,
          body: input.body.trim(),
        },
      });
    },

    async updateVideoNote(
      userId: string,
      noteEntryId: string,
      input: { timestampSeconds?: number | null; body: string },
    ) {
      const existing = await prisma.videoNote.findFirst({
        where: { id: noteEntryId, userId },
      });
      if (!existing) throw new AppError('NOT_FOUND', 'Video note not found');

      return prisma.videoNote.update({
        where: { id: noteEntryId },
        data: {
          body: input.body.trim(),
          ...(input.timestampSeconds !== undefined
            ? { timestampSeconds: input.timestampSeconds }
            : {}),
        },
      });
    },

    async deleteVideoNote(userId: string, noteEntryId: string) {
      const deleted = await prisma.videoNote.deleteMany({
        where: { id: noteEntryId, userId },
      });
      if (deleted.count === 0) throw new AppError('NOT_FOUND', 'Video note not found');
      return { deleted: true };
    },

    async shareVideoToGroup(userId: string, videoId: string, groupId: string, caption?: string) {
      const [video, membership] = await Promise.all([
        prisma.video.findUnique({
          where: { id: videoId },
          select: { id: true, title: true, channelTitle: true, status: true },
        }),
        prisma.studyGroupMember.findUnique({
          where: { groupId_userId: { groupId, userId } },
          include: { group: { select: { id: true, communityId: true, name: true } } },
        }),
      ]);

      if (!video || video.status !== 'active') throw new AppError('NOT_FOUND', 'Video not found');
      if (!membership)
        throw new AppError('FORBIDDEN', 'You must join this study group to share here.');

      return prisma.sharedResource.create({
        data: {
          communityId: membership.group.communityId,
          groupId,
          authorId: userId,
          sourceType: 'video',
          title: video.title.slice(0, 200),
          url: `/community/videos/${video.id}`,
          sourceDomain: 'learnspace.app',
          description: (caption?.trim() || `Shared video by ${video.channelTitle}`).slice(0, 600),
        },
      });
    },

    async reportVideo(
      userId: string,
      videoId: string,
      input: { reason: VideoReportReason; details?: string },
    ) {
      const [user, video] = await Promise.all([
        prisma.user.findUnique({ where: { id: userId }, select: { learnerType: true } }),
        prisma.video.findUnique({ where: { id: videoId }, select: { id: true } }),
      ]);
      if (!user) throw new AppError('UNAUTHENTICATED');
      if (!video) throw new AppError('NOT_FOUND', 'Video not found');

      return prisma.videoReport.create({
        data: {
          userId,
          videoId,
          reason: input.reason,
          details: input.details?.trim() || null,
          learnerScope: user.learnerType,
        },
      });
    },

    async suggestSource(
      userId: string,
      input: {
        kind: 'channel' | 'playlist';
        youtubeInput: string;
        title?: string;
        courseId?: string;
        note?: string;
      },
    ) {
      const user = await prisma.user.findUnique({
        where: { id: userId },
        select: { learnerType: true },
      });
      if (!user) throw new AppError('UNAUTHENTICATED');

      const rawInput = input.youtubeInput.trim();
      if (/^[a-z]+:\/\//i.test(rawInput)) {
        try {
          const parsedUrl = new URL(rawInput);
          const host = parsedUrl.hostname.toLowerCase().replace(/^www\./, '');
          const isYoutubeHost =
            host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtu.be';
          if (parsedUrl.protocol !== 'https:' || !isYoutubeHost) {
            throw new AppError(
              'VALIDATION_ERROR',
              'Only https://youtube.com or https://youtu.be links are allowed.',
            );
          }
        } catch (err) {
          if (err instanceof AppError) throw err;
          throw new AppError(
            'VALIDATION_ERROR',
            `Please enter a valid YouTube ${input.kind} link or ID.`,
          );
        }
      }

      const parsed = parseYoutubeSourceInput(rawInput, input.kind);
      if (!parsed) {
        throw new AppError(
          'VALIDATION_ERROR',
          `Please enter a valid YouTube ${input.kind} link or ID.`,
        );
      }
      const youtubeId = (parsed.id ?? parsed.handle ?? rawInput).slice(0, 80);

      // Rate limit: max 5 channel/playlist suggestions per student per 24 hours.
      const dayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
      const recentCount = await prisma.videoSource.count({
        where: {
          addedById: userId,
          suggestedByStudent: true,
          createdAt: { gte: dayAgo },
        },
      });
      if (recentCount >= 5) {
        throw new AppError(
          'RATE_LIMITED',
          'You have reached the daily limit of 5 video suggestions. Please try again tomorrow.',
        );
      }

      // Duplicate check: one suggestion per link per student.
      const duplicate = await prisma.videoSource.findFirst({
        where: {
          addedById: userId,
          suggestedByStudent: true,
          youtubeId,
        },
        select: { id: true },
      });
      if (duplicate) {
        throw new AppError('CONFLICT', 'You have already suggested this channel or playlist.');
      }

      let courseKey: string | null = null;
      let courseCode: string | null = null;
      let subjectId: string | null = null;
      let targetType: 'course_key' | 'subject' =
        user.learnerType === 'shs' ? 'subject' : 'course_key';

      if (input.courseId) {
        const course = await prisma.course.findFirst({
          where: { id: input.courseId, userId },
          select: { name: true, code: true, catalogueSubjectId: true },
        });
        if (course) {
          if (user.learnerType === 'shs' && course.catalogueSubjectId) {
            targetType = 'subject';
            subjectId = course.catalogueSubjectId;
          } else {
            targetType = 'course_key';
            courseKey = normalizeCourseKey(course.name);
            courseCode = course.code;
          }
        }
      }

      const titleBase = sanitizeVideoText(input.title || youtubeId, 200);
      const noteText = input.note ? sanitizeVideoText(input.note, 200) : '';
      const finalTitle = noteText ? `${titleBase} — ${noteText}`.slice(0, 240) : titleBase;

      return prisma.videoSource.create({
        data: {
          kind: input.kind,
          youtubeId,
          title: finalTitle,
          learnerScope: user.learnerType,
          targetType,
          courseKey,
          courseCode,
          subjectId,
          status: 'pending',
          suggestedByStudent: true,
          addedById: userId,
        },
      });
    },

    async askAwalAboutVideo(
      userId: string,
      videoId: string,
      input: { question: string; pastedNotes?: string },
    ) {
      const detail = await this.getVideoDetail(userId, videoId);
      const studentNotesText = [
        ...detail.notes.map(
          (n) =>
            `${n.timestampSeconds !== null ? `[${formatTimestamp(n.timestampSeconds)}] ` : ''}${n.body}`,
        ),
        input.pastedNotes?.trim() ?? '',
      ]
        .filter(Boolean)
        .join('\n');

      const honestyPrefix =
        'Note: I cannot watch or listen to videos directly. I am answering using only the video title, description, and the notes you wrote or pasted.';

      if (!llm || !llm.isConfigured()) {
        return {
          answer: `${honestyPrefix}\n\n**Video:** ${detail.video.title} (${detail.video.channelTitle})\n\n${
            detail.video.description
              ? `**From the description:** ${detail.video.description.slice(0, 500)}`
              : 'No description is available for this video.'
          }${
            studentNotesText
              ? `\n\n**From your notes:** ${studentNotesText.slice(0, 500)}`
              : '\n\nAdd or paste notes from the video if you want me to explain specific parts you saw.'
          }`,
        };
      }

      const systemPrompt = [
        'You are AWAL, a helpful academic tutor in LearnSpace.',
        'CRITICAL HONESTY RULE: You CANNOT watch videos, hear audio, or see frames. You only have access to the video title, description, and notes the student wrote or pasted.',
        'Always make this limitation clear in one brief sentence when relevant, and NEVER claim to have watched the video or invent details not present in the provided title, description, or notes.',
      ].join(' ');

      const userContent = [
        `Video Title: ${detail.video.title}`,
        `Channel: ${detail.video.channelTitle}`,
        `Description: ${detail.video.description || '(none)'}`,
        `Student Notes: ${studentNotesText || '(none provided)'}`,
        `Student Question: ${input.question}`,
      ].join('\n\n');

      const reply = await llm.generateText(userContent, {
        systemPrompt,
        maxOutputTokens: 700,
        temperature: 0.3,
      });

      return { answer: reply.text };
    },

    // =========================================================================
    // ADMIN OPERATIONS
    // =========================================================================

    async getAdminOverview() {
      const settings = await getAppSettings(prisma);
      const day = getYoutubeQuotaDay();
      const [
        todayUsage,
        recentUsage,
        sourcesCount,
        pendingCount,
        openReportsCount,
        activeVideosCount,
      ] = await Promise.all([
        prisma.videoApiUsageDaily.findUnique({ where: { day } }),
        prisma.videoApiUsageDaily.findMany({ orderBy: { day: 'desc' }, take: 7 }),
        prisma.videoSource.count({ where: { status: 'approved' } }),
        prisma.videoSource.count({ where: { status: 'pending' } }),
        prisma.videoReport.count({ where: { status: 'open' } }),
        prisma.video.count({ where: { status: 'active' } }),
      ]);

      const hits = todayUsage?.cacheHits ?? 0;
      const misses = todayUsage?.cacheMisses ?? 0;
      const cacheHitRate = hits + misses > 0 ? Math.round((hits / (hits + misses)) * 100) : 100;
      const budget = Math.max(1, settings.videoDailySearchBudget);
      const searchPct = Math.round(((todayUsage?.searchCalls ?? 0) / budget) * 100);
      const unitPct = Math.round(((todayUsage?.unitsUsed ?? 0) / dailyUnitCap) * 100);

      return {
        youtubeConfigured: youtube.isConfigured(),
        day,
        today: {
          unitsUsed: todayUsage?.unitsUsed ?? 0,
          dailyUnitCap,
          unitPct,
          searchCalls: todayUsage?.searchCalls ?? 0,
          dailySearchBudget: settings.videoDailySearchBudget,
          searchPct,
          listCalls: todayUsage?.listCalls ?? 0,
          cacheHits: hits,
          cacheMisses: misses,
          cacheHitRate,
          errors: todayUsage?.errors ?? 0,
          warned80: Boolean(todayUsage?.warned80At) || searchPct >= 80 || unitPct >= 80,
        },
        recentUsage,
        counts: {
          approvedSources: sourcesCount,
          pendingSources: pendingCount,
          openReports: openReportsCount,
          activeVideos: activeVideosCount,
        },
        settings: {
          featureVideosUniversity: settings.featureVideosUniversity,
          featureVideosShs: settings.featureVideosShs,
          videoDailySearchBudget: settings.videoDailySearchBudget,
          videoSearchCacheDays: settings.videoSearchCacheDays,
          videoMinSeconds: settings.videoMinSeconds,
          videoMaxSeconds: settings.videoMaxSeconds,
        },
      };
    },

    async listAdminSources(status?: string) {
      return prisma.videoSource.findMany({
        where: status ? { status: status as 'pending' | 'approved' | 'blocked' } : undefined,
        include: {
          subject: { select: { id: true, name: true, code: true } },
          topic: { select: { id: true, title: true } },
          _count: { select: { items: true } },
        },
        orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
        take: 150,
      });
    },

    async createAdminSource(
      actorId: string,
      input: {
        kind: 'channel' | 'playlist';
        youtubeInput: string;
        title?: string;
        learnerScope: 'university' | 'shs';
        targetType: 'course_key' | 'subject' | 'subject_topic';
        courseKey?: string;
        courseCode?: string;
        subjectId?: string;
        topicId?: string;
        status: 'pending' | 'approved' | 'blocked';
      },
      ip?: string,
    ) {
      const parsed = parseYoutubeSourceInput(input.youtubeInput, input.kind);
      if (!parsed) {
        throw new AppError('VALIDATION_ERROR', `Invalid YouTube ${input.kind} URL or ID.`);
      }

      let youtubeId = parsed.id ?? parsed.handle ?? input.youtubeInput.trim();
      let title = sanitizeVideoText(input.title || youtubeId, 240);
      let channelId: string | null = null;
      let channelTitle: string | null = null;
      let uploadsPlaylistId: string | null = null;

      if (youtube.isConfigured()) {
        try {
          if (input.kind === 'channel') {
            const info = await youtube.resolveChannel(parsed);
            if (info) {
              youtubeId = info.channelId;
              channelId = info.channelId;
              channelTitle = info.title;
              uploadsPlaylistId = info.uploadsPlaylistId;
              if (!input.title) title = info.title;
            }
          } else if (parsed.id) {
            const info = await youtube.resolvePlaylist(parsed.id);
            if (info) {
              youtubeId = info.playlistId;
              channelId = info.channelId;
              channelTitle = info.channelTitle;
              if (!input.title) title = info.title;
            }
          }
        } catch (err) {
          logger.warn({ err }, 'Could not pre-resolve YouTube source metadata');
        }
      }

      const normalizedKey = input.courseKey ? normalizeCourseKey(input.courseKey) : null;
      const created = await prisma.videoSource.create({
        data: {
          kind: input.kind,
          youtubeId: youtubeId.slice(0, 80),
          title,
          channelId,
          channelTitle,
          uploadsPlaylistId,
          learnerScope: input.learnerScope,
          targetType: input.targetType,
          courseKey: normalizedKey,
          courseCode: input.courseCode?.trim() || null,
          subjectId: input.subjectId ?? null,
          topicId: input.topicId ?? null,
          status: input.status,
          addedById: actorId,
          approvedById: input.status === 'approved' ? actorId : null,
        },
      });

      await recordAuditLog(prisma, {
        actorId,
        action: 'videos.source_created',
        targetType: 'video_source',
        targetId: created.id,
        after: { kind: created.kind, youtubeId: created.youtubeId, status: created.status },
        ip,
      });

      if (created.status === 'approved' && youtube.isConfigured()) {
        void syncSource(created, actorId);
      }
      return created;
    },

    async updateAdminSourceStatus(
      actorId: string,
      sourceId: string,
      status: 'pending' | 'approved' | 'blocked',
      ip?: string,
    ) {
      const existing = await prisma.videoSource.findUnique({ where: { id: sourceId } });
      if (!existing) throw new AppError('NOT_FOUND', 'Video source not found');

      const updated = await prisma.videoSource.update({
        where: { id: sourceId },
        data: {
          status,
          approvedById: status === 'approved' ? actorId : existing.approvedById,
        },
      });

      if (status === 'blocked' && existing.channelId) {
        await prisma.videoBlocklist.upsert({
          where: { kind_value: { kind: 'channel', value: existing.channelId } },
          create: {
            kind: 'channel',
            value: existing.channelId,
            reason: `Blocked source ${existing.title}`,
            createdById: actorId,
          },
          update: {},
        });
      }

      await recordAuditLog(prisma, {
        actorId,
        action: 'videos.source_status_updated',
        targetType: 'video_source',
        targetId: sourceId,
        before: { status: existing.status },
        after: { status },
        ip,
      });

      if (status === 'approved' && youtube.isConfigured()) {
        void syncSource(updated, actorId);
      }
      return updated;
    },

    async syncAdminSource(actorId: string, sourceId: string, ip?: string) {
      const source = await prisma.videoSource.findUnique({ where: { id: sourceId } });
      if (!source) throw new AppError('NOT_FOUND', 'Video source not found');
      const result = await syncSource(source, actorId);
      await recordAuditLog(prisma, {
        actorId,
        action: 'videos.source_synced',
        targetType: 'video_source',
        targetId: sourceId,
        metadata: result,
        ip,
      });
      return result;
    },

    async listAdminReports(status?: string) {
      return prisma.videoReport.findMany({
        where: status ? { status: status as 'open' | 'dismissed' | 'actioned' } : undefined,
        include: {
          video: {
            select: {
              id: true,
              title: true,
              channelId: true,
              channelTitle: true,
              status: true,
              thumbnailUrl: true,
            },
          },
          user: { select: { id: true, name: true, email: true, learnerType: true } },
        },
        orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
        take: 100,
      });
    },

    async resolveAdminReport(
      actorId: string,
      reportId: string,
      input: { action: 'dismiss' | 'hide_video' | 'block_channel'; reason?: string },
      ip?: string,
    ) {
      const report = await prisma.videoReport.findUnique({
        where: { id: reportId },
        include: { video: { select: { id: true, channelId: true, channelTitle: true } } },
      });
      if (!report) throw new AppError('NOT_FOUND', 'Report not found');

      if (input.action === 'hide_video') {
        await prisma.video.update({
          where: { id: report.videoId },
          data: {
            status: 'hidden',
            hiddenReason: input.reason?.trim() || `Hidden via report (${report.reason})`,
            hiddenById: actorId,
          },
        });
      } else if (input.action === 'block_channel') {
        await prisma.video.update({
          where: { id: report.videoId },
          data: {
            status: 'hidden',
            hiddenReason: input.reason?.trim() || 'Channel blocked by admin',
            hiddenById: actorId,
          },
        });
        await prisma.videoBlocklist.upsert({
          where: { kind_value: { kind: 'channel', value: report.video.channelId } },
          create: {
            kind: 'channel',
            value: report.video.channelId,
            reason: input.reason?.trim() || `Blocked from report on ${report.video.channelTitle}`,
            createdById: actorId,
          },
          update: {},
        });
      }

      const updated = await prisma.videoReport.update({
        where: { id: reportId },
        data: {
          status: input.action === 'dismiss' ? 'dismissed' : 'actioned',
          resolvedById: actorId,
          resolvedAt: new Date(),
        },
      });

      await recordAuditLog(prisma, {
        actorId,
        action: 'videos.report_resolved',
        targetType: 'video_report',
        targetId: reportId,
        metadata: { action: input.action, videoId: report.videoId },
        ip,
      });
      return updated;
    },

    async setVideoHidden(
      actorId: string,
      videoId: string,
      hidden: boolean,
      reason?: string,
      ip?: string,
    ) {
      const video = await prisma.video.findUnique({ where: { id: videoId } });
      if (!video) throw new AppError('NOT_FOUND', 'Video not found');

      const updated = await prisma.video.update({
        where: { id: videoId },
        data: {
          status: hidden ? 'hidden' : 'active',
          hiddenReason: hidden ? reason?.trim() || 'Hidden by administrator' : null,
          hiddenById: hidden ? actorId : null,
        },
      });

      await recordAuditLog(prisma, {
        actorId,
        action: hidden ? 'videos.video_hidden' : 'videos.video_unhidden',
        targetType: 'video',
        targetId: videoId,
        reason: reason ?? null,
        ip,
      });
      return updated;
    },

    async listBlocklist() {
      return getBlocklist();
    },

    async addBlocklistEntry(
      actorId: string,
      input: { kind: 'channel' | 'domain'; value: string; reason?: string },
      ip?: string,
    ) {
      const normalized = input.value
        .trim()
        .toLowerCase()
        .replace(/^www\./, '');
      const created = await prisma.videoBlocklist.upsert({
        where: { kind_value: { kind: input.kind, value: normalized } },
        create: {
          kind: input.kind,
          value: normalized,
          reason: input.reason?.trim() || null,
          createdById: actorId,
        },
        update: { reason: input.reason?.trim() || null },
      });

      await recordAuditLog(prisma, {
        actorId,
        action: 'videos.blocklist_added',
        targetType: 'video_blocklist',
        targetId: created.id,
        after: { kind: input.kind, value: normalized },
        ip,
      });
      return created;
    },

    async removeBlocklistEntry(actorId: string, id: string, ip?: string) {
      const existing = await prisma.videoBlocklist.findUnique({ where: { id } });
      if (!existing) throw new AppError('NOT_FOUND', 'Blocklist entry not found');
      await prisma.videoBlocklist.delete({ where: { id } });
      await recordAuditLog(prisma, {
        actorId,
        action: 'videos.blocklist_removed',
        targetType: 'video_blocklist',
        targetId: id,
        before: { kind: existing.kind, value: existing.value },
        ip,
      });
      return { deleted: true };
    },

    async getCoverageAndPopular() {
      const [shsSubjects, approvedShs, popularCourses, approvedUni, mostWatchedRows] =
        await Promise.all([
          prisma.subjectCatalogue.findMany({
            where: { active: true },
            select: { id: true, name: true, code: true },
            orderBy: { name: 'asc' },
          }),
          prisma.videoSource.findMany({
            where: { learnerScope: 'shs', status: 'approved', subjectId: { not: null } },
            select: { subjectId: true },
          }),
          prisma.course.groupBy({
            by: ['name'],
            where: { type: 'course', archivedAt: null },
            _count: { name: true },
            orderBy: { _count: { name: 'desc' } },
            take: 30,
          }),
          prisma.videoSource.findMany({
            where: { learnerScope: 'university', status: 'approved', courseKey: { not: null } },
            select: { courseKey: true },
          }),
          prisma.watchProgress.groupBy({
            by: ['videoId'],
            _count: { videoId: true },
            _sum: { watchedSeconds: true },
            orderBy: { _count: { videoId: 'desc' } },
            take: 15,
          }),
        ]);

      const shsCovered = new Set(approvedShs.map((s) => s.subjectId));
      const uniCovered = new Set(approvedUni.map((u) => u.courseKey));

      const missingShsSubjects = shsSubjects.filter((s) => !shsCovered.has(s.id));
      const missingUniCourses = popularCourses
        .filter((c) => !uniCovered.has(normalizeCourseKey(c.name)))
        .map((c) => ({
          name: c.name,
          courseKey: normalizeCourseKey(c.name),
          studentCount: c._count.name,
        }));

      const topVideoIds = mostWatchedRows.map((r) => r.videoId);
      const topVideos = topVideoIds.length
        ? await prisma.video.findMany({
            where: { id: { in: topVideoIds } },
            select: { id: true, title: true, channelTitle: true, status: true, thumbnailUrl: true },
          })
        : [];
      const topVideoMap = new Map(topVideos.map((v) => [v.id, v]));

      const mostWatched = mostWatchedRows
        .map((r) => {
          const v = topVideoMap.get(r.videoId);
          if (!v) return null;
          return {
            ...v,
            watchers: r._count.videoId,
            totalWatchedSeconds: r._sum.watchedSeconds ?? 0,
          };
        })
        .filter((x): x is NonNullable<typeof x> => Boolean(x));

      return {
        missingShsSubjects,
        missingUniCourses,
        mostWatched,
      };
    },

    async updateVideoSettings(
      actorId: string,
      patch: {
        featureVideosUniversity?: boolean;
        featureVideosShs?: boolean;
        videoDailySearchBudget?: number;
        videoSearchCacheDays?: number;
        videoMinSeconds?: number;
        videoMaxSeconds?: number;
      },
      ip?: string,
    ) {
      const before = await getAppSettings(prisma);
      const updated = await prisma.appSettings.update({
        where: { id: 'global' },
        data: patch,
      });
      invalidateAppSettingsCache();

      await recordAuditLog(prisma, {
        actorId,
        action: 'videos.settings_updated',
        targetType: 'app_settings',
        targetId: 'global',
        before: {
          featureVideosUniversity: before.featureVideosUniversity,
          featureVideosShs: before.featureVideosShs,
          videoDailySearchBudget: before.videoDailySearchBudget,
          videoSearchCacheDays: before.videoSearchCacheDays,
          videoMinSeconds: before.videoMinSeconds,
          videoMaxSeconds: before.videoMaxSeconds,
        },
        after: patch,
        ip,
      });
      return updated;
    },
  };
}

export type VideosService = ReturnType<typeof createVideosService>;
