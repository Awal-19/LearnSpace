import type { LearnerType, PrismaClient } from '@prisma/client';
import type { Logger } from 'pino';
import type { Env } from '../../config/env';
import { AppError } from '../../lib/errors';
import { recordUsageEvent } from '../admin/admin.logging';
import {
  buildUniversitySystemPrompt,
  SPOKEN_CONVERSATION_ADDENDUM,
  suggestConversationTitle,
} from './ai.prompts';
import { buildShsSystemPrompt } from './ai.shs.prompts';
import { retrieveRelevantDocumentPages } from './ai.service';
import { enforceAiQuota } from './aiQuota';
import type { ActiveTtsProvider, AwalVoicePreset } from './liveTts.service';

export type LiveVoiceEngine = 'openai_realtime' | 'learnspace_live';

export interface LiveVoiceSessionResponse {
  engine: LiveVoiceEngine;
  ttsProvider: ActiveTtsProvider;
  voice: AwalVoicePreset;
  conversationId: string;
  maxDurationSeconds: number;
  learnerType: LearnerType;
  serverTranscribeAvailable: boolean;
  selectedDocument: {
    id: string;
    title: string;
    pageCount: number;
    status: string;
  } | null;
  realtime?: {
    clientSecret: string;
    expiresAt: number;
    model: string;
    voice: string;
    webrtcUrl: string;
  };
  notice?: string;
}

export interface LiveVoiceDocumentContextResponse {
  documentId: string;
  title: string;
  excerpts: Array<{
    index: number;
    label: string;
    text: string;
  }>;
  summaryText: string;
}

export interface LiveVoiceService {
  createSession(
    userId: string,
    input: {
      conversationId?: string | null;
      studyDocumentId?: string | null;
      courseId?: string | null;
      voice?: AwalVoicePreset;
    },
  ): Promise<LiveVoiceSessionResponse>;

  retrieveDocumentContext(
    userId: string,
    input: {
      studyDocumentId: string;
      query: string;
    },
  ): Promise<LiveVoiceDocumentContextResponse>;

  saveTranscript(
    userId: string,
    input: {
      conversationId: string;
      engine: LiveVoiceEngine;
      durationSeconds?: number;
      turns: Array<{ role: 'user' | 'assistant'; content: string }>;
    },
  ): Promise<{ savedCount: number; conversationId: string; title?: string }>;
}

const OPENAI_VOICE_BY_PRESET: Record<AwalVoicePreset, string> = {
  jason: 'ash',
  leo: 'echo',
  ray: 'verse',
  pascal: 'ballad',
};

const REALTIME_TOOL_ADDENDUM = `
- If a document is attached to this session and the student asks about it, call the \`get_document_context\` tool first so your spoken answer is grounded in exact passages, mentioning the page or slide naturally.
- If the student interrupts you mid-sentence, stop immediately and answer their new question naturally.`;

function formatLiveTimeContext(): string {
  const now = new Date();
  const accraTime = now.toLocaleString('en-GB', {
    timeZone: 'Africa/Accra',
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
  return `## Current Time\nCurrent Ghana time (GMT/UTC): ${accraTime}. Use this when asked for the current time or date, and answer naturally without turning it into a study lesson.`;
}

function buildVoiceInstructions(params: {
  isShs: boolean;
  profile?: {
    learnerType?: LearnerType | null;
    country?: string | null;
    institutionName?: string | null;
    department?: string | null;
    programme?: string | null;
    level?: string | null;
    academicPeriod?: string | null;
    schoolYear?: string | null;
  } | null;
  recentTurns: Array<{ role: 'user' | 'assistant'; content: string }>;
  selectedDocument: {
    title: string;
    pageCount: number;
    openingExcerpt: string;
  } | null;
}): string {
  const basePrompt = params.isShs
    ? buildShsSystemPrompt(params.profile ?? undefined, 'normal')
    : buildUniversitySystemPrompt('normal', params.profile);

  const sections = [
    `${SPOKEN_CONVERSATION_ADDENDUM}${REALTIME_TOOL_ADDENDUM}`,
    formatLiveTimeContext(),
    basePrompt,
  ];

  if (params.selectedDocument) {
    sections.push(
      `## Active Study Document\nThe student has selected "${params.selectedDocument.title}" (${params.selectedDocument.pageCount || 1} page(s)/slide(s)). Whenever they ask about this document, call \`get_document_context\` with their topic or question so your answer is grounded strictly in the document.\nOpening preview:\n${params.selectedDocument.openingExcerpt}`,
    );
  }

  if (params.recentTurns.length > 0) {
    const historyText = params.recentTurns
      .map((t) => `${t.role === 'user' ? 'Student' : 'AWAL'}: ${t.content.slice(0, 350)}`)
      .join('\n');
    sections.push(`## Recent Conversation Context\n${historyText}`);
  }

  return sections.join('\n\n');
}

function utcDayStart(): Date {
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  return d;
}

export function createLiveVoiceService({
  prisma,
  env,
  logger,
  dailyTokenLimit,
  serverTranscribeAvailable = false,
  getTtsProvider,
}: {
  prisma: PrismaClient;
  env: Env;
  logger: Logger;
  dailyTokenLimit?: number | null;
  serverTranscribeAvailable?: boolean;
  getTtsProvider?: () => ActiveTtsProvider;
}): LiveVoiceService {
  return {
    async createSession(userId, input) {
      if (env.VOICE_LIVE_PROVIDER === 'disabled') {
        throw new AppError(
          'AI_UNAVAILABLE',
          'AWAL Live voice conversations are currently switched off.',
        );
      }

      // Enforce daily live voice session quota per user
      if (prisma.usageEvent?.count) {
        const sessionsToday = await prisma.usageEvent
          .count({
            where: {
              userId,
              route: '/api/v1/ai/live/session',
              createdAt: { gte: utcDayStart() },
            },
          })
          .catch(() => 0);

        if (sessionsToday >= env.AI_DAILY_VOICE_SESSIONS) {
          throw new AppError(
            'RATE_LIMITED',
            `You have reached the daily limit of ${env.AI_DAILY_VOICE_SESSIONS} AWAL Live sessions. You can continue chatting in text or try again tomorrow.`,
          );
        }
      }

      const userProfile = prisma.user?.findUnique
        ? await prisma.user
            .findUnique({
              where: { id: userId },
              select: {
                learnerType: true,
                ageGroup: true,
                country: true,
                institutionName: true,
                university: true,
                department: true,
                programme: true,
                level: true,
                academicPeriod: true,
                schoolYear: true,
              },
            })
            .catch(() => null)
        : null;
      const isShs = userProfile?.learnerType === 'shs' || userProfile?.ageGroup === 'under_18';
      const effectiveTokenLimit = isShs
        ? dailyTokenLimit !== null && dailyTokenLimit !== undefined
          ? Math.min(dailyTokenLimit, 60_000)
          : 60_000
        : (dailyTokenLimit ?? null);

      await enforceAiQuota(prisma, userId, effectiveTokenLimit);

      // Resolve or create conversation owned by this user
      let conversationId = input.conversationId ?? null;
      if (conversationId) {
        const owned = await prisma.conversation.findFirst({
          where: { id: conversationId, userId },
          select: { id: true },
        });
        if (!owned) {
          throw new AppError('NOT_FOUND', 'Conversation not found');
        }
      } else {
        if (input.courseId) {
          const ownedCourse = await prisma.course.findFirst({
            where: { id: input.courseId, userId },
            select: { id: true },
          });
          if (!ownedCourse) {
            throw new AppError('NOT_FOUND', 'Course not found');
          }
        }
        const created = await prisma.conversation.create({
          data: {
            userId,
            title: 'AWAL Live Voice Chat',
            ...(input.courseId ? { courseId: input.courseId } : {}),
          },
          select: { id: true },
        });
        conversationId = created.id;
      }

      // Resolve optional selected study document
      let selectedDocInfo: LiveVoiceSessionResponse['selectedDocument'] = null;
      let docOpeningExcerpt = '';
      if (input.studyDocumentId) {
        const doc = await prisma.document.findFirst({
          where: { id: input.studyDocumentId, userId },
          select: {
            id: true,
            title: true,
            pageCount: true,
            status: true,
            extractedText: true,
            pagesJson: true,
          },
        });
        if (!doc) {
          throw new AppError('NOT_FOUND', 'Selected document not found');
        }
        selectedDocInfo = {
          id: doc.id,
          title: doc.title,
          pageCount: doc.pageCount,
          status: doc.status,
        };
        if (doc.status === 'ready') {
          const previewPages = retrieveRelevantDocumentPages(
            doc.pagesJson,
            doc.extractedText,
            '',
            null,
            2,
            2_400,
          );
          docOpeningExcerpt = previewPages.map((p) => `[${p.label}] ${p.text}`).join('\n\n');
        }
      }

      // Load recent conversation turns for continuity
      const recentMessages = await prisma.message.findMany({
        where: { conversationId, status: { not: 'error' } },
        orderBy: { createdAt: 'desc' },
        take: 8,
        select: { role: true, content: true },
      });
      const recentTurns = recentMessages
        .reverse()
        .filter((m) => m.content.trim().length > 0)
        .map((m) => ({ role: m.role, content: m.content }));

      const maxDurationSeconds = env.AI_MAX_VOICE_MINUTES * 60;
      const selectedVoice: AwalVoicePreset = input.voice ?? 'jason';
      const activeTtsProvider: ActiveTtsProvider = getTtsProvider ? getTtsProvider() : 'browser';
      const openaiVoice =
        selectedVoice === 'jason'
          ? env.OPENAI_REALTIME_VOICE
          : (OPENAI_VOICE_BY_PRESET[selectedVoice] ?? env.OPENAI_REALTIME_VOICE);
      const shouldTryOpenAiRealtime =
        Boolean(env.OPENAI_API_KEY) &&
        (env.VOICE_LIVE_PROVIDER === 'auto' || env.VOICE_LIVE_PROVIDER === 'openai_realtime');

      if (shouldTryOpenAiRealtime && env.OPENAI_API_KEY) {
        const instructions = buildVoiceInstructions({
          isShs,
          profile: userProfile,
          recentTurns,
          selectedDocument:
            selectedDocInfo && selectedDocInfo.status === 'ready'
              ? {
                  title: selectedDocInfo.title,
                  pageCount: selectedDocInfo.pageCount,
                  openingExcerpt: docOpeningExcerpt,
                }
              : null,
        });

        const tools =
          selectedDocInfo && selectedDocInfo.status === 'ready'
            ? [
                {
                  type: 'function',
                  name: 'get_document_context',
                  description:
                    'Retrieve relevant pages or slides from the student’s currently selected study document to answer their question accurately with page/slide citations.',
                  parameters: {
                    type: 'object',
                    properties: {
                      query: {
                        type: 'string',
                        description:
                          'The topic, concept, page/slide number, or question to look up in the selected document.',
                      },
                    },
                    required: ['query'],
                  },
                },
              ]
            : [];

        const startedAt = Date.now();
        try {
          const response = await fetch('https://api.openai.com/v1/realtime/sessions', {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${env.OPENAI_API_KEY}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              model: env.OPENAI_REALTIME_MODEL,
              voice: openaiVoice,
              modalities: ['audio', 'text'],
              instructions,
              input_audio_transcription: { model: 'whisper-1' },
              turn_detection: {
                type: 'server_vad',
                threshold: 0.58,
                prefix_padding_ms: 320,
                silence_duration_ms: 850,
                create_response: true,
                interrupt_response: true,
              },
              ...(tools.length > 0 ? { tools, tool_choice: 'auto' } : {}),
            }),
          });

          if (!response.ok) {
            const errText = await response.text().catch(() => '');
            logger.warn(
              { status: response.status, bodyPreview: errText.slice(0, 240) },
              'OpenAI Realtime session creation failed',
            );
            if (env.VOICE_LIVE_PROVIDER === 'openai_realtime') {
              throw new AppError(
                'AI_UNAVAILABLE',
                'Real-time speech-to-speech service is temporarily unavailable. Please try again shortly.',
              );
            }
          } else {
            const data = (await response.json()) as {
              client_secret?: { value?: string; expires_at?: number };
            };
            const clientSecret = data.client_secret?.value;
            const expiresAt = data.client_secret?.expires_at ?? Math.floor(Date.now() / 1000) + 60;
            if (clientSecret) {
              await recordUsageEvent(prisma, {
                userId,
                feature: isShs ? 'shs_ai' : 'chat',
                model: env.OPENAI_REALTIME_MODEL,
                tokensIn: 0,
                tokensOut: 0,
                durationMs: Date.now() - startedAt,
                status: 'success',
                route: '/api/v1/ai/live/session',
              });

              return {
                engine: 'openai_realtime',
                ttsProvider: activeTtsProvider,
                voice: selectedVoice,
                conversationId,
                maxDurationSeconds,
                learnerType: userProfile?.learnerType ?? (isShs ? 'shs' : 'university'),
                serverTranscribeAvailable,
                selectedDocument: selectedDocInfo,
                realtime: {
                  clientSecret,
                  expiresAt,
                  model: env.OPENAI_REALTIME_MODEL,
                  voice: openaiVoice,
                  webrtcUrl: `https://api.openai.com/v1/realtime?model=${encodeURIComponent(env.OPENAI_REALTIME_MODEL)}`,
                },
              };
            }
          }
        } catch (err) {
          if (err instanceof AppError) throw err;
          logger.warn({ err }, 'OpenAI Realtime session network error');
          if (env.VOICE_LIVE_PROVIDER === 'openai_realtime') {
            throw new AppError(
              'AI_UNAVAILABLE',
              'Could not reach real-time voice service. Please check your connection and retry.',
            );
          }
        }
      } else if (env.VOICE_LIVE_PROVIDER === 'openai_realtime') {
        throw new AppError(
          'AI_UNAVAILABLE',
          'OpenAI Realtime voice is selected, but OPENAI_API_KEY is not configured on the server.',
        );
      }

      // Built-in LearnSpace Live Voice engine (reuses existing LearnSpace AI + document retrieval + streaming audio)
      await recordUsageEvent(prisma, {
        userId,
        feature: isShs ? 'shs_ai' : 'chat',
        model: 'learnspace-live-voice',
        tokensIn: 0,
        tokensOut: 0,
        durationMs: 0,
        status: 'success',
        route: '/api/v1/ai/live/session',
      });

      return {
        engine: 'learnspace_live',
        ttsProvider: activeTtsProvider,
        voice: selectedVoice,
        conversationId,
        maxDurationSeconds,
        learnerType: isShs ? 'shs' : 'university',
        serverTranscribeAvailable,
        selectedDocument: selectedDocInfo,
      };
    },

    async retrieveDocumentContext(userId, input) {
      const doc = await prisma.document.findFirst({
        where: { id: input.studyDocumentId, userId },
        select: {
          id: true,
          title: true,
          status: true,
          extractedText: true,
          pagesJson: true,
        },
      });
      if (!doc) {
        throw new AppError('NOT_FOUND', 'Document not found');
      }
      if (doc.status !== 'ready') {
        throw new AppError(
          'VALIDATION_ERROR',
          `Document "${doc.title}" is not ready yet (status: ${doc.status}).`,
        );
      }

      const excerpts = retrieveRelevantDocumentPages(
        doc.pagesJson,
        doc.extractedText,
        input.query,
        null,
        5,
        12_000,
      );

      const summaryText =
        excerpts.length > 0
          ? excerpts.map((p) => `[${p.label}]\n${p.text}`).join('\n\n---\n\n')
          : 'No matching readable text was found in this document.';

      return {
        documentId: doc.id,
        title: doc.title,
        excerpts,
        summaryText,
      };
    },

    async saveTranscript(userId, input) {
      const conv = await prisma.conversation.findFirst({
        where: { id: input.conversationId, userId },
      });
      if (!conv) {
        throw new AppError('NOT_FOUND', 'Conversation not found');
      }

      const cleanTurns = input.turns
        .map((t) => ({ role: t.role, content: t.content.trim() }))
        .filter((t) => t.content.length > 0);

      let newTitle: string | undefined;
      if (cleanTurns.length > 0) {
        const firstUserTurn = cleanTurns.find((t) => t.role === 'user');
        const shouldAutoTitle =
          (conv.title === 'New chat' || conv.title === 'AWAL Live Voice Chat') &&
          Boolean(firstUserTurn);
        if (shouldAutoTitle && firstUserTurn) {
          newTitle = suggestConversationTitle(firstUserTurn.content, null);
        }

        await prisma.$transaction([
          prisma.message.createMany({
            data: cleanTurns.map((t) => ({
              conversationId: conv.id,
              userId,
              role: t.role,
              content: t.content,
              status: 'complete',
              model: input.engine === 'openai_realtime' ? env.OPENAI_REALTIME_MODEL : 'awal-live',
            })),
          }),
          prisma.conversation.update({
            where: { id: conv.id },
            data: {
              ...(newTitle ? { title: newTitle } : {}),
              updatedAt: new Date(),
            },
          }),
        ]);
      }

      // Record session duration for admin monitoring & cost visibility
      if (input.durationSeconds && input.durationSeconds > 0) {
        const estimatedAudioTokens =
          input.engine === 'openai_realtime' ? Math.round(input.durationSeconds * 40) : 0;
        await recordUsageEvent(prisma, {
          userId,
          feature: 'chat',
          model:
            input.engine === 'openai_realtime'
              ? env.OPENAI_REALTIME_MODEL
              : 'learnspace-live-voice',
          tokensIn: estimatedAudioTokens,
          tokensOut: estimatedAudioTokens,
          durationMs: input.durationSeconds * 1000,
          status: 'success',
          route: '/api/v1/ai/live/transcript',
        });
      }

      return {
        savedCount: cleanTurns.length,
        conversationId: conv.id,
        ...(newTitle ? { title: newTitle } : {}),
      };
    },
  };
}
