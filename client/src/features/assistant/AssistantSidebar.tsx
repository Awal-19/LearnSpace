import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  Check,
  CheckCircle2,
  FileText,
  FileUp,
  Layers,
  Loader2,
  MessageSquare,
  MessageSquarePlus,
  PanelLeftClose,
  Pencil,
  Presentation,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import {
  Badge,
  BrandLogo,
  Button,
  cn,
  motion,
  MOTION_FAST,
  MOTION_SPRING,
  Skeleton,
} from '../../design';
import type { Conversation } from '../chat/chatApi';
import { formatBytes } from '../chat/imagePrep';
import { CourseBadge } from '../courses/CourseBadge';
import { CourseSelect } from '../courses/CourseSelect';
import type { CourseSummary } from '../courses/coursesApi';
import type { StudyDoc } from '../documents/documentsApi';
import type { DeckSummary, QuizSummary } from '../study/studyApi';

export type SidebarTab = 'chats' | 'documents' | 'study';

interface AssistantSidebarProps {
  activeTab: SidebarTab;
  onTabChange: (tab: SidebarTab) => void;
  conversations: Conversation[];
  activeConversationId: string | null;
  search: string;
  onSearchChange: (q: string) => void;
  onSelectConversation: (id: string) => void;
  onCreateConversation: () => void;
  onRenameConversation: (id: string, title: string) => Promise<void>;
  onDeleteConversation: (id: string) => Promise<void>;
  isLoadingConversations: boolean;
  isCreatingConversation: boolean;
  courses?: CourseSummary[];
  courseFilter?: string;
  onCourseFilterChange?: (courseId: string) => void;
  // Documents section
  documents: StudyDoc[];
  selectedDocumentId: string | null;
  isLoadingDocuments: boolean;
  isUploadingDocument: boolean;
  onSelectDocument: (doc: StudyDoc) => void;
  onOpenDocumentStudio: (docId: string) => void;
  onUploadDocumentFile: (file: File) => void;
  onDeleteDocument: (id: string) => Promise<void>;
  onRetryDocument: (id: string) => Promise<void>;
  // Recent study activities section
  decks: DeckSummary[];
  quizzes: QuizSummary[];
  dueTodayCount: number;
  onOpenDeck: (deckId: string) => void;
  onOpenQuizzes: () => void;
  onOpenFlashcards: () => void;
  // Collapse / mobile close / exit full-screen
  onToggleCollapse?: () => void;
  onMobileClose?: () => void;
  onExitAssistant?: () => void;
}

interface ConversationGroup {
  label: string;
  items: Conversation[];
}

function groupConversationsByDate(conversations: Conversation[]): ConversationGroup[] {
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const todayMs = startOfToday.getTime();
  const yesterdayMs = todayMs - 24 * 60 * 60 * 1000;
  const sevenDaysMs = todayMs - 7 * 24 * 60 * 60 * 1000;

  const buckets: Record<'today' | 'yesterday' | 'week' | 'older', Conversation[]> = {
    today: [],
    yesterday: [],
    week: [],
    older: [],
  };

  for (const conv of conversations) {
    const ts = new Date(conv.updatedAt).getTime();
    if (Number.isNaN(ts) || ts >= todayMs) buckets.today.push(conv);
    else if (ts >= yesterdayMs) buckets.yesterday.push(conv);
    else if (ts >= sevenDaysMs) buckets.week.push(conv);
    else buckets.older.push(conv);
  }

  return [
    { label: 'Today', items: buckets.today },
    { label: 'Yesterday', items: buckets.yesterday },
    { label: 'Previous 7 days', items: buckets.week },
    { label: 'Earlier', items: buckets.older },
  ].filter((g) => g.items.length > 0);
}

export function AssistantSidebar({
  activeTab,
  onTabChange,
  conversations,
  activeConversationId,
  search,
  onSearchChange,
  onSelectConversation,
  onCreateConversation,
  onRenameConversation,
  onDeleteConversation,
  isLoadingConversations,
  isCreatingConversation,
  courses = [],
  courseFilter = '',
  onCourseFilterChange,
  documents,
  selectedDocumentId,
  isLoadingDocuments,
  isUploadingDocument,
  onSelectDocument,
  onOpenDocumentStudio,
  onUploadDocumentFile,
  onDeleteDocument,
  onRetryDocument,
  decks,
  quizzes,
  dueTodayCount,
  onOpenDeck,
  onOpenQuizzes,
  onOpenFlashcards,
  onToggleCollapse,
  onMobileClose,
  onExitAssistant,
}: AssistantSidebarProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const grouped = useMemo(() => groupConversationsByDate(conversations), [conversations]);
  const courseById = useMemo(() => new Map(courses.map((c) => [c.id, c])), [courses]);

  const filteredDocs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return documents.filter((doc) => {
      if (courseFilter && courseFilter !== 'none' && doc.courseId !== courseFilter) return false;
      if (courseFilter === 'none' && doc.courseId !== null) return false;
      if (!q) return true;
      return doc.title.toLowerCase().includes(q) || doc.originalName.toLowerCase().includes(q);
    });
  }, [documents, search, courseFilter]);

  const startEdit = (conv: Conversation) => {
    setEditingId(conv.id);
    setDraftTitle(conv.title);
  };

  const commitEdit = async (id: string) => {
    const trimmed = draftTitle.trim();
    if (!trimmed) {
      setEditingId(null);
      return;
    }
    await onRenameConversation(id, trimmed);
    setEditingId(null);
  };

  return (
    <aside
      aria-label="Assistant workspace sidebar"
      className="flex h-full min-h-0 w-full flex-col border-r border-line/80 bg-surface/84 backdrop-blur-2xl backdrop-saturate-150 dark:border-onPrimary/14 dark:bg-primary-950/75"
    >
      {/* Header */}
      <div className="flex items-center justify-between px-4 pt-4 pb-3">
        <BrandLogo variant="lockup" size="sm" badge="AI" />
        <div className="flex items-center gap-1">
          {onToggleCollapse ? (
            <button
              type="button"
              onClick={onToggleCollapse}
              aria-label="Collapse sidebar"
              title="Collapse sidebar"
              className="hidden h-8 w-8 items-center justify-center rounded-xl text-muted transition-colors hover:bg-primary-50/80 hover:text-primary-600 dark:hover:bg-onPrimary/10 dark:hover:text-primary-400 md:inline-flex"
            >
              <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
            </button>
          ) : null}
          {onMobileClose ? (
            <button
              type="button"
              onClick={onMobileClose}
              aria-label="Close sidebar"
              className="inline-flex h-8 w-8 items-center justify-center rounded-xl text-muted transition-colors hover:bg-primary-50/80 hover:text-fg dark:hover:bg-onPrimary/10 md:hidden"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          ) : null}
        </div>
      </div>

      {/* Primary CTA + Search */}
      <div className="space-y-2.5 px-3 pb-3">
        <Button
          type="button"
          variant="yellow"
          className="h-10 w-full justify-start gap-2.5 rounded-full px-4 text-sm font-semibold"
          loading={isCreatingConversation}
          onClick={onCreateConversation}
        >
          <MessageSquarePlus className="h-4 w-4 shrink-0" aria-hidden="true" />
          New Chat
        </Button>

        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-muted"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={
              activeTab === 'documents' ? 'Search documents...' : 'Search conversations...'
            }
            aria-label="Search conversations"
            className="liquid-glass-subcard w-full rounded-full py-2 pl-8 pr-3 text-xs text-fg placeholder:text-muted focus:border-primary-400 focus:outline-none focus:ring-2 focus:ring-primary-500/15"
          />
        </div>

        {onCourseFilterChange && courses.length > 0 ? (
          <CourseSelect
            ariaLabel="Filter by course"
            mode="filter"
            value={courseFilter}
            onChange={onCourseFilterChange}
            courses={courses}
            className="h-8 w-full text-xs"
          />
        ) : null}

        {/* Sidebar Section Switcher */}
        <div
          role="tablist"
          aria-label="Assistant sidebar sections"
          className="grid grid-cols-3 gap-1 rounded-xl border border-line/70 bg-surface2/70 p-1"
        >
          {(
            [
              { id: 'chats', label: 'Chats', count: conversations.length },
              { id: 'documents', label: 'Docs', count: documents.length },
              {
                id: 'study',
                label: 'Study',
                count: dueTodayCount > 0 ? dueTodayCount : decks.length,
              },
            ] as const
          ).map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onTabChange(tab.id)}
                className={cn(
                  'relative inline-flex items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-semibold transition-colors duration-fast',
                  active ? 'text-fg dark:text-highlightYellow' : 'text-muted hover:text-fg',
                )}
              >
                {active ? (
                  <motion.span
                    layoutId="assistant-sidebar-tab-pill"
                    transition={MOTION_SPRING}
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 rounded-lg bg-surface shadow-sm dark:bg-primary-900"
                  />
                ) : null}
                <span className="relative z-10">{tab.label}</span>
                {tab.count > 0 ? (
                  <span
                    className={cn(
                      'relative z-10 rounded-full px-1.5 py-0.2 text-[10px] tabular-nums',
                      tab.id === 'study' && dueTodayCount > 0
                        ? 'bg-accentRedFill text-onPrimary'
                        : 'bg-surface2 text-muted',
                    )}
                  >
                    {tab.count > 99 ? '99+' : tab.count}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      </div>

      {/* Section Content */}
      <div className="flex-1 overflow-y-auto px-2.5 pb-4">
        <motion.div
          key={activeTab}
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={MOTION_FAST}
        >
          {activeTab === 'chats' ? (
            <div className="space-y-4 py-1">
              {isLoadingConversations ? (
                <div className="space-y-2 px-1 pt-2">
                  <Skeleton className="h-9 w-full rounded-xl" />
                  <Skeleton className="h-9 w-full rounded-xl" />
                  <Skeleton className="h-9 w-full rounded-xl" />
                </div>
              ) : grouped.length === 0 ? (
                <div className="px-3 py-8 text-center">
                  <p className="text-xs font-medium text-muted">
                    {search || courseFilter
                      ? 'No matching conversations.'
                      : 'No conversations yet.'}
                  </p>
                  {!search && !courseFilter ? (
                    <p className="mt-1 text-[11px] text-muted/80">
                      Click New Chat above or pick a document to begin.
                    </p>
                  ) : null}
                </div>
              ) : (
                grouped.map((group) => (
                  <div key={group.label} className="space-y-0.5">
                    <p className="px-2.5 pb-1 text-[11px] font-semibold uppercase tracking-wider text-muted/75">
                      {group.label}
                    </p>
                    {group.items.map((conv) => {
                      const active = conv.id === activeConversationId;
                      const editing = editingId === conv.id;

                      if (editing) {
                        return (
                          <div
                            key={conv.id}
                            className="flex items-center gap-1 rounded-xl border border-primary-300 bg-surface p-1.5 shadow-sm"
                          >
                            <input
                              type="text"
                              value={draftTitle}
                              onChange={(e) => setDraftTitle(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') void commitEdit(conv.id);
                                if (e.key === 'Escape') setEditingId(null);
                              }}
                              aria-label="Rename conversation"
                              className="min-w-0 flex-1 rounded-lg border border-line bg-app px-2 py-1 text-xs text-fg focus:border-primary-400 focus:outline-none"
                            />
                            <button
                              type="button"
                              aria-label="Save title"
                              onClick={() => void commitEdit(conv.id)}
                              className="rounded-lg p-1 text-success hover:bg-surface2"
                            >
                              <Check className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              aria-label="Cancel rename"
                              onClick={() => setEditingId(null)}
                              className="rounded-lg p-1 text-muted hover:bg-surface2"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        );
                      }

                      return (
                        <div
                          key={conv.id}
                          className={cn(
                            'group relative flex items-center gap-1 rounded-xl px-2.5 py-2 text-xs transition-colors',
                            active
                              ? 'bg-primary-50/90 font-semibold text-primary-700 shadow-xs dark:bg-primary-500/20 dark:text-primary-200'
                              : 'text-fg hover:bg-surface2/80',
                          )}
                        >
                          <button
                            type="button"
                            onClick={() => onSelectConversation(conv.id)}
                            className="flex min-w-0 flex-1 items-center gap-2 text-left"
                          >
                            <MessageSquare
                              className={cn(
                                'h-3.5 w-3.5 shrink-0',
                                active ? 'text-primary-600 dark:text-primary-300' : 'text-muted',
                              )}
                              aria-hidden="true"
                            />
                            <div className="min-w-0 flex-1">
                              <p className="truncate">{conv.title}</p>
                              {conv.courseId && courseById.has(conv.courseId) ? (
                                <div className="mt-0.5">
                                  <CourseBadge course={courseById.get(conv.courseId)} />
                                </div>
                              ) : null}
                            </div>
                          </button>
                          <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                            <button
                              type="button"
                              aria-label={`Rename ${conv.title}`}
                              onClick={() => startEdit(conv)}
                              className="rounded-lg p-1 text-muted hover:bg-surface hover:text-fg"
                            >
                              <Pencil className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              aria-label={`Delete ${conv.title}`}
                              onClick={() => void onDeleteConversation(conv.id)}
                              className="rounded-lg p-1 text-muted hover:bg-surface hover:text-danger"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ))
              )}
            </div>
          ) : activeTab === 'documents' ? (
            <div className="space-y-2.5 py-1">
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.doc,.docx,.ppt,.pptx,.txt,.csv,image/*"
                className="sr-only"
                aria-label="Upload document to library"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (file) onUploadDocumentFile(file);
                }}
              />
              <Button
                type="button"
                size="sm"
                variant="secondary"
                loading={isUploadingDocument}
                onClick={() => fileInputRef.current?.click()}
                className="w-full justify-center rounded-xl text-xs font-semibold"
              >
                <FileUp className="h-3.5 w-3.5" aria-hidden="true" />
                Upload Document (PDF, DOCX, PPTX, TXT)
              </Button>

              {isLoadingDocuments ? (
                <div className="space-y-2">
                  <Skeleton className="h-14 w-full rounded-xl" />
                  <Skeleton className="h-14 w-full rounded-xl" />
                </div>
              ) : filteredDocs.length === 0 ? (
                <div className="rounded-xl border border-dashed border-line/80 px-3 py-6 text-center">
                  <FileText className="mx-auto h-6 w-6 text-muted" aria-hidden="true" />
                  <p className="mt-2 text-xs font-medium text-fg">No documents yet</p>
                  <p className="mt-1 text-[11px] text-muted">
                    Upload slides, notes, or past papers to study with AWAL.
                  </p>
                </div>
              ) : (
                <div className="space-y-1.5">
                  {filteredDocs.map((doc) => {
                    const isSelected = doc.id === selectedDocumentId;
                    const isBusy = doc.status === 'uploaded' || doc.status === 'extracting';
                    return (
                      <div
                        key={doc.id}
                        className={cn(
                          'group rounded-xl border p-2.5 text-xs transition-colors',
                          isSelected
                            ? 'border-highlightYellow bg-highlightYellow/15 shadow-xs dark:border-highlightYellow/60 dark:bg-highlightYellow/10'
                            : 'border-line/70 bg-surface/80 hover:border-primary-400/60 dark:bg-surface2/60',
                        )}
                      >
                        <div className="flex items-start gap-2">
                          <button
                            type="button"
                            onClick={() => onSelectDocument(doc)}
                            className="flex min-w-0 flex-1 items-start gap-2 text-left"
                          >
                            <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-primary-50 text-primary-600 dark:bg-primary-900/50 dark:text-primary-300">
                              {isBusy ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                              ) : doc.status === 'failed' ? (
                                <AlertCircle
                                  className="h-3.5 w-3.5 text-danger"
                                  aria-hidden="true"
                                />
                              ) : doc.type === 'slides' ? (
                                <Presentation className="h-3.5 w-3.5" aria-hidden="true" />
                              ) : (
                                <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                              )}
                            </span>
                            <div className="min-w-0 flex-1">
                              <p className="truncate font-semibold text-fg">{doc.title}</p>
                              <p className="mt-0.5 truncate text-[11px] text-muted">
                                {doc.status === 'ready'
                                  ? `${doc.pageCount || 1}p · ${formatBytes(doc.sizeBytes)}`
                                  : doc.status === 'failed'
                                    ? 'Processing failed'
                                    : 'Processing text…'}
                              </p>
                            </div>
                          </button>
                          <button
                            type="button"
                            aria-label={`Delete ${doc.title}`}
                            onClick={() => void onDeleteDocument(doc.id)}
                            className="rounded-lg p-1 text-muted opacity-70 transition-opacity hover:bg-surface2 hover:text-danger group-hover:opacity-100"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>

                        <div className="mt-2 flex flex-wrap items-center justify-between gap-1.5">
                          {isSelected ? (
                            <Badge tone="warning">Selected</Badge>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onSelectDocument(doc)}
                              className="text-[11px] font-semibold text-primary-600 hover:underline dark:text-primary-400"
                            >
                              Select to study
                            </button>
                          )}
                          <div className="flex items-center gap-1.5">
                            {doc.status === 'failed' ? (
                              <button
                                type="button"
                                onClick={() => void onRetryDocument(doc.id)}
                                className="inline-flex items-center gap-1 rounded-md bg-danger/10 px-1.5 py-0.5 text-[11px] font-semibold text-danger hover:bg-danger/20"
                              >
                                <RotateCcw className="h-3 w-3" />
                                Retry
                              </button>
                            ) : null}
                            <button
                              type="button"
                              onClick={() => onOpenDocumentStudio(doc.id)}
                              className="text-[11px] font-medium text-muted hover:text-fg hover:underline"
                            >
                              Studio
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            /* Recent Study Activity */
            <div className="space-y-4 py-1">
              <div>
                <div className="mb-1.5 flex items-center justify-between px-1">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-muted/80">
                    Flashcard Decks
                  </p>
                  <button
                    type="button"
                    onClick={onOpenFlashcards}
                    className="text-[11px] font-semibold text-primary-600 hover:underline dark:text-primary-400"
                  >
                    View all
                  </button>
                </div>
                {decks.length === 0 ? (
                  <p className="px-2 py-2 text-xs text-muted">
                    No flashcard decks yet. Generate flashcards from any document or topic.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {decks.slice(0, 6).map((deck) => (
                      <button
                        key={deck.id}
                        type="button"
                        onClick={() => onOpenDeck(deck.id)}
                        className="flex w-full items-center justify-between gap-2 rounded-xl border border-line/70 bg-surface/80 px-2.5 py-2 text-left text-xs transition-colors hover:border-primary-400/60 dark:bg-surface2/60"
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <Layers className="h-3.5 w-3.5 shrink-0 text-primary-600 dark:text-primary-400" />
                          <span className="truncate font-semibold text-fg">{deck.title}</span>
                        </span>
                        <span className="shrink-0 text-[11px] font-semibold text-muted tabular-nums">
                          {deck.dueCount > 0 ? `${deck.dueCount} due` : `${deck.cardCount} cards`}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between px-1">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-muted/80">
                    Recent Quizzes & Exams
                  </p>
                  <button
                    type="button"
                    onClick={onOpenQuizzes}
                    className="text-[11px] font-semibold text-primary-600 hover:underline dark:text-primary-400"
                  >
                    View all
                  </button>
                </div>
                {quizzes.length === 0 ? (
                  <p className="px-2 py-2 text-xs text-muted">
                    No saved quizzes yet. Try “Quiz Me” or “Create Practice Examinations”.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {quizzes.slice(0, 6).map((quiz) => (
                      <button
                        key={quiz.id}
                        type="button"
                        onClick={onOpenQuizzes}
                        className="flex w-full items-center justify-between gap-2 rounded-xl border border-line/70 bg-surface/80 px-2.5 py-2 text-left text-xs transition-colors hover:border-primary-400/60 dark:bg-surface2/60"
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-success" />
                          <span className="truncate font-semibold text-fg">{quiz.title}</span>
                        </span>
                        <span className="shrink-0 text-[11px] font-semibold text-muted tabular-nums">
                          {quiz.lastScore !== null
                            ? `${quiz.lastScore}/${quiz.questionCount}`
                            : `${quiz.questionCount}Q`}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-line/70 bg-surface2/50 p-3 text-xs">
                <div className="flex items-center gap-2 font-semibold text-fg">
                  <BookOpen className="h-3.5 w-3.5 text-highlightYellowText dark:text-highlightYellow" />
                  <span>Unified Study History</span>
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-muted">
                  All your chats, documents, flashcards, quizzes, and exam scores stay synced to
                  your account here.
                </p>
              </div>
            </div>
          )}
        </motion.div>
      </div>

      {/* Footer Exit Control */}
      {onExitAssistant ? (
        <div
          className="shrink-0 border-t border-line/70 px-3 py-2.5 dark:border-onPrimary/12"
          style={{ paddingBottom: 'max(0.625rem, env(safe-area-inset-bottom))' }}
        >
          <button
            type="button"
            onClick={() => {
              onMobileClose?.();
              onExitAssistant();
            }}
            aria-label="Back to LearnSpace Dashboard"
            className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-fg transition-colors hover:bg-primary-50/80 hover:text-primary-600 dark:text-onPrimary/85 dark:hover:bg-onPrimary/10 dark:hover:text-onPrimary"
          >
            <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Back to LearnSpace</span>
          </button>
        </div>
      ) : null}
    </aside>
  );
}
