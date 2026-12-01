-- Community Videos: curated sources, cached videos, saved videos, watch progress, video notes, reports, blocklist, quota tracking, planned courses

-- 1. Extend existing enums
DO $$ BEGIN
  ALTER TYPE "StudySessionSource" ADD VALUE IF NOT EXISTS 'video';
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TYPE "SharedResourceSourceType" ADD VALUE IF NOT EXISTS 'video';
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 2. New enums
DO $$ BEGIN CREATE TYPE "CourseEnrollmentStatus" AS ENUM ('current', 'planned'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE "VideoSourceKind" AS ENUM ('channel', 'playlist'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE "VideoSourceStatus" AS ENUM ('pending', 'approved', 'blocked'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE "VideoTargetType" AS ENUM ('course_key', 'subject', 'subject_topic'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE "VideoStatus" AS ENUM ('active', 'hidden', 'unavailable'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE "VideoBlockKind" AS ENUM ('channel', 'domain'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE "VideoReportReason" AS ENUM ('inappropriate', 'wrong_subject', 'misleading', 'broken', 'other'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE "VideoReportStatus" AS ENUM ('open', 'dismissed', 'actioned'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 3. Alter courses & app_settings
ALTER TABLE "courses"
  ADD COLUMN IF NOT EXISTS "enrollmentStatus" "CourseEnrollmentStatus" NOT NULL DEFAULT 'current';

CREATE INDEX IF NOT EXISTS "courses_userId_enrollmentStatus_idx"
  ON "courses"("userId", "enrollmentStatus");

ALTER TABLE "app_settings"
  ADD COLUMN IF NOT EXISTS "featureVideosUniversity" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "featureVideosShs" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "videoDailySearchBudget" INTEGER NOT NULL DEFAULT 60,
  ADD COLUMN IF NOT EXISTS "videoSearchCacheDays" INTEGER NOT NULL DEFAULT 7,
  ADD COLUMN IF NOT EXISTS "videoMinSeconds" INTEGER NOT NULL DEFAULT 120,
  ADD COLUMN IF NOT EXISTS "videoMaxSeconds" INTEGER NOT NULL DEFAULT 3600;

-- 4. Video tables
CREATE TABLE IF NOT EXISTS "video_sources" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "kind" "VideoSourceKind" NOT NULL,
  "youtubeId" VARCHAR(80) NOT NULL,
  "title" VARCHAR(240) NOT NULL,
  "channelId" VARCHAR(80),
  "channelTitle" VARCHAR(180),
  "uploadsPlaylistId" VARCHAR(80),
  "learnerScope" "LearnerType" NOT NULL DEFAULT 'university',
  "targetType" "VideoTargetType" NOT NULL,
  "courseKey" VARCHAR(120),
  "courseCode" VARCHAR(24),
  "subjectId" UUID,
  "topicId" UUID,
  "status" "VideoSourceStatus" NOT NULL DEFAULT 'pending',
  "suggestedByStudent" BOOLEAN NOT NULL DEFAULT false,
  "addedById" UUID NOT NULL,
  "approvedById" UUID,
  "lastSyncedAt" TIMESTAMPTZ(3),
  "syncError" VARCHAR(400),
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "video_sources_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "video_sources_addedById_fkey" FOREIGN KEY ("addedById") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "video_sources_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "video_sources_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "subject_catalogue"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "video_sources_topicId_fkey" FOREIGN KEY ("topicId") REFERENCES "subject_topics"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "video_sources_unique_target_key"
  ON "video_sources"("kind", "youtubeId", "learnerScope", "targetType", "courseKey", "subjectId", "topicId");
CREATE INDEX IF NOT EXISTS "video_sources_learnerScope_status_targetType_idx"
  ON "video_sources"("learnerScope", "status", "targetType");
CREATE INDEX IF NOT EXISTS "video_sources_courseKey_idx" ON "video_sources"("courseKey");
CREATE INDEX IF NOT EXISTS "video_sources_subjectId_topicId_idx" ON "video_sources"("subjectId", "topicId");

CREATE TABLE IF NOT EXISTS "videos" (
  "id" VARCHAR(32) NOT NULL,
  "title" VARCHAR(240) NOT NULL,
  "description" VARCHAR(4000) NOT NULL DEFAULT '',
  "channelId" VARCHAR(80) NOT NULL,
  "channelTitle" VARCHAR(180) NOT NULL,
  "durationSeconds" INTEGER NOT NULL DEFAULT 0,
  "embeddable" BOOLEAN NOT NULL DEFAULT true,
  "language" VARCHAR(24),
  "thumbnailUrl" VARCHAR(600) NOT NULL,
  "publishedAt" TIMESTAMPTZ(3),
  "viewCount" INTEGER,
  "status" "VideoStatus" NOT NULL DEFAULT 'active',
  "hiddenReason" VARCHAR(300),
  "hiddenById" UUID,
  "cachedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "refreshedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "videos_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "videos_hiddenById_fkey" FOREIGN KEY ("hiddenById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "videos_status_embeddable_idx" ON "videos"("status", "embeddable");
CREATE INDEX IF NOT EXISTS "videos_channelId_idx" ON "videos"("channelId");
CREATE INDEX IF NOT EXISTS "videos_cachedAt_idx" ON "videos"("cachedAt");

CREATE TABLE IF NOT EXISTS "video_source_items" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "sourceId" UUID NOT NULL,
  "videoId" VARCHAR(32) NOT NULL,
  "position" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "video_source_items_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "video_source_items_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "video_sources"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "video_source_items_videoId_fkey" FOREIGN KEY ("videoId") REFERENCES "videos"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "video_source_items_sourceId_videoId_key" ON "video_source_items"("sourceId", "videoId");
CREATE INDEX IF NOT EXISTS "video_source_items_videoId_idx" ON "video_source_items"("videoId");
CREATE INDEX IF NOT EXISTS "video_source_items_sourceId_position_idx" ON "video_source_items"("sourceId", "position");

CREATE TABLE IF NOT EXISTS "video_search_cache" (
  "cacheKey" VARCHAR(160) NOT NULL,
  "learnerScope" "LearnerType" NOT NULL DEFAULT 'university',
  "courseKey" VARCHAR(120),
  "subjectId" UUID,
  "query" VARCHAR(240) NOT NULL,
  "videoIdsJson" JSONB NOT NULL DEFAULT '[]'::jsonb,
  "hits" INTEGER NOT NULL DEFAULT 0,
  "expiresAt" TIMESTAMPTZ(3) NOT NULL,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "video_search_cache_pkey" PRIMARY KEY ("cacheKey")
);

CREATE INDEX IF NOT EXISTS "video_search_cache_expiresAt_idx" ON "video_search_cache"("expiresAt");
CREATE INDEX IF NOT EXISTS "video_search_cache_learnerScope_courseKey_idx" ON "video_search_cache"("learnerScope", "courseKey");
CREATE INDEX IF NOT EXISTS "video_search_cache_learnerScope_subjectId_idx" ON "video_search_cache"("learnerScope", "subjectId");

CREATE TABLE IF NOT EXISTS "video_api_usage_daily" (
  "day" VARCHAR(10) NOT NULL,
  "unitsUsed" INTEGER NOT NULL DEFAULT 0,
  "searchCalls" INTEGER NOT NULL DEFAULT 0,
  "listCalls" INTEGER NOT NULL DEFAULT 0,
  "cacheHits" INTEGER NOT NULL DEFAULT 0,
  "cacheMisses" INTEGER NOT NULL DEFAULT 0,
  "errors" INTEGER NOT NULL DEFAULT 0,
  "warned80At" TIMESTAMPTZ(3),
  "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "video_api_usage_daily_pkey" PRIMARY KEY ("day")
);

CREATE TABLE IF NOT EXISTS "video_blocklist" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "kind" "VideoBlockKind" NOT NULL,
  "value" VARCHAR(200) NOT NULL,
  "reason" VARCHAR(300),
  "createdById" UUID NOT NULL,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "video_blocklist_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "video_blocklist_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "video_blocklist_kind_value_key" ON "video_blocklist"("kind", "value");
CREATE INDEX IF NOT EXISTS "video_blocklist_kind_idx" ON "video_blocklist"("kind");

CREATE TABLE IF NOT EXISTS "saved_videos" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "userId" UUID NOT NULL,
  "videoId" VARCHAR(32) NOT NULL,
  "courseId" UUID,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "saved_videos_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "saved_videos_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "saved_videos_videoId_fkey" FOREIGN KEY ("videoId") REFERENCES "videos"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "saved_videos_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "courses"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "saved_videos_userId_videoId_key" ON "saved_videos"("userId", "videoId");
CREATE INDEX IF NOT EXISTS "saved_videos_userId_createdAt_idx" ON "saved_videos"("userId", "createdAt" DESC);

CREATE TABLE IF NOT EXISTS "watch_progress" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "userId" UUID NOT NULL,
  "videoId" VARCHAR(32) NOT NULL,
  "courseId" UUID,
  "positionSeconds" INTEGER NOT NULL DEFAULT 0,
  "durationSeconds" INTEGER NOT NULL DEFAULT 0,
  "percent" INTEGER NOT NULL DEFAULT 0,
  "watchedSeconds" INTEGER NOT NULL DEFAULT 0,
  "completedAt" TIMESTAMPTZ(3),
  "lastWatchedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "watch_progress_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "watch_progress_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "watch_progress_videoId_fkey" FOREIGN KEY ("videoId") REFERENCES "videos"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "watch_progress_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "courses"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "watch_progress_userId_videoId_key" ON "watch_progress"("userId", "videoId");
CREATE INDEX IF NOT EXISTS "watch_progress_userId_lastWatchedAt_idx" ON "watch_progress"("userId", "lastWatchedAt" DESC);
CREATE INDEX IF NOT EXISTS "watch_progress_videoId_idx" ON "watch_progress"("videoId");

CREATE TABLE IF NOT EXISTS "video_notes" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "userId" UUID NOT NULL,
  "videoId" VARCHAR(32) NOT NULL,
  "noteId" UUID NOT NULL,
  "timestampSeconds" INTEGER,
  "body" VARCHAR(2000) NOT NULL,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "video_notes_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "video_notes_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "video_notes_videoId_fkey" FOREIGN KEY ("videoId") REFERENCES "videos"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "video_notes_noteId_fkey" FOREIGN KEY ("noteId") REFERENCES "notes"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "video_notes_userId_videoId_createdAt_idx" ON "video_notes"("userId", "videoId", "createdAt" DESC);
CREATE INDEX IF NOT EXISTS "video_notes_noteId_idx" ON "video_notes"("noteId");

CREATE TABLE IF NOT EXISTS "video_reports" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "userId" UUID NOT NULL,
  "videoId" VARCHAR(32) NOT NULL,
  "reason" "VideoReportReason" NOT NULL,
  "details" VARCHAR(600),
  "learnerScope" "LearnerType" NOT NULL DEFAULT 'university',
  "status" "VideoReportStatus" NOT NULL DEFAULT 'open',
  "resolvedById" UUID,
  "resolvedAt" TIMESTAMPTZ(3),
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "video_reports_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "video_reports_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "video_reports_videoId_fkey" FOREIGN KEY ("videoId") REFERENCES "videos"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "video_reports_resolvedById_fkey" FOREIGN KEY ("resolvedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "video_reports_status_createdAt_idx" ON "video_reports"("status", "createdAt" DESC);
CREATE INDEX IF NOT EXISTS "video_reports_videoId_idx" ON "video_reports"("videoId");
