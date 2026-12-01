import { Router } from 'express';
import type { Env } from '../../config/env';
import { requireAuth, requireVerifiedEmail } from '../../middleware/auth';
import { createRateLimiter } from '../../middleware/rateLimit';
import { asyncHandler, validate } from '../../middleware/validate';
import {
  askAwalVideoSchema,
  createVideoNoteSchema,
  embedErrorSchema,
  feedQuerySchema,
  reportVideoSchema,
  saveVideoSchema,
  searchVideosQuerySchema,
  shareVideoSchema,
  suggestSourceSchema,
  updateProgressSchema,
  updateVideoNoteSchema,
  videoIdParamSchema,
  videoNoteIdParamSchema,
} from './videos.schemas';
import type { VideosService } from './videos.service';

export interface VideosRouterDeps {
  videos: VideosService;
  env: Env;
  isEmailVerified: (userId: string) => Promise<boolean>;
}

export function videosRouter({ videos, env, isEmailVerified }: VideosRouterDeps): Router {
  const router = Router();
  const auth = requireAuth(env.JWT_SECRET);
  const verified = requireVerifiedEmail(isEmailVerified);

  const feedLimiter = createRateLimiter({
    windowMs: 60_000,
    limit: 60,
    prefix: 'videos-feed',
    skip: () => env.NODE_ENV === 'test',
  });
  const searchLimiter = createRateLimiter({
    windowMs: 60_000,
    limit: 20,
    prefix: 'videos-search',
    skip: () => env.NODE_ENV === 'test',
  });
  const progressLimiter = createRateLimiter({
    windowMs: 60_000,
    limit: 40,
    prefix: 'videos-progress',
    skip: () => env.NODE_ENV === 'test',
  });
  const writeLimiter = createRateLimiter({
    windowMs: 60_000,
    limit: 25,
    prefix: 'videos-write',
    skip: () => env.NODE_ENV === 'test',
  });

  router.use('/videos', auth, verified);

  router.get(
    '/videos/feed',
    feedLimiter,
    validate({ query: feedQuerySchema }),
    asyncHandler(async (req, res) => {
      const { courseId } = req.query as { courseId?: string };
      const data = await videos.getStudentFeed(req.user!.id, courseId);
      res.json(data);
    }),
  );

  router.get(
    '/videos/search',
    searchLimiter,
    validate({ query: searchVideosQuerySchema }),
    asyncHandler(async (req, res) => {
      const { q, courseId } = req.query as { q: string; courseId?: string };
      const data = await videos.searchStudentVideos(req.user!.id, q, courseId);
      res.json(data);
    }),
  );

  router.post(
    '/videos/suggest-source',
    writeLimiter,
    validate({ body: suggestSourceSchema }),
    asyncHandler(async (req, res) => {
      const created = await videos.suggestSource(req.user!.id, req.body);
      res.status(201).json(created);
    }),
  );

  router.patch(
    '/videos/notes/:noteEntryId',
    writeLimiter,
    validate({ params: videoNoteIdParamSchema, body: updateVideoNoteSchema }),
    asyncHandler(async (req, res) => {
      const updated = await videos.updateVideoNote(req.user!.id, req.params.noteEntryId!, req.body);
      res.json(updated);
    }),
  );

  router.delete(
    '/videos/notes/:noteEntryId',
    writeLimiter,
    validate({ params: videoNoteIdParamSchema }),
    asyncHandler(async (req, res) => {
      const deleted = await videos.deleteVideoNote(req.user!.id, req.params.noteEntryId!);
      res.json(deleted);
    }),
  );

  router.get(
    '/videos/:videoId',
    feedLimiter,
    validate({ params: videoIdParamSchema }),
    asyncHandler(async (req, res) => {
      const data = await videos.getVideoDetail(req.user!.id, req.params.videoId!);
      res.json(data);
    }),
  );

  router.put(
    '/videos/:videoId/progress',
    progressLimiter,
    validate({ params: videoIdParamSchema, body: updateProgressSchema }),
    asyncHandler(async (req, res) => {
      const data = await videos.updateProgress(req.user!.id, req.params.videoId!, req.body);
      res.json(data);
    }),
  );

  router.post(
    '/videos/:videoId/save',
    writeLimiter,
    validate({ params: videoIdParamSchema, body: saveVideoSchema }),
    asyncHandler(async (req, res) => {
      const data = await videos.setSavedVideo(
        req.user!.id,
        req.params.videoId!,
        true,
        req.body.courseId,
      );
      res.json(data);
    }),
  );

  router.delete(
    '/videos/:videoId/save',
    writeLimiter,
    validate({ params: videoIdParamSchema }),
    asyncHandler(async (req, res) => {
      const data = await videos.setSavedVideo(req.user!.id, req.params.videoId!, false);
      res.json(data);
    }),
  );

  router.post(
    '/videos/:videoId/notes',
    writeLimiter,
    validate({ params: videoIdParamSchema, body: createVideoNoteSchema }),
    asyncHandler(async (req, res) => {
      const created = await videos.createVideoNote(req.user!.id, req.params.videoId!, req.body);
      res.status(201).json(created);
    }),
  );

  router.post(
    '/videos/:videoId/share',
    writeLimiter,
    validate({ params: videoIdParamSchema, body: shareVideoSchema }),
    asyncHandler(async (req, res) => {
      const created = await videos.shareVideoToGroup(
        req.user!.id,
        req.params.videoId!,
        req.body.groupId,
        req.body.caption,
      );
      res.status(201).json(created);
    }),
  );

  router.post(
    '/videos/:videoId/report',
    writeLimiter,
    validate({ params: videoIdParamSchema, body: reportVideoSchema }),
    asyncHandler(async (req, res) => {
      const created = await videos.reportVideo(req.user!.id, req.params.videoId!, req.body);
      res.status(201).json(created);
    }),
  );

  router.post(
    '/videos/:videoId/embed-error',
    writeLimiter,
    validate({ params: videoIdParamSchema, body: embedErrorSchema }),
    asyncHandler(async (req, res) => {
      const result = await videos.recordEmbedError(
        req.user!.id,
        req.params.videoId!,
        req.body.errorCode,
      );
      res.json(result);
    }),
  );

  router.post(
    '/videos/:videoId/ask-awal',
    searchLimiter,
    validate({ params: videoIdParamSchema, body: askAwalVideoSchema }),
    asyncHandler(async (req, res) => {
      const result = await videos.askAwalAboutVideo(req.user!.id, req.params.videoId!, req.body);
      res.json(result);
    }),
  );

  return router;
}
