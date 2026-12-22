import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { AuthContext, type AuthContextValue } from '../../app/AuthContext';
import { ToastProvider } from '../../design';
import type { ChatMessage } from './chatApi';
import { MessageList } from './MessageList';
import { parseSseEvents } from './useChatStream';

beforeAll(() => {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: (query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => undefined,
      removeListener: () => undefined,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      dispatchEvent: () => false,
    }),
  });
  Element.prototype.scrollIntoView = vi.fn();
});

function renderMessages(messages: ChatMessage[], onSendFollowUp = vi.fn(), isStreaming = false) {
  const auth: AuthContextValue = {
    status: 'authenticated',
    user: {
      id: 'u1',
      email: 'ama@ucc.edu.gh',
      name: 'Ama Mensah',
      emailVerified: true,
      avatarUrl: null,
    },
    setSession: vi.fn(),
    updateUser: vi.fn(),
    clearSession: vi.fn(),
    logout: vi.fn(async () => undefined),
    markEmailVerified: vi.fn(),
  };

  return {
    onSendFollowUp,
    ...render(
      <ToastProvider>
        <AuthContext.Provider value={auth}>
          <MessageList
            messages={messages}
            isStreaming={isStreaming}
            onSendFollowUp={onSendFollowUp}
            onRetryLast={vi.fn()}
          />
        </AuthContext.Provider>
      </ToastProvider>,
    ),
  };
}

describe('Interactive AI Choices in Ask AWAL', () => {
  it('parses SSE choices events cleanly', () => {
    const raw =
      'event: delta\ndata: {"text":"How would you like to prepare?"}\n\n' +
      'event: choices\ndata: {"choices":["Practice questions","Flashcards","Mock examination"]}\n\n' +
      'event: done\ndata: {"messageId":"m1","usage":{"inputTokens":10,"outputTokens":12}}\n\n';
    const { events, rest } = parseSseEvents(raw);
    expect(rest).toBe('');
    expect(events.map((e) => e.event)).toEqual(['delta', 'choices', 'done']);
    expect(JSON.parse(events[1]!.data)).toEqual({
      choices: ['Practice questions', 'Flashcards', 'Mock examination'],
    });
  });

  it('renders clickable dynamic choices on the latest assistant message and prevents duplicate clicks', async () => {
    const onSendFollowUp = vi.fn();
    renderMessages(
      [
        {
          id: 'u-1',
          role: 'user',
          content: 'Help me prepare for my examination.',
          status: 'complete',
          action: null,
          createdAt: '2026-12-22T15:00:00Z',
        },
        {
          id: 'a-1',
          role: 'assistant',
          content: 'Absolutely! How would you like to prepare?',
          choices: ['Practice questions', 'Summarised notes', 'Flashcards', 'Mock examination'],
          status: 'complete',
          action: null,
          createdAt: '2026-12-22T15:00:02Z',
        },
      ],
      onSendFollowUp,
    );

    const group = screen.getByRole('group', { name: 'Interactive choices from AWAL' });
    expect(group).toBeInTheDocument();

    const flashcardsBtn = screen.getByRole('button', { name: 'Flashcards' });
    await userEvent.click(flashcardsBtn);
    await userEvent.click(flashcardsBtn);

    expect(onSendFollowUp).toHaveBeenCalledTimes(1);
    expect(onSendFollowUp).toHaveBeenCalledWith('Flashcards');
    expect(flashcardsBtn).toHaveAttribute('aria-pressed', 'true');
  });

  it('disables obsolete choices once answered and shows a clean selected indicator', () => {
    renderMessages([
      {
        id: 'u-1',
        role: 'user',
        content: 'Help me prepare for my examination.',
        status: 'complete',
        action: null,
        createdAt: '2026-12-22T15:00:00Z',
      },
      {
        id: 'a-1',
        role: 'assistant',
        content: 'Absolutely! How would you like to prepare?',
        choices: ['Practice questions', 'Summarised notes', 'Flashcards'],
        status: 'complete',
        action: null,
        createdAt: '2026-12-22T15:00:02Z',
      },
      {
        id: 'u-2',
        role: 'user',
        content: 'Flashcards',
        status: 'complete',
        action: null,
        createdAt: '2026-12-22T15:00:05Z',
      },
      {
        id: 'a-2',
        role: 'assistant',
        content: 'Here are your flashcards!',
        status: 'complete',
        action: null,
        createdAt: '2026-12-22T15:00:07Z',
      },
    ]);

    expect(
      screen.queryByRole('group', { name: 'Interactive choices from AWAL' }),
    ).not.toBeInTheDocument();
    expect(screen.getByText('Selected: Flashcards')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Practice questions' })).not.toBeInTheDocument();
  });

  it('hides obsolete choices completely when the student types a custom answer instead', () => {
    renderMessages([
      {
        id: 'u-1',
        role: 'user',
        content: 'Help me prepare for my examination.',
        status: 'complete',
        action: null,
        createdAt: '2026-12-22T15:00:00Z',
      },
      {
        id: 'a-1',
        role: 'assistant',
        content: 'Absolutely! How would you like to prepare?',
        choices: ['Practice questions', 'Summarised notes', 'Flashcards'],
        status: 'complete',
        action: null,
        createdAt: '2026-12-22T15:00:02Z',
      },
      {
        id: 'u-2',
        role: 'user',
        content: 'Actually, just explain binary search trees first.',
        status: 'complete',
        action: null,
        createdAt: '2026-12-22T15:00:05Z',
      },
    ]);

    expect(
      screen.queryByRole('group', { name: 'Interactive choices from AWAL' }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/Selected:/i)).not.toBeInTheDocument();
  });

  it('does not render any choice buttons when the AI sends a direct response with no choices', () => {
    renderMessages([
      {
        id: 'u-1',
        role: 'user',
        content: 'What is a noun?',
        status: 'complete',
        action: null,
        createdAt: '2026-12-22T15:00:00Z',
      },
      {
        id: 'a-1',
        role: 'assistant',
        content: 'A noun is a word that names a person, place, animal, thing, or idea.',
        status: 'complete',
        action: null,
        createdAt: '2026-12-22T15:00:01Z',
      },
    ]);

    expect(
      screen.queryByRole('group', { name: 'Interactive choices from AWAL' }),
    ).not.toBeInTheDocument();
  });
});
