import { Router, type RequestHandler, type Response } from 'express';
import multer from 'multer';
import { z } from 'zod';
import type { Env } from '../../config/env';
import { AppError } from '../../lib/errors';
import { requireAuth, requireVerifiedEmail } from '../../middleware/auth';
import { createRateLimiter } from '../../middleware/rateLimit';
import { asyncHandler, validateBody, validateQuery } from '../../middleware/validate';
import {
  createConversationSchema,
  getConversationQuerySchema,
  listConversationsQuerySchema,
  renameConversationSchema,
  sendMessageSchema,
} from './ai.schemas';
import { AI_REQUESTS_PER_MINUTE, type AiService } from './ai.service';
import type { LiveTtsService } from './liveTts.service';
import type { LiveVoiceService } from './liveVoice.service';
import { MAX_AUDIO_BYTES, type TranscribeService } from './transcribe.service';

const audioUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_AUDIO_BYTES, files: 1 },
});

const handleAudioMulter: RequestHandler = (req, res, next) => {
  audioUpload.single('audio')(req, res, (err: unknown) => {
    if (!err) {
      next();
      return;
    }
    if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
      next(new AppError('PAYLOAD_TOO_LARGE', 'Audio recording must be 10 MB or smaller.'));
      return;
    }
    next(new AppError('VALIDATION_ERROR', 'Invalid audio upload.'));
  });
};

const uuidParamSchema = z.string().uuid();

function parseUuidParam(raw: string | undefined): string {
  const parsed = uuidParamSchema.safeParse(raw ?? '');
  if (!parsed.success) throw new AppError('NOT_FOUND', 'Conversation not found');
  return parsed.data;
}

function writeSse(res: Response, event: string, data: unknown): void {
  if (res.writableEnded) return;
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

export interface AiRouterDeps {
  ai: AiService;
  transcribe?: TranscribeService;
  liveVoice?: LiveVoiceService;
  liveTts?: LiveTtsService;
  env: Env;
  isEmailVerified: (userId: string) => Promise<boolean>;
}

export function aiRouter({
  ai,
  transcribe,
  liveVoice,
  liveTts,
  env,
  isEmailVerified,
}: AiRouterDeps): Router {
  const router = Router();
  const auth = requireAuth(env.JWT_SECRET);
  const verified = requireVerifiedEmail(isEmailVerified);

  const aiRateLimiter = createRateLimiter({
    windowMs: 60_000,
    limit: AI_REQUESTS_PER_MINUTE,
    keyGenerator: (req) => req.user?.id ?? req.ip ?? 'unknown',
    skip: () => env.NODE_ENV === 'test',
  });

  const transcribeLimiter = createRateLimiter({
    windowMs: 60_000,
    limit: 15,
    keyGenerator: (req) => req.user?.id ?? req.ip ?? 'unknown',
    skip: () => env.NODE_ENV === 'test' && process.env.ENABLE_TEST_RATE_LIMIT !== '1',
  });

  const liveSessionLimiter = createRateLimiter({
    windowMs: 60_000,
    limit: 8,
    keyGenerator: (req) => req.user?.id ?? req.ip ?? 'unknown',
    skip: () => env.NODE_ENV === 'test',
  });

  const liveSpeakLimiter = createRateLimiter({
    windowMs: 60_000,
    limit: 45,
    keyGenerator: (req) => req.user?.id ?? req.ip ?? 'unknown',
    skip: () => env.NODE_ENV === 'test',
  });

  router.get(
    '/conversations',
    auth,
    validateQuery(listConversationsQuerySchema),
    asyncHandler(async (req, res) => {
      const result = await ai.listConversations(
        req.user!.id,
        req.query as unknown as z.infer<typeof listConversationsQuerySchema>,
      );
      res.json(result);
    }),
  );

  router.post(
    '/conversations',
    auth,
    validateBody(createConversationSchema),
    asyncHandler(async (req, res) => {
      const conv = await ai.createConversation(req.user!.id, req.body);
      res.status(201).json(conv);
    }),
  );

  router.get(
    '/conversations/:id',
    auth,
    validateQuery(getConversationQuerySchema),
    asyncHandler(async (req, res) => {
      const id = parseUuidParam(req.params.id);
      const result = await ai.getConversation(
        req.user!.id,
        id,
        req.query as unknown as z.infer<typeof getConversationQuerySchema>,
      );
      res.json(result);
    }),
  );

  router.patch(
    '/conversations/:id',
    auth,
    validateBody(renameConversationSchema),
    asyncHandler(async (req, res) => {
      const id = parseUuidParam(req.params.id);
      const updated = await ai.renameConversation(req.user!.id, id, req.body);
      res.json(updated);
    }),
  );

  router.delete(
    '/conversations/:id',
    auth,
    asyncHandler(async (req, res) => {
      const id = parseUuidParam(req.params.id);
      await ai.deleteConversation(req.user!.id, id);
      res.status(204).end();
    }),
  );

  router.get(
    '/ai/usage',
    auth,
    asyncHandler(async (req, res) => {
      const usage = await ai.getUsage(req.user!.id);
      res.json(usage);
    }),
  );

  router.post(
    '/conversations/:id/messages',
    auth,
    verified,
    aiRateLimiter,
    validateBody(sendMessageSchema),
    asyncHandler(async (req, res) => {
      const id = parseUuidParam(req.params.id);
      const abortController = new AbortController();

      req.on('close', () => {
        if (!res.writableEnded) {
          abortController.abort();
        }
      });

      let headersSent = false;
      const ensureStreamHeaders = () => {
        if (headersSent) return;
        headersSent = true;
        res.status(200);
        res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache, no-transform');
        res.setHeader('Connection', 'keep-alive');
        res.flushHeaders?.();
      };

      await ai.streamMessage(req.user!.id, id, req.body, abortController.signal, {
        onMeta(meta) {
          ensureStreamHeaders();
          writeSse(res, 'meta', meta);
        },
        onDelta(text) {
          ensureStreamHeaders();
          writeSse(res, 'delta', { text });
        },
        onReplace(text) {
          ensureStreamHeaders();
          writeSse(res, 'replace', { text });
        },
        onReasoning(text) {
          ensureStreamHeaders();
          writeSse(res, 'reasoning', { text });
        },
        onQuizStatus(status) {
          ensureStreamHeaders();
          writeSse(res, 'quiz_status', status);
        },
        onQuiz(quiz) {
          ensureStreamHeaders();
          writeSse(res, 'quiz', quiz);
        },
        onFlashcards(deck) {
          ensureStreamHeaders();
          writeSse(res, 'flashcards', deck);
        },
        onChoices(choices) {
          ensureStreamHeaders();
          writeSse(res, 'choices', { choices });
        },
        onDone(done) {
          ensureStreamHeaders();
          writeSse(res, 'done', done);
          res.end();
        },
        onError(code, message) {
          ensureStreamHeaders();
          writeSse(res, 'error', { code, message });
          res.end();
        },
      });

      if (headersSent && !res.writableEnded) {
        res.end();
      }
    }),
  );

  router.post(
    '/ai/transcribe',
    auth,
    verified,
    transcribeLimiter,
    handleAudioMulter,
    asyncHandler(async (req, res) => {
      if (!transcribe) {
        throw new AppError(
          'AI_UNAVAILABLE',
          'Voice transcription is not configured on this server.',
        );
      }
      if (!req.file) {
        throw new AppError('VALIDATION_ERROR', 'Audio file is required.');
      }
      const rawDuration = Number(req.body?.durationSeconds);
      const language = typeof req.body?.language === 'string' ? req.body.language : undefined;
      const hintsRaw = typeof req.body?.hints === 'string' ? req.body.hints : '';
      const hints = hintsRaw
        .split(',')
        .map((s: string) => s.trim())
        .filter(Boolean);

      const result = await transcribe.transcribe({
        userId: req.user!.id,
        buffer: req.file.buffer,
        reportedDuration: Number.isFinite(rawDuration) ? rawDuration : undefined,
        language,
        hints,
      });
      res.json(result);
    }),
  );

  // Interactive in-chat quizzes: draft save, server-side marking, self-mark, Save to Study, flashcards
  const quizDraftSchema = z.object({ draftAnswers: z.record(z.unknown()) }).strict();
  const quizSubmitSchema = z
    .object({
      answers: z.record(z.unknown()),
      durationSeconds: z.number().int().min(0).max(86_400).optional(),
    })
    .strict();
  const quizSelfMarkSchema = z
    .object({
      attemptId: z.string().uuid(),
      questionId: z.string().uuid(),
      isCorrect: z.boolean(),
    })
    .strict();
  const saveToStudySchema = z
    .object({ courseId: z.string().uuid().nullable().optional() })
    .strict();

  router.patch(
    '/ai/quizzes/:quizId/draft',
    auth,
    verified,
    validateBody(quizDraftSchema),
    asyncHandler(async (req, res) => {
      const quizId = parseUuidParam(req.params.quizId);
      res.json(await ai.saveQuizDraft(req.user!.id, quizId, req.body.draftAnswers));
    }),
  );

  router.post(
    '/ai/quizzes/:quizId/submit',
    auth,
    verified,
    aiRateLimiter,
    validateBody(quizSubmitSchema),
    asyncHandler(async (req, res) => {
      const quizId = parseUuidParam(req.params.quizId);
      res.json(await ai.submitQuiz(req.user!.id, quizId, req.body));
    }),
  );

  router.post(
    '/ai/quizzes/:quizId/self-mark',
    auth,
    verified,
    validateBody(quizSelfMarkSchema),
    asyncHandler(async (req, res) => {
      const quizId = parseUuidParam(req.params.quizId);
      res.json(
        await ai.selfMarkQuiz(
          req.user!.id,
          quizId,
          req.body.attemptId,
          req.body.questionId,
          req.body.isCorrect,
        ),
      );
    }),
  );

  router.post(
    '/ai/quizzes/:quizId/save-to-study',
    auth,
    verified,
    validateBody(saveToStudySchema),
    asyncHandler(async (req, res) => {
      const quizId = parseUuidParam(req.params.quizId);
      res.json(await ai.saveQuizToStudy(req.user!.id, quizId, req.body.courseId));
    }),
  );

  router.post(
    '/ai/quizzes/:quizId/flashcards-from-mistakes',
    auth,
    verified,
    asyncHandler(async (req, res) => {
      const quizId = parseUuidParam(req.params.quizId);
      res.status(201).json(await ai.flashcardsFromMistakes(req.user!.id, quizId));
    }),
  );

  router.get(
    '/ai/weak-topics',
    auth,
    asyncHandler(async (req, res) => {
      res.json(await ai.getWeakTopics(req.user!.id));
    }),
  );

  // AWAL Live real-time voice conversation endpoints
  const liveSessionSchema = z
    .object({
      conversationId: z.string().uuid().nullable().optional(),
      studyDocumentId: z.string().uuid().nullable().optional(),
      courseId: z.string().uuid().nullable().optional(),
      voice: z.enum(['jason', 'leo', 'ray', 'pascal']).optional(),
    })
    .strict();

  const liveSpeakSchema = z
    .object({
      text: z.string().trim().min(1).max(1200),
      voice: z.enum(['jason', 'leo', 'ray', 'pascal']).optional(),
      tone: z.enum(['conversational', 'explaining', 'encouraging', 'correcting']).optional(),
    })
    .strict();

  const liveDocContextSchema = z
    .object({
      studyDocumentId: z.string().uuid(),
      query: z.string().trim().min(1).max(1000),
    })
    .strict();

  const liveTranscriptSchema = z
    .object({
      conversationId: z.string().uuid(),
      engine: z.enum(['openai_realtime', 'learnspace_live']),
      durationSeconds: z.number().int().min(0).max(7200).optional(),
      turns: z
        .array(
          z.object({
            role: z.enum(['user', 'assistant']),
            content: z.string().trim().min(1).max(8000),
          }),
        )
        .max(200),
    })
    .strict();

  router.post(
    '/ai/live/session',
    auth,
    verified,
    liveSessionLimiter,
    validateBody(liveSessionSchema),
    asyncHandler(async (req, res) => {
      if (!liveVoice) {
        throw new AppError(
          'AI_UNAVAILABLE',
          'AWAL Live voice service is not configured on this server.',
        );
      }
      const session = await liveVoice.createSession(req.user!.id, req.body);
      res.status(201).json(session);
    }),
  );

  router.post(
    '/ai/live/document-context',
    auth,
    verified,
    aiRateLimiter,
    validateBody(liveDocContextSchema),
    asyncHandler(async (req, res) => {
      if (!liveVoice) {
        throw new AppError(
          'AI_UNAVAILABLE',
          'AWAL Live voice service is not configured on this server.',
        );
      }
      const context = await liveVoice.retrieveDocumentContext(req.user!.id, req.body);
      res.json(context);
    }),
  );

  router.post(
    '/ai/live/transcript',
    auth,
    verified,
    aiRateLimiter,
    validateBody(liveTranscriptSchema),
    asyncHandler(async (req, res) => {
      if (!liveVoice) {
        throw new AppError(
          'AI_UNAVAILABLE',
          'AWAL Live voice service is not configured on this server.',
        );
      }
      const saved = await liveVoice.saveTranscript(req.user!.id, req.body);
      res.status(201).json(saved);
    }),
  );

  router.post(
    '/ai/live/speak',
    auth,
    verified,
    liveSpeakLimiter,
    validateBody(liveSpeakSchema),
    asyncHandler(async (req, res) => {
      if (!liveTts) {
        throw new AppError(
          'AI_UNAVAILABLE',
          'Neural speech synthesis is not configured on this server.',
        );
      }
      const synth = await liveTts.synthesize(req.user!.id, req.body);
      res.setHeader('Content-Type', synth.contentType);
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-Voice-Provider', synth.provider);
      res.setHeader('X-Voice-Label', synth.voiceLabel);
      res.status(200).send(synth.audio);
    }),
  );

  return router;
}
