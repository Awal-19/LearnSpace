import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '../../design';
import { ChatQuizCard } from './ChatQuizCard';
import type * as ChatApiModule from './chatApi';
import type { PublicChatQuiz } from './chatApi';

vi.mock('./chatApi', async () => {
  const actual = await vi.importActual<typeof ChatApiModule>('./chatApi');
  return {
    ...actual,
    saveChatQuizDraft: vi.fn().mockResolvedValue({ ok: true }),
    submitChatQuiz: vi.fn().mockResolvedValue({
      attemptId: 'att-1',
      score: 2,
      total: 3,
      percentage: 67,
      durationSeconds: 18,
      summary: 'Solid effort (2/3, 67%). Review the missed questions below.',
      takenAt: '2026-12-14T23:00:00Z',
      weakTopics: [{ topic: 'Supply Chain', mistakes: 1, total: 2, deckId: null, lessonId: null }],
      results: [
        {
          questionId: 'q1',
          type: 'single_choice',
          stem: 'What is lead time in supply chain management?',
          options: [
            { id: 'opt_a', text: 'Time from order to delivery' },
            { id: 'opt_b', text: 'Warehouse rent cost' },
            { id: 'opt_c', text: 'Product retail price' },
            { id: 'opt_d', text: 'Employee shift length' },
          ],
          topic: 'Supply Chain',
          sourceRef: 'Slide 3',
          correct: true,
          studentAnswer: 'opt_a',
          correctAnswer: { optionId: 'opt_a', correctText: 'Time from order to delivery' },
          explanation: 'Lead time measures the total time from placing an order to receiving it.',
        },
        {
          questionId: 'q2',
          type: 'true_false',
          stem: 'Safety stock helps protect against unexpected demand spikes.',
          options: [
            { id: 'opt_true', text: 'True' },
            { id: 'opt_false', text: 'False' },
          ],
          topic: 'Inventory',
          sourceRef: null,
          correct: true,
          studentAnswer: 'opt_true',
          correctAnswer: { optionId: 'opt_true', correctText: 'True' },
          explanation: 'Safety stock buffers against demand and lead-time uncertainty.',
        },
        {
          questionId: 'q3',
          type: 'fill_blank',
          stem: 'The ______ effect describes demand amplification up the supply chain.',
          options: [],
          topic: 'Supply Chain',
          sourceRef: 'Page 8',
          correct: false,
          studentAnswer: 'ripple',
          correctAnswer: { acceptedAnswers: ['bullwhip'] },
          explanation: 'The bullwhip effect amplifies small retail order swings upstream.',
        },
      ],
    }),
    saveChatQuizToStudy: vi
      .fn()
      .mockResolvedValue({ id: 'quiz-1', savedToStudy: true, courseId: null }),
    createFlashcardsFromMistakes: vi
      .fn()
      .mockResolvedValue({ deckId: 'deck-1', title: 'Mistakes: Supply Chain Quiz', cardCount: 1 }),
  };
});

const sampleQuiz: PublicChatQuiz = {
  id: 'quiz-1',
  title: '3 Supply Chain Questions',
  topic: 'Supply Chain Management',
  quizType: 'mixed',
  difficulty: 'medium',
  sourceLabel: 'Lecture_3.pdf',
  courseId: null,
  savedToStudy: false,
  questionCount: 3,
  draftAnswers: null,
  latestAttempt: null,
  questions: [
    {
      id: 'q1',
      position: 0,
      type: 'single_choice',
      stem: 'What is lead time in supply chain management?',
      options: [
        { id: 'opt_a', text: 'Time from order to delivery' },
        { id: 'opt_b', text: 'Warehouse rent cost' },
        { id: 'opt_c', text: 'Product retail price' },
        { id: 'opt_d', text: 'Employee shift length' },
      ],
      topic: 'Supply Chain',
      difficulty: 'medium',
      sourceRef: 'Slide 3',
    },
    {
      id: 'q2',
      position: 1,
      type: 'true_false',
      stem: 'Safety stock helps protect against unexpected demand spikes.',
      options: [
        { id: 'opt_true', text: 'True' },
        { id: 'opt_false', text: 'False' },
      ],
      topic: 'Inventory',
      difficulty: 'easy',
      sourceRef: null,
    },
    {
      id: 'q3',
      position: 2,
      type: 'fill_blank',
      stem: 'The ______ effect describes demand amplification up the supply chain.',
      options: [],
      topic: 'Supply Chain',
      difficulty: 'medium',
      sourceRef: 'Page 8',
    },
  ],
};

describe('ChatQuizCard', () => {
  it('hides answers before submission, tracks live progress, confirms partial submit, and displays results', async () => {
    const onSendFollowUp = vi.fn();
    const user = userEvent.setup();

    render(
      <MemoryRouter>
        <ToastProvider>
          <ChatQuizCard quiz={sampleQuiz} onSendFollowUp={onSendFollowUp} />
        </ToastProvider>
      </MemoryRouter>,
    );

    expect(screen.getByText('3 Supply Chain Questions')).toBeInTheDocument();
    expect(screen.getByText('0/3 answered')).toBeInTheDocument();
    expect(screen.queryByText(/Explanation:/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/bullwhip/i)).not.toBeInTheDocument();

    // Answer Q1 & Q2
    await user.click(screen.getByRole('radio', { name: /Time from order to delivery/i }));
    expect(screen.getByText('1/3 answered')).toBeInTheDocument();

    await user.click(screen.getByRole('radio', { name: /True/i }));
    expect(screen.getByText('2/3 answered')).toBeInTheDocument();

    // Submitting with Q3 unanswered prompts confirmation
    await user.click(screen.getByRole('button', { name: 'Submit answers' }));
    expect(screen.getByText(/1 unanswered question\(s\)/i)).toBeInTheDocument();

    // Fill Q3 and submit cleanly
    await user.click(screen.getByRole('button', { name: 'Keep answering' }));
    await user.type(screen.getByLabelText('Answer for question 3'), 'ripple');
    expect(screen.getByText('3/3 answered')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Submit answers' }));

    await waitFor(() => {
      expect(screen.getByText('2/3 (67%)')).toBeInTheDocument();
    });
    expect(screen.getByText(/Supply Chain \(1\/2 missed\)/i)).toBeInTheDocument();
    // Wrong answer Q3 is expanded by default
    expect(screen.getByText(/The bullwhip effect amplifies/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Retry wrong answers \(1\)/i })).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Make flashcards from mistakes/i }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Save to Study/i })).toBeInTheDocument();
  });
});
