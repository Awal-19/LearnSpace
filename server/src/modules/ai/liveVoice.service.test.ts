import { describe, expect, it, vi } from 'vitest';
import type { PrismaClient } from '@prisma/client';
import type { Logger } from 'pino';
import type { Env } from '../../config/env';
import { createLiveVoiceService } from './liveVoice.service';

function makeMockLogger(): Logger {
  return {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
    child: vi.fn(),
  } as unknown as Logger;
}

function makeMockEnv(overrides: Partial<Env> = {}): Env {
  return {
    VOICE_LIVE_PROVIDER: 'auto',
    OPENAI_API_KEY: undefined,
    OPENAI_REALTIME_MODEL: 'gpt-4o-mini-realtime-preview',
    OPENAI_REALTIME_VOICE: 'coral',
    AI_DAILY_VOICE_SESSIONS: 20,
    AI_MAX_VOICE_MINUTES: 15,
    ...overrides,
  } as Env;
}

describe('createLiveVoiceService', () => {
  it('creates a learnspace_live session with document metadata and enforces daily session quota', async () => {
    const usageCount = vi.fn().mockResolvedValueOnce(0).mockResolvedValueOnce(20);
    const prisma = {
      usageEvent: { count: usageCount, create: vi.fn().mockResolvedValue({}) },
      user: {
        findUnique: vi.fn().mockResolvedValue({
          learnerType: 'university',
          ageGroup: 'adult',
          schoolYear: null,
          programme: null,
        }),
      },
      aiUsageDaily: { findUnique: vi.fn().mockResolvedValue(null) },
      conversation: {
        create: vi.fn().mockResolvedValue({ id: 'conv-live-1' }),
        findFirst: vi.fn().mockResolvedValue({ id: 'conv-live-1', title: 'AWAL Live Voice Chat' }),
        update: vi.fn().mockResolvedValue({}),
      },
      document: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'doc-1',
          title: 'Operating Systems Week 3',
          pageCount: 10,
          status: 'ready',
          extractedText: 'Deadlock occurs when four Coffman conditions hold simultaneously.',
          pagesJson: [
            {
              index: 2,
              label: 'Slide 2',
              text: 'Deadlock occurs when four Coffman conditions hold simultaneously.',
            },
          ],
        }),
      },
      message: {
        findMany: vi.fn().mockResolvedValue([]),
        createMany: vi.fn().mockResolvedValue({ count: 2 }),
      },
      $transaction: vi.fn().mockImplementation(async (ops: Promise<unknown>[]) => Promise.all(ops)),
    } as unknown as PrismaClient;

    const svc = createLiveVoiceService({
      prisma,
      env: makeMockEnv(),
      logger: makeMockLogger(),
    });

    const session = await svc.createSession('user-1', { studyDocumentId: 'doc-1' });
    expect(session.engine).toBe('learnspace_live');
    expect(session.conversationId).toBe('conv-live-1');
    expect(session.selectedDocument?.title).toBe('Operating Systems Week 3');
    expect(session.maxDurationSeconds).toBe(900);

    // Second call hits daily quota of 20 sessions
    await expect(svc.createSession('user-1', {})).rejects.toMatchObject({
      code: 'RATE_LIMITED',
    });

    // Document context retrieval returns page-cited excerpt
    const ctx = await svc.retrieveDocumentContext('user-1', {
      studyDocumentId: 'doc-1',
      query: 'Coffman conditions for deadlock',
    });
    expect(ctx.excerpts[0]?.label).toBe('Slide 2');
    expect(ctx.summaryText).toContain('Deadlock');

    // Saving transcript persists turns and auto-titles the conversation
    const saved = await svc.saveTranscript('user-1', {
      conversationId: 'conv-live-1',
      engine: 'openai_realtime',
      durationSeconds: 45,
      turns: [
        { role: 'user', content: 'Explain deadlock avoidance simply' },
        {
          role: 'assistant',
          content: 'Deadlock avoidance checks resource safety before granting.',
        },
      ],
    });
    expect(saved.savedCount).toBe(2);
    expect(saved.title).toContain('Explain deadlock avoidance');
  });
});
