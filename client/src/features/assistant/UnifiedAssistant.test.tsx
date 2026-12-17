import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthContext, type AuthContextValue } from '../../app/AuthContext';
import { EXPERIENCE_CONFIG } from '../../app/experience';
import { AppLayout } from '../../app/layouts/AppLayout';
import { BOTTOM_NAV, MAIN_NAV, titleForPath } from '../../app/layouts/nav';
import { ThemeProvider } from '../../app/ThemeProvider';
import { AppMotionProvider, ToastProvider } from '../../design';
import { setAccessToken } from '../../lib/apiClient';
import { LegacyAssistantRedirect } from './LegacyAssistantRedirect';
import { UnifiedAssistantPage } from './UnifiedAssistantPage';

function makeAuth(): AuthContextValue {
  return {
    status: 'authenticated',
    user: {
      id: 'u1',
      email: 'student@ucc.edu.gh',
      name: 'Ama Boateng',
      emailVerified: true,
      avatarUrl: null,
    },
    setSession: () => undefined,
    updateUser: () => undefined,
    clearSession: () => undefined,
    logout: async () => undefined,
    markEmailVerified: () => undefined,
  };
}

function LocationEcho() {
  const loc = useLocation();
  return <div data-testid="location-echo">{`${loc.pathname}${loc.search}`}</div>;
}

describe('Unified Assistant Navigation & Workspace', () => {
  let fetchSpy: { mockRestore: () => void } | null = null;

  afterEach(() => {
    fetchSpy?.mockRestore();
    fetchSpy = null;
    setAccessToken(null);
  });

  it('replaces separate AI Assistant, Documents, and Study nav tabs with a single Assistant item', () => {
    for (const cfg of [EXPERIENCE_CONFIG.university, EXPERIENCE_CONFIG.shs]) {
      const mainPaths = cfg.nav.mainNav.map((i) => i.to);
      const bottomPaths = cfg.nav.bottomNav.map((i) => i.to);
      expect(mainPaths).toContain('/assistant');
      expect(mainPaths).not.toContain('/documents');
      expect(mainPaths).not.toContain('/study');
      expect(mainPaths).not.toContain('/chat');
      expect(bottomPaths).toContain('/assistant');
      expect(bottomPaths).not.toContain('/documents');
      expect(bottomPaths).not.toContain('/study');
    }
    expect(MAIN_NAV.filter((i) => i.label === 'Assistant')).toHaveLength(1);
    expect(BOTTOM_NAV.filter((i) => i.label === 'Assistant')).toHaveLength(1);
    expect(titleForPath('/assistant', '')).toBe('Assistant');
    expect(titleForPath('/documents/123', '')).toBe('Assistant');
    expect(titleForPath('/study', '')).toBe('Assistant');
  });

  it('redirects legacy /documents, /study, and /chat routes cleanly into /assistant', () => {
    const cases: Array<[string, string]> = [
      ['/documents', '/assistant?view=documents'],
      ['/documents/doc-42', '/assistant?view=documents&doc=doc-42'],
      ['/study', '/assistant?view=flashcards'],
      ['/study?tab=quizzes', '/assistant?view=quizzes'],
      ['/study?tab=decks&deckId=deck-9', '/assistant?view=flashcards&deckId=deck-9'],
      ['/chat/conv-7', '/assistant/conv-7'],
    ];

    for (const [start, expected] of cases) {
      const { unmount } = render(
        <MemoryRouter initialEntries={[start]}>
          <Routes>
            <Route path="/assistant" element={<LocationEcho />} />
            <Route path="/assistant/:conversationId" element={<LocationEcho />} />
            <Route path="/documents" element={<LegacyAssistantRedirect target="documents" />} />
            <Route
              path="/documents/:documentId"
              element={<LegacyAssistantRedirect target="documents" />}
            />
            <Route path="/study" element={<LegacyAssistantRedirect target="study" />} />
            <Route path="/chat" element={<LegacyAssistantRedirect target="chat" />} />
            <Route
              path="/chat/:conversationId"
              element={<LegacyAssistantRedirect target="chat" />}
            />
          </Routes>
        </MemoryRouter>,
      );
      expect(screen.getByTestId('location-echo')).toHaveTextContent(expected);
      unmount();
    }
  });

  it('renders unified workspace welcome, 9 study tools, and automatic suggestions when a ready document is selected', async () => {
    const user = userEvent.setup();
    setAccessToken('test-token');

    fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/conversations')) {
        return Response.json({ items: [], nextCursor: null });
      }
      if (url.includes('/documents/doc-1/preview')) {
        return Response.json({
          document: {
            id: 'doc-1',
            title: 'Cell Biology Lecture Slides',
            type: 'slides',
            courseId: null,
            originalName: 'cell-bio.pptx',
            mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
            kind: 'document',
            sizeBytes: 120000,
            pageCount: 2,
            truncated: false,
            status: 'ready',
            errorMessage: null,
            contentUrl: '/api/v1/documents/doc-1/content',
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          },
          preview: {
            kind: 'pptx',
            pageCount: 2,
            slides: [
              {
                index: 1,
                label: 'Slide 1',
                title: 'Cell Membrane Structure',
                paragraphs: ['Phospholipid bilayer controls transport'],
                tables: [],
                images: [],
                notes: '',
              },
              {
                index: 2,
                label: 'Slide 2',
                title: 'Mitochondria & ATP',
                paragraphs: ['Site of aerobic respiration'],
                tables: [],
                images: [],
                notes: '',
              },
            ],
          },
        });
      }
      if (url.includes('/documents')) {
        return Response.json({
          documents: [
            {
              id: 'doc-1',
              title: 'Cell Biology Lecture Slides',
              type: 'slides',
              courseId: null,
              originalName: 'cell-bio.pptx',
              mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
              kind: 'document',
              sizeBytes: 120000,
              pageCount: 14,
              truncated: false,
              status: 'ready',
              errorMessage: null,
              contentUrl: '/api/v1/documents/doc-1/content',
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            },
          ],
          total: 1,
          page: 1,
          pageSize: 50,
        });
      }
      if (url.includes('/decks/due-summary')) {
        return Response.json({ dueTodayCount: 3, reviewedTodayCount: 0, streakDays: 2, decks: [] });
      }
      if (url.includes('/decks')) {
        return Response.json({ items: [], nextCursor: null });
      }
      if (url.includes('/quizzes')) {
        return Response.json({ items: [] });
      }
      if (url.includes('/courses')) {
        return Response.json([]);
      }
      if (url.includes('/users/me/settings')) {
        return Response.json({ aiResponseStyle: 'normal', aiShowReasoning: false });
      }
      return Response.json({});
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <AppMotionProvider>
        <ThemeProvider>
          <QueryClientProvider client={qc}>
            <ToastProvider>
              <AuthContext.Provider value={makeAuth()}>
                <MemoryRouter initialEntries={['/assistant']}>
                  <Routes>
                    <Route path="/assistant" element={<UnifiedAssistantPage />} />
                    <Route path="/assistant/:conversationId" element={<UnifiedAssistantPage />} />
                  </Routes>
                </MemoryRouter>
              </AuthContext.Provider>
            </ToastProvider>
          </QueryClientProvider>
        </ThemeProvider>
      </AppMotionProvider>,
    );

    expect(
      await screen.findByRole('heading', { name: 'What would you like to learn today?' }),
    ).toBeInTheDocument();

    // Clean composer: exact placeholder & no Short/Normal/Detailed selector
    expect(screen.getByPlaceholderText('Ask AWAL')).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Response style' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Shorter' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'More detail' })).not.toBeInTheDocument();

    // Separate Documents, Flashcards, Quizzes & Exams top tabs and Docs/Study sidebar tabs are removed
    expect(screen.queryByRole('tab', { name: /Documents/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: /Flashcards/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: /Quizzes & Exams/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: /^Docs/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: /^Study/i })).not.toBeInTheDocument();
    expect(screen.getByText('Chat')).toBeInTheDocument();
    expect(screen.getByText('Chats')).toBeInTheDocument();

    // Top bar has Workspaces, Dashboard, Chat, and ThemeToggle, without Upload or Study Tools buttons
    expect(screen.queryByRole('button', { name: /Upload document/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Study Tools/i })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Workspaces/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Dashboard/i })).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Switch to dark mode|Switch to light mode/i }),
    ).toBeInTheDocument();

    // Attach a previously uploaded document directly from the Composer paperclip menu
    await user.click(screen.getByRole('button', { name: 'Attach file, image, or photo' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Cell Biology Lecture Slides' }));

    await waitFor(() => {
      expect(screen.getByText('Summarise this document')).toBeInTheDocument();
      expect(screen.getByText('Explain this document in simple terms')).toBeInTheDocument();
      expect(screen.getByText('Generate 20 MCQs')).toBeInTheDocument();
      expect(screen.getByText('Generate flashcards')).toBeInTheDocument();
      expect(screen.getByText('Create an examination')).toBeInTheDocument();
      expect(screen.getByText('Ask questions about this document')).toBeInTheDocument();
    });

    // Old top "Active document:" bar is removed; document renders inside the ChatGPT-style composer
    expect(screen.queryByText('Active document:')).not.toBeInTheDocument();
    const composerDocCard = screen.getByTestId('composer-document-attachment');
    expect(composerDocCard).toHaveTextContent('Cell Biology Lecture Slides');
    expect(composerDocCard).toHaveTextContent('PPTX · 14 slides');

    // Clicking the uploaded document card opens the full-screen Document Viewer with actual slides
    await user.click(composerDocCard);
    const viewer = await screen.findByTestId('document-viewer-modal');
    expect(viewer).toBeInTheDocument();
    expect(await screen.findByText('Cell Membrane Structure')).toBeInTheDocument();
    expect(screen.getByText('Mitochondria & ATP')).toBeInTheDocument();

    // Clicking "Ask AWAL about this document" returns to Assistant while preserving the attached document
    await user.click(screen.getByRole('button', { name: /Ask AWAL about this document/i }));
    await waitFor(() => {
      expect(screen.queryByTestId('document-viewer-modal')).not.toBeInTheDocument();
    });
    expect(screen.getByTestId('composer-document-attachment')).toBeInTheDocument();

    // Clicking the remove (X) button detaches the document WITHOUT opening the viewer
    await user.click(screen.getByRole('button', { name: 'Remove Cell Biology Lecture Slides' }));
    await waitFor(() => {
      expect(screen.queryByTestId('composer-document-attachment')).not.toBeInTheDocument();
    });
    expect(screen.queryByTestId('document-viewer-modal')).not.toBeInTheDocument();
  });

  it('runs Assistant and Dashboard full-screen without a permanent sidebar while providing workspace navigation', async () => {
    const user = userEvent.setup();
    setAccessToken('test-token');

    fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/conversations')) return Response.json({ items: [], nextCursor: null });
      if (url.includes('/documents'))
        return Response.json({ documents: [], total: 0, page: 1, pageSize: 50 });
      if (url.includes('/decks/due-summary'))
        return Response.json({ dueTodayCount: 0, reviewedTodayCount: 0, streakDays: 0, decks: [] });
      if (url.includes('/decks')) return Response.json({ items: [], nextCursor: null });
      if (url.includes('/quizzes')) return Response.json({ items: [] });
      if (url.includes('/courses')) return Response.json([]);
      if (url.includes('/users/me/settings'))
        return Response.json({ aiResponseStyle: 'normal', aiShowReasoning: false });
      return Response.json({});
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <AppMotionProvider>
        <ThemeProvider>
          <QueryClientProvider client={qc}>
            <ToastProvider>
              <AuthContext.Provider value={makeAuth()}>
                <MemoryRouter initialEntries={['/assistant']}>
                  <Routes>
                    <Route path="/" element={<AppLayout />}>
                      <Route index element={<div>Dashboard Home</div>} />
                      <Route path="courses" element={<div>Courses Workspace</div>} />
                      <Route path="assistant" element={<UnifiedAssistantPage />} />
                      <Route path="assistant/:conversationId" element={<UnifiedAssistantPage />} />
                    </Route>
                  </Routes>
                </MemoryRouter>
              </AuthContext.Provider>
            </ToastProvider>
          </QueryClientProvider>
        </ThemeProvider>
      </AppMotionProvider>,
    );

    expect(
      await screen.findByRole('heading', { name: 'What would you like to learn today?' }),
    ).toBeInTheDocument();

    // Permanent global navigation is hidden on Assistant
    expect(screen.queryByRole('navigation', { name: 'Main' })).not.toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Primary' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Your profile' })).not.toBeInTheDocument();

    // Assistant's own internal sidebar, workspace menu trigger, and Back to Dashboard exist
    expect(
      screen.getByRole('complementary', { name: 'Assistant workspace sidebar' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Open navigation menu' })).toBeInTheDocument();
    const backBtn = screen.getByRole('button', { name: 'Back to Dashboard' });
    expect(backBtn).toBeInTheDocument();

    // Returning to Dashboard renders full-screen Dashboard (no permanent sidebar) with top-bar menu
    await user.click(backBtn);
    expect(await screen.findByText('Dashboard Home')).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Main' })).not.toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Primary' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Your profile' })).toBeInTheDocument();

    // Opening workspace menu lets users jump smoothly to Courses full-screen
    await user.click(screen.getByRole('button', { name: 'Open navigation menu' }));
    await user.click(await screen.findByRole('link', { name: 'Courses' }));
    expect(await screen.findByText('Courses Workspace')).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Main' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Go back' })).toBeInTheDocument();
  });
});
