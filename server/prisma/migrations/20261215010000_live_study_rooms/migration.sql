-- Live voice & video study rooms (zero recording by design)

ALTER TYPE "UsageFeature" ADD VALUE IF NOT EXISTS 'live_room';
ALTER TYPE "CommunityReportTargetType" ADD VALUE IF NOT EXISTS 'room';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'study_session_reminder';

DO $$ BEGIN
  CREATE TYPE "StudyRoomStatus" AS ENUM ('active', 'ended');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "StudyRoomMode" AS ENUM ('audio', 'video');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE "users"
  ADD COLUMN IF NOT EXISTS "roomsSuspendedUntil" TIMESTAMPTZ(3),
  ADD COLUMN IF NOT EXISTS "roomsSuspendedReason" VARCHAR(500),
  ADD COLUMN IF NOT EXISTS "roomRulesAcceptedAt" TIMESTAMPTZ(3),
  ADD COLUMN IF NOT EXISTS "isApprovedTeacherMod" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "notifications"
  ADD COLUMN IF NOT EXISTS "studySessionId" UUID,
  ADD COLUMN IF NOT EXISTS "actionUrl" VARCHAR(255);

ALTER TABLE "app_settings"
  ADD COLUMN IF NOT EXISTS "featureUniVoiceRooms" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "featureUniVideoRooms" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "featureShsVoiceRooms" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "featureShsVideoRooms" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "roomMaxAudioParticipants" INTEGER NOT NULL DEFAULT 20,
  ADD COLUMN IF NOT EXISTS "roomMaxVideoParticipants" INTEGER NOT NULL DEFAULT 8,
  ADD COLUMN IF NOT EXISTS "roomDailyUserMinutes" INTEGER NOT NULL DEFAULT 120,
  ADD COLUMN IF NOT EXISTS "roomMonthlyMinutesCap" INTEGER NOT NULL DEFAULT 25000,
  ADD COLUMN IF NOT EXISTS "roomLogRetentionDays" INTEGER NOT NULL DEFAULT 30,
  ADD COLUMN IF NOT EXISTS "roomMonthlyAlertSentMonth" VARCHAR(7);

ALTER TABLE "study_groups"
  ADD COLUMN IF NOT EXISTS "shsTeacherModId" UUID;

CREATE TABLE IF NOT EXISTS "study_rooms" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "groupId" UUID NOT NULL,
  "providerRoomName" VARCHAR(96) NOT NULL,
  "learnerScope" "LearnerType" NOT NULL DEFAULT 'university',
  "provider" VARCHAR(32) NOT NULL DEFAULT 'livekit',
  "status" "StudyRoomStatus" NOT NULL DEFAULT 'active',
  "mode" "StudyRoomMode" NOT NULL DEFAULT 'audio',
  "isLocked" BOOLEAN NOT NULL DEFAULT false,
  "recordingEnabled" BOOLEAN NOT NULL DEFAULT false,
  "createdById" UUID NOT NULL,
  "endedById" UUID,
  "endReason" VARCHAR(240),
  "activeCount" INTEGER NOT NULL DEFAULT 0,
  "peakParticipants" INTEGER NOT NULL DEFAULT 0,
  "totalParticipantMinutes" INTEGER NOT NULL DEFAULT 0,
  "startedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "endedAt" TIMESTAMPTZ(3),
  CONSTRAINT "study_rooms_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "study_rooms_recording_disabled_chk" CHECK ("recordingEnabled" = false)
);

CREATE UNIQUE INDEX IF NOT EXISTS "study_rooms_providerRoomName_key" ON "study_rooms"("providerRoomName");
CREATE INDEX IF NOT EXISTS "study_rooms_groupId_status_startedAt_idx" ON "study_rooms"("groupId", "status", "startedAt" DESC);
CREATE INDEX IF NOT EXISTS "study_rooms_status_learnerScope_idx" ON "study_rooms"("status", "learnerScope");

ALTER TABLE "study_rooms"
  ADD CONSTRAINT "study_rooms_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "study_groups"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "study_rooms_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "study_rooms_endedById_fkey" FOREIGN KEY ("endedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "study_room_participant_logs" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "roomId" UUID NOT NULL,
  "groupId" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "joinedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "leftAt" TIMESTAMPTZ(3),
  "lastHeartbeatAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "usedVideo" BOOLEAN NOT NULL DEFAULT false,
  "handRaised" BOOLEAN NOT NULL DEFAULT false,
  "mutedByMod" BOOLEAN NOT NULL DEFAULT false,
  "durationMinutes" INTEGER NOT NULL DEFAULT 0,
  "expiresAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "study_room_participant_logs_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "study_room_participant_logs_roomId_leftAt_idx" ON "study_room_participant_logs"("roomId", "leftAt");
CREATE INDEX IF NOT EXISTS "study_room_participant_logs_groupId_joinedAt_idx" ON "study_room_participant_logs"("groupId", "joinedAt" DESC);
CREATE INDEX IF NOT EXISTS "study_room_participant_logs_userId_joinedAt_idx" ON "study_room_participant_logs"("userId", "joinedAt" DESC);
CREATE INDEX IF NOT EXISTS "study_room_participant_logs_expiresAt_idx" ON "study_room_participant_logs"("expiresAt");

ALTER TABLE "study_room_participant_logs"
  ADD CONSTRAINT "study_room_participant_logs_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "study_rooms"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "study_room_participant_logs_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "study_groups"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "study_room_participant_logs_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "study_room_bans" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "groupId" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "bannedById" UUID NOT NULL,
  "reason" VARCHAR(400),
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "study_room_bans_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "study_room_bans_groupId_userId_key" ON "study_room_bans"("groupId", "userId");
CREATE INDEX IF NOT EXISTS "study_room_bans_userId_idx" ON "study_room_bans"("userId");

ALTER TABLE "study_room_bans"
  ADD CONSTRAINT "study_room_bans_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "study_groups"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "study_room_bans_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "study_room_bans_bannedById_fkey" FOREIGN KEY ("bannedById") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "study_room_sessions" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "groupId" UUID NOT NULL,
  "creatorId" UUID NOT NULL,
  "courseId" UUID,
  "title" VARCHAR(160) NOT NULL,
  "courseLabel" VARCHAR(120),
  "description" VARCHAR(600),
  "startsAt" TIMESTAMPTZ(3) NOT NULL,
  "durationMinutes" INTEGER NOT NULL DEFAULT 60,
  "reminderMinutes" INTEGER NOT NULL DEFAULT 15,
  "reminderSentAt" TIMESTAMPTZ(3),
  "cancelledAt" TIMESTAMPTZ(3),
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "study_room_sessions_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "study_room_sessions_groupId_startsAt_idx" ON "study_room_sessions"("groupId", "startsAt");
CREATE INDEX IF NOT EXISTS "study_room_sessions_startsAt_cancelledAt_reminderSentAt_idx" ON "study_room_sessions"("startsAt", "cancelledAt", "reminderSentAt");

ALTER TABLE "study_room_sessions"
  ADD CONSTRAINT "study_room_sessions_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "study_groups"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "study_room_sessions_creatorId_fkey" FOREIGN KEY ("creatorId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "study_room_usage_daily" (
  "userId" UUID NOT NULL,
  "day" DATE NOT NULL,
  "audioMinutes" INTEGER NOT NULL DEFAULT 0,
  "videoMinutes" INTEGER NOT NULL DEFAULT 0,
  "roomsCreated" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "study_room_usage_daily_pkey" PRIMARY KEY ("userId", "day")
);

CREATE INDEX IF NOT EXISTS "study_room_usage_daily_day_idx" ON "study_room_usage_daily"("day");

ALTER TABLE "study_room_usage_daily"
  ADD CONSTRAINT "study_room_usage_daily_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
