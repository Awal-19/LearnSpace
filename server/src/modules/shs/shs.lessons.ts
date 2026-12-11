import type { LessonStatus, Prisma, PrismaClient } from '@prisma/client';
import type { Logger } from 'pino';
import { z } from 'zod';
import { AppError } from '../../lib/errors';
import type { GenerateTextOptions, LLMProvider } from '../../lib/llm/provider';
import { recordUsageEvent } from '../admin/admin.logging';
import { screenShsLessonContent } from './shs.safety';

export const LESSON_PROMPT_VERSION = 'shs-lesson-v3';
export const LESSON_DISCLAIMER = 'AI-prepared study notes. Check with your teacher and textbook.';
export const LESSON_LOCK_TTL_MS = 100 * 1000;
export const LESSON_JOB_BUDGET_MS = 85 * 1000;
export const LESSON_ORPHAN_GRACE_MS = 15 * 1000;

export const topicLessonContentSchema = z.object({
  title: z.string().min(2).max(200),
  subjectName: z.string().min(2).max(120),
  schoolYear: z.string().min(2).max(40).default('SHS 1–3'),
  strand: z.string().min(1).max(120).default('Core Syllabus'),
  subStrand: z.string().max(120).default(''),
  estimatedMinutes: z.number().int().min(3).max(30).default(8),
  objectives: z.array(z.string().min(3).max(300)).min(1).max(6),
  introduction: z.string().min(10).max(2000),
  sections: z
    .array(
      z.object({
        id: z.string().min(1).max(60),
        heading: z.string().min(2).max(160),
        body: z.string().min(10).max(8000),
        keyTerms: z
          .array(
            z.object({
              term: z.string().min(1).max(100),
              definition: z.string().min(2).max(400),
            }),
          )
          .default([]),
        formulaOrRule: z.string().max(1000).nullable().optional(),
        localExample: z.string().max(1500).nullable().optional(),
      }),
    )
    .min(1)
    .max(8),
  workedExamples: z
    .array(
      z.object({
        id: z.string().min(1).max(60),
        title: z.string().min(2).max(160),
        problem: z.string().min(4).max(1500),
        steps: z.array(z.string().min(2).max(1200)).min(1).max(10),
        finalAnswer: z.string().min(1).max(600),
        verificationExpr: z.string().max(200).nullable().optional(),
        expectedNumeric: z.number().nullable().optional(),
      }),
    )
    .max(5)
    .default([]),
  commonMistakes: z.array(z.string().min(3).max(400)).max(6).default([]),
  rememberThis: z.array(z.string().min(3).max(400)).max(6).default([]),
  checkYourself: z
    .array(
      z.object({
        id: z.string().min(1).max(60),
        question: z.string().min(4).max(600),
        options: z.array(z.string().min(1).max(300)).max(4).optional(),
        answer: z.string().min(1).max(400),
        explanation: z.string().min(1).max(600),
      }),
    )
    .min(1)
    .max(6),
  outsideSyllabus: z.boolean().default(false),
  disclaimer: z.string().default(LESSON_DISCLAIMER),
});

export type TopicLessonContent = z.infer<typeof topicLessonContentSchema>;

/** Checks whether stored JSON actually contains renderable lesson content (not an empty placeholder `{}`). */
export function hasValidLessonContent(contentJson: unknown): contentJson is TopicLessonContent {
  if (!contentJson || typeof contentJson !== 'object' || Array.isArray(contentJson)) {
    return false;
  }
  const obj = contentJson as Record<string, unknown>;
  return (
    typeof obj.title === 'string' &&
    obj.title.trim().length >= 2 &&
    typeof obj.introduction === 'string' &&
    obj.introduction.trim().length > 0 &&
    Array.isArray(obj.sections) &&
    obj.sections.length > 0
  );
}

function clampString(val: unknown, maxLen: number): string | undefined {
  if (typeof val !== 'string') return undefined;
  const trimmed = val.trim();
  return trimmed ? trimmed.slice(0, maxLen) : undefined;
}

function normalizeStringArray(
  val: unknown,
  maxItems: number,
  maxLen: number,
  minLen = 1,
): string[] {
  if (typeof val === 'string') {
    const trimmed = val.trim().slice(0, maxLen);
    return trimmed.length >= minLen ? [trimmed] : [];
  }
  if (!Array.isArray(val)) return [];
  return val
    .map((item) => (typeof item === 'string' ? item.trim().slice(0, maxLen) : ''))
    .filter((s) => s.length >= minLen)
    .slice(0, maxItems);
}

function normalizeOptionsArray(val: unknown): string[] {
  if (Array.isArray(val)) {
    return normalizeStringArray(val, 4, 300, 1);
  }
  if (val && typeof val === 'object') {
    return Object.values(val as Record<string, unknown>)
      .map((item) => (typeof item === 'string' ? item.trim().slice(0, 300) : ''))
      .filter((s) => s.length > 0)
      .slice(0, 4);
  }
  return [];
}

/**
 * Coerces common harmless LLM JSON variations (e.g. estimatedMinutes=45, null optional strings/arrays,
 * object-shaped options, missing section/example/question IDs, slightly long lists) before strict Zod validation.
 */
export function normalizeLessonPayload(raw: unknown, topic: TopicInput): unknown {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return raw;
  const obj = raw as Record<string, unknown>;

  const rawMinutes =
    typeof obj.estimatedMinutes === 'number'
      ? obj.estimatedMinutes
      : typeof obj.estimatedMinutes === 'string'
        ? Number(obj.estimatedMinutes)
        : NaN;
  const estimatedMinutes = Number.isFinite(rawMinutes)
    ? Math.min(30, Math.max(3, Math.round(rawMinutes)))
    : 8;

  const sections = Array.isArray(obj.sections)
    ? obj.sections
        .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === 'object'))
        .slice(0, 8)
        .map((s, idx) => {
          const keyTerms = Array.isArray(s.keyTerms)
            ? s.keyTerms
                .map((kt) => {
                  if (typeof kt === 'string') {
                    const sep = kt.indexOf(':');
                    if (sep > 0) {
                      return {
                        term: kt.slice(0, sep).trim().slice(0, 100),
                        definition: kt
                          .slice(sep + 1)
                          .trim()
                          .slice(0, 400),
                      };
                    }
                    return null;
                  }
                  if (!kt || typeof kt !== 'object') return null;
                  const rec = kt as Record<string, unknown>;
                  return {
                    term: clampString(rec.term, 100) ?? '',
                    definition: clampString(rec.definition, 400) ?? '',
                  };
                })
                .filter((kt): kt is { term: string; definition: string } =>
                  Boolean(kt && kt.term.length >= 1 && kt.definition.length >= 2),
                )
            : [];
          return {
            id: clampString(s.id, 60) ?? `sec-${idx + 1}`,
            heading: clampString(s.heading, 160) ?? '',
            body: clampString(s.body, 8000) ?? '',
            keyTerms,
            formulaOrRule: clampString(s.formulaOrRule, 1000) ?? null,
            localExample: clampString(s.localExample, 1500) ?? null,
          };
        })
        .filter((s) => s.heading.length >= 2 && s.body.length >= 10)
    : [];

  const workedExamples = Array.isArray(obj.workedExamples)
    ? obj.workedExamples
        .filter((ex): ex is Record<string, unknown> => Boolean(ex && typeof ex === 'object'))
        .slice(0, 5)
        .map((ex, idx) => {
          const rawExpected =
            typeof ex.expectedNumeric === 'number'
              ? ex.expectedNumeric
              : typeof ex.expectedNumeric === 'string' && ex.expectedNumeric.trim() !== ''
                ? Number(ex.expectedNumeric)
                : null;
          return {
            id: clampString(ex.id, 60) ?? `ex-${idx + 1}`,
            title: clampString(ex.title, 160) ?? '',
            problem: clampString(ex.problem, 1500) ?? '',
            steps: normalizeStringArray(ex.steps, 10, 1200, 2),
            finalAnswer: clampString(ex.finalAnswer, 600) ?? '',
            verificationExpr: clampString(ex.verificationExpr, 200) ?? null,
            expectedNumeric:
              typeof rawExpected === 'number' && Number.isFinite(rawExpected) ? rawExpected : null,
          };
        })
        .filter(
          (ex) =>
            ex.title.length >= 2 &&
            ex.problem.length >= 4 &&
            ex.steps.length >= 1 &&
            ex.finalAnswer.length >= 1,
        )
    : [];

  const checkYourself = Array.isArray(obj.checkYourself)
    ? obj.checkYourself
        .filter((q): q is Record<string, unknown> => Boolean(q && typeof q === 'object'))
        .slice(0, 6)
        .map((q, idx) => {
          const opts = normalizeOptionsArray(q.options);
          const answer = clampString(q.answer, 400) ?? '';
          const explanation = clampString(q.explanation, 600) ?? answer;
          return {
            id: clampString(q.id, 60) ?? `q${idx + 1}`,
            question: clampString(q.question, 600) ?? '',
            ...(opts.length > 0 ? { options: opts } : {}),
            answer,
            explanation,
          };
        })
        .filter((q) => q.question.length >= 4 && q.answer.length >= 1)
    : [];

  const rawIntro = clampString(obj.introduction, 2000) ?? '';
  const introduction =
    rawIntro.length >= 10
      ? rawIntro
      : (sections[0]?.body.slice(0, 400) ?? `Overview of ${topic.title} in ${topic.subject.name}.`);

  const rawObjectives = normalizeStringArray(obj.objectives, 6, 300, 3);
  const objectives =
    rawObjectives.length > 0
      ? rawObjectives
      : [`Understand the core concepts of ${topic.title}`.slice(0, 300)];

  return {
    title: clampString(obj.title, 200) ?? topic.title.slice(0, 200),
    subjectName: clampString(obj.subjectName, 120) ?? topic.subject.name.slice(0, 120),
    schoolYear: clampString(obj.schoolYear, 40) ?? topic.schoolYear ?? 'SHS 1–3',
    strand: clampString(obj.strand, 120) ?? topic.strand ?? 'Core Syllabus',
    subStrand: clampString(obj.subStrand, 120) ?? topic.subStrand ?? '',
    estimatedMinutes,
    objectives,
    introduction,
    sections,
    workedExamples,
    commonMistakes: normalizeStringArray(obj.commonMistakes, 6, 400, 3),
    rememberThis: normalizeStringArray(obj.rememberThis, 6, 400, 3),
    checkYourself,
    outsideSyllabus: Boolean(obj.outsideSyllabus),
    disclaimer: LESSON_DISCLAIMER,
  };
}

export interface TopicInput {
  id: string;
  title: string;
  strand: string | null;
  subStrand: string | null;
  referenceNotes: string | null;
  schoolYear: string | null;
  subject: { name: string; syllabusVersion: string };
}

/** Tracks active in-process background promises so callers/tests can await or deduplicate them. */
const inflightJobs = new Map<string, Promise<void>>();

export function getInflightLessonJob(topicId: string): Promise<void> | undefined {
  return inflightJobs.get(topicId);
}

/**
 * Extracts and parses a JSON object from LLM text, handling optional markdown fences,
 * surrounding prose, and trailing commas.
 */
export function extractJsonObject(text: string): unknown {
  const cleaned = text
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  try {
    return JSON.parse(cleaned);
  } catch {
    // Fall through to slice extraction
  }

  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace === -1 || lastBrace <= firstBrace) {
    throw new SyntaxError('Output was not valid JSON.');
  }

  const sliced = cleaned.slice(firstBrace, lastBrace + 1);
  try {
    return JSON.parse(sliced);
  } catch {
    const withoutTrailingCommas = sliced.replace(/,\s*([}\]])/g, '$1');
    return JSON.parse(withoutTrailingCommas);
  }
}

function isTransientProviderError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const anyErr = err as {
    status?: number;
    statusCode?: number;
    code?: string;
    message?: string;
    name?: string;
  };
  const status = anyErr.status ?? anyErr.statusCode;
  if (status === 429 || (typeof status === 'number' && status >= 500)) {
    return true;
  }
  if (
    anyErr.code === 'ETIMEDOUT' ||
    anyErr.code === 'ECONNRESET' ||
    anyErr.name === 'AbortError' ||
    anyErr.name === 'TimeoutError'
  ) {
    return true;
  }
  const msg = (anyErr.message ?? '').toLowerCase();
  return (
    msg.includes('429') ||
    msg.includes('rate limit') ||
    msg.includes('quota') ||
    msg.includes('timeout') ||
    msg.includes('timed out') ||
    msg.includes('overloaded') ||
    msg.includes('503') ||
    msg.includes('502') ||
    msg.includes('529')
  );
}

export function sanitizeLessonErrorMessage(err: unknown): string {
  if (err instanceof AppError) {
    if (err.code === 'AI_UNAVAILABLE') {
      return 'AI lesson generator is temporarily unavailable. Please try again shortly.';
    }
    if (err.code === 'RATE_LIMITED') {
      return 'AI service is busy right now. Please wait a moment and try again.';
    }
    const lowerApp = err.message.toLowerCase();
    if (lowerApp.includes('timed out') || lowerApp.includes('timeout')) {
      return 'Lesson preparation took too long. Please try again.';
    }
    return err.message.slice(0, 480);
  }
  const msg = err instanceof Error ? err.message : String(err ?? '');
  const lower = msg.toLowerCase();
  if (lower.includes('429') || lower.includes('rate limit') || lower.includes('quota')) {
    return 'AI service is busy right now. Please wait a moment and try again.';
  }
  if (lower.includes('timeout') || lower.includes('timed out') || lower.includes('abort')) {
    return 'Lesson preparation took too long. Please try again.';
  }
  if (lower.includes('json') || lower.includes('schema')) {
    return 'Could not format this lesson properly. Please try again.';
  }
  return 'Could not prepare this lesson right now. Please try again.';
}

async function callLlmWithRetry(
  llm: LLMProvider,
  prompt: string,
  opts: GenerateTextOptions,
  retryBaseDelayMs = 600,
  deadlineMs = Date.now() + LESSON_JOB_BUDGET_MS,
) {
  const maxAttempts = 2;
  let lastErr: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const remainingMs = deadlineMs - Date.now();
    if (remainingMs <= 3_000) {
      throw new AppError('AI_PROVIDER_ERROR', 'Lesson preparation timed out. Please try again.');
    }
    try {
      const perCallTimeoutMs = Math.min(45_000, remainingMs);
      const signal =
        opts.signal ??
        (typeof AbortSignal?.timeout === 'function'
          ? AbortSignal.timeout(perCallTimeoutMs)
          : undefined);
      return await llm.generateText(prompt, { ...opts, signal });
    } catch (err) {
      lastErr = err;
      const budgetLeftAfterErr = deadlineMs - Date.now();
      if (attempt < maxAttempts && isTransientProviderError(err) && budgetLeftAfterErr > 12_000) {
        const delayMs = retryBaseDelayMs * Math.pow(2, attempt - 1);
        await new Promise((resolve) => setTimeout(resolve, delayMs));
        continue;
      }
      throw err;
    }
  }
  throw lastErr;
}

export async function verifyLessonMathExamples(
  content: TopicLessonContent,
): Promise<string | null> {
  const { evaluate } = await import('mathjs');
  for (const ex of content.workedExamples) {
    if (
      ex.verificationExpr &&
      typeof ex.expectedNumeric === 'number' &&
      Number.isFinite(ex.expectedNumeric)
    ) {
      try {
        const computed = Number(evaluate(ex.verificationExpr));
        const tolerance = Math.max(0.015, Math.abs(computed) * 1e-3);
        if (Number.isFinite(computed) && Math.abs(computed - ex.expectedNumeric) > tolerance) {
          return `Example "${ex.title}" failed math verification: ${ex.verificationExpr} = ${computed}, expected ${ex.expectedNumeric}`;
        }
      } catch {
        // Non-numeric or symbolic expression skipped
      }
    }
  }
  return null;
}

export async function runLessonGenerationPipeline(deps: {
  prisma: PrismaClient;
  llm: LLMProvider;
  logger: Logger;
  userId: string;
  topic: TopicInput;
  retryBaseDelayMs?: number;
}): Promise<{ content: TopicLessonContent; status: LessonStatus; mathWarning: string | null }> {
  const { prisma, llm, logger, userId, topic, retryBaseDelayMs } = deps;
  if (!llm.isConfigured()) {
    throw new AppError('AI_UNAVAILABLE', 'Lesson generator is temporarily unavailable.');
  }

  const buildPrompt = (retryReason?: string) =>
    [
      `Write an original, readable Ghanaian SHS study lesson for the topic below.`,
      `Subject: ${topic.subject.name}`,
      `Topic: ${topic.title}`,
      `SHS Year: ${topic.schoolYear ?? 'SHS 1–3'}`,
      `Syllabus Strand: ${topic.strand ?? 'Core Syllabus'}${topic.subStrand ? ` / ${topic.subStrand}` : ''}`,
      `Syllabus Version: ${topic.subject.syllabusVersion}`,
      topic.referenceNotes ? `Admin Reference Notes (MUST FOLLOW):\n${topic.referenceNotes}` : '',
      retryReason ? `PREVIOUS OUTPUT ERROR (FIX THIS): ${retryReason}` : '',
      `Rules:`,
      `- Use clear, simple English suitable for Ghanaian SHS students, with relatable Ghanaian examples where natural.`,
      `- Write 100% ORIGINAL explanations in your own words. Do NOT copy textbooks or WAEC past papers, and never claim the content is official WAEC or GES material.`,
      `- For maths/science equations use LaTeX ($...$ inline, $$...$$ display). For numeric worked examples, include "verificationExpr" (a valid mathjs arithmetic expression) and "expectedNumeric" so we can verify the arithmetic.`,
      `- Include 3–5 objectives, 2–5 short sections (with keyTerms, optional formulaOrRule, optional localExample), 1–3 workedExamples, commonMistakes, rememberThis, and 5 checkYourself questions. Set "estimatedMinutes" to an integer between 5 and 25.`,
      `- If the topic cannot be reliably explained at SHS level, set "outsideSyllabus": true and explain honestly.`,
      `- Return ONLY valid JSON matching the schema with no markdown code fences.`,
      `JSON shape: {"title":"...","subjectName":"...","schoolYear":"...","strand":"...","subStrand":"...","estimatedMinutes":8,"objectives":["..."],"introduction":"...","sections":[{"id":"sec-1","heading":"...","body":"...","keyTerms":[{"term":"...","definition":"..."}],"formulaOrRule":null,"localExample":null}],"workedExamples":[{"id":"ex-1","title":"...","problem":"...","steps":["..."],"finalAnswer":"...","verificationExpr":null,"expectedNumeric":null}],"commonMistakes":["..."],"rememberThis":["..."],"checkYourself":[{"id":"q1","question":"...","options":["A","B","C","D"],"answer":"...","explanation":"..."}],"outsideSyllabus":false}`,
    ]
      .filter(Boolean)
      .join('\n\n');

  let validated: TopicLessonContent | null = null;
  let needsReview = false;
  let mathWarning: string | null = null;
  let lastReason = '';
  const deadlineMs = Date.now() + LESSON_JOB_BUDGET_MS;

  for (let attempt = 1; attempt <= 2; attempt += 1) {
    if (attempt > 1 && deadlineMs - Date.now() <= 12_000) {
      break;
    }
    const startedAt = Date.now();
    const res = await callLlmWithRetry(
      llm,
      buildPrompt(lastReason || undefined),
      {
        systemPrompt: 'You are a Ghanaian SHS curriculum writer. Output strict valid JSON only.',
        maxOutputTokens: 8192,
        responseMimeType: 'application/json',
      },
      retryBaseDelayMs,
      deadlineMs,
    );

    void recordUsageEvent(prisma, {
      userId,
      feature: 'shs_ai',
      model: llm.modelName,
      tokensIn: res.usage?.inputTokens ?? 0,
      tokensOut: res.usage?.outputTokens ?? 0,
      durationMs: Date.now() - startedAt,
      status: 'success',
      route: '/api/v1/shs/lessons/:topicId',
    });

    let rawJson: unknown;
    try {
      rawJson = extractJsonObject(res.text);
    } catch {
      lastReason = 'Output was not valid JSON or was truncated.';
      continue;
    }

    const normalized = normalizeLessonPayload(rawJson, topic);
    const parsed = topicLessonContentSchema.safeParse(normalized);
    if (!parsed.success) {
      lastReason = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
      logger.warn(
        { topicId: topic.id, attempt, issues: lastReason },
        'SHS lesson JSON failed schema validation',
      );
      continue;
    }

    const safety = screenShsLessonContent(JSON.stringify(parsed.data));
    if (safety.flagged) {
      lastReason = 'Generated content triggered SHS safety filter.';
      continue;
    }

    const mathErr = await verifyLessonMathExamples(parsed.data);
    if (mathErr) {
      if (attempt === 1) {
        lastReason = mathErr;
        continue;
      }
      needsReview = true;
      mathWarning = mathErr;
      logger.warn(
        { topicId: topic.id, mathWarning },
        'SHS lesson saved with needs_review after math verification mismatch',
      );
    }

    validated = {
      ...parsed.data,
      disclaimer: LESSON_DISCLAIMER,
    };
    break;
  }

  if (!validated) {
    logger.warn({ topicId: topic.id, lastReason }, 'SHS lesson generation failed validation');
    throw new AppError(
      'AI_BAD_OUTPUT',
      lastReason || 'Could not prepare a verified lesson right now. Please try again.',
    );
  }

  return {
    content: validated,
    status: needsReview ? 'needs_review' : 'draft',
    mathWarning,
  };
}

/**
 * Acquires a DB-backed lock on TopicLesson and runs generation asynchronously in the background.
 * Returns the current TopicLesson row immediately so the HTTP request never blocks on the LLM.
 */
export async function enqueueTopicLessonJob(deps: {
  prisma: PrismaClient;
  llm: LLMProvider;
  logger: Logger;
  userId: string;
  topic: TopicInput;
  forceRegenerate?: boolean;
  retryFailed?: boolean;
  retryBaseDelayMs?: number;
}) {
  const {
    prisma,
    llm,
    logger,
    userId,
    topic,
    forceRegenerate = false,
    retryFailed = false,
    retryBaseDelayMs,
  } = deps;

  const now = new Date();
  const existing = await prisma.topicLesson.findUnique({ where: { topicId: topic.id } });
  const existingHasValidContent = Boolean(existing && hasValidLessonContent(existing.contentJson));

  if (existing && !forceRegenerate) {
    if (existing.jobStatus === 'ready' && existingHasValidContent) {
      return existing;
    }
    if (inflightJobs.has(topic.id)) {
      return existing;
    }
    const lockActive =
      (existing.jobStatus === 'queued' || existing.jobStatus === 'generating') &&
      existing.generationLockedUntil !== null &&
      existing.generationLockedUntil > now;
    const isOrphanedOnRetry =
      retryFailed &&
      lockActive &&
      (!existing.generationStartedAt ||
        now.getTime() - existing.generationStartedAt.getTime() >= LESSON_ORPHAN_GRACE_MS);
    if (lockActive && !isOrphanedOnRetry) {
      return existing;
    }
    if (existing.jobStatus === 'failed' && !retryFailed) {
      return existing;
    }
  }

  if (!llm.isConfigured()) {
    throw new AppError('AI_UNAVAILABLE', 'Lesson generator is temporarily unavailable.');
  }

  const lockedUntil = new Date(now.getTime() + LESSON_LOCK_TTL_MS);
  let claimedRow = existing;
  let acquired = false;

  if (!existing) {
    try {
      claimedRow = await prisma.topicLesson.create({
        data: {
          topicId: topic.id,
          contentJson: {},
          status: 'draft',
          jobStatus: 'queued',
          generationError: null,
          generationStartedAt: now,
          generationLockedUntil: lockedUntil,
          model: llm.modelName,
          promptVersion: LESSON_PROMPT_VERSION,
        },
      });
      acquired = true;
    } catch {
      claimedRow = await prisma.topicLesson.findUnique({ where: { topicId: topic.id } });
    }
  } else {
    const reclaimCorruptReady = existing.jobStatus === 'ready' && !existingHasValidContent;
    const reclaimOrphaned =
      retryFailed &&
      !inflightJobs.has(topic.id) &&
      (existing.jobStatus === 'queued' || existing.jobStatus === 'generating') &&
      (!existing.generationStartedAt ||
        now.getTime() - existing.generationStartedAt.getTime() >= LESSON_ORPHAN_GRACE_MS);

    const whereGuard =
      forceRegenerate || reclaimCorruptReady || reclaimOrphaned
        ? { id: existing.id }
        : {
            id: existing.id,
            OR: [
              { jobStatus: 'failed' as const },
              { generationLockedUntil: null },
              { generationLockedUntil: { lt: now } },
            ],
          };
    const updated = await prisma.topicLesson.updateMany({
      where: whereGuard,
      data: {
        jobStatus: 'queued',
        generationError: null,
        generationStartedAt: now,
        generationLockedUntil: lockedUntil,
      },
    });
    acquired = updated.count > 0;
    claimedRow = await prisma.topicLesson.findUnique({ where: { topicId: topic.id } });
  }

  if (acquired && !inflightJobs.has(topic.id)) {
    const hasPriorContent = existingHasValidContent;

    const jobPromise = (async () => {
      try {
        await prisma.topicLesson.update({
          where: { topicId: topic.id },
          data: { jobStatus: 'generating' },
        });

        const result = await runLessonGenerationPipeline({
          prisma,
          llm,
          logger,
          userId,
          topic,
          retryBaseDelayMs,
        });

        await prisma.topicLesson.update({
          where: { topicId: topic.id },
          data: {
            contentJson: result.content as unknown as Prisma.InputJsonValue,
            status: result.status,
            jobStatus: 'ready',
            generationError: null,
            generationLockedUntil: null,
            generatedAt: new Date(),
            model: llm.modelName,
            promptVersion: LESSON_PROMPT_VERSION,
            ...(hasPriorContent ? { version: { increment: 1 } } : {}),
          },
        });
      } catch (err) {
        const safeMessage = sanitizeLessonErrorMessage(err);
        logger.warn({ topicId: topic.id, err, safeMessage }, 'Background SHS lesson job failed');
        void recordUsageEvent(prisma, {
          userId,
          feature: 'shs_ai',
          model: llm.modelName,
          tokensIn: 0,
          tokensOut: 0,
          durationMs: Date.now() - now.getTime(),
          status: 'error',
          route: '/api/v1/shs/lessons/:topicId',
        });
        await prisma.topicLesson
          .update({
            where: { topicId: topic.id },
            data: {
              jobStatus: 'failed',
              generationError: safeMessage,
              generationLockedUntil: null,
            },
          })
          .catch(() => undefined);
      } finally {
        inflightJobs.delete(topic.id);
      }
    })();

    inflightJobs.set(topic.id, jobPromise);
  }

  return claimedRow!;
}

/**
 * Releases any orphaned in-progress lesson locks left behind by a crashed/restarted server process.
 */
export async function releaseStaleLessonLocks(
  prisma: PrismaClient,
  logger: Logger,
): Promise<number> {
  if (!prisma.topicLesson?.updateMany) return 0;
  try {
    const staleBefore = new Date(Date.now() - LESSON_ORPHAN_GRACE_MS);
    const result = await prisma.topicLesson.updateMany({
      where: {
        jobStatus: { in: ['queued', 'generating'] },
        OR: [{ generationStartedAt: null }, { generationStartedAt: { lt: staleBefore } }],
      },
      data: {
        jobStatus: 'failed',
        generationError: 'Lesson preparation was interrupted. Please click Retry to load it.',
        generationLockedUntil: null,
      },
    });
    if (result.count > 0) {
      logger.warn({ count: result.count }, 'Released stale SHS lesson generation locks on startup');
    }
    return result.count;
  } catch (err) {
    logger.warn({ err }, 'Could not check/release stale SHS lesson locks on startup');
    return 0;
  }
}

/**
 * Synchronous wrapper used by admin tools/tests that need the completed lesson row.
 */
export async function generateTopicLessonContent(deps: {
  prisma: PrismaClient;
  llm: LLMProvider;
  logger: Logger;
  userId: string;
  topic: TopicInput;
  forceRegenerate?: boolean;
  retryBaseDelayMs?: number;
}) {
  const { prisma, topic, forceRegenerate = false } = deps;
  if (!forceRegenerate) {
    const existing = await prisma.topicLesson.findUnique({ where: { topicId: topic.id } });
    if (existing && existing.jobStatus === 'ready' && hasValidLessonContent(existing.contentJson)) {
      return existing;
    }
  }

  await enqueueTopicLessonJob({ ...deps, retryFailed: true });
  const pending = inflightJobs.get(topic.id);
  if (pending) {
    await pending;
  }

  const finalRow = await prisma.topicLesson.findUnique({ where: { topicId: topic.id } });
  if (!finalRow || finalRow.jobStatus !== 'ready') {
    throw new AppError(
      'AI_BAD_OUTPUT',
      finalRow?.generationError ??
        'Could not prepare a verified lesson right now. Please try again.',
    );
  }
  return finalRow;
}
