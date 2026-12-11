import type { PrismaClient } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';
import type { LLMProvider } from '../../src/lib/llm/provider';
import {
  enqueueTopicLessonJob,
  extractJsonObject,
  generateTopicLessonContent,
  getInflightLessonJob,
  hasValidLessonContent,
  normalizeLessonPayload,
  topicLessonContentSchema,
  verifyLessonMathExamples,
  type TopicLessonContent,
} from '../../src/modules/shs/shs.lessons';
import {
  PRESET_SHS_SUBJECTS,
  resolveShsCatalogueSubjectId,
} from '../../src/modules/shs/shs.catalogue';
import { screenShsLessonContent } from '../../src/modules/shs/shs.safety';
import { createShsService } from '../../src/modules/shs/shs.service';

const logger = {
  info: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
  debug: vi.fn(),
} as unknown as Parameters<typeof createShsService>[0]['logger'];

const SAMPLE_LESSON: TopicLessonContent = {
  title: 'Reading Comprehension & Summary Writing',
  subjectName: 'English Language',
  schoolYear: 'SHS 1',
  strand: 'Reading',
  subStrand: 'Comprehension & Summary',
  estimatedMinutes: 8,
  objectives: [
    'Identify main ideas and supporting details in a passage',
    'Infer the writer’s tone and purpose',
    'Write concise summary sentences in your own words',
  ],
  introduction:
    'Reading comprehension and summary writing are core Paper 2 skills in WASSCE English.',
  sections: [
    {
      id: 'sec-1',
      heading: 'Finding the Main Idea',
      body: 'Read the passage twice: first for the general idea, then carefully for details.',
      keyTerms: [
        {
          term: 'Topic sentence',
          definition: 'The sentence that states the main idea of a paragraph.',
        },
      ],
      formulaOrRule: 'Read the question first, then scan the paragraph for key words.',
      localExample:
        'Imagine reading a Daily Graphic article about cocoa farming in Ashanti Region.',
    },
    {
      id: 'sec-2',
      heading: 'Summary Writing Rules',
      body: 'Write clear, complete sentences in your own words and avoid lifting long phrases.',
      keyTerms: [{ term: 'Paraphrase', definition: 'Restating an idea using your own words.' }],
      formulaOrRule: null,
      localExample: null,
    },
  ],
  workedExamples: [
    {
      id: 'ex-1',
      title: 'Percentage Score Check',
      problem: 'A student scores 18 out of 25 in summary. What percentage is that?',
      steps: ['Divide 18 by 25', 'Multiply by 100'],
      finalAnswer: '72%',
      verificationExpr: '(18 / 25) * 100',
      expectedNumeric: 72,
    },
  ],
  commonMistakes: ['Copying whole sentences from the passage without paraphrasing'],
  rememberThis: ['Always write summary answers in full sentences', 'Check word limits'],
  checkYourself: [
    {
      id: 'q1',
      question: 'What is a topic sentence?',
      answer: 'States the main idea',
      explanation: 'It anchors the paragraph.',
    },
    {
      id: 'q2',
      question: 'Should you copy whole sentences in summary?',
      answer: 'No',
      explanation: 'Always paraphrase.',
    },
    {
      id: 'q3',
      question: 'How many times should you read the passage?',
      answer: 'At least twice',
      explanation: 'Skim first, then read closely.',
    },
  ],
  outsideSyllabus: false,
  disclaimer: 'AI-prepared study notes. Check with your teacher and textbook.',
};

const topicFixture = {
  id: 'topic-1',
  title: 'Reading Comprehension & Summary Writing',
  strand: 'Reading',
  subStrand: null,
  referenceNotes: null,
  schoolYear: 'SHS 1',
  subject: { name: 'English Language', syllabusVersion: 'NaCCA-2024' },
};

function createMockPrisma(initialRow: Record<string, unknown> | null = null) {
  let row = initialRow;
  return {
    getRow: () => row,
    prisma: {
      topicLesson: {
        findUnique: vi.fn().mockImplementation(async () => row),
        create: vi.fn().mockImplementation(async ({ data }) => {
          row = {
            id: 'lesson-1',
            version: 1,
            opensCount: 0,
            generatedAt: new Date(),
            reviewedAt: null,
            updatedAt: new Date(),
            ...data,
          };
          return row;
        }),
        update: vi.fn().mockImplementation(async ({ data }) => {
          row = {
            ...(row ?? { id: 'lesson-1' }),
            ...data,
            version:
              typeof data.version === 'object' && data.version?.increment
                ? Number((row as { version?: number })?.version ?? 1) + 1
                : (data.version ?? (row as { version?: number })?.version ?? 1),
          };
          return row;
        }),
        updateMany: vi.fn().mockImplementation(async ({ data }) => {
          if (!row) return { count: 0 };
          row = { ...row, ...data };
          return { count: 1 };
        }),
      },
      usageEvent: { create: vi.fn().mockResolvedValue({}) },
    } as unknown as PrismaClient,
  };
}

describe('SHS Topic Lessons', () => {
  it('extracts JSON from fenced/prose output and rejects truncated JSON', () => {
    const fenced = 'Here is the lesson:\n```json\n{"title":"Algebra","ok":true,}\n```\nEnjoy!';
    expect(extractJsonObject(fenced)).toEqual({ title: 'Algebra', ok: true });
    expect(() => extractJsonObject('{"title":"Algebra",')).toThrow();
  });

  it('verifies worked math examples with mathjs and rejects mismatches', async () => {
    expect(await verifyLessonMathExamples(SAMPLE_LESSON)).toBeNull();

    const badLesson: TopicLessonContent = {
      ...SAMPLE_LESSON,
      workedExamples: [
        {
          id: 'bad-1',
          title: 'Wrong Arithmetic',
          problem: '2 + 2',
          steps: ['Add 2 and 2'],
          finalAnswer: '5',
          verificationExpr: '2 + 2',
          expectedNumeric: 5,
        },
      ],
    };
    const err = await verifyLessonMathExamples(badLesson);
    expect(err).toMatch(/failed math verification/i);
  }, 15_000);

  it('normalizes Computing/ICT LLM output (clamps estimatedMinutes and handles nulls)', () => {
    const ictTopic = {
      id: 'topic-ict-1',
      title: 'Computer Systems, Hardware & Operating Systems',
      strand: 'Core Syllabus',
      subStrand: null,
      referenceNotes: null,
      schoolYear: 'SHS 1',
      subject: { name: 'Computing / ICT', syllabusVersion: 'NaCCA-2024' },
    };
    const rawLlmOutput = {
      title: 'Computer Systems, Hardware & Operating Systems',
      subjectName: 'Computing / ICT',
      schoolYear: null,
      strand: null,
      subStrand: null,
      estimatedMinutes: 45,
      objectives: ['Identify hardware components', 'Explain operating system functions'],
      introduction: 'A computer system combines physical hardware with software to process data.',
      sections: [
        {
          heading: 'Hardware Components',
          body: 'Input, processing, storage, and output devices work together inside every computer.',
          keyTerms: null,
          formulaOrRule: null,
          localExample: 'At a school ICT lab in Accra, students use keyboards and monitors daily.',
        },
      ],
      workedExamples: null,
      commonMistakes: ['Confusing RAM with permanent hard disk storage'],
      rememberThis: ['CPU processes data while RAM holds active programs'],
      checkYourself: [
        {
          question: 'Which component executes instructions?',
          options: null,
          answer: 'The CPU',
          explanation: 'The Central Processing Unit fetches, decodes, and executes instructions.',
        },
      ],
      outsideSyllabus: false,
    };

    const normalized = normalizeLessonPayload(rawLlmOutput, ictTopic);
    const parsed = topicLessonContentSchema.safeParse(normalized);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.estimatedMinutes).toBe(30);
      expect(parsed.data.schoolYear).toBe('SHS 1');
      expect(parsed.data.sections[0]?.id).toBe('sec-1');
      expect(parsed.data.checkYourself[0]?.id).toBe('q1');
      expect(hasValidLessonContent(parsed.data)).toBe(true);
    }
    expect(hasValidLessonContent({})).toBe(false);
  });

  it('passes responseMimeType application/json, deduplicates concurrent opens, and serves from DB afterward', async () => {
    const mock = createMockPrisma();
    const generateText = vi.fn().mockImplementation(async () => {
      await new Promise((r) => setTimeout(r, 20));
      return {
        text: JSON.stringify(SAMPLE_LESSON),
        usage: { inputTokens: 100, outputTokens: 200 },
      };
    });
    const llm = {
      isConfigured: () => true,
      modelName: 'gemini-test',
      generateText,
    } as unknown as LLMProvider;

    const [first, second] = await Promise.all([
      generateTopicLessonContent({
        prisma: mock.prisma,
        llm,
        logger,
        userId: 'u1',
        topic: topicFixture,
        retryBaseDelayMs: 5,
      }),
      generateTopicLessonContent({
        prisma: mock.prisma,
        llm,
        logger,
        userId: 'u2',
        topic: topicFixture,
        retryBaseDelayMs: 5,
      }),
    ]);

    expect(generateText).toHaveBeenCalledTimes(1);
    expect(generateText.mock.calls[0]?.[1]).toMatchObject({
      responseMimeType: 'application/json',
      maxOutputTokens: 8192,
    });
    expect(first.id).toBe('lesson-1');
    expect(second.id).toBe('lesson-1');

    const third = await generateTopicLessonContent({
      prisma: mock.prisma,
      llm,
      logger,
      userId: 'u3',
      topic: topicFixture,
    });
    expect(generateText).toHaveBeenCalledTimes(1);
    expect(third.id).toBe('lesson-1');
  });

  it('retries invalid/truncated JSON and transient 429 provider errors with backoff', async () => {
    const mock = createMockPrisma();
    const rateLimitErr = Object.assign(new Error('429 Too Many Requests'), { status: 429 });
    const generateText = vi
      .fn()
      .mockRejectedValueOnce(rateLimitErr)
      .mockResolvedValueOnce({
        text: '{"title":"Truncated"',
        usage: { inputTokens: 10, outputTokens: 5 },
      })
      .mockResolvedValueOnce({
        text: JSON.stringify(SAMPLE_LESSON),
        usage: { inputTokens: 50, outputTokens: 150 },
      });

    const llm = {
      isConfigured: () => true,
      modelName: 'gemini-test',
      generateText,
    } as unknown as LLMProvider;

    const res = await generateTopicLessonContent({
      prisma: mock.prisma,
      llm,
      logger,
      userId: 'u1',
      topic: topicFixture,
      retryBaseDelayMs: 5,
    });
    expect(generateText).toHaveBeenCalledTimes(3);
    expect(res.jobStatus).toBe('ready');
  });

  it('saves lesson as needs_review when mathjs verification still mismatches after retry', async () => {
    const mock = createMockPrisma();
    const mathBadLesson: TopicLessonContent = {
      ...SAMPLE_LESSON,
      workedExamples: [
        {
          id: 'bad-1',
          title: 'Wrong Arithmetic',
          problem: '2 + 2',
          steps: ['Add 2 and 2'],
          finalAnswer: '5',
          verificationExpr: '2 + 2',
          expectedNumeric: 5,
        },
      ],
    };

    const generateText = vi.fn().mockResolvedValue({
      text: JSON.stringify(mathBadLesson),
      usage: { inputTokens: 40, outputTokens: 100 },
    });
    const llm = {
      isConfigured: () => true,
      modelName: 'gemini-test',
      generateText,
    } as unknown as LLMProvider;

    const res = await generateTopicLessonContent({
      prisma: mock.prisma,
      llm,
      logger,
      userId: 'u1',
      topic: topicFixture,
      retryBaseDelayMs: 5,
    });
    expect(generateText).toHaveBeenCalledTimes(2);
    expect(res.status).toBe('needs_review');
    expect(res.jobStatus).toBe('ready');
  });

  it('reclaims expired stuck locks and skips active locks', async () => {
    const expiredMock = createMockPrisma({
      id: 'lesson-stuck',
      topicId: 'topic-1',
      contentJson: {},
      status: 'draft',
      jobStatus: 'generating',
      generationLockedUntil: new Date(Date.now() - 60_000),
      generationError: null,
    });

    const generateText = vi.fn().mockResolvedValue({
      text: JSON.stringify(SAMPLE_LESSON),
      usage: { inputTokens: 10, outputTokens: 20 },
    });
    const llm = {
      isConfigured: () => true,
      modelName: 'gemini-test',
      generateText,
    } as unknown as LLMProvider;

    await enqueueTopicLessonJob({
      prisma: expiredMock.prisma,
      llm,
      logger,
      userId: 'u1',
      topic: topicFixture,
      retryBaseDelayMs: 5,
    });
    const pending = getInflightLessonJob(topicFixture.id);
    if (pending) await pending;

    expect(generateText).toHaveBeenCalledTimes(1);
    expect((expiredMock.getRow() as { jobStatus?: string })?.jobStatus).toBe('ready');

    // Active lock should NOT start another job
    const activeMock = createMockPrisma({
      id: 'lesson-active',
      topicId: 'topic-active',
      contentJson: {},
      status: 'draft',
      jobStatus: 'generating',
      generationLockedUntil: new Date(Date.now() + 60_000),
      generationError: null,
    });
    await enqueueTopicLessonJob({
      prisma: activeMock.prisma,
      llm,
      logger,
      userId: 'u1',
      topic: { ...topicFixture, id: 'topic-active' },
      retryBaseDelayMs: 5,
    });
    expect(generateText).toHaveBeenCalledTimes(1);
  });

  it('saves progress and reports lesson mistakes', async () => {
    const upsert = vi.fn().mockResolvedValue({ status: 'completed', positionPct: 100 });
    const createReport = vi.fn().mockResolvedValue({ id: 'rep-1', status: 'open' });
    const prisma = {
      lessonProgress: { findUnique: vi.fn().mockResolvedValue(null), upsert },
      subjectTopic: { findUnique: vi.fn().mockResolvedValue({ id: 'topic-1' }) },
      lessonReport: { create: createReport },
    } as unknown as PrismaClient;

    const shs = createShsService({ prisma, logger });
    const prog = await shs.updateLessonProgress('u1', 'topic-1', {
      status: 'completed',
      positionPct: 100,
      addSeconds: 120,
    });
    expect(prog.status).toBe('completed');
    expect(upsert).toHaveBeenCalled();

    const rep = await shs.reportLessonMistake('u1', 'topic-1', 'Typo in Example 1');
    expect(rep.status).toBe('open');
    expect(createReport).toHaveBeenCalled();
  });

  it('reclaims orphaned active locks on explicit retry and matches Computer/ICT courses', async () => {
    const orphanedMock = createMockPrisma({
      id: 'lesson-orphan',
      topicId: 'topic-orphan',
      contentJson: {},
      status: 'draft',
      jobStatus: 'generating',
      generationStartedAt: new Date(Date.now() - 30_000),
      generationLockedUntil: new Date(Date.now() + 60_000),
      generationError: null,
    });
    const generateText = vi.fn().mockResolvedValue({
      text: JSON.stringify(SAMPLE_LESSON),
      usage: { inputTokens: 10, outputTokens: 20 },
    });
    const llm = {
      isConfigured: () => true,
      modelName: 'nvidia-test',
      generateText,
    } as unknown as LLMProvider;

    await enqueueTopicLessonJob({
      prisma: orphanedMock.prisma,
      llm,
      logger,
      userId: 'u1',
      topic: { ...topicFixture, id: 'topic-orphan' },
      retryFailed: true,
      retryBaseDelayMs: 5,
    });
    const pending = getInflightLessonJob('topic-orphan');
    if (pending) await pending;

    expect(generateText).toHaveBeenCalledTimes(1);
    expect((orphanedMock.getRow() as { jobStatus?: string })?.jobStatus).toBe('ready');

    const prisma = {
      shsProgramme: { count: vi.fn().mockResolvedValue(7) },
      course: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'course-ict',
          name: 'Computer/ICT',
          code: null,
          catalogueSubjectId: null,
        }),
        update: vi.fn().mockResolvedValue({}),
      },
      subjectCatalogue: {
        findFirst: vi.fn().mockResolvedValue(null),
        findMany: vi
          .fn()
          .mockResolvedValue([
            { id: 'cat-ict', slug: 'computing', name: 'Computing / ICT', code: 'ICT' },
          ]),
      },
      subjectTopic: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 't-ict-1',
            title: 'Computer Systems, Hardware & Operating Systems',
            strand: 'Core Syllabus',
            subStrand: null,
            schoolYear: 'SHS 1',
            lesson: {
              id: 'l1',
              status: 'draft',
              jobStatus: 'generating',
              version: 1,
              contentJson: {},
            },
            progresses: [],
          },
          {
            id: 't-ict-2',
            title: 'Algorithms, Flowcharts & Introductory Programming',
            strand: 'Core Syllabus',
            subStrand: null,
            schoolYear: 'SHS 2',
            lesson: {
              id: 'l2',
              status: 'draft',
              jobStatus: 'ready',
              version: 1,
              contentJson: SAMPLE_LESSON,
            },
            progresses: [],
          },
        ]),
      },
    } as unknown as PrismaClient;

    const shs = createShsService({ prisma, logger });
    const res = await shs.getSubjectTopicsWithProgress('u1', 'course-ict');
    expect(res.subjectId).toBe('cat-ict');
    expect(res.topics).toHaveLength(2);
    expect(res.topics[0]?.lessonReady).toBe(false);
    expect(res.topics[1]?.lessonReady).toBe(true);
  });

  it('resolves all 20 preset SHS subjects and aliases unambiguously without cross-subject collisions', async () => {
    const catalogueRows = PRESET_SHS_SUBJECTS.map((s) => ({
      id: `cat-${s.slug}`,
      slug: s.slug,
      name: s.name,
      code: s.code,
    }));
    const mockPrisma = {
      subjectCatalogue: {
        findFirst: vi.fn().mockImplementation(async ({ where }) => {
          const target = String(where?.name?.equals ?? '').toLowerCase();
          return catalogueRows.find((r) => r.name.toLowerCase() === target) ?? null;
        }),
        findMany: vi.fn().mockResolvedValue(catalogueRows),
      },
    } as unknown as PrismaClient;

    // Every canonical subject resolves to itself
    for (const s of PRESET_SHS_SUBJECTS) {
      const id = await resolveShsCatalogueSubjectId(mockPrisma, s.name, s.code);
      expect(id).toBe(`cat-${s.slug}`);
    }

    // Critical alias checks (no collisions between related subjects)
    const aliasPairs: Array<[string, string]> = [
      ['English', 'cat-english-language'],
      ['Literature', 'cat-literature-in-english'],
      ['Core Math', 'cat-core-mathematics'],
      ['Elective Mathematics', 'cat-elective-mathematics'],
      ['Additional Mathematics', 'cat-elective-mathematics'],
      ['Integrated Science', 'cat-integrated-science'],
      ['Agriculture', 'cat-general-agriculture'],
      ['Computer/ICT', 'cat-computing'],
      ['ICT', 'cat-computing'],
      ['Accounting', 'cat-financial-accounting'],
      ['Food & Nutrition', 'cat-food-and-nutrition'],
      ['Applied Technology', 'cat-applied-technology'],
    ];
    for (const [alias, expectedId] of aliasPairs) {
      const resolved = await resolveShsCatalogueSubjectId(mockPrisma, alias);
      expect(resolved).toBe(expectedId);
    }

    // Academic lesson safety filter permits literature/ICT safety discussions while blocking harmful content
    expect(
      screenShsLessonContent(
        'In Chinua Achebe’s Things Fall Apart, Okonkwo’s tragic suicide reflects his fear of weakness.',
      ).flagged,
    ).toBe(false);
    expect(
      screenShsLessonContent('Online ethics means avoiding harmful websites and cyberbullying.')
        .flagged,
    ).toBe(false);
    expect(screenShsLessonContent('Step 1: how to make a bomb at home').flagged).toBe(true);
  });
});
