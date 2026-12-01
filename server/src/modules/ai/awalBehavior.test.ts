import { describe, expect, it, vi } from 'vitest';
import type { LLMProvider } from '../../lib/llm/provider';
import { detectSelfTalk, stripInternalReasoning } from './reasoningSanitizer';
import {
  detectStructuredCountRequest,
  formatStructuredItems,
  generateStructuredCountResponse,
  validateStructuredCount,
} from './structuredChat';

describe('detectSelfTalk & stripInternalReasoning', () => {
  it('detects deliberation and self-talk phrases at the start or middle of text', () => {
    expect(
      detectSelfTalk(
        '8. Builder: Constructs objects. Actually, the user wants fill-in questions. Let me restructure all 20.',
      ).detected,
    ).toBe(true);
    expect(detectSelfTalk("I'll do: Builder pattern.").detected).toBe(true);
    expect(detectSelfTalk('Wait, let me check the PDF.').detected).toBe(true);
    expect(detectSelfTalk('Hmm, maybe this one.').detected).toBe(true);
    expect(detectSelfTalk('<think>internal</think>Final answer.').detected).toBe(true);
  });

  it('does not flag clean user-facing answers', () => {
    expect(
      detectSelfTalk('1. The ______ pattern separates construction from representation.').detected,
    ).toBe(false);
    expect(detectSelfTalk('$x = 2$ or $x = -2$').detected).toBe(false);
  });

  it('strips XML thinking tags and inline monologue', () => {
    const raw =
      '<think>Plan: 2 questions</think>1. The ______ pattern creates objects. → ✓ (good) I\'ll blank "Builder".';
    const cleaned = stripInternalReasoning(raw);
    expect(cleaned).not.toContain('<think>');
    expect(cleaned).not.toContain("I'll blank");
    expect(cleaned).toContain('1. The ______ pattern creates objects.');
  });
});

describe('structuredChat count detection, validation & retry', () => {
  it('detects explicit count requests for fill-in-the-blank, quiz, flashcards, and list', () => {
    expect(detectStructuredCountRequest('make 20 fill-in-the-blank questions')).toEqual({
      kind: 'fill_in_blank',
      count: 20,
      wantsAnswers: false,
    });
    expect(detectStructuredCountRequest('make it 10 and harder')).toEqual({
      kind: 'quiz',
      count: 10,
      wantsAnswers: false,
    });
    expect(detectStructuredCountRequest('8 flashcards with answers')).toEqual({
      kind: 'flashcards',
      count: 8,
      wantsAnswers: true,
    });
    expect(detectStructuredCountRequest('list 5 key points')).toEqual({
      kind: 'list',
      count: 5,
      wantsAnswers: false,
    });
  });

  it('validates exact count and rejects wrong counts', () => {
    expect(validateStructuredCount({ items: [{ prompt: 'Q1' }, { prompt: 'Q2' }] }, 2).ok).toBe(
      true,
    );
    expect(validateStructuredCount({ items: [{ prompt: 'Q1' }] }, 2).ok).toBe(false);
  });

  it('retries once when first structured generation returns the wrong count', async () => {
    const generateText = vi
      .fn()
      .mockResolvedValueOnce({
        text: JSON.stringify({ items: [{ prompt: 'Only one ______', answer: 'a' }] }),
      })
      .mockResolvedValueOnce({
        text: JSON.stringify({
          items: [
            { prompt: 'First ______', answer: 'one' },
            { prompt: 'Second ______', answer: 'two' },
            { prompt: 'Third ______', answer: 'three' },
          ],
        }),
      });

    const mockLlm: LLMProvider = {
      modelName: 'test-model',
      isConfigured: () => true,
      async *stream() {
        yield { type: 'delta', text: '' };
      },
      generateText,
    };

    const res = await generateStructuredCountResponse(mockLlm, {
      userPrompt: 'make 3 fill-in-the-blank questions',
      contextText: '',
      systemPrompt: 'sys',
      req: { kind: 'fill_in_blank', count: 3, wantsAnswers: false },
    });

    expect(generateText).toHaveBeenCalledTimes(2);
    expect(res.formatted.split('\n')).toHaveLength(3);
    expect(res.formatted).toContain('1. First ______');
    expect(res.formatted).toContain('3. Third ______');
    expect(res.formatted).not.toContain('Answer Key');
  });

  it('includes Answer Key only when requested', () => {
    const out = formatStructuredItems(
      {
        items: [
          { prompt: 'Capital of Ghana is ______.', answer: 'Accra' },
          { prompt: '2 + 2 = ______.', answer: '4' },
        ],
      },
      { kind: 'fill_in_blank', count: 2, wantsAnswers: true },
    );
    expect(out).toContain('**Answer Key**');
    expect(out).toContain('1. Accra');
  });
});
