import { z } from 'zod';
import type { AiAction, LearnerType } from '@prisma/client';
import type { LLMProvider } from '../../lib/llm/provider';
import { AppError } from '../../lib/errors';

export type QuizQuestionType =
  'single_choice' | 'true_false' | 'fill_blank' | 'multi_select' | 'short_answer' | 'theory';

export type QuizDifficulty = 'easy' | 'medium' | 'hard';

export interface QuizIntent {
  count: number;
  questionType: QuizQuestionType | 'mixed';
  difficulty: QuizDifficulty;
  topicHint: string;
  allowAllOrNoneAbove: boolean;
  isFollowUpEdit: boolean;
}

export interface StoredQuizOption {
  id: string;
  text: string;
}

export interface ValidatedQuizQuestion {
  type: QuizQuestionType;
  stem: string;
  options: StoredQuizOption[];
  correctIndex: number | null;
  correctAnswer: Record<string, unknown>;
  explanation: string;
  topic: string;
  difficulty: QuizDifficulty;
  sourceRef: string | null;
}

export interface ValidatedGeneratedQuiz {
  title: string;
  quizType: string;
  difficulty: QuizDifficulty;
  leadIn: string;
  materialWarning?: string;
  questions: ValidatedQuizQuestion[];
}

export interface PublicQuizQuestion {
  id: string;
  position: number;
  type: QuizQuestionType;
  stem: string;
  options: StoredQuizOption[];
  topic: string | null;
  difficulty: string | null;
  sourceRef: string | null;
}

export interface PublicQuizAttemptResult {
  attemptId: string;
  score: number;
  total: number;
  percentage: number;
  durationSeconds: number | null;
  summary: string;
  takenAt: string;
  weakTopics: Array<{
    topic: string;
    mistakes: number;
    total: number;
    lessonId?: string | null;
    deckId?: string | null;
  }>;
  results: Array<{
    questionId: string;
    type: QuizQuestionType;
    stem: string;
    options: StoredQuizOption[];
    topic: string | null;
    sourceRef: string | null;
    correct: boolean;
    studentAnswer: unknown;
    correctAnswer: unknown;
    explanation: string;
    aiFeedback?: string | null;
  }>;
}

export interface PublicChatQuiz {
  id: string;
  title: string;
  topic: string | null;
  quizType: string;
  difficulty: string;
  sourceLabel: string | null;
  courseId: string | null;
  savedToStudy: boolean;
  questionCount: number;
  questions: PublicQuizQuestion[];
  draftAnswers: Record<string, unknown> | null;
  latestAttempt: PublicQuizAttemptResult | null;
}

const QUIZ_TRIGGER_RE =
  /\b(quiz\s+me|make\s+(?:a\s+)?(?:quiz|practice\s+exam(?:ination)?|\d+\s+.*?(?:questions?|mcqs?|objectives?))|(?:create|generate|give\s+me)\s+(?:an?\s+)?(?:[\w-]+\s+){0,5}?(?:quiz|practice\s+exam(?:ination)?|exam(?:ination)?|test|practice\s+questions?|multiple[- ]?choice|objective|mcqs?|true\s+or\s+false|fill[- ]in[- ]the[- ]blank|short[- ]answer|theory|essay)|give\s+me\s+another\s+(?:quiz|test|exam)|test\s+(?:me|my\s+understanding)|\d+\s+(?:objective|mcq|multiple[- ]choice|true\s*(?:\/|or)\s*false|fill[- ]in[- ]the[- ]blank|short[- ]answer|theory|practice\s+exam)\s+questions?)\b/i;

const FOLLOW_UP_EDIT_RE =
  /^(?:make\s+it\s+\d+|make\s+(?:them|it)\s+(?:harder|easier|more\s+challenging|simpler)|(?:harder|easier)\s*(?:quiz|questions?)?|only\s+chapter\s+\d+.*|switch\s+to\s+(?:true\s+or\s+false|fill\s+in\s+the\s+blank|objective|multiple[- ]choice|short\s+answer|theory))$/i;

/**
 * Parses whether a user message is requesting an interactive quiz card.
 * Respects instruction-first: returns null if no prompt/action was given.
 */
export function parseQuizIntent(
  content: string,
  action: AiAction | null | undefined,
  hasPriorQuizInConversation = false,
): QuizIntent | null {
  const trimmed = content.trim();

  // Instruction-first: attached file with no instruction asks what to do instead of generating.
  if (!trimmed && action !== 'quiz_me') {
    return null;
  }

  const isFollowUpEdit = hasPriorQuizInConversation && FOLLOW_UP_EDIT_RE.test(trimmed);
  const triggered = action === 'quiz_me' || QUIZ_TRIGGER_RE.test(trimmed) || isFollowUpEdit;
  if (!triggered) return null;

  // Extract count (1..30, default 10)
  const countMatch = trimmed.match(/\b(\d{1,2})\b/);
  let count = countMatch ? Number(countMatch[1]) : 10;
  if (!Number.isFinite(count) || count < 1) count = 10;
  if (count > 30) count = 30;

  let questionType: QuizQuestionType | 'mixed' = 'single_choice';
  const asksBothMcqAndTheory =
    /\b(mcqs?|multiple[- ]?choice|objective)\b/i.test(trimmed) &&
    /\b(theory|essay|written)\b/i.test(trimmed);
  if (/\bmixed\b/i.test(trimmed) || asksBothMcqAndTheory) {
    questionType = 'mixed';
  } else if (/\b(true\s*(?:or|\/)\s*false|t\/f)\b/i.test(trimmed)) {
    questionType = 'true_false';
  } else if (/\b(fill[- ]?in[- ]?(?:the)?[- ]?blank|cloze|gap[- ]?fill)\b/i.test(trimmed)) {
    questionType = 'fill_blank';
  } else if (
    /\b(multi(?:ple)?[- ]?(?:answer|select)|checkbox(?:es)?|select\s+all\s+that\s+apply)\b/i.test(
      trimmed,
    )
  ) {
    questionType = 'multi_select';
  } else if (/\b(short[- ]?answer)\b/i.test(trimmed)) {
    questionType = 'short_answer';
  } else if (/\b(theory|essay|structured)\b/i.test(trimmed)) {
    questionType = 'theory';
  } else if (/\b(practice\s+exam(?:ination)?|create\s+an\s+exam(?:ination)?)\b/i.test(trimmed)) {
    questionType = 'mixed';
  }

  let difficulty: QuizDifficulty = 'medium';
  if (/\b(easy|beginner|simple|basic|foundation)\b/i.test(trimmed)) {
    difficulty = 'easy';
  } else if (/\b(hard|harder|difficult|challenging|advanced|wassce\s+hard)\b/i.test(trimmed)) {
    difficulty = 'hard';
  }

  const allowAllOrNoneAbove = /\b(all\s+of\s+the\s+above|none\s+of\s+the\s+above)\b/i.test(trimmed);

  return {
    count,
    questionType,
    difficulty,
    topicHint: trimmed.slice(0, 200),
    allowAllOrNoneAbove,
    isFollowUpEdit,
  };
}

const rawLlmQuestionSchema = z.object({
  type: z
    .enum(['single_choice', 'true_false', 'fill_blank', 'multi_select', 'short_answer', 'theory'])
    .default('single_choice'),
  stem: z.string().trim().min(5),
  options: z.array(z.string().trim().min(1)).optional().default([]),
  correctIndex: z.number().int().min(0).max(5).nullable().optional(),
  correctIndices: z.array(z.number().int().min(0).max(5)).optional(),
  acceptedAnswers: z.array(z.string().trim().min(1)).optional(),
  rubric: z.string().trim().optional(),
  sampleAnswer: z.string().trim().optional(),
  explanation: z.string().trim().min(3),
  topic: z.string().trim().min(1).default('General'),
  difficulty: z.enum(['easy', 'medium', 'hard']).optional(),
  sourceRef: z.string().trim().nullable().optional(),
});

const rawLlmQuizSchema = z.object({
  title: z.string().trim().min(2).max(140),
  leadIn: z.string().trim().min(3).max(260),
  materialWarning: z.string().trim().max(300).optional(),
  questions: z.array(rawLlmQuestionSchema).min(1),
});

const ALL_OR_NONE_ABOVE_RE = /\b(all|none)\s+of\s+the\s+(above|options|foregoing)\b/i;

function normalizeStemForDupCheck(stem: string): string {
  return stem
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function shuffleWithIds(
  rawOptions: string[],
  correctIndices: number[],
): { options: StoredQuizOption[]; mappedIndices: number[]; mappedIds: string[] } {
  const tagged = rawOptions.map((text, idx) => ({
    text,
    wasCorrect: correctIndices.includes(idx),
  }));

  // Fisher-Yates shuffle
  for (let i = tagged.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = tagged[i]!;
    tagged[i] = tagged[j]!;
    tagged[j] = tmp;
  }

  const ids = ['a', 'b', 'c', 'd', 'e', 'f'];
  const options: StoredQuizOption[] = tagged.map((t, idx) => ({
    id: `opt_${ids[idx] ?? idx}`,
    text: t.text,
  }));

  const mappedIndices: number[] = [];
  const mappedIds: string[] = [];
  tagged.forEach((t, idx) => {
    if (t.wasCorrect) {
      mappedIndices.push(idx);
      mappedIds.push(options[idx]!.id);
    }
  });

  return { options, mappedIndices, mappedIds };
}

/**
 * Validates raw LLM quiz JSON against strict pedagogical & structural rules.
 * Returns normalized questions + list of validation error messages if invalid.
 */
export function validateRawQuizPayload(
  raw: unknown,
  intent: QuizIntent,
  expectedCount: number,
  existingStems: Set<string> = new Set(),
): { quiz: ValidatedGeneratedQuiz | null; errors: string[] } {
  const parsed = rawLlmQuizSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      quiz: null,
      errors: [`JSON schema mismatch: ${parsed.error.issues.map((i) => i.message).join('; ')}`],
    };
  }

  const data = parsed.data;
  const errors: string[] = [];

  if (data.questions.length !== expectedCount && !data.materialWarning) {
    errors.push(`Expected ${expectedCount} questions, got ${data.questions.length}.`);
  }

  const seenStems = new Set(existingStems);
  const validatedQuestions: ValidatedQuizQuestion[] = [];

  data.questions.forEach((q, idx) => {
    const qNum = idx + 1;
    const normStem = normalizeStemForDupCheck(q.stem);
    if (seenStems.has(normStem)) {
      errors.push(`Question ${qNum} duplicates an earlier question.`);
      return;
    }
    seenStems.add(normStem);

    if (q.type === 'single_choice') {
      if (q.options.length !== 4) {
        errors.push(`Question ${qNum} must have exactly 4 options (got ${q.options.length}).`);
        return;
      }
      const distinct = new Set(q.options.map((o) => o.toLowerCase().trim()));
      if (distinct.size !== 4) {
        errors.push(`Question ${qNum} has duplicate options.`);
        return;
      }
      if (!intent.allowAllOrNoneAbove && q.options.some((o) => ALL_OR_NONE_ABOVE_RE.test(o))) {
        errors.push(`Question ${qNum} uses "All/None of the above" which is disallowed.`);
        return;
      }
      if (
        q.correctIndex === null ||
        q.correctIndex === undefined ||
        q.correctIndex < 0 ||
        q.correctIndex > 3
      ) {
        errors.push(`Question ${qNum} must specify a valid single correctIndex (0..3).`);
        return;
      }

      const { options, mappedIndices, mappedIds } = shuffleWithIds(q.options, [q.correctIndex]);
      validatedQuestions.push({
        type: 'single_choice',
        stem: q.stem,
        options,
        correctIndex: mappedIndices[0] ?? 0,
        correctAnswer: {
          optionId: mappedIds[0],
          correctIndex: mappedIndices[0] ?? 0,
          correctText: options[mappedIndices[0] ?? 0]?.text ?? '',
        },
        explanation: q.explanation,
        topic: q.topic,
        difficulty: q.difficulty ?? intent.difficulty,
        sourceRef: q.sourceRef ?? null,
      });
    } else if (q.type === 'true_false') {
      const tfOptions: StoredQuizOption[] = [
        { id: 'opt_true', text: 'True' },
        { id: 'opt_false', text: 'False' },
      ];
      const ci = q.correctIndex === 1 ? 1 : 0;
      validatedQuestions.push({
        type: 'true_false',
        stem: q.stem,
        options: tfOptions,
        correctIndex: ci,
        correctAnswer: {
          optionId: tfOptions[ci]!.id,
          correctIndex: ci,
          correctText: tfOptions[ci]!.text,
        },
        explanation: q.explanation,
        topic: q.topic,
        difficulty: q.difficulty ?? intent.difficulty,
        sourceRef: q.sourceRef ?? null,
      });
    } else if (q.type === 'multi_select') {
      if (q.options.length !== 4) {
        errors.push(`Question ${qNum} (multi_select) must have 4 options.`);
        return;
      }
      const indices = (q.correctIndices ?? []).filter((n) => n >= 0 && n <= 3);
      if (indices.length < 2) {
        errors.push(`Question ${qNum} (multi_select) needs at least 2 correctIndices.`);
        return;
      }
      const { options, mappedIds } = shuffleWithIds(q.options, indices);
      validatedQuestions.push({
        type: 'multi_select',
        stem: q.stem,
        options,
        correctIndex: null,
        correctAnswer: {
          optionIds: mappedIds,
          correctTexts: options.filter((o) => mappedIds.includes(o.id)).map((o) => o.text),
        },
        explanation: q.explanation,
        topic: q.topic,
        difficulty: q.difficulty ?? intent.difficulty,
        sourceRef: q.sourceRef ?? null,
      });
    } else if (q.type === 'fill_blank') {
      const accepted = (q.acceptedAnswers ?? []).map((s) => s.trim()).filter(Boolean);
      if (accepted.length === 0) {
        errors.push(`Question ${qNum} (fill_blank) needs acceptedAnswers.`);
        return;
      }
      validatedQuestions.push({
        type: 'fill_blank',
        stem: q.stem,
        options: [],
        correctIndex: null,
        correctAnswer: { acceptedAnswers: accepted },
        explanation: q.explanation,
        topic: q.topic,
        difficulty: q.difficulty ?? intent.difficulty,
        sourceRef: q.sourceRef ?? null,
      });
    } else {
      // short_answer or theory
      validatedQuestions.push({
        type: q.type,
        stem: q.stem,
        options: [],
        correctIndex: null,
        correctAnswer: {
          rubric: q.rubric || q.explanation,
          sampleAnswer: q.sampleAnswer || q.explanation,
        },
        explanation: q.explanation,
        topic: q.topic,
        difficulty: q.difficulty ?? intent.difficulty,
        sourceRef: q.sourceRef ?? null,
      });
    }
  });

  if (errors.length > 0) {
    return { quiz: null, errors };
  }

  return {
    quiz: {
      title: data.title,
      quizType: intent.questionType,
      difficulty: intent.difficulty,
      leadIn: data.leadIn,
      materialWarning: data.materialWarning,
      questions: validatedQuestions,
    },
    errors: [],
  };
}

function extractJsonObject(raw: string): unknown {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/```\s*$/, '')
    .trim();
  const first = cleaned.indexOf('{');
  const last = cleaned.lastIndexOf('}');
  if (first === -1 || last === -1 || last < first) {
    throw new Error('Model response did not contain a JSON object.');
  }
  return JSON.parse(cleaned.slice(first, last + 1));
}

export async function generateStructuredQuizWithRetries(params: {
  llm: LLMProvider;
  userPrompt: string;
  contextMaterial: string;
  learnerType: LearnerType;
  intent: QuizIntent;
  signal?: AbortSignal;
  onProgress?: (doneCount: number, totalCount: number) => void;
}): Promise<{
  quiz: ValidatedGeneratedQuiz;
  inputTokens: number;
  outputTokens: number;
  model: string;
  retried: number;
}> {
  const { llm, userPrompt, contextMaterial, learnerType, intent, signal, onProgress } = params;
  const totalCount = intent.count;
  const CHUNK_SIZE = 12;

  const allQuestions: ValidatedQuizQuestion[] = [];
  const existingStems = new Set<string>();
  let title = '';
  let leadIn = '';
  let materialWarning: string | undefined;
  let totalInputTokens = 0;
  let totalOutputTokens = 0;
  let usedModel = 'unknown';
  let retried = 0;

  const styleGuide =
    learnerType === 'shs'
      ? 'SHS Student Audience: Write WASSCE-style objective/practice questions using clear, age-appropriate language aligned to SHS curriculum topics.'
      : learnerType === 'nursing_training' ||
          learnerType === 'midwifery_training' ||
          learnerType === 'health_training'
        ? `Health & Clinical College Audience (${learnerType.replace(/_/g, ' ')}): Include clinical scenario, pathophysiology, pharmacology, and applied practice questions alongside core recall.`
        : learnerType === 'teacher_training'
          ? 'Teacher Training College Audience: Include pedagogy, curriculum, classroom assessment, and applied teaching-practice questions alongside core recall.'
          : 'Tertiary & College Student Audience: Include conceptual and application-based questions as well as core recall.';

  const chunkCount = Math.ceil(totalCount / CHUNK_SIZE);

  for (let c = 0; c < chunkCount; c += 1) {
    const remaining = totalCount - allQuestions.length;
    const batchCount = Math.min(CHUNK_SIZE, remaining);
    if (batchCount <= 0) break;

    const systemInstruction = `You are AWAL's structured quiz engine. Return ONLY valid JSON (no markdown fences, no commentary).
${styleGuide}

JSON schema:
{
  "title": "Short quiz title (e.g. 12 Objective Questions: Supply Chain)",
  "leadIn": "One friendly, concise sentence introducing the quiz (no answers).",
  "materialWarning": "Optional note ONLY if the provided source material is too short to support all requested questions.",
  "questions": [
    {
      "type": "${intent.questionType === 'mixed' ? 'single_choice|true_false|fill_blank|multi_select|short_answer|theory' : intent.questionType}",
      "stem": "Clear original question stem. Use $...$ for maths.",
      "options": ["Option A", "Option B", "Option C", "Option D"],
      "correctIndex": 0,
      "correctIndices": [0, 2],
      "acceptedAnswers": ["exact answer", "synonym"],
      "rubric": "Key marking points for short_answer/theory",
      "sampleAnswer": "Model answer for short_answer/theory",
      "explanation": "Concise 1-2 sentence explanation shown AFTER submission.",
      "topic": "Specific sub-topic name",
      "difficulty": "${intent.difficulty}",
      "sourceRef": "Page/Slide reference if from provided material, else null"
    }
  ]
}

STRICT RULES:
- Generate EXACTLY ${batchCount} unique questions in this batch.
- For single_choice: provide EXACTLY 4 distinct plausible options and correctIndex (0..3). NEVER use "All of the above" or "None of the above"${intent.allowAllOrNoneAbove ? ' unless explicitly asked' : ''}.
- For true_false: options must be ["True", "False"] and correctIndex 0 or 1.
- For fill_blank: use ______ in the stem and provide acceptedAnswers.
- Base questions ONLY on the attached/RAG material when provided; never invent facts from missing pages.
- Never repeat any of these already-generated stems: ${Array.from(existingStems).slice(-12).join(' | ') || 'none'}.`;

    const baseUserMsg = `Student request: "${userPrompt}"
Target question type: ${intent.questionType}
Difficulty: ${intent.difficulty}
Batch ${c + 1} of ${chunkCount}: generate ${batchCount} questions.
${contextMaterial ? `\nReference Material:\n${contextMaterial.slice(0, 14_000)}` : ''}`;

    let batchQuiz: ValidatedGeneratedQuiz | null = null;
    let lastErrors: string[] = [];

    for (let attempt = 0; attempt < 2; attempt += 1) {
      if (attempt > 0) retried += 1;
      const promptPayload =
        attempt === 0
          ? baseUserMsg
          : `${baseUserMsg}\n\nPREVIOUS OUTPUT FAILED VALIDATION:\n- ${lastErrors.join('\n- ')}\nFix every issue and return strictly valid JSON.`;

      const res = await llm.generateText(promptPayload, {
        systemPrompt: systemInstruction,
        temperature: attempt === 0 ? 0.4 : 0.2,
        maxOutputTokens: 3200,
        responseMimeType: 'application/json',
        signal,
      });

      totalInputTokens += res.usage?.inputTokens ?? 0;
      totalOutputTokens += res.usage?.outputTokens ?? 0;
      usedModel = llm.modelName || usedModel;

      try {
        const rawJson = extractJsonObject(res.text);
        const { quiz, errors } = validateRawQuizPayload(rawJson, intent, batchCount, existingStems);
        if (quiz) {
          batchQuiz = quiz;
          break;
        }
        lastErrors = errors;
      } catch (err) {
        lastErrors = [err instanceof Error ? err.message : 'Invalid JSON format'];
      }
    }

    if (!batchQuiz) {
      throw new AppError(
        'AI_PROVIDER_ERROR',
        `AWAL could not build a valid quiz (${lastErrors[0] ?? 'validation failed'}). Please try rephrasing or narrowing the topic.`,
      );
    }

    if (!title) title = batchQuiz.title;
    if (!leadIn) leadIn = batchQuiz.leadIn;
    if (batchQuiz.materialWarning && !materialWarning) materialWarning = batchQuiz.materialWarning;

    for (const q of batchQuiz.questions) {
      allQuestions.push(q);
      existingStems.add(normalizeStemForDupCheck(q.stem));
    }

    onProgress?.(allQuestions.length, totalCount);
  }

  return {
    quiz: {
      title: title || `${allQuestions.length} Practice Questions`,
      quizType: intent.questionType,
      difficulty: intent.difficulty,
      leadIn: leadIn || `Here is your ${allQuestions.length}-question quiz. Answer directly below.`,
      materialWarning,
      questions: allQuestions,
    },
    inputTokens: totalInputTokens,
    outputTokens: totalOutputTokens,
    model: usedModel,
    retried,
  };
}

/**
 * Strips all server-side answer keys & explanations before sending a quiz to the client.
 */
export function toPublicChatQuiz(quizRow: {
  id: string;
  title: string;
  topic: string | null;
  quizType: string;
  difficulty: string;
  sourceLabel: string | null;
  courseId: string | null;
  savedToStudy: boolean;
  draftAnswers: unknown;
  questions: Array<{
    id: string;
    position: number;
    type: string;
    prompt: string;
    options: unknown;
    topic: string | null;
    difficulty: string | null;
    sourceRef: string | null;
  }>;
  latestAttempt?: PublicQuizAttemptResult | null;
}): PublicChatQuiz {
  const safeQuestions: PublicQuizQuestion[] = quizRow.questions.map((q) => {
    const rawOpts = Array.isArray(q.options) ? q.options : [];
    const options: StoredQuizOption[] = rawOpts.map((opt, idx) => {
      if (typeof opt === 'string') return { id: `opt_${idx}`, text: opt };
      const o = opt as { id?: string; text?: string };
      return { id: String(o.id ?? `opt_${idx}`), text: String(o.text ?? '') };
    });
    return {
      id: q.id,
      position: q.position,
      type: (q.type as QuizQuestionType) || 'single_choice',
      stem: q.prompt,
      options,
      topic: q.topic,
      difficulty: q.difficulty,
      sourceRef: q.sourceRef,
    };
  });

  return {
    id: quizRow.id,
    title: quizRow.title,
    topic: quizRow.topic,
    quizType: quizRow.quizType,
    difficulty: quizRow.difficulty,
    sourceLabel: quizRow.sourceLabel,
    courseId: quizRow.courseId,
    savedToStudy: quizRow.savedToStudy,
    questionCount: safeQuestions.length,
    questions: safeQuestions,
    draftAnswers:
      quizRow.draftAnswers && typeof quizRow.draftAnswers === 'object'
        ? (quizRow.draftAnswers as Record<string, unknown>)
        : null,
    latestAttempt: quizRow.latestAttempt ?? null,
  };
}
