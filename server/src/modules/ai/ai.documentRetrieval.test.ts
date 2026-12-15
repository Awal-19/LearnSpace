import { describe, expect, it } from 'vitest';
import { retrieveRelevantDocumentPages } from './ai.service';
import { parseQuizIntent } from './quizGenerator';

describe('Document-grounded retrieval & exam intent parsing', () => {
  const samplePages = Array.from({ length: 12 }, (_, idx) => ({
    index: idx + 1,
    label: `Slide ${idx + 1}`,
    text:
      idx === 6
        ? 'Mitochondria produce ATP through oxidative phosphorylation inside the inner membrane.'
        : `General lecture content for topic section number ${idx + 1} covering introductory biology.`,
  }));

  it('retrieves the most relevant slide when asked a specific question', () => {
    const pages = retrieveRelevantDocumentPages(
      samplePages,
      '',
      'How do mitochondria produce ATP?',
      null,
      4,
    );
    expect(pages.some((p) => p.index === 7 && p.label === 'Slide 7')).toBe(true);
  });

  it('prioritizes explicit page/slide references in the student question', () => {
    const pages = retrieveRelevantDocumentPages(
      samplePages,
      '',
      'Explain slide 10 in simple terms',
      null,
      3,
    );
    expect(pages.some((p) => p.index === 10)).toBe(true);
  });

  it('samples evenly from start to end for broad summaries or practice exams', () => {
    const pages = retrieveRelevantDocumentPages(
      samplePages,
      '',
      'Summarise this document into key points',
      null,
      4,
    );
    expect(pages).toHaveLength(4);
    expect(pages[0]?.index).toBe(1);
    expect(pages[pages.length - 1]?.index).toBe(12);
  });

  it('recognizes practice examinations, MCQs, and theory question prompts', () => {
    const exam = parseQuizIntent(
      'Create a 15-question hard mixed practice examination covering Cell Biology.',
      null,
    );
    expect(exam).not.toBeNull();
    expect(exam?.count).toBe(15);
    expect(exam?.questionType).toBe('mixed');
    expect(exam?.difficulty).toBe('hard');

    const mcq = parseQuizIntent('Generate 20 multiple-choice questions based on notes', null);
    expect(mcq?.count).toBe(20);
    expect(mcq?.questionType).toBe('single_choice');

    const theory = parseQuizIntent('Generate 5 theory questions with marking schemes', null);
    expect(theory?.count).toBe(5);
    expect(theory?.questionType).toBe('theory');
  });
});
