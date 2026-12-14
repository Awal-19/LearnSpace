import { Prisma, type PrismaClient } from '@prisma/client';
import type { LLMProvider } from '../../lib/llm/provider';
import { AppError } from '../../lib/errors';
import {
  toPublicChatQuiz,
  type PublicChatQuiz,
  type PublicQuizAttemptResult,
  type QuizQuestionType,
  type StoredQuizOption,
} from './quizGenerator';

export const DAILY_CHAT_QUIZ_LIMIT = 15;

function utcDayStart(now = new Date()): { dayStart: Date; resetsAt: string } {
  const y = now.getUTCFullYear();
  const m = now.getUTCMonth();
  const d = now.getUTCDate();
  return {
    dayStart: new Date(Date.UTC(y, m, d)),
    resetsAt: new Date(Date.UTC(y, m, d + 1)).toISOString(),
  };
}

export async function enforceQuizDailyQuota(prisma: PrismaClient, userId: string): Promise<void> {
  const { dayStart, resetsAt } = utcDayStart();
  const usedToday = await prisma.quiz.count({
    where: {
      userId,
      messageId: { not: null },
      createdAt: { gte: dayStart },
    },
  });
  if (usedToday >= DAILY_CHAT_QUIZ_LIMIT) {
    throw new AppError(
      'AI_BUDGET_EXCEEDED',
      `Daily limit of ${DAILY_CHAT_QUIZ_LIMIT} generated chat quizzes reached.`,
      { resetsAt },
    );
  }
}

function normalizeBlank(val: string): string {
  return val
    .toLowerCase()
    .replace(/[.,!?;:'"()[\]]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseOptions(raw: unknown): StoredQuizOption[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((opt, idx) => {
    if (typeof opt === 'string') return { id: `opt_${idx}`, text: opt };
    const o = opt as { id?: string; text?: string };
    return { id: String(o.id ?? `opt_${idx}`), text: String(o.text ?? '') };
  });
}

async function buildAttemptResult(
  prisma: PrismaClient,
  userId: string,
  quiz: {
    id: string;
    courseId: string | null;
    questions: Array<{
      id: string;
      position: number;
      type: string;
      prompt: string;
      options: unknown;
      correctIndex: number | null;
      correctAnswer: unknown;
      explanation: string;
      topic: string | null;
      sourceRef: string | null;
    }>;
  },
  attempt: {
    id: string;
    score: number;
    total: number;
    durationSeconds: number | null;
    summary: string | null;
    takenAt: Date;
    attemptAnswers: Array<{
      questionId: string;
      isCorrect: boolean;
      studentAnswer: unknown;
      aiFeedback: string | null;
      topic: string | null;
    }>;
  },
): Promise<PublicQuizAttemptResult> {
  const answerByQ = new Map(attempt.attemptAnswers.map((a) => [a.questionId, a]));

  const topicStats = new Map<string, { mistakes: number; total: number }>();
  const results = quiz.questions.map((q) => {
    const options = parseOptions(q.options);
    const ans = answerByQ.get(q.id);
    const isCorrect = ans?.isCorrect ?? false;
    const topicName = q.topic || 'General';
    const stat = topicStats.get(topicName) ?? { mistakes: 0, total: 0 };
    stat.total += 1;
    if (!isCorrect) stat.mistakes += 1;
    topicStats.set(topicName, stat);

    const storedKey =
      q.correctAnswer && typeof q.correctAnswer === 'object'
        ? (q.correctAnswer as Record<string, unknown>)
        : q.correctIndex !== null && q.correctIndex !== undefined
          ? {
              optionId: options[q.correctIndex]?.id ?? null,
              correctIndex: q.correctIndex,
              correctText: options[q.correctIndex]?.text ?? '',
            }
          : {};

    return {
      questionId: q.id,
      type: (q.type as QuizQuestionType) || 'single_choice',
      stem: q.prompt,
      options,
      topic: q.topic,
      sourceRef: q.sourceRef,
      correct: isCorrect,
      studentAnswer: ans?.studentAnswer ?? null,
      correctAnswer: storedKey,
      explanation: q.explanation,
      aiFeedback: ans?.aiFeedback ?? null,
    };
  });

  // Lookup matching Study Decks or SHS Lessons for weak topics
  const weakList = Array.from(topicStats.entries())
    .filter(([, s]) => s.mistakes > 0)
    .sort((a, b) => b[1].mistakes - a[1].mistakes)
    .slice(0, 5);

  const userDecks = await prisma.deck
    .findMany({
      where: { userId },
      select: { id: true, title: true },
      take: 30,
    })
    .catch(() => []);

  const weakTopics = weakList.map(([topic, s]) => {
    const tLower = topic.toLowerCase();
    const deck = userDecks.find((d) => d.title.toLowerCase().includes(tLower));
    return {
      topic,
      mistakes: s.mistakes,
      total: s.total,
      deckId: deck?.id ?? null,
      lessonId: null,
    };
  });

  const percentage = attempt.total > 0 ? Math.round((attempt.score / attempt.total) * 100) : 0;

  return {
    attemptId: attempt.id,
    score: attempt.score,
    total: attempt.total,
    percentage,
    durationSeconds: attempt.durationSeconds,
    summary:
      attempt.summary ??
      (percentage >= 80
        ? 'Strong mastery across most topics.'
        : percentage >= 50
          ? 'Good foundation — review your missed questions below.'
          : 'Focus on the weak topics below and retry your missed questions.'),
    takenAt: attempt.takenAt.toISOString(),
    weakTopics,
    results,
  };
}

export async function hydrateQuizForMessage(
  prisma: PrismaClient,
  userId: string,
  quizId: string,
): Promise<PublicChatQuiz | null> {
  const row = await prisma.quiz.findFirst({
    where: { id: quizId, userId },
    include: {
      questions: { orderBy: { position: 'asc' } },
      attempts: {
        where: { userId },
        orderBy: { takenAt: 'desc' },
        take: 1,
        include: { attemptAnswers: true },
      },
    },
  });
  if (!row) return null;

  const latest = row.attempts[0]
    ? await buildAttemptResult(prisma, userId, row, row.attempts[0])
    : null;

  return toPublicChatQuiz({
    ...row,
    latestAttempt: latest,
  });
}

export async function saveChatQuizDraft(
  prisma: PrismaClient,
  userId: string,
  quizId: string,
  draftAnswers: Record<string, unknown>,
): Promise<{ ok: true }> {
  const quiz = await prisma.quiz.findFirst({
    where: { id: quizId, userId },
    select: { id: true },
  });
  if (!quiz) throw new AppError('NOT_FOUND', 'Quiz not found');

  await prisma.quiz.update({
    where: { id: quizId },
    data: { draftAnswers: draftAnswers as Prisma.InputJsonValue },
  });
  return { ok: true };
}

export async function submitChatQuiz(
  prisma: PrismaClient,
  llm: LLMProvider | undefined,
  userId: string,
  quizId: string,
  input: {
    answers: Record<string, unknown>;
    durationSeconds?: number;
  },
): Promise<PublicQuizAttemptResult> {
  const quiz = await prisma.quiz.findFirst({
    where: { id: quizId, userId },
    include: { questions: { orderBy: { position: 'asc' } } },
  });
  if (!quiz) throw new AppError('NOT_FOUND', 'Quiz not found');

  let score = 0;
  const answerRows: Array<{
    quizId: string;
    questionId: string;
    userId: string;
    topic: string | null;
    isCorrect: boolean;
    studentAnswer: Prisma.InputJsonValue;
    aiFeedback: string | null;
  }> = [];

  for (const q of quiz.questions) {
    const options = parseOptions(q.options);
    const rawAns = input.answers[q.id] ?? null;
    const key =
      q.correctAnswer && typeof q.correctAnswer === 'object'
        ? (q.correctAnswer as Record<string, unknown>)
        : {};

    let isCorrect = false;
    let aiFeedback: string | null = null;

    if (q.type === 'single_choice' || q.type === 'true_false') {
      const targetId = typeof key.optionId === 'string' ? key.optionId : undefined;
      const targetIdx =
        typeof q.correctIndex === 'number'
          ? q.correctIndex
          : typeof key.correctIndex === 'number'
            ? key.correctIndex
            : -1;
      if (typeof rawAns === 'string') {
        isCorrect = rawAns === targetId || options[targetIdx]?.id === rawAns;
      } else if (typeof rawAns === 'number') {
        isCorrect = rawAns === targetIdx;
      }
    } else if (q.type === 'multi_select') {
      const targetIds = Array.isArray(key.optionIds)
        ? new Set((key.optionIds as unknown[]).map(String))
        : new Set<string>();
      const chosenIds = Array.isArray(rawAns) ? new Set(rawAns.map(String)) : new Set<string>();
      isCorrect =
        targetIds.size > 0 &&
        chosenIds.size === targetIds.size &&
        Array.from(targetIds).every((id) => chosenIds.has(id));
    } else if (q.type === 'fill_blank') {
      const accepted = Array.isArray(key.acceptedAnswers)
        ? (key.acceptedAnswers as unknown[]).map((s) => normalizeBlank(String(s)))
        : [];
      const given = typeof rawAns === 'string' ? normalizeBlank(rawAns) : '';
      isCorrect = Boolean(given) && accepted.includes(given);
    } else {
      // short_answer / theory
      const givenText = typeof rawAns === 'string' ? rawAns.trim() : '';
      const rubric = String(key.rubric ?? q.explanation);
      if (!givenText) {
        isCorrect = false;
        aiFeedback = 'No answer submitted.';
      } else if (llm && llm.isConfigured()) {
        try {
          const gradeRes = await llm.generateText(
            `Question: ${q.prompt}\nRubric: ${rubric}\nStudent Answer: ${givenText}`,
            {
              systemPrompt:
                'Grade the student answer against the rubric. Return ONLY JSON: {"correct": boolean, "feedback": "1-2 concise sentences"}.',
              temperature: 0.1,
              maxOutputTokens: 160,
              responseMimeType: 'application/json',
            },
          );
          const match = gradeRes.text.match(/\{[\s\S]*\}/);
          if (match) {
            const parsed = JSON.parse(match[0]) as { correct?: boolean; feedback?: string };
            isCorrect = Boolean(parsed.correct);
            aiFeedback = parsed.feedback ?? null;
          }
        } catch {
          /* fallback below */
        }
      }
      if (aiFeedback === null) {
        const keywords = normalizeBlank(rubric)
          .split(' ')
          .filter((w) => w.length >= 4);
        const normGiven = normalizeBlank(givenText);
        const hits = keywords.filter((w) => normGiven.includes(w)).length;
        isCorrect = keywords.length > 0 && hits >= Math.max(1, Math.ceil(keywords.length * 0.35));
        aiFeedback = isCorrect
          ? 'Key rubric points covered.'
          : 'Review the model answer and rubric points, or mark it yourself.';
      }
    }

    if (isCorrect) score += 1;
    answerRows.push({
      quizId: quiz.id,
      questionId: q.id,
      userId,
      topic: q.topic,
      isCorrect,
      studentAnswer: (rawAns ?? null) as Prisma.InputJsonValue,
      aiFeedback,
    });
  }

  const total = quiz.questions.length;
  const pct = total > 0 ? Math.round((score / total) * 100) : 0;
  const summary =
    pct >= 80
      ? `Excellent work! You scored ${score}/${total} (${pct}%).`
      : pct >= 50
        ? `Solid effort (${score}/${total}, ${pct}%). Review the missed questions below.`
        : `You scored ${score}/${total} (${pct}%). Practise your weak topics below and retry.`;

  const attempt = await prisma.quizAttempt.create({
    data: {
      quizId: quiz.id,
      userId,
      answers: input.answers as Prisma.InputJsonValue,
      score,
      total,
      durationSeconds: input.durationSeconds ?? null,
      summary,
      attemptAnswers: {
        create: answerRows,
      },
    },
    include: { attemptAnswers: true },
  });

  // Clear in-progress draft once submitted
  await prisma.quiz.update({
    where: { id: quiz.id },
    data: { draftAnswers: Prisma.DbNull },
  });

  return buildAttemptResult(prisma, userId, quiz, attempt);
}

export async function selfMarkAttemptQuestion(
  prisma: PrismaClient,
  userId: string,
  quizId: string,
  attemptId: string,
  questionId: string,
  isCorrect: boolean,
): Promise<PublicQuizAttemptResult> {
  const quiz = await prisma.quiz.findFirst({
    where: { id: quizId, userId },
    include: { questions: { orderBy: { position: 'asc' } } },
  });
  if (!quiz) throw new AppError('NOT_FOUND', 'Quiz not found');

  const existing = await prisma.attemptAnswer.findFirst({
    where: { attemptId, quizId, questionId, userId },
  });
  if (!existing) throw new AppError('NOT_FOUND', 'Attempt answer not found');

  await prisma.attemptAnswer.update({
    where: { id: existing.id },
    data: {
      isCorrect,
      aiFeedback: isCorrect ? 'Marked correct by student.' : 'Marked incorrect by student.',
    },
  });

  const allAnswers = await prisma.attemptAnswer.findMany({
    where: { attemptId, userId },
  });
  const newScore = allAnswers.filter((a) => a.isCorrect).length;
  const total = quiz.questions.length;
  const pct = total > 0 ? Math.round((newScore / total) * 100) : 0;

  const updatedAttempt = await prisma.quizAttempt.update({
    where: { id: attemptId },
    data: {
      score: newScore,
      summary: `Updated score: ${newScore}/${total} (${pct}%).`,
    },
    include: { attemptAnswers: true },
  });

  return buildAttemptResult(prisma, userId, quiz, updatedAttempt);
}

export async function saveQuizToStudy(
  prisma: PrismaClient,
  userId: string,
  quizId: string,
  courseId?: string | null,
): Promise<{ id: string; savedToStudy: boolean; courseId: string | null }> {
  const quiz = await prisma.quiz.findFirst({
    where: { id: quizId, userId },
    select: { id: true, courseId: true },
  });
  if (!quiz) throw new AppError('NOT_FOUND', 'Quiz not found');

  const updated = await prisma.quiz.update({
    where: { id: quizId },
    data: {
      savedToStudy: true,
      ...(courseId !== undefined ? { courseId } : {}),
    },
    select: { id: true, savedToStudy: true, courseId: true },
  });
  return updated;
}

export async function createFlashcardsFromMistakes(
  prisma: PrismaClient,
  userId: string,
  quizId: string,
): Promise<{ deckId: string; title: string; cardCount: number }> {
  const quiz = await prisma.quiz.findFirst({
    where: { id: quizId, userId },
    include: {
      questions: { orderBy: { position: 'asc' } },
      attempts: {
        where: { userId },
        orderBy: { takenAt: 'desc' },
        take: 1,
        include: { attemptAnswers: true },
      },
    },
  });
  if (!quiz) throw new AppError('NOT_FOUND', 'Quiz not found');

  const latest = quiz.attempts[0];
  if (!latest)
    throw new AppError('VALIDATION_ERROR', 'Submit the quiz before creating flashcards.');

  const wrongIds = new Set(
    latest.attemptAnswers.filter((a) => !a.isCorrect).map((a) => a.questionId),
  );
  const wrongQuestions = quiz.questions.filter((q) => wrongIds.has(q.id));
  if (wrongQuestions.length === 0) {
    throw new AppError('VALIDATION_ERROR', 'No missed questions to turn into flashcards.');
  }

  const deckTitle = `Mistakes: ${quiz.title}`.slice(0, 120);
  const deck = await prisma.deck.create({
    data: {
      userId,
      courseId: quiz.courseId,
      title: deckTitle,
      cards: {
        create: wrongQuestions.map((q, idx) => {
          const opts = parseOptions(q.options);
          const key = (q.correctAnswer as Record<string, unknown> | null) ?? {};
          const answerText =
            typeof key.correctText === 'string' && key.correctText
              ? key.correctText
              : Array.isArray(key.correctTexts)
                ? (key.correctTexts as string[]).join(', ')
                : Array.isArray(key.acceptedAnswers)
                  ? String(key.acceptedAnswers[0] ?? '')
                  : typeof key.sampleAnswer === 'string'
                    ? key.sampleAnswer
                    : q.correctIndex !== null && q.correctIndex !== undefined
                      ? (opts[q.correctIndex]?.text ?? '')
                      : '';
          return {
            position: idx,
            front: q.prompt,
            back: answerText ? `${answerText}\n\n${q.explanation}` : q.explanation,
          };
        }),
      },
    },
    select: { id: true, title: true },
  });

  return { deckId: deck.id, title: deck.title, cardCount: wrongQuestions.length };
}

export async function getWeakTopicsForUser(
  prisma: PrismaClient,
  userId: string,
): Promise<Array<{ topic: string; mistakes: number; total: number }>> {
  const rows = await prisma.attemptAnswer.findMany({
    where: { userId, topic: { not: null } },
    select: { topic: true, isCorrect: true },
    orderBy: { createdAt: 'desc' },
    take: 300,
  });

  const stats = new Map<string, { mistakes: number; total: number }>();
  for (const r of rows) {
    if (!r.topic) continue;
    const entry = stats.get(r.topic) ?? { mistakes: 0, total: 0 };
    entry.total += 1;
    if (!r.isCorrect) entry.mistakes += 1;
    stats.set(r.topic, entry);
  }

  return Array.from(stats.entries())
    .filter(([, s]) => s.mistakes > 0)
    .map(([topic, s]) => ({ topic, ...s }))
    .sort((a, b) => b.mistakes - a.mistakes)
    .slice(0, 10);
}
