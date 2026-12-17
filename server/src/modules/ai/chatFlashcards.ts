import type { LearnerType, PrismaClient } from '@prisma/client';
import { z } from 'zod';
import type { LLMProvider } from '../../lib/llm/provider';
import { computeSm2Review, formatIntervalHint } from '../study/study.sm2';

export interface PublicChatFlashcard {
  id: string;
  front: string;
  back: string;
  topic: string | null;
  position: number;
  mastered: boolean;
  intervalHints: {
    again: string;
    hard: string;
    good: string;
    easy: string;
  };
}

export interface PublicChatFlashcardDeck {
  deckId: string;
  title: string;
  topic: string | null;
  sourceLabel: string | null;
  cardCount: number;
  cards: PublicChatFlashcard[];
  savedDecks?: Array<{ id: string; title: string; cardCount: number }>;
}

export interface FlashcardIntent {
  mode: 'generate' | 'review';
  count: number;
  topicHint: string;
}

const DECK_MARKER_RE = /\n?<!--\s*LEARNSPACE_DECK:([0-9a-f-]{36})\s*-->/i;

export function extractDeckMarker(content: string): string | null {
  const m = content.match(DECK_MARKER_RE);
  return m?.[1] ?? null;
}

export function stripDeckMarker(content: string): string {
  return content.replace(DECK_MARKER_RE, '').trimEnd();
}

export function appendDeckMarker(content: string, deckId: string): string {
  return `${stripDeckMarker(content)}\n<!-- LEARNSPACE_DECK:${deckId} -->`;
}

const FLASHCARD_REVIEW_RE =
  /\b(?:review|show|open|load|study|practice|test\s+me\s+with)\s+(?:my\s+)?(?:previous|saved|existing|old|earlier|past)?\s*flashcards?\b|\bmy\s+(?:saved|previous)?\s*flashcards?\b/i;

const FLASHCARD_GENERATE_RE =
  /\b(?:create|generate|make|build|give\s+me|turn\s+.*?\s+into)\s+(?:me\s+)?(?:\d{1,2}\s+)?(?:[\w-]+\s+){0,3}?(?:flashcards?|study\s+cards?)\b|\b(?:flashcards?)\s+(?:from|on|about|for)\b|\btest\s+me\s+with\s+(?:\d{1,2}\s+)?flashcards?\b/i;

/**
 * Detects natural conversational requests to generate new flashcards or review saved flashcards.
 */
export function parseFlashcardIntent(content: string): FlashcardIntent | null {
  const trimmed = content.trim();
  if (!trimmed) return null;

  // Don't hijack "explain this flashcard: ..." follow-up questions
  if (/^explain\s+(?:this|the)\s+flashcard/i.test(trimmed)) {
    return null;
  }

  const isReview =
    FLASHCARD_REVIEW_RE.test(trimmed) &&
    !/\b(create|generate|make|build|new)\b/i.test(trimmed) &&
    !/\bfrom\s+(?:my|this|the)\s+(?:document|pdf|slides?|notes?|chapter)\b/i.test(trimmed);

  const isGenerate = !isReview && FLASHCARD_GENERATE_RE.test(trimmed);

  if (!isReview && !isGenerate) return null;

  const countMatch = trimmed.match(/\b(\d{1,2})\b/);
  let count = countMatch ? Number(countMatch[1]) : 10;
  if (!Number.isFinite(count) || count < 3) count = 10;
  if (count > 25) count = 25;

  const topicHint = trimmed
    .replace(
      /\b(create|generate|make|build|give\s+me|review|show|open|study|practice|test\s+me\s+with|my|previous|saved|existing|new|flashcards?|study\s+cards?|from|on|about|for|this|the|document|pdf|slides?|notes?|\d{1,2})\b/gi,
      ' ',
    )
    .replace(/\s+/g, ' ')
    .trim();

  return {
    mode: isReview ? 'review' : 'generate',
    count,
    topicHint,
  };
}

const generatedDeckSchema = z.object({
  title: z.string().min(2).max(140),
  leadIn: z.string().min(4).max(260).optional(),
  cards: z
    .array(
      z.object({
        front: z.string().min(2).max(500),
        back: z.string().min(2).max(1200),
        topic: z.string().max(140).optional().nullable(),
      }),
    )
    .min(1)
    .max(30),
});

function formatPublicCard(
  c: {
    id: string;
    front: string;
    back: string;
    topic: string | null;
    position: number;
    easeFactor: number;
    intervalDays: number;
    repetitions: number;
    lapses: number;
  },
  now = new Date(),
): PublicChatFlashcard {
  const sm2State = {
    easeFactor: c.easeFactor,
    intervalDays: c.intervalDays,
    repetitions: c.repetitions,
    lapses: c.lapses,
  };
  return {
    id: c.id,
    front: c.front,
    back: c.back,
    topic: c.topic,
    position: c.position,
    mastered: c.repetitions >= 3 && c.intervalDays >= 14,
    intervalHints: {
      again: formatIntervalHint(computeSm2Review(sm2State, 'again', now).nextInterval),
      hard: formatIntervalHint(computeSm2Review(sm2State, 'hard', now).nextInterval),
      good: formatIntervalHint(computeSm2Review(sm2State, 'good', now).nextInterval),
      easy: formatIntervalHint(computeSm2Review(sm2State, 'easy', now).nextInterval),
    },
  };
}

function extractJsonBlock(raw: string): unknown {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start >= 0 && end > start) {
      return JSON.parse(cleaned.slice(start, end + 1));
    }
    throw new Error('Could not parse flashcard JSON');
  }
}

export async function hydrateDeckForChat(
  prisma: PrismaClient,
  userId: string,
  deckId: string,
): Promise<PublicChatFlashcardDeck | null> {
  if (!prisma.deck?.findFirst) return null;
  const deck = await prisma.deck.findFirst({
    where: { id: deckId, userId },
    include: {
      cards: { orderBy: { position: 'asc' } },
      document: { select: { title: true } },
    },
  });
  if (!deck || deck.cards.length === 0) return null;
  const now = new Date();
  return {
    deckId: deck.id,
    title: deck.title,
    topic: deck.topic,
    sourceLabel: deck.document?.title ?? deck.topic ?? null,
    cardCount: deck.cards.length,
    cards: deck.cards.map((c) => formatPublicCard(c, now)),
  };
}

export async function findSavedDeckForChat(
  prisma: PrismaClient,
  userId: string,
  topicHint: string,
): Promise<{ deck: PublicChatFlashcardDeck | null; leadIn: string }> {
  if (!prisma.deck?.findMany) {
    return {
      deck: null,
      leadIn:
        'You do not have any saved flashcards yet. Ask me to create flashcards on any topic or uploaded document.',
    };
  }
  const decks = await prisma.deck.findMany({
    where: { userId },
    include: {
      cards: { orderBy: { position: 'asc' } },
      document: { select: { title: true } },
    },
    orderBy: { updatedAt: 'desc' },
    take: 20,
  });

  const nonEmpty = decks.filter((d) => d.cards.length > 0);
  if (nonEmpty.length === 0) {
    return {
      deck: null,
      leadIn:
        'You do not have any saved flashcards yet. Tell me a topic or attach a document and I will create a set for you right here.',
    };
  }

  const hintTerms = topicHint
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3);

  let picked = nonEmpty[0]!;
  if (hintTerms.length > 0) {
    let bestScore = -1;
    for (const d of nonEmpty) {
      const hay = `${d.title} ${d.topic ?? ''} ${d.document?.title ?? ''}`.toLowerCase();
      let score = 0;
      for (const t of hintTerms) {
        if (hay.includes(t)) score += 1;
      }
      if (score > bestScore) {
        bestScore = score;
        picked = d;
      }
    }
  }

  const now = new Date();
  const savedDecks = nonEmpty.slice(0, 6).map((d) => ({
    id: d.id,
    title: d.title,
    cardCount: d.cards.length,
  }));

  const deck: PublicChatFlashcardDeck = {
    deckId: picked.id,
    title: picked.title,
    topic: picked.topic,
    sourceLabel: picked.document?.title ?? picked.topic ?? null,
    cardCount: picked.cards.length,
    cards: picked.cards.map((c) => formatPublicCard(c, now)),
    savedDecks,
  };

  const leadIn = `Here is your saved flashcard deck **${picked.title}** (${picked.cards.length} cards). Tap a card to flip it and rate your recall.`;
  return { deck, leadIn };
}

export async function generateAndSaveChatFlashcards(params: {
  prisma: PrismaClient;
  llm: LLMProvider;
  userId: string;
  userPrompt: string;
  contextMaterial: string;
  documentId?: string | null;
  documentTitle?: string | null;
  courseId?: string | null;
  learnerType: LearnerType;
  intent: FlashcardIntent;
  signal?: AbortSignal;
}): Promise<{
  deck: PublicChatFlashcardDeck;
  leadIn: string;
  usage: { inputTokens: number; outputTokens: number };
}> {
  const {
    prisma,
    llm,
    userId,
    userPrompt,
    contextMaterial,
    documentId = null,
    documentTitle = null,
    courseId = null,
    learnerType,
    intent,
    signal,
  } = params;

  const audienceLabel =
    learnerType === 'shs'
      ? 'Ghana SHS'
      : learnerType === 'teacher_training'
        ? 'teacher training college'
        : learnerType === 'nursing_training'
          ? 'nursing training college'
          : learnerType === 'midwifery_training'
            ? 'midwifery training college'
            : learnerType === 'health_training'
              ? 'health training college'
              : learnerType === 'other_college'
                ? 'tertiary/professional college'
                : 'university';

  const systemPrompt = [
    `You are AWAL, LearnSpace's AI study assistant for ${audienceLabel} students.`,
    `Generate exactly ${intent.count} high-quality study flashcards as STRICT JSON only (no prose outside JSON).`,
    'Schema: {"title": "Concise deck title", "leadIn": "One short friendly intro sentence.", "cards": [{"front": "Clear question or term", "back": "Concise, accurate answer or explanation", "topic": "Subtopic name"}]}',
    'Rules:',
    '- If reference document/notes material is provided, base cards strictly on that material and include page/slide hints when helpful.',
    '- Keep fronts sharp and testable (questions, key concepts, definitions, formulas) and backs concise and accurate.',
    '- Avoid duplicate or trivial cards.',
  ].join('\n');

  const userMsg = [
    contextMaterial ? `Reference material:\n${contextMaterial.slice(0, 14000)}` : '',
    `Student request: ${userPrompt}`,
    `Generate ${intent.count} flashcards in strict JSON.`,
  ]
    .filter(Boolean)
    .join('\n\n');

  const completion = await llm.generateText(userMsg, {
    systemPrompt,
    temperature: 0.4,
    maxOutputTokens: 2800,
    responseMimeType: 'application/json',
    signal,
  });

  const parsed = generatedDeckSchema.parse(extractJsonBlock(completion.text));
  const title = parsed.title.trim().slice(0, 145) || documentTitle || 'Study Flashcards';
  const topic = (intent.topicHint || documentTitle || parsed.title).slice(0, 145);

  const created = await prisma.deck.create({
    data: {
      userId,
      title,
      topic,
      documentId,
      courseId,
      cards: {
        create: parsed.cards.map((c, idx) => ({
          front: c.front.trim(),
          back: c.back.trim(),
          topic: c.topic?.trim().slice(0, 155) || null,
          position: idx,
        })),
      },
    },
    include: {
      cards: { orderBy: { position: 'asc' } },
    },
  });

  const now = new Date();
  const deck: PublicChatFlashcardDeck = {
    deckId: created.id,
    title: created.title,
    topic: created.topic,
    sourceLabel: documentTitle ?? created.topic ?? null,
    cardCount: created.cards.length,
    cards: created.cards.map((c) => formatPublicCard(c, now)),
  };

  const leadIn =
    parsed.leadIn?.trim() ||
    `I created **${deck.cardCount} flashcards** on **${deck.title}** and saved them to your account.`;

  return {
    deck,
    leadIn,
    usage: completion.usage ?? { inputTokens: 0, outputTokens: 0 },
  };
}
