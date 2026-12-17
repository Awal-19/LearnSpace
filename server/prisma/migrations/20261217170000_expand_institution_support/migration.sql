-- Expand LearnerType enum to support Colleges and Professional Training Institutions
ALTER TYPE "LearnerType" ADD VALUE IF NOT EXISTS 'teacher_training';
ALTER TYPE "LearnerType" ADD VALUE IF NOT EXISTS 'nursing_training';
ALTER TYPE "LearnerType" ADD VALUE IF NOT EXISTS 'midwifery_training';
ALTER TYPE "LearnerType" ADD VALUE IF NOT EXISTS 'health_training';
ALTER TYPE "LearnerType" ADD VALUE IF NOT EXISTS 'other_college';

-- Extend users table with flexible academic profile fields (nullable/safe for existing users)
ALTER TABLE "users"
  ADD COLUMN IF NOT EXISTS "country" VARCHAR(80),
  ADD COLUMN IF NOT EXISTS "institutionName" VARCHAR(150),
  ADD COLUMN IF NOT EXISTS "department" VARCHAR(120),
  ADD COLUMN IF NOT EXISTS "academicPeriod" VARCHAR(40);

-- Safely backfill institutionName from existing university or schoolName where missing
UPDATE "users"
SET "institutionName" = COALESCE("institutionName", "university", "schoolName")
WHERE "institutionName" IS NULL
  AND ("university" IS NOT NULL OR "schoolName" IS NOT NULL);

-- Configurable academic institutions & programmes catalog
CREATE TABLE IF NOT EXISTS "academic_institutions" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "category" "LearnerType" NOT NULL,
  "country" VARCHAR(80) NOT NULL DEFAULT 'Ghana',
  "name" VARCHAR(150) NOT NULL,
  "shortName" VARCHAR(40),
  "departments" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "programmes" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "levels" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "periods" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "academic_institutions_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "academic_institutions_category_country_name_key"
  ON "academic_institutions"("category", "country", "name");

CREATE INDEX IF NOT EXISTS "academic_institutions_category_country_isActive_idx"
  ON "academic_institutions"("category", "country", "isActive");
