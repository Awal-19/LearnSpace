import type {
  AiAction,
  Conversation,
  Message,
  MessageAttachment,
  PrismaClient,
} from '@prisma/client';
import type { Logger } from 'pino';
import { AppError } from '../../lib/errors';
import type { LLMContentPart, LLMMessage, LLMProvider, TokenUsage } from '../../lib/llm/provider';
import type { StorageService } from '../../lib/storage';
import { recordUsageEvent } from '../admin/admin.logging';
import { formatRagContext, type RagService } from '../rag/rag.service';
import {
  toPublicAttachment,
  type AttachmentsService,
  type PublicAttachment,
} from './attachments.service';
import {
  buildUniversitySystemPrompt,
  buildUserPrompt,
  suggestConversationTitle,
  trimHistory,
  UNIVERSITY_PROMPT_VERSION,
  type ResponseStyle,
} from './ai.prompts';
import { buildShsSystemPrompt, SHS_PROMPT_VERSION } from './ai.shs.prompts';
import {
  createThinkingStreamFilter,
  detectSelfTalk,
  stripInternalReasoning,
} from './reasoningSanitizer';
import { detectStructuredCountRequest, generateStructuredCountResponse } from './structuredChat';
import { logShsModerationFlag, screenShsChatContent } from '../shs/shs.safety';
import { isMathProblem, verifyMathAnswer } from './mathVerify';
import { acquireAiConcurrency, enforceAiQuota } from './aiQuota';
import {
  createFlashcardsFromMistakes,
  enforceQuizDailyQuota,
  getWeakTopicsForUser,
  hydrateQuizForMessage,
  saveChatQuizDraft,
  saveQuizToStudy,
  selfMarkAttemptQuestion,
  submitChatQuiz,
} from './chatQuiz.service';
import {
  generateStructuredQuizWithRetries,
  parseQuizIntent,
  type PublicChatQuiz,
  type PublicQuizAttemptResult,
} from './quizGenerator';
import { wrapUntrustedContext } from '../../lib/fileSafety';
import type {
  CreateConversationInput,
  GetConversationQuery,
  ListConversationsQuery,
  RenameConversationInput,
  SendMessageInput,
} from './ai.schemas';

export const DAILY_TOKEN_LIMIT = 100_000;
export const AI_REQUESTS_PER_MINUTE = 20;

export interface PublicConversation {
  id: string;
  title: string;
  courseId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface PublicMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  status: 'complete' | 'partial' | 'error';
  action: AiAction | null;
  attachments?: PublicAttachment[];
  quiz?: PublicChatQuiz | null;
  createdAt: Date;
}

export interface AiUsageInfo {
  day: string;
  tokensUsed: number;
  tokenLimit: number | null;
  requestsPerMinute: number;
  resetsAt: string;
}

export interface StreamSink {
  onMeta: (data: {
    userMessageId: string;
    assistantMessageId: string;
    sources?: Array<{ filename: string; section: number }>;
    attachments?: PublicAttachment[];
    promptVersion?: string;
  }) => void;
  onDelta: (text: string) => void;
  onReplace?: (text: string) => void;
  onReasoning?: (text: string) => void;
  onQuizStatus?: (data: { message: string; progress?: number; total?: number }) => void;
  onQuiz?: (quiz: PublicChatQuiz) => void;
  onDone: (data: {
    messageId: string;
    usage: TokenUsage;
    title?: string;
    promptVersion?: string;
  }) => void;
  onError: (code: string, message: string) => void;
}

function toPublicConversation(c: Conversation): PublicConversation {
  return {
    id: c.id,
    title: c.title,
    courseId: (c as { courseId?: string | null }).courseId ?? null,
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
  };
}

function toPublicMessage(
  m: Message & { attachments?: MessageAttachment[] },
  quiz?: PublicChatQuiz | null,
): PublicMessage {
  return {
    id: m.id,
    role: m.role,
    content: m.content,
    status: m.status,
    action: m.action,
    ...(m.attachments && m.attachments.length > 0
      ? { attachments: m.attachments.map(toPublicAttachment) }
      : {}),
    ...(quiz ? { quiz } : {}),
    createdAt: m.createdAt,
  };
}

function buildUploadAcknowledgment(attachments: MessageAttachment[]): string {
  if (attachments.length > 1) {
    return `Got your ${attachments.length} files. What would you like me to do with them?`;
  }
  const att = attachments[0];
  if (!att) {
    return 'Got your file. What would you like me to do with it?';
  }
  if (att.kind === 'image' || att.mimeType.startsWith('image/')) {
    return 'Got your image. What would you like me to do with it?';
  }
  const isPdf = att.mimeType === 'application/pdf' || /\.pdf$/i.test(att.originalName);
  if (isPdf) {
    const pageMatches = att.extractedText?.match(/---\s*Page\s+\d+\s*---/gi);
    const pageInfo = pageMatches && pageMatches.length > 0 ? ` (${pageMatches.length} pages)` : '';
    return `Got your PDF${pageInfo}. What would you like me to do with it?`;
  }
  const isSlides =
    att.mimeType.includes('presentation') ||
    att.mimeType.includes('powerpoint') ||
    /\.pptx?$/i.test(att.originalName);
  if (isSlides) {
    const slideMatches = att.extractedText?.match(/---\s*Slide\s+\d+\s*---/gi);
    const slideInfo =
      slideMatches && slideMatches.length > 0 ? ` (${slideMatches.length} slides)` : '';
    return `Got your slides${slideInfo}. What would you like me to do with it?`;
  }
  return `Got your document (**${att.originalName}**). What would you like me to do with it?`;
}

function utcDayBounds(now: Date = new Date()): { dayDate: Date; dayStr: string; resetsAt: string } {
  const dayStr = now.toISOString().slice(0, 10);
  const dayDate = new Date(`${dayStr}T00:00:00.000Z`);
  const nextDay = new Date(dayDate.getTime() + 24 * 60 * 60 * 1000);
  return { dayDate, dayStr, resetsAt: nextDay.toISOString() };
}

export interface AiServiceDeps {
  prisma: PrismaClient;
  llm: LLMProvider;
  logger: Logger;
  rag?: RagService;
  attachments?: AttachmentsService;
  storage?: StorageService;
  dailyTokenLimit?: number | null;
}

export interface AiService {
  listConversations(
    userId: string,
    query: ListConversationsQuery,
  ): Promise<{ items: PublicConversation[]; nextCursor: string | null }>;
  createConversation(userId: string, input: CreateConversationInput): Promise<PublicConversation>;
  getConversation(
    userId: string,
    conversationId: string,
    query: GetConversationQuery,
  ): Promise<{ conversation: PublicConversation; messages: PublicMessage[]; hasMore: boolean }>;
  renameConversation(
    userId: string,
    conversationId: string,
    input: RenameConversationInput,
  ): Promise<PublicConversation>;
  deleteConversation(userId: string, conversationId: string): Promise<void>;
  getUsage(userId: string, now?: Date): Promise<AiUsageInfo>;
  streamMessage(
    userId: string,
    conversationId: string,
    input: SendMessageInput,
    signal: AbortSignal,
    sink: StreamSink,
  ): Promise<void>;
  saveQuizDraft(
    userId: string,
    quizId: string,
    draftAnswers: Record<string, unknown>,
  ): Promise<{ ok: true }>;
  submitQuiz(
    userId: string,
    quizId: string,
    input: { answers: Record<string, unknown>; durationSeconds?: number },
  ): Promise<PublicQuizAttemptResult>;
  selfMarkQuiz(
    userId: string,
    quizId: string,
    attemptId: string,
    questionId: string,
    isCorrect: boolean,
  ): Promise<PublicQuizAttemptResult>;
  saveQuizToStudy(
    userId: string,
    quizId: string,
    courseId?: string | null,
  ): Promise<{ id: string; savedToStudy: boolean; courseId: string | null }>;
  flashcardsFromMistakes(
    userId: string,
    quizId: string,
  ): Promise<{ deckId: string; title: string; cardCount: number }>;
  getWeakTopics(userId: string): Promise<Array<{ topic: string; mistakes: number; total: number }>>;
}

export function createAiService({
  prisma,
  llm,
  logger,
  rag,
  attachments,
  storage,
  dailyTokenLimit = DAILY_TOKEN_LIMIT,
}: AiServiceDeps): AiService {
  async function requireOwnedConversation(userId: string, conversationId: string) {
    const conv = await prisma.conversation.findFirst({
      where: { id: conversationId, userId },
    });
    if (!conv) throw new AppError('NOT_FOUND', 'Conversation not found');
    return conv;
  }

  return {
    async listConversations(userId, query) {
      const courseFilter =
        query.courseId === 'none'
          ? { courseId: null }
          : query.courseId
            ? { courseId: query.courseId }
            : {};

      const rows = await prisma.conversation.findMany({
        where: {
          userId,
          ...courseFilter,
          ...(query.q ? { title: { contains: query.q, mode: 'insensitive' } } : {}),
        },
        orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
        take: query.limit + 1,
        ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
      });

      const hasMore = rows.length > query.limit;
      const sliced = hasMore ? rows.slice(0, query.limit) : rows;
      return {
        items: sliced.map(toPublicConversation),
        nextCursor: hasMore ? (sliced.at(-1)?.id ?? null) : null,
      };
    },

    async createConversation(userId, input) {
      if (input.courseId) {
        const course = await prisma.course.findFirst({ where: { id: input.courseId, userId } });
        if (!course) throw new AppError('NOT_FOUND', 'Course not found');
      }
      const conv = await prisma.conversation.create({
        data: {
          userId,
          title: input.title ?? 'New chat',
          ...(input.courseId !== undefined ? { courseId: input.courseId } : {}),
        },
      });
      return toPublicConversation(conv);
    },

    async getConversation(userId, conversationId, query) {
      const conv = await requireOwnedConversation(userId, conversationId);

      let beforeCreatedAt: Date | undefined;
      if (query.before) {
        const anchor = await prisma.message.findFirst({
          where: { id: query.before, conversationId: conv.id },
          select: { createdAt: true },
        });
        if (anchor) beforeCreatedAt = anchor.createdAt;
      }

      const rows = await prisma.message.findMany({
        where: {
          conversationId: conv.id,
          ...(beforeCreatedAt ? { createdAt: { lt: beforeCreatedAt } } : {}),
        },
        include: { attachments: true },
        orderBy: { createdAt: 'desc' },
        take: query.limit + 1,
      });

      const hasMore = rows.length > query.limit;
      const sliced = (hasMore ? rows.slice(0, query.limit) : rows).reverse();

      const msgIds = sliced.map((m) => m.id);
      const linkedQuizIds = prisma.quiz?.findMany
        ? await prisma.quiz
            .findMany({
              where: { messageId: { in: msgIds }, userId },
              select: { id: true, messageId: true },
            })
            .catch(() => [])
        : [];
      const quizByMsgId = new Map<string, PublicChatQuiz>();
      for (const qRow of linkedQuizIds) {
        if (qRow.messageId) {
          const hydrated = await hydrateQuizForMessage(prisma, userId, qRow.id).catch(() => null);
          if (hydrated) quizByMsgId.set(qRow.messageId, hydrated);
        }
      }

      return {
        conversation: toPublicConversation(conv),
        messages: sliced.map((m) => toPublicMessage(m, quizByMsgId.get(m.id) ?? null)),
        hasMore,
      };
    },

    async renameConversation(userId, conversationId, input) {
      await requireOwnedConversation(userId, conversationId);
      if (input.courseId) {
        const course = await prisma.course.findFirst({ where: { id: input.courseId, userId } });
        if (!course) throw new AppError('NOT_FOUND', 'Course not found');
      }
      const updated = await prisma.conversation.update({
        where: { id: conversationId },
        data: {
          ...(input.title !== undefined ? { title: input.title } : {}),
          ...(input.courseId !== undefined ? { courseId: input.courseId } : {}),
        },
      });
      return toPublicConversation(updated);
    },

    async deleteConversation(userId, conversationId) {
      await requireOwnedConversation(userId, conversationId);
      if (attachments) {
        await attachments.deleteConversationAttachments(conversationId);
      }
      await prisma.conversation.delete({ where: { id: conversationId } });
    },

    async getUsage(userId, now = new Date()) {
      const { dayDate, dayStr, resetsAt } = utcDayBounds(now);
      const row = await prisma.aiUsageDaily.findUnique({
        where: { userId_day: { userId, day: dayDate } },
      });
      const tokensUsed = (row?.inputTokens ?? 0) + (row?.outputTokens ?? 0);
      return {
        day: dayStr,
        tokensUsed,
        tokenLimit: dailyTokenLimit,
        requestsPerMinute: AI_REQUESTS_PER_MINUTE,
        resetsAt,
      };
    },

    async streamMessage(userId, conversationId, input, signal, sink) {
      if (!llm.isConfigured()) {
        throw new AppError('AI_UNAVAILABLE', 'AI tutor is not available right now');
      }

      const conv = await requireOwnedConversation(userId, conversationId);
      const userProfile = prisma.user?.findUnique
        ? await prisma.user
            .findUnique({
              where: { id: userId },
              select: { learnerType: true, ageGroup: true, schoolYear: true, programme: true },
            })
            .catch(() => null)
        : null;
      const isShs = userProfile?.learnerType === 'shs' || userProfile?.ageGroup === 'under_18';
      const userSettings = prisma.userSettings?.findUnique
        ? await prisma.userSettings
            .findUnique({
              where: { userId },
              select: { aiResponseStyle: true, aiShowReasoning: true },
            })
            .catch(() => null)
        : null;
      const responseStyle: ResponseStyle =
        input.responseStyle ?? userSettings?.aiResponseStyle ?? 'normal';
      const showReasoning = input.showReasoning ?? userSettings?.aiShowReasoning ?? false;
      const activePromptVersion = isShs ? SHS_PROMPT_VERSION : UNIVERSITY_PROMPT_VERSION;
      const effectiveTokenLimit = isShs
        ? dailyTokenLimit !== null
          ? Math.min(dailyTokenLimit, 60_000)
          : 60_000
        : dailyTokenLimit;
      const activeSystemPrompt = isShs
        ? buildShsSystemPrompt(userProfile ?? undefined, responseStyle)
        : buildUniversitySystemPrompt(responseStyle);

      await enforceAiQuota(prisma, userId, effectiveTokenLimit);
      const { dayDate } = utcDayBounds();

      const historyRows = await prisma.message.findMany({
        where: { conversationId: conv.id, status: { not: 'error' } },
        orderBy: { createdAt: 'asc' },
      });

      if (!input.content && input.action) {
        const hasAssistant = historyRows.some(
          (m) => m.role === 'assistant' && m.content.length > 0,
        );
        if (!hasAssistant) {
          throw new AppError(
            'VALIDATION_ERROR',
            'Send a message first before using a quick action',
          );
        }
      }

      const attachmentIds = input.attachmentIds ?? [];
      let linkedAttachments: MessageAttachment[] = [];
      if (attachmentIds.length > 0) {
        linkedAttachments = await prisma.messageAttachment.findMany({
          where: { id: { in: attachmentIds }, userId, conversationId: conv.id },
        });
        if (linkedAttachments.length !== attachmentIds.length) {
          throw new AppError('NOT_FOUND', 'One or more attachments were not found');
        }
      }

      const displayUserContent =
        input.content ||
        (input.action
          ? `Quick action: ${input.action.replace('_', ' ')}`
          : `Sent ${linkedAttachments.length} attachment(s)`);

      const userMessage = await prisma.message.create({
        data: {
          conversationId: conv.id,
          userId,
          role: 'user',
          content: displayUserContent,
          status: 'complete',
          action: input.action,
        },
      });

      if (linkedAttachments.length > 0) {
        await prisma.messageAttachment.updateMany({
          where: { id: { in: attachmentIds }, userId },
          data: { messageId: userMessage.id },
        });
      }

      const assistantMessage = await prisma.message.create({
        data: {
          conversationId: conv.id,
          userId,
          role: 'assistant',
          content: '',
          status: 'partial',
          model: llm.modelName,
          promptVersion: activePromptVersion,
        },
      });

      const convCourseId = (conv as { courseId?: string | null }).courseId ?? null;
      const retrievedChunks =
        rag && input.content.trim().length > 0
          ? await rag.retrieveRelevantChunks(userId, input.content, 4, convCourseId)
          : [];
      const sources = retrievedChunks.map((c) => ({
        filename: c.filename,
        section: c.chunkIndex + 1,
      }));
      const publicAttachments = linkedAttachments.map(toPublicAttachment);

      sink.onMeta({
        userMessageId: userMessage.id,
        assistantMessageId: assistantMessage.id,
        promptVersion: activePromptVersion,
        ...(sources.length > 0 ? { sources } : {}),
        ...(publicAttachments.length > 0 ? { attachments: publicAttachments } : {}),
      });

      if (isShs && input.content.trim().length > 0) {
        const inputScreen = screenShsChatContent(input.content);
        if (inputScreen.flagged && inputScreen.safeReply) {
          await logShsModerationFlag(prisma, {
            userId,
            source: 'ai_chat',
            direction: 'input',
            reason: inputScreen.reason ?? 'shs_safety_filter',
            excerpt: input.content,
          });
          sink.onDelta(inputScreen.safeReply);
          await prisma.message.update({
            where: { id: assistantMessage.id },
            data: { content: inputScreen.safeReply, status: 'complete' },
          });
          await prisma.conversation.update({
            where: { id: conv.id },
            data: { updatedAt: new Date() },
          });
          sink.onDone({
            messageId: assistantMessage.id,
            usage: { inputTokens: 0, outputTokens: 0 },
          });
          return;
        }
      }

      if (linkedAttachments.length > 0 && !input.content.trim() && !input.action) {
        const ackReply = buildUploadAcknowledgment(linkedAttachments);
        sink.onDelta(ackReply);
        await prisma.$transaction([
          prisma.message.update({
            where: { id: assistantMessage.id },
            data: { content: ackReply, status: 'complete' },
          }),
          prisma.conversation.update({
            where: { id: conv.id },
            data: {
              ...(conv.title === 'New chat'
                ? { title: suggestConversationTitle(linkedAttachments[0]?.originalName ?? '') }
                : {}),
              updatedAt: new Date(),
            },
          }),
        ]);
        sink.onDone({
          messageId: assistantMessage.id,
          usage: { inputTokens: 0, outputTokens: 0 },
        });
        return;
      }

      const priorLlmMessages: LLMMessage[] = historyRows
        .filter((m) => m.content.trim().length > 0)
        .map((m) => ({ role: m.role, content: m.content }));

      const basePromptText = buildUserPrompt(input.content, input.action, input.selection);
      const docSections = linkedAttachments
        .filter((a) => a.kind === 'document')
        .map((a) => {
          const truncNote = a.truncated ? 'true' : 'false';
          return wrapUntrustedContext(
            'attached_document',
            a.extractedText || '[No extractable text found in this document]',
            { name: a.originalName, truncated: truncNote },
          );
        });
      const ragContext = formatRagContext(retrievedChunks);
      let courseResourcesContext = '';
      if (convCourseId && prisma.course?.findFirst && prisma.courseResource?.findMany) {
        const courseCfg = await prisma.course
          .findFirst({
            where: { id: convCourseId, userId },
            select: { name: true, useResourcesInAssistant: true },
          })
          .catch(() => null);
        if (courseCfg?.useResourcesInAssistant) {
          const savedResources = await prisma.courseResource
            .findMany({
              where: { courseId: convCourseId, userId },
              orderBy: { createdAt: 'desc' },
              take: 10,
              select: {
                category: true,
                title: true,
                authors: true,
                year: true,
                sourceDomain: true,
                url: true,
              },
            })
            .catch(() => []);
          if (savedResources.length > 0) {
            const lines = savedResources.map(
              (r) =>
                `- [${r.category}] ${r.title}${r.authors ? ` by ${r.authors}` : ''}${r.year ? ` (${r.year})` : ''} — ${r.sourceDomain} (${r.url})`,
            );
            courseResourcesContext = wrapUntrustedContext(
              'lecture_notes',
              `Saved reference resources for ${courseCfg.name}:\n${lines.join('\n')}`,
              { name: 'saved_course_resources' },
            );
          }
        }
      }
      const textParts = [ragContext, courseResourcesContext, ...docSections, basePromptText].filter(
        Boolean,
      );
      const combinedText = textParts.join('\n\n');

      // Interactive in-chat quiz generation when requested
      const hasPriorQuiz = prisma.quiz?.count
        ? (await prisma.quiz.count({ where: { conversationId: conv.id, userId } }).catch(() => 0)) >
          0
        : false;
      const quizIntent = parseQuizIntent(input.content, input.action, hasPriorQuiz);

      if (quizIntent && prisma.quiz?.create) {
        await enforceQuizDailyQuota(prisma, userId);

        const priorTopics = hasPriorQuiz
          ? await prisma.quiz
              .findFirst({
                where: { conversationId: conv.id, userId },
                orderBy: { createdAt: 'desc' },
                select: { topic: true, sourceLabel: true },
              })
              .catch(() => null)
          : null;

        const effectiveUserPrompt =
          quizIntent.isFollowUpEdit && priorTopics?.topic
            ? `${input.content.trim()} (Previous quiz topic: ${priorTopics.topic})`
            : input.content.trim() || `Quiz me on recent conversation topic`;

        sink.onQuizStatus?.({
          message: 'Preparing your questions...',
          progress: 0,
          total: quizIntent.count,
        });

        const releaseConcurrency = acquireAiConcurrency(userId);
        try {
          const contextForQuiz = [
            ragContext,
            courseResourcesContext,
            ...docSections,
            priorLlmMessages
              .slice(-4)
              .map(
                (m) => `${m.role}: ${typeof m.content === 'string' ? m.content.slice(0, 600) : ''}`,
              )
              .join('\n'),
          ]
            .filter(Boolean)
            .join('\n\n');

          const gen = await generateStructuredQuizWithRetries({
            llm,
            userPrompt: effectiveUserPrompt,
            contextMaterial: contextForQuiz,
            learnerType: isShs ? 'shs' : 'university',
            intent: quizIntent,
            signal,
            onProgress(doneCount, totalCount) {
              sink.onQuizStatus?.({
                message: `Preparing your questions... (${doneCount}/${totalCount})`,
                progress: doneCount,
                total: totalCount,
              });
            },
          });

          const leadText = gen.quiz.materialWarning
            ? `${gen.quiz.leadIn}\n\nNote: ${gen.quiz.materialWarning}`
            : gen.quiz.leadIn;
          sink.onDelta(leadText);

          const sourceLabel =
            linkedAttachments[0]?.originalName ??
            retrievedChunks[0]?.filename ??
            priorTopics?.sourceLabel ??
            null;

          const createdQuiz = await prisma.quiz.create({
            data: {
              userId,
              courseId: convCourseId,
              messageId: assistantMessage.id,
              conversationId: conv.id,
              title: gen.quiz.title.slice(0, 150),
              topic: quizIntent.topicHint.slice(0, 150),
              quizType: gen.quiz.quizType,
              difficulty: gen.quiz.difficulty,
              sourceLabel,
              savedToStudy: false,
              generationMeta: {
                model: gen.model,
                inputTokens: gen.inputTokens,
                outputTokens: gen.outputTokens,
                retried: gen.retried,
              },
              questions: {
                create: gen.quiz.questions.map((q, idx) => ({
                  position: idx,
                  type: q.type,
                  prompt: q.stem,
                  options: q.options as unknown as object,
                  correctIndex: q.correctIndex,
                  correctAnswer: q.correctAnswer as unknown as object,
                  explanation: q.explanation,
                  topic: q.topic,
                  difficulty: q.difficulty,
                  sourceRef: q.sourceRef,
                })),
              },
            },
            include: { questions: { orderBy: { position: 'asc' } } },
          });

          const publicQuiz = await hydrateQuizForMessage(prisma, userId, createdQuiz.id);
          if (publicQuiz) {
            sink.onQuiz?.(publicQuiz);
          }

          await prisma.$transaction([
            prisma.message.update({
              where: { id: assistantMessage.id },
              data: {
                content: leadText,
                status: 'complete',
                inputTokens: gen.inputTokens,
                outputTokens: gen.outputTokens,
                model: gen.model,
              },
            }),
            prisma.aiUsageDaily.upsert({
              where: { userId_day: { userId, day: dayDate } },
              create: {
                userId,
                day: dayDate,
                inputTokens: gen.inputTokens,
                outputTokens: gen.outputTokens,
              },
              update: {
                inputTokens: { increment: gen.inputTokens },
                outputTokens: { increment: gen.outputTokens },
              },
            }),
            prisma.conversation.update({
              where: { id: conv.id },
              data: {
                ...(conv.title === 'New chat'
                  ? { title: suggestConversationTitle(gen.quiz.title, input.action) }
                  : {}),
                updatedAt: new Date(),
              },
            }),
          ]);

          void recordUsageEvent(prisma, {
            userId,
            feature: 'quiz',
            model: gen.model,
            tokensIn: gen.inputTokens,
            tokensOut: gen.outputTokens,
            durationMs: 0,
            status: 'success',
          });

          sink.onDone({
            messageId: assistantMessage.id,
            usage: { inputTokens: gen.inputTokens, outputTokens: gen.outputTokens },
            promptVersion: activePromptVersion,
            ...(conv.title === 'New chat'
              ? { title: suggestConversationTitle(gen.quiz.title, input.action) }
              : {}),
          });
          return;
        } finally {
          releaseConcurrency();
        }
      }

      const imageAttachments = linkedAttachments.filter((a) => a.kind === 'image');
      let userLlmContent: string | LLMContentPart[] = combinedText;

      if (imageAttachments.length > 0 && storage) {
        const parts: LLMContentPart[] = [
          { type: 'text', text: combinedText || 'Please examine the attached image(s).' },
        ];
        for (const img of imageAttachments) {
          const bytes = await storage.readAttachmentBytes(img.storageKey, img.storageUrl, 'image');
          parts.push({
            type: 'image_url',
            image_url: { url: `data:${img.mimeType};base64,${bytes.toString('base64')}` },
          });
        }
        userLlmContent = parts;
      }

      const llmMessages = trimHistory([
        ...priorLlmMessages,
        { role: 'user', content: userLlmContent },
      ]);

      let fullText = '';
      let usage: TokenUsage | null = null;
      const startedAt = Date.now();
      const thinkingFilter = createThinkingStreamFilter();

      const mathMode = isMathProblem(input.content);
      const structuredReq =
        imageAttachments.length === 0 ? detectStructuredCountRequest(input.content) : null;
      const releaseSlot = acquireAiConcurrency(userId);

      try {
        if (structuredReq) {
          const priorContext = priorLlmMessages
            .slice(-4)
            .map((m) => `${m.role}: ${typeof m.content === 'string' ? m.content : ''}`)
            .join('\n');
          const structuredRes = await generateStructuredCountResponse(llm, {
            userPrompt: basePromptText,
            contextText: [ragContext, courseResourcesContext, ...docSections, priorContext]
              .filter(Boolean)
              .join('\n\n'),
            systemPrompt: activeSystemPrompt,
            req: structuredReq,
            signal,
          });
          if (structuredRes.usage) usage = structuredRes.usage;
          if (structuredRes.formatted) {
            fullText = structuredRes.formatted;
            sink.onDelta(fullText);
          }
        }

        if (!fullText) {
          for await (const chunk of llm.stream(llmMessages, {
            systemPrompt: activeSystemPrompt,
            maxOutputTokens: mathMode ? 4096 : 2048,
            includeReasoning: showReasoning,
            signal,
          })) {
            if (signal.aborted) break;
            if (chunk.type === 'reasoning') {
              if (showReasoning) sink.onReasoning?.(chunk.text);
            } else if (chunk.type === 'delta') {
              fullText += chunk.text;
              const visible = thinkingFilter.push(chunk.text);
              if (visible) sink.onDelta(visible);
            } else if (chunk.type === 'usage') {
              usage = { inputTokens: chunk.inputTokens, outputTokens: chunk.outputTokens };
            }
          }

          const trailingVisible = thinkingFilter.flush();
          if (trailingVisible && !signal.aborted) {
            sink.onDelta(trailingVisible);
          }

          fullText = stripInternalReasoning(fullText);

          if (!signal.aborted && fullText.length > 0 && detectSelfTalk(fullText).detected) {
            try {
              const retryRes = await llm.generateText(
                `${combinedText}\n\n[CRITICAL CORRECTION: Your previous draft contained internal deliberation or self-talk. Output ONLY the clean final answer requested by the user, with zero planning text, zero meta-commentary, and zero self-talk.]`,
                {
                  systemPrompt: activeSystemPrompt,
                  maxOutputTokens: mathMode ? 4096 : 2048,
                  temperature: 0.3,
                  signal,
                },
              );
              const cleanedRetry = stripInternalReasoning(retryRes.text);
              if (cleanedRetry && !detectSelfTalk(cleanedRetry).detected) {
                fullText = cleanedRetry;
                sink.onReplace?.(fullText);
              }
            } catch (retryErr) {
              logger.warn({ err: retryErr }, 'Self-talk corrective retry failed');
            }
          }
        }

        if (signal.aborted) {
          await prisma.message.update({
            where: { id: assistantMessage.id },
            data: { content: fullText, status: 'partial' },
          });
          await prisma.conversation.update({
            where: { id: conv.id },
            data: { updatedAt: new Date() },
          });
          return;
        }

        if (mathMode && fullText.length > 0) {
          const check = await verifyMathAnswer(input.content, fullText);
          if (check.checked && !check.verified && check.detail) {
            try {
              const recheck = await llm.generateText(
                `Your previous solution to "${input.content}" failed an automated substitution check (${check.detail}). Re-check the algebra briefly and provide the corrected **Answer:** and **Check your answer** step in LaTeX ($...$ / $$...$$).`,
                {
                  systemPrompt: activeSystemPrompt,
                  maxOutputTokens: 1024,
                  signal,
                },
              );
              if (recheck.text.trim()) {
                const correction = `\n\n---\n**Check your answer (re-verified):**\n\n${recheck.text.trim()}`;
                fullText += correction;
                sink.onDelta(correction);
              }
            } catch (recheckErr) {
              logger.warn({ err: recheckErr }, 'Math answer re-check failed');
            }
          }
        }

        if (isShs && fullText.length > 0) {
          const outputScreen = screenShsChatContent(fullText);
          if (outputScreen.flagged && outputScreen.safeReply) {
            await logShsModerationFlag(prisma, {
              userId,
              source: 'ai_chat',
              direction: 'output',
              reason: outputScreen.reason ?? 'shs_output_filter',
              excerpt: fullText,
            });
            fullText = outputScreen.safeReply;
          }
        }

        const finalUsage: TokenUsage = usage ?? {
          inputTokens: Math.ceil(combinedText.length / 4),
          outputTokens: Math.ceil(fullText.length / 4),
        };

        let nextTitle: string | undefined;
        if (conv.title === 'New chat') {
          nextTitle = suggestConversationTitle(input.content, input.action);
        }

        await prisma.$transaction([
          prisma.message.update({
            where: { id: assistantMessage.id },
            data: {
              content: fullText,
              status: 'complete',
              inputTokens: finalUsage.inputTokens,
              outputTokens: finalUsage.outputTokens,
            },
          }),
          prisma.conversation.update({
            where: { id: conv.id },
            data: {
              ...(nextTitle ? { title: nextTitle } : {}),
              updatedAt: new Date(),
            },
          }),
          prisma.aiUsageDaily.upsert({
            where: { userId_day: { userId, day: dayDate } },
            create: {
              userId,
              day: dayDate,
              inputTokens: finalUsage.inputTokens,
              outputTokens: finalUsage.outputTokens,
              requests: 1,
            },
            update: {
              inputTokens: { increment: finalUsage.inputTokens },
              outputTokens: { increment: finalUsage.outputTokens },
              requests: { increment: 1 },
            },
          }),
        ]);

        sink.onDone({
          messageId: assistantMessage.id,
          usage: finalUsage,
          promptVersion: activePromptVersion,
          ...(nextTitle ? { title: nextTitle } : {}),
        });
        void recordUsageEvent(prisma, {
          userId,
          feature: isShs ? 'shs_ai' : 'chat',
          model: llm.modelName,
          tokensIn: finalUsage.inputTokens,
          tokensOut: finalUsage.outputTokens,
          durationMs: Date.now() - startedAt,
          status: 'success',
          route: '/api/v1/conversations/:id/messages',
        });
      } catch (err) {
        if (signal.aborted) {
          await prisma.message.update({
            where: { id: assistantMessage.id },
            data: { content: fullText, status: 'partial' },
          });
          return;
        }

        const code = err instanceof AppError ? err.code : 'AI_PROVIDER_ERROR';
        const message =
          err instanceof AppError ? err.message : 'The AI service had a problem. Please try again.';
        logger.warn({ err, conversationId: conv.id }, 'AI stream failed');
        void recordUsageEvent(prisma, {
          userId,
          feature: isShs ? 'shs_ai' : 'chat',
          model: llm.modelName,
          tokensIn: 0,
          tokensOut: 0,
          durationMs: Date.now() - startedAt,
          status: 'error',
          errorCode: code,
          route: '/api/v1/conversations/:id/messages',
        });

        await prisma.message.update({
          where: { id: assistantMessage.id },
          data: {
            content: fullText,
            status: fullText.length > 0 ? 'partial' : 'error',
          },
        });

        sink.onError(code, message);
      } finally {
        releaseSlot();
      }
    },

    saveQuizDraft(userId, quizId, draftAnswers) {
      return saveChatQuizDraft(prisma, userId, quizId, draftAnswers);
    },

    submitQuiz(userId, quizId, input) {
      return submitChatQuiz(prisma, llm, userId, quizId, input);
    },

    selfMarkQuiz(userId, quizId, attemptId, questionId, isCorrect) {
      return selfMarkAttemptQuestion(prisma, userId, quizId, attemptId, questionId, isCorrect);
    },

    saveQuizToStudy(userId, quizId, courseId) {
      return saveQuizToStudy(prisma, userId, quizId, courseId);
    },

    flashcardsFromMistakes(userId, quizId) {
      return createFlashcardsFromMistakes(prisma, userId, quizId);
    },

    getWeakTopics(userId) {
      return getWeakTopicsForUser(prisma, userId);
    },
  };
}
