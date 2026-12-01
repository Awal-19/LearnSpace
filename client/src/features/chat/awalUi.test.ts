import { describe, expect, it } from 'vitest';
import { bufferStreamingMath, normalizeMathDelimiters } from './mathUtils';
import { classifyAttachment, getSuggestionChipsForAttachments } from './suggestionChips';

describe('suggestionChips by file type', () => {
  it('returns question-image chips for image uploads', () => {
    const chips = getSuggestionChipsForAttachments([
      { originalName: 'math_photo.jpg', mimeType: 'image/jpeg', kind: 'image' },
    ]);
    expect(chips.map((c) => c.label)).toEqual([
      'Solve it',
      'Explain how to solve it',
      'Check my working',
      'Extract the text',
      'Make similar practice questions',
    ]);
  });

  it('returns past-paper chips for exam/past-paper PDFs', () => {
    const chips = getSuggestionChipsForAttachments([
      {
        originalName: 'WASSCE_2023_Core_Maths_Past_Paper.pdf',
        mimeType: 'application/pdf',
        kind: 'document',
      },
    ]);
    expect(chips.map((c) => c.label)).toEqual([
      'Answer all questions',
      'Answer specific questions',
      'Give marking-scheme style answers',
      'List the questions',
    ]);
    expect(chips.find((c) => c.id === 'answer_specific')?.prefillOnly).toBe(true);
  });

  it('returns slides/notes chips for pptx and lecture notes', () => {
    expect(
      classifyAttachment({
        originalName: 'Chapter_2_Design_Patterns.pptx',
        mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
        kind: 'document',
      }),
    ).toBe('slides_notes');

    const chips = getSuggestionChipsForAttachments([
      {
        originalName: 'Week_3_Lecture_Notes.pdf',
        mimeType: 'application/pdf',
        kind: 'document',
      },
    ]);
    expect(chips.map((c) => c.label)).toEqual([
      'Summarise',
      'Key points',
      'Make a quiz',
      'Make flashcards',
      'Explain a section',
      'Answer my question about it',
    ]);
  });

  it('returns fallback chips for other documents', () => {
    const chips = getSuggestionChipsForAttachments([
      { originalName: 'syllabus_data.csv', mimeType: 'text/csv', kind: 'document' },
    ]);
    expect(chips.map((c) => c.label)).toEqual([
      'Summarise',
      'Extract the text',
      'Ask a question about it',
    ]);
  });
});

describe('markdown emphasis & blank sanitization', () => {
  it('escapes fill-in-the-blank underscores so CommonMark does not turn them into emphasis', () => {
    const out = normalizeMathDelimiters('1. The ______ pattern constructs objects.');
    expect(out).toBe('1. The \\_\\_\\_\\_\\_\\_ pattern constructs objects.');
  });

  it('strips unbalanced bold/italic markers within a paragraph', () => {
    const out = normalizeMathDelimiters('Here is **unclosed bold text.\n\nNormal next paragraph.');
    expect(out).toBe('Here is unclosed bold text.\n\nNormal next paragraph.');
  });

  it('preserves valid bold, italic, and KaTeX math', () => {
    const input = '**Answer:** $x = 2$ or $x = -2$ and *note* the sign.';
    expect(bufferStreamingMath(input, false)).toBe(input);
  });
});
