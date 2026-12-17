-- Verified institutionId on users (nullable for existing users)
ALTER TABLE "users"
  ADD COLUMN IF NOT EXISTS "institutionId" VARCHAR(120);

CREATE INDEX IF NOT EXISTS "users_institutionId_idx" ON "users"("institutionId");

-- Request-to-add queue for missing institutions
DO $$ BEGIN
  CREATE TYPE "InstitutionRequestStatus" AS ENUM ('pending', 'approved', 'rejected');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "institution_requests" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "category" "LearnerType" NOT NULL,
  "name" VARCHAR(150) NOT NULL,
  "requesterEmail" VARCHAR(200),
  "requesterUserId" UUID,
  "notes" VARCHAR(500),
  "status" "InstitutionRequestStatus" NOT NULL DEFAULT 'pending',
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "institution_requests_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "institution_requests_requesterUserId_fkey" FOREIGN KEY ("requesterUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "institution_requests_status_createdAt_idx"
  ON "institution_requests"("status", "createdAt" DESC);

-- Opt-in student discovery & public profile visibility preferences
CREATE TABLE IF NOT EXISTS "student_discovery_preferences" (
  "userId" UUID NOT NULL,
  "discoverable" BOOLEAN NOT NULL DEFAULT false,
  "showInstitution" BOOLEAN NOT NULL DEFAULT true,
  "showProgramme" BOOLEAN NOT NULL DEFAULT true,
  "showDepartment" BOOLEAN NOT NULL DEFAULT true,
  "showLevel" BOOLEAN NOT NULL DEFAULT true,
  "showAvatar" BOOLEAN NOT NULL DEFAULT true,
  "showBio" BOOLEAN NOT NULL DEFAULT true,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "student_discovery_preferences_pkey" PRIMARY KEY ("userId"),
  CONSTRAINT "student_discovery_preferences_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "student_discovery_preferences_discoverable_idx"
  ON "student_discovery_preferences"("discoverable");

-- Student-to-student connections
DO $$ BEGIN
  CREATE TYPE "ConnectionStatus" AS ENUM ('pending', 'accepted', 'declined');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "student_connections" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "requesterId" UUID NOT NULL,
  "recipientId" UUID NOT NULL,
  "status" "ConnectionStatus" NOT NULL DEFAULT 'pending',
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "student_connections_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "student_connections_requesterId_fkey" FOREIGN KEY ("requesterId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "student_connections_recipientId_fkey" FOREIGN KEY ("recipientId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "student_connections_requesterId_recipientId_key"
  ON "student_connections"("requesterId", "recipientId");

CREATE INDEX IF NOT EXISTS "student_connections_recipientId_status_idx"
  ON "student_connections"("recipientId", "status");

CREATE INDEX IF NOT EXISTS "student_connections_requesterId_status_idx"
  ON "student_connections"("requesterId", "status");
