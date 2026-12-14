-- AlterTable: quizzes
ALTER TABLE "quizzes"
  ADD COLUMN IF NOT EXISTS "messageId" UUID UNIQUE,
  ADD COLUMN IF NOT EXISTS "conversationId" UUID,
  ADD COLUMN IF NOT EXISTS "quizType" VARCHAR(32) NOT NULL DEFAULT 'objective',
  ADD COLUMN IF NOT EXISTS "difficulty" VARCHAR(24) NOT NULL DEFAULT 'medium',
  ADD COLUMN IF NOT EXISTS "sourceLabel" VARCHAR(255),
  ADD COLUMN IF NOT EXISTS "savedToStudy" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "draftAnswers" JSONB,
  ADD COLUMN IF NOT EXISTS "generationMeta" JSONB;

CREATE INDEX IF NOT EXISTS "quizzes_conversationId_idx" ON "quizzes"("conversationId");

DO $$ BEGIN
  ALTER TABLE "quizzes" ADD CONSTRAINT "quizzes_messageId_fkey"
    FOREIGN KEY ("messageId") REFERENCES "messages"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "quizzes" ADD CONSTRAINT "quizzes_conversationId_fkey"
    FOREIGN KEY ("conversationId") REFERENCES "conversations"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- AlterTable: quiz_questions
ALTER TABLE "quiz_questions"
  ADD COLUMN IF NOT EXISTS "type" VARCHAR(32) NOT NULL DEFAULT 'single_choice',
  ALTER COLUMN "correctIndex" DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS "correctAnswer" JSONB,
  ADD COLUMN IF NOT EXISTS "topic" VARCHAR(160),
  ADD COLUMN IF NOT EXISTS "difficulty" VARCHAR(24),
  ADD COLUMN IF NOT EXISTS "sourceRef" VARCHAR(160);

-- AlterTable: quiz_attempts
ALTER TABLE "quiz_attempts"
  ADD COLUMN IF NOT EXISTS "durationSeconds" INTEGER,
  ADD COLUMN IF NOT EXISTS "summary" TEXT,
  ADD COLUMN IF NOT EXISTS "weakTopics" JSONB;

-- CreateTable: attempt_answers
CREATE TABLE IF NOT EXISTS "attempt_answers" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "attemptId" UUID NOT NULL,
  "quizId" UUID NOT NULL,
  "questionId" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "topic" VARCHAR(160),
  "isCorrect" BOOLEAN NOT NULL,
  "studentAnswer" JSONB,
  "aiFeedback" TEXT,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "attempt_answers_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "attempt_answers_userId_topic_idx" ON "attempt_answers"("userId", "topic");
CREATE INDEX IF NOT EXISTS "attempt_answers_attemptId_idx" ON "attempt_answers"("attemptId");

DO $$ BEGIN
  ALTER TABLE "attempt_answers" ADD CONSTRAINT "attempt_answers_attemptId_fkey"
    FOREIGN KEY ("attemptId") REFERENCES "quiz_attempts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "attempt_answers" ADD CONSTRAINT "attempt_answers_quizId_fkey"
    FOREIGN KEY ("quizId") REFERENCES "quizzes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "attempt_answers" ADD CONSTRAINT "attempt_answers_questionId_fkey"
    FOREIGN KEY ("questionId") REFERENCES "quiz_questions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "attempt_answers" ADD CONSTRAINT "attempt_answers_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
