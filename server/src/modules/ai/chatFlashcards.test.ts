import { describe, expect, it } from 'vitest';
import {
  appendDeckMarker,
  extractDeckMarker,
  parseFlashcardIntent,
  stripDeckMarker,
} from './chatFlashcards';
import { parseQuizIntent } from './quizGenerator';

describe('AWAL central conversational intents (flashcards, quizzes, exams)', () => {
  it('detects flashcard generation requests accurately', () => {
    const docReq = parseFlashcardIntent('Create flashcards from my document.');
    expect(docReq).not.toBeNull();
    expect(docReq?.mode).toBe('generate');
    expect(docReq?.count).toBe(10);

    const counted = parseFlashcardIntent('Make 15 flashcards on photosynthesis');
    expect(counted?.mode).toBe('generate');
    expect(counted?.count).toBe(15);
    expect(counted?.topicHint.toLowerCase()).toContain('photosynthesis');

    const testCards = parseFlashcardIntent('Test me with flashcards');
    expect(testCards?.mode).toBe('generate');
  });

  it('detects saved flashcard review requests without hijacking card explanation follow-ups', () => {
    const rev = parseFlashcardIntent('Review my previous flashcards');
    expect(rev).not.toBeNull();
    expect(rev?.mode).toBe('review');

    const revTopic = parseFlashcardIntent('Show my saved flashcards on Cell Biology');
    expect(revTopic?.mode).toBe('review');
    expect(revTopic?.topicHint.toLowerCase()).toContain('cell biology');

    expect(parseFlashcardIntent('Explain this flashcard in simple terms: What is ATP?')).toBeNull();
  });

  it('round-trips hidden deck markers cleanly', () => {
    const deckId = '11111111-2222-3333-4444-555555555555';
    const stored = appendDeckMarker('Here are your flashcards.', deckId);
    expect(extractDeckMarker(stored)).toBe(deckId);
    expect(stripDeckMarker(stored)).toBe('Here are your flashcards.');
  });

  it('detects natural quiz, MCQ, theory, and practice examination requests', () => {
    const mcq = parseQuizIntent('Give me 20 MCQs from my uploaded document', null);
    expect(mcq?.count).toBe(20);
    expect(mcq?.questionType).toBe('single_choice');

    const theory = parseQuizIntent('Give me theory questions on supply chain management', null);
    expect(theory?.questionType).toBe('theory');

    const mixedExam = parseQuizIntent(
      'Create a practice examination with MCQs and theory questions',
      null,
    );
    expect(mixedExam?.questionType).toBe('mixed');

    const testUnderstanding = parseQuizIntent('Test my understanding on what I have studied', null);
    expect(testUnderstanding).not.toBeNull();

    const another = parseQuizIntent('Give me another test', null);
    expect(another).not.toBeNull();
  });
});
