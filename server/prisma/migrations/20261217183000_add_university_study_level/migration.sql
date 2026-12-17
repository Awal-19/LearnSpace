DO $$ BEGIN
  CREATE TYPE "UniversityStudyLevel" AS ENUM ('undergraduate', 'postgraduate');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE "users"
  ADD COLUMN IF NOT EXISTS "universityStudyLevel" "UniversityStudyLevel";
