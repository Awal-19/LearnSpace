import { z } from 'zod';

export const videoIdParamSchema = z.object({
  videoId: z.string().regex(/^[A-Za-z0-9_-]{6,20}$/, 'Invalid video ID'),
});

export const videoNoteIdParamSchema = z.object({
  noteEntryId: z.string().uuid('Invalid video note ID'),
});

export const feedQuerySchema = z.object({
  courseId: z.string().uuid().optional(),
});

export const searchVideosQuerySchema = z.object({
  q: z.string().trim().min(2).max(120),
  courseId: z.string().uuid().optional(),
});

export const updateProgressSchema = z
  .object({
    courseId: z.string().uuid().nullable().optional(),
    positionSeconds: z.number().int().min(0).max(86400),
    durationSeconds: z.number().int().min(0).max(86400),
    deltaWatchedSeconds: z.number().int().min(0).max(120).optional().default(0),
  })
  .strict();

export const saveVideoSchema = z
  .object({
    courseId: z.string().uuid().nullable().optional(),
  })
  .strict();

export const createVideoNoteSchema = z
  .object({
    courseId: z.string().uuid().nullable().optional(),
    timestampSeconds: z.number().int().min(0).max(86400).nullable().optional(),
    body: z.string().trim().min(1).max(2000),
  })
  .strict();

export const updateVideoNoteSchema = z
  .object({
    timestampSeconds: z.number().int().min(0).max(86400).nullable().optional(),
    body: z.string().trim().min(1).max(2000),
  })
  .strict();

export const reportVideoSchema = z
  .object({
    reason: z.enum(['inappropriate', 'wrong_subject', 'misleading', 'broken', 'other']),
    details: z.string().trim().max(600).optional(),
  })
  .strict();

export const embedErrorSchema = z
  .object({
    errorCode: z.number().int().min(0).max(999),
  })
  .strict();

export const shareVideoSchema = z
  .object({
    groupId: z.string().uuid(),
    caption: z.string().trim().max(280).optional(),
  })
  .strict();

export const askAwalVideoSchema = z
  .object({
    question: z.string().trim().min(2).max(600),
    pastedNotes: z.string().trim().max(4000).optional(),
  })
  .strict();

export const suggestSourceSchema = z
  .object({
    kind: z.enum(['channel', 'playlist']),
    youtubeInput: z.string().trim().min(2).max(300),
    title: z.string().trim().min(2).max(240).optional(),
    courseId: z.string().uuid().optional(),
    note: z.string().trim().max(500).optional(),
  })
  .strict();

// Admin schemas
export const adminCreateSourceSchema = z
  .object({
    kind: z.enum(['channel', 'playlist']),
    youtubeInput: z.string().trim().min(2).max(300),
    title: z.string().trim().min(2).max(240).optional(),
    learnerScope: z.enum(['university', 'shs']),
    targetType: z.enum(['course_key', 'subject', 'subject_topic']),
    courseKey: z.string().trim().min(2).max(120).optional(),
    courseCode: z.string().trim().max(24).optional(),
    subjectId: z.string().uuid().optional(),
    topicId: z.string().uuid().optional(),
    status: z.enum(['pending', 'approved', 'blocked']).optional().default('approved'),
  })
  .strict();

export const adminUpdateSourceStatusSchema = z
  .object({
    status: z.enum(['pending', 'approved', 'blocked']),
  })
  .strict();

export const adminResolveReportSchema = z
  .object({
    action: z.enum(['dismiss', 'hide_video', 'block_channel']),
    reason: z.string().trim().max(300).optional(),
  })
  .strict();

export const adminHideVideoSchema = z
  .object({
    hidden: z.boolean(),
    reason: z.string().trim().max(300).optional(),
  })
  .strict();

export const adminAddBlocklistSchema = z
  .object({
    kind: z.enum(['channel', 'domain']),
    value: z.string().trim().min(2).max(200),
    reason: z.string().trim().max(300).optional(),
  })
  .strict();

export const adminUpdateVideoSettingsSchema = z
  .object({
    featureVideosUniversity: z.boolean().optional(),
    featureVideosShs: z.boolean().optional(),
    videoDailySearchBudget: z.number().int().min(0).max(200).optional(),
    videoSearchCacheDays: z.number().int().min(1).max(30).optional(),
    videoMinSeconds: z.number().int().min(30).max(600).optional(),
    videoMaxSeconds: z.number().int().min(300).max(14400).optional(),
  })
  .strict();
