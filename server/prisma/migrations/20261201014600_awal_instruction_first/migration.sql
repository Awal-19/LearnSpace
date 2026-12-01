-- CreateEnum
DO $$ BEGIN
  CREATE TYPE "AiResponseStyle" AS ENUM ('short', 'normal', 'detailed');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

-- AlterTable
ALTER TABLE "user_settings"
  ADD COLUMN IF NOT EXISTS "aiResponseStyle" "AiResponseStyle" NOT NULL DEFAULT 'normal',
  ADD COLUMN IF NOT EXISTS "aiShowReasoning" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "messages"
  ADD COLUMN IF NOT EXISTS "promptVersion" VARCHAR(64);
