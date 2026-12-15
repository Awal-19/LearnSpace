-- Separate University screen share switch, per-user daily video cap, monthly video cap,
-- and active camera / screen-share tracking on study_room_participant_logs.

ALTER TABLE "app_settings"
  ADD COLUMN IF NOT EXISTS "featureUniScreenShare" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "roomDailyUserVideoMinutes" INTEGER NOT NULL DEFAULT 45,
  ADD COLUMN IF NOT EXISTS "roomMonthlyVideoMinutesCap" INTEGER NOT NULL DEFAULT 6000,
  ADD COLUMN IF NOT EXISTS "roomMonthlyVideoAlertSentMonth" VARCHAR(7);

ALTER TABLE "study_room_participant_logs"
  ADD COLUMN IF NOT EXISTS "cameraEnabled" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "screenSharing" BOOLEAN NOT NULL DEFAULT false;
