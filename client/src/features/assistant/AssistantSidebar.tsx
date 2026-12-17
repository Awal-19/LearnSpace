import {
  ArrowLeft,
  Check,
  MessageSquare,
  MessageSquarePlus,
  PanelLeftClose,
  Pencil,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { BrandLogo, Button, Skeleton } from '../../design';
import type { Conversation } from '../chat/chatApi';
import { CourseBadge } from '../courses/CourseBadge';
import { CourseSelect } from '../courses/CourseSelect';
import type { CourseSummary } from '../courses/coursesApi';

interface AssistantSidebarProps {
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
  onToggleCollapse?: () => void;
  onMobileClose?: () => void;
  onExitAssistant?: () => void;
}

interface ConversationGroup {
  label: string;
  items: Conversation[];
}

function groupConversationsByDate(items: Conversation[]): ConversationGroup[] {
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const oneDay = 24 * 60 * 60 * 1000;
  const startOfYesterday = startOfToday - oneDay;
  const startOfLast7Days = startOfToday - 7 * oneDay;

  const groups: Record<string, Conversation[]> = {
    Today: [],
    Yesterday: [],
    'Previous 7 days': [],
    Older: [],
  };

  for (const item of items) {
    const ts = new Date(item.updatedAt).getTime();
    if (ts >= startOfToday) {
      groups.Today!.push(item);
    } else if (ts >= startOfYesterday) {
      groups.Yesterday!.push(item);
    } else if (ts >= startOfLast7Days) {
      groups['Previous 7 days']!.push(item);
    } else {
      groups.Older!.push(item);
    }
  }

  return Object.entries(groups)
    .filter(([, list]) => list.length > 0)
    .map(([label, list]) => ({ label, items: list }));
}

export function AssistantSidebar({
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
  onToggleCollapse,
  onMobileClose,
  onExitAssistant,
}: AssistantSidebarProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');

  const grouped = useMemo(() => groupConversationsByDate(conversations), [conversations]);
  const courseById = useMemo(() => new Map(courses.map((c) => [c.id, c])), [courses]);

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
              className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-muted transition-colors hover:bg-primary-50/80 hover:text-fg dark:hover:bg-onPrimary/10 md:hidden"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          ) : null}
        </div>
      </div>

      {/* Primary CTA + Search */}
      <div className="space-y-2.5 px-3 pb-3">
        <Button
          type="button"
          variant="yellow"
          className="h-11 w-full justify-start gap-2.5 rounded-full px-4 text-sm font-semibold sm:h-10"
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
            placeholder="Search conversations..."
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
      </div>

      {/* Chats Section Header */}
      <div className="flex items-center justify-between px-4 pb-1.5">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-muted/80">
          Chats
        </span>
        {conversations.length > 0 ? (
          <span className="text-[11px] font-medium text-muted tabular-nums">
            {conversations.length}
          </span>
        ) : null}
      </div>

      {/* Conversation History */}
      <div className="flex-1 overflow-y-auto px-2.5 pb-4">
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
                {search || courseFilter ? 'No matching conversations.' : 'No conversations yet.'}
              </p>
              {!search && !courseFilter ? (
                <p className="mt-1 text-[11px] text-muted/80">
                  Start a conversation or attach a document below.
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
                  const course = conv.courseId ? courseById.get(conv.courseId) : undefined;

                  return (
                    <div
                      key={conv.id}
                      className={`group flex items-center gap-1 rounded-2xl px-2.5 py-2 text-sm transition-colors duration-fast ${
                        active
                          ? 'glass-white border-highlightYellow/60 font-semibold text-fg shadow-sm dark:border-onPrimary/25 dark:bg-onPrimary/[0.15] dark:text-onPrimary'
                          : 'text-fg/85 hover:bg-surface/65 hover:text-fg dark:text-muted dark:hover:bg-onPrimary/[0.08] dark:hover:text-onPrimary'
                      }`}
                    >
                      {editing ? (
                        <form
                          className="flex flex-1 items-center gap-1"
                          onSubmit={(e) => {
                            e.preventDefault();
                            void commitEdit(conv.id);
                          }}
                        >
                          <input
                            value={draftTitle}
                            onChange={(e) => setDraftTitle(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Escape') setEditingId(null);
                            }}
                            aria-label="Conversation title"
                            className="w-full rounded-lg border border-primary-500 bg-surface px-2 py-0.5 text-xs text-fg focus:outline-none"
                          />
                          <button
                            type="submit"
                            aria-label="Save title"
                            className="rounded-md p-1 text-primary-600 hover:bg-surface2"
                          >
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            aria-label="Cancel rename"
                            onClick={() => setEditingId(null)}
                            className="rounded-md p-1 text-muted hover:bg-surface2"
                          >
                            <X className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </form>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => onSelectConversation(conv.id)}
                            className="flex min-w-0 flex-1 items-start gap-2 text-left"
                          >
                            <MessageSquare
                              className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                                active
                                  ? 'text-highlightYellowText dark:text-highlightYellow'
                                  : 'text-muted/70'
                              }`}
                              aria-hidden="true"
                            />
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-[13px]">{conv.title}</span>
                              {course ? (
                                <span className="mt-0.5 block">
                                  <CourseBadge course={course} />
                                </span>
                              ) : null}
                            </span>
                          </button>
                          <div className="flex shrink-0 items-center opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100">
                            <button
                              type="button"
                              aria-label={`Rename ${conv.title}`}
                              onClick={() => startEdit(conv)}
                              className="rounded-md p-1 text-muted hover:bg-surface2 hover:text-fg"
                            >
                              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              aria-label={`Delete ${conv.title}`}
                              onClick={() => void onDeleteConversation(conv.id)}
                              className="rounded-md p-1 text-muted hover:bg-surface2 hover:text-danger"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            ))
          )}
        </div>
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
