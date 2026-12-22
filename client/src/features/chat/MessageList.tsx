import {
  AlertTriangle,
  ArrowDown,
  ArrowUpRight,
  BookOpen,
  Check,
  Compass,
  Copy,
  Download,
  FileText,
  HelpCircle,
  Lightbulb,
  RotateCcw,
} from 'lucide-react';
import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../../app/AuthContext';
import {
  AnimatePresence,
  Avatar,
  BrandLogo,
  Button,
  dropdownVariants,
  messageVariants,
  Modal,
  motion,
  StaggerContainer,
  StaggerItem,
  TypingDots,
  useReducedMotion,
} from '../../design';
import { ReadAloudButton } from '../dictation/DictationControls';
import {
  fetchAttachmentBlob,
  type AiAction,
  type ChatMessage,
  type MessageAttachment,
} from './chatApi';
import { formatBytes } from './imagePrep';
import { ChatFlashcardCard } from './ChatFlashcardCard';
import { ChatQuizCard } from './ChatQuizCard';
import { MarkdownContent } from './MarkdownContent';
import {
  createTrackedBlobUrl,
  getCachedAttachmentPreview,
  registerAttachmentPreview,
} from './previewCache';

import { getSuggestionChipsForAttachments, type SuggestionChip } from './suggestionChips';

const STARTER_PROMPTS = [
  {
    title: 'Explain a difficult concept',
    description: 'Break down any tricky idea with clear steps and analogies',
    icon: Lightbulb,
    tint: 'bg-highlightYellow text-onYellow shadow-sm',
    bright: true,
    prompt:
      'Walk me through a difficult concept step by step. Ask me which subject or topic I want to understand, then explain it clearly with an analogy and an example.',
  },
  {
    title: 'Summarize my lecture notes',
    description: 'Turn long readings or uploaded PDFs into key takeaways',
    icon: FileText,
    tint: 'bg-primary-100 text-primary-700 dark:bg-primary-600/30 dark:text-primary-300',
    bright: false,
    prompt:
      'Summarize my lecture notes into clear, structured key takeaways. Use any uploaded lecture PDFs if available, or ask me to paste or attach my notes.',
  },
  {
    title: 'Help me solve a problem',
    description: 'Work through equations, code, or coursework step by step',
    icon: Compass,
    tint: 'bg-coral-100 text-accentRed dark:bg-coral-500/22 dark:text-accentRed',
    bright: false,
    prompt:
      'Help me solve an academic problem step by step. Ask me to share or attach the problem so we can reason through it together.',
  },
  {
    title: 'Generate practice questions',
    description: 'Test what you know with tailored revision questions',
    icon: HelpCircle,
    tint: 'border border-line bg-surface text-primary-900 dark:border-onPrimary/30 dark:bg-onPrimary/18 dark:text-onPrimary',
    bright: true,
    prompt:
      'Generate practice questions to test my understanding. Use my uploaded study materials if available, or ask me which topic and difficulty level I want.',
  },
] as const;

export type DocumentSuggestionAction =
  'summarize' | 'explain_simple' | 'mcq_20' | 'flashcards' | 'exam' | 'ask';

interface MessageListProps {
  messages: ChatMessage[];
  isStreaming: boolean;
  isSubmitting?: boolean;
  showReasoning?: boolean;
  selectedDocument?: {
    id: string;
    title: string;
    pageCount: number;
    status: string;
  } | null;
  onDocumentAction?: (action: DocumentSuggestionAction) => void;
  onQuickAction?: (action: AiAction) => void;
  onSendFollowUp?: (prompt: string) => void;
  onPrefillFollowUp?: (prompt: string) => void;
  onRetryLast: () => void;
  onContinueLast?: () => void;
  onSelectStarterPrompt?: (prompt: string) => void;
  onOpenDocumentAttachment?: (att: MessageAttachment) => void;
}

function CopyMessageButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard may be unavailable */
    }
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      aria-label={copied ? 'Copied response' : 'Copy response'}
      title={copied ? 'Copied' : 'Copy'}
      className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted transition-colors hover:bg-surface2 hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/40 dark:hover:bg-onPrimary/10 dark:hover:text-onPrimary"
    >
      {copied ? (
        <Check className="h-[15px] w-[15px] text-success dark:text-success" aria-hidden="true" />
      ) : (
        <Copy className="h-[15px] w-[15px]" aria-hidden="true" />
      )}
    </button>
  );
}

const AuthAttachmentThumb = memo(function AuthAttachmentThumb({
  att,
  onOpenLightbox,
  onOpenDocument,
}: {
  att: MessageAttachment;
  onOpenLightbox: (url: string, name: string) => void;
  onOpenDocument?: (att: MessageAttachment) => void;
}) {
  const [objectUrl, setObjectUrl] = useState<string | null>(() =>
    att.kind === 'image' ? (getCachedAttachmentPreview(att.id) ?? null) : null,
  );

  useEffect(() => {
    if (att.kind !== 'image') return;
    const cached = getCachedAttachmentPreview(att.id);
    if (cached) {
      setObjectUrl(cached);
      return;
    }
    let active = true;
    fetchAttachmentBlob(att.url)
      .then((blob) => {
        if (!active) return;
        const created = createTrackedBlobUrl(blob);
        registerAttachmentPreview(att.id, created);
        setObjectUrl(created);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [att.id, att.kind, att.url]);

  const handleDownload = async () => {
    try {
      const blob = await fetchAttachmentBlob(att.url);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = att.originalName;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      /* ignore */
    }
  };

  if (att.kind === 'image') {
    return (
      <button
        type="button"
        onClick={() => objectUrl && onOpenLightbox(objectUrl, att.originalName)}
        aria-label={`View ${att.originalName}`}
        className="overflow-hidden rounded-xl border border-line/80 bg-surface shadow-sm transition-all hover:border-primary-300"
      >
        {objectUrl ? (
          <img
            src={objectUrl}
            alt={att.originalName}
            className="h-24 w-24 object-cover transition-transform duration-fast hover:scale-105"
          />
        ) : (
          <div className="flex h-24 w-24 items-center justify-center text-xs text-muted">
            Loading...
          </div>
        )}
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={() => {
        if (onOpenDocument) {
          onOpenDocument(att);
        } else {
          void handleDownload();
        }
      }}
      title={onOpenDocument ? `Open ${att.originalName}` : `Download ${att.originalName}`}
      className="inline-flex items-center gap-2 rounded-xl border border-line/80 bg-surface px-3 py-1.5 text-xs text-fg shadow-sm transition-colors hover:border-primary-400 hover:bg-primary-50/40 dark:bg-surface2"
    >
      <FileText
        className="h-3.5 w-3.5 shrink-0 text-primary-600 dark:text-primary-400"
        aria-hidden="true"
      />
      <span className="max-w-[150px] truncate font-medium">{att.originalName}</span>
      <span className="text-muted">({formatBytes(att.sizeBytes)})</span>
      {!onOpenDocument ? (
        <Download className="h-3 w-3 shrink-0 text-muted" aria-hidden="true" />
      ) : null}
    </button>
  );
});

function isNearBottom(el: HTMLElement, threshold = 64): boolean {
  return el.scrollHeight - el.scrollTop - el.clientHeight <= threshold;
}

const UserMessageBubble = memo(function UserMessageBubble({
  msg,
  user,
  onOpenLightbox,
  onOpenDocumentAttachment,
}: {
  msg: ChatMessage;
  user: { name: string; avatarUrl?: string | null } | null | undefined;
  onOpenLightbox: (url: string, name: string) => void;
  onOpenDocumentAttachment?: (att: MessageAttachment) => void;
}) {
  const reduced = useReducedMotion();
  return (
    <motion.div
      variants={messageVariants}
      initial={reduced ? false : 'initial'}
      animate="animate"
      className="flex items-start justify-end gap-3"
    >
      <div className="max-w-[90%] space-y-2 sm:max-w-[76%] sm:space-y-2.5">
        {msg.attachments && msg.attachments.length > 0 ? (
          <div className="flex flex-wrap justify-end gap-2">
            {msg.attachments.map((att) => (
              <AuthAttachmentThumb
                key={att.id}
                att={att}
                onOpenLightbox={onOpenLightbox}
                onOpenDocument={onOpenDocumentAttachment}
              />
            ))}
          </div>
        ) : null}
        <div className="rounded-2xl rounded-tr-sm border border-primary-200/70 bg-primary-50/90 px-4 py-2.5 text-[15px] leading-relaxed text-fg shadow-sm dark:border-primary-500/20 dark:bg-primary-500/15">
          <p className="whitespace-pre-wrap">{msg.content}</p>
        </div>
      </div>
      {user ? (
        <Avatar
          name={user.name}
          src={user.avatarUrl}
          size="sm"
          className="mt-0.5 h-8 w-8 shadow-sm"
        />
      ) : null}
    </motion.div>
  );
});

const AssistantMessageBubble = memo(function AssistantMessageBubble({
  msg,
  isLast,
  nextUserContent,
  generating,
  showReasoning = false,
  uploadSuggestionChips = [],
  onSendFollowUp,
  onPrefillFollowUp,
  onRetryLast,
  onContinueLast,
}: {
  msg: ChatMessage;
  isLast: boolean;
  nextUserContent?: string;
  generating: boolean;
  showReasoning?: boolean;
  uploadSuggestionChips?: SuggestionChip[];
  onSendFollowUp?: (prompt: string) => void;
  onPrefillFollowUp?: (prompt: string) => void;
  onRetryLast: () => void;
  onContinueLast?: () => void;
}) {
  const [clickedChoice, setClickedChoice] = useState<string | null>(null);
  useEffect(() => {
    setClickedChoice(null);
  }, [msg.id]);

  const dynamicChoices = msg.choices ?? [];
  const hasDynamicChoices = dynamicChoices.length >= 2;
  const matchedSelectedChoice =
    !isLast && nextUserContent && hasDynamicChoices
      ? (dynamicChoices.find(
          (c) => c.trim().toLowerCase() === nextUserContent.trim().toLowerCase(),
        ) ?? null)
      : null;
  const showActiveChoices =
    isLast &&
    !generating &&
    msg.status === 'complete' &&
    hasDynamicChoices &&
    Boolean(onSendFollowUp);

  const showUploadSuggestions =
    !hasDynamicChoices &&
    isLast &&
    !generating &&
    msg.status === 'complete' &&
    msg.content.length > 0 &&
    uploadSuggestionChips.length > 0;
  const showRetry = isLast && !generating && (msg.status === 'partial' || msg.status === 'error');
  const activelyStreaming = isLast && generating && msg.content.length > 0;
  const reduced = useReducedMotion();

  return (
    <motion.div
      variants={messageVariants}
      initial={reduced ? false : 'initial'}
      animate="animate"
      className="group flex items-start"
    >
      <div className="min-w-0 flex-1 space-y-2.5">
        <div className="flex items-center gap-2 text-xs font-semibold text-fg/85">
          <span>AWAL</span>
          {activelyStreaming ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-primary-50 px-2 py-0.5 text-[10px] font-medium text-primary-600 dark:bg-primary-500/15 dark:text-primary-400">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-primary-600 dark:bg-primary-400" />
              Responding
            </span>
          ) : null}
        </div>

        {showReasoning && msg.reasoning ? (
          <details className="rounded-xl border border-line/80 bg-app/70 px-3 py-2 text-xs text-muted dark:bg-surface2/60">
            <summary className="cursor-pointer select-none font-medium text-fg/80">
              Reasoning
            </summary>
            <div className="mt-2 whitespace-pre-wrap leading-relaxed text-muted">
              {msg.reasoning}
            </div>
          </details>
        ) : null}

        {msg.content ? (
          <div className="text-fg">
            <MarkdownContent content={msg.content} isStreaming={activelyStreaming} />
          </div>
        ) : generating && isLast && msg.status !== 'error' ? (
          <div className="flex items-center gap-2.5 py-1.5 text-sm text-muted">
            <TypingDots />
            <span>{msg.quizStatus?.message ?? 'Thinking…'}</span>
          </div>
        ) : msg.status === 'error' ? null : msg.quiz || msg.flashcards ? null : (
          <p className="text-sm italic text-muted">No response generated.</p>
        )}

        {msg.quiz ? <ChatQuizCard quiz={msg.quiz} onSendFollowUp={onSendFollowUp} /> : null}
        {msg.flashcards ? (
          <ChatFlashcardCard deck={msg.flashcards} onSendFollowUp={onSendFollowUp} />
        ) : null}

        {msg.status === 'partial' && !generating ? (
          <div className="flex flex-wrap items-center gap-2 text-xs text-highlightYellowText dark:text-highlightYellowText">
            <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Response stopped early.</span>
            {isLast && onContinueLast ? (
              <button
                type="button"
                onClick={onContinueLast}
                className="rounded-md border border-yellow-500/40 bg-yellow-500/10 px-2 py-0.5 font-medium text-highlightYellowText transition-colors hover:bg-yellow-500/20 dark:text-highlightYellowText"
              >
                Continue
              </button>
            ) : null}
          </div>
        ) : null}

        {msg.status === 'error' && !generating ? (
          <div
            role="alert"
            className="inline-flex items-center gap-2 rounded-xl border border-danger/30 bg-danger/10 px-3 py-2 text-xs font-medium text-danger"
          >
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{msg.errorMessage ?? 'The AI service hit an error. Please try again.'}</span>
          </div>
        ) : null}

        {msg.sources && msg.sources.length > 0 ? (
          <div className="flex flex-wrap items-center gap-1.5 pt-1 text-xs text-muted">
            <BookOpen
              className="h-3.5 w-3.5 text-primary-600 dark:text-primary-400"
              aria-hidden="true"
            />
            <span className="font-medium text-fg/80">Sources:</span>
            {msg.sources.map((src, sIdx) => (
              <span
                key={`${src.filename}-${src.section}-${sIdx}`}
                className="rounded-lg border border-primary-200/70 bg-primary-50/70 px-2 py-0.5 text-[11px] font-medium text-primary-700 dark:border-primary-500/20 dark:bg-primary-500/15 dark:text-primary-300"
              >
                {src.filename} (§{src.section})
              </span>
            ))}
          </div>
        ) : null}

        {msg.content && !(generating && isLast) ? (
          <div className="flex items-center gap-0.5 pt-0.5">
            <CopyMessageButton text={msg.content} />
            <ReadAloudButton text={msg.content} />
            {isLast ? (
              <button
                type="button"
                onClick={onRetryLast}
                aria-label={showRetry ? 'Retry response' : 'Regenerate response'}
                title={showRetry ? 'Retry' : 'Regenerate'}
                className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted transition-colors hover:bg-surface2 hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/40 dark:hover:bg-onPrimary/10 dark:hover:text-onPrimary"
              >
                <RotateCcw className="h-[15px] w-[15px]" aria-hidden="true" />
              </button>
            ) : null}
          </div>
        ) : showRetry ? (
          <Button type="button" size="sm" variant="secondary" onClick={onRetryLast}>
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Retry
          </Button>
        ) : null}

        {showActiveChoices ? (
          <div
            className="grid grid-cols-1 gap-2 pt-2 sm:flex sm:flex-wrap"
            role="group"
            aria-label="Interactive choices from AWAL"
          >
            {dynamicChoices.map((choice) => {
              const isSelected = clickedChoice === choice;
              return (
                <button
                  key={choice}
                  type="button"
                  disabled={Boolean(clickedChoice) || generating}
                  onClick={() => {
                    if (clickedChoice || generating || !onSendFollowUp) return;
                    setClickedChoice(choice);
                    onSendFollowUp(choice);
                  }}
                  aria-pressed={isSelected}
                  className={`group inline-flex min-h-[44px] items-center justify-between gap-2 rounded-2xl border px-3.5 py-2.5 text-left text-xs font-medium shadow-sm transition-all duration-fast active:scale-[0.98] disabled:cursor-not-allowed sm:min-h-[38px] sm:py-2 ${
                    isSelected
                      ? 'border-primary-600 bg-primary-600 text-onPrimary shadow-md dark:border-primary-400 dark:bg-primary-500'
                      : 'border-line/80 bg-surface/90 text-fg hover:-translate-y-0.5 hover:border-primary-400 hover:bg-primary-50/80 hover:text-primary-700 hover:shadow-md dark:border-onPrimary/15 dark:bg-surface2/80 dark:hover:border-primary-400/50 dark:hover:bg-primary-500/15 dark:hover:text-primary-300'
                  }`}
                >
                  <span>{choice}</span>
                  {isSelected ? (
                    <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  ) : (
                    <ArrowUpRight
                      className="h-3.5 w-3.5 shrink-0 text-muted/60 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-primary-600 dark:group-hover:text-primary-300"
                      aria-hidden="true"
                    />
                  )}
                </button>
              );
            })}
          </div>
        ) : matchedSelectedChoice ? (
          <div className="pt-1.5" aria-label="Selected option">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-primary-300/70 bg-primary-50/80 px-3 py-1 text-xs font-medium text-primary-700 dark:border-primary-500/30 dark:bg-primary-500/15 dark:text-primary-300">
              <Check className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span>Selected: {matchedSelectedChoice}</span>
            </span>
          </div>
        ) : null}

        {showUploadSuggestions ? (
          <div
            className="flex flex-wrap gap-1.5 pt-1.5"
            aria-label="Suggested actions for uploaded file"
          >
            {uploadSuggestionChips.map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={() => {
                  if (chip.prefillOnly) {
                    onPrefillFollowUp?.(chip.prompt);
                  } else if (onSendFollowUp) {
                    onSendFollowUp(chip.prompt);
                  }
                }}
                className="rounded-full border border-primary-200 bg-primary-50 px-3 py-1 text-xs font-medium text-primary-700 shadow-sm transition-colors hover:bg-primary-100 dark:border-primary-500/30 dark:bg-primary-500/15 dark:text-primary-300"
              >
                {chip.label}
              </button>
            ))}
          </div>
        ) : null}
      </div>
    </motion.div>
  );
});

export function MessageList({
  messages,
  isStreaming,
  isSubmitting = false,
  showReasoning = false,
  selectedDocument = null,
  onDocumentAction,
  onSendFollowUp,
  onPrefillFollowUp,
  onRetryLast,
  onContinueLast,
  onSelectStarterPrompt,
  onOpenDocumentAttachment,
}: MessageListProps) {
  const { user } = useAuth();
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const shouldStickRef = useRef(true);
  const prevLenRef = useRef(messages.length);
  const [showScrollButton, setShowScrollButton] = useState(false);
  const [hasUnread, setHasUnread] = useState(false);
  const [lightbox, setLightbox] = useState<{ url: string; name: string } | null>(null);
  const lastContent = messages[messages.length - 1]?.content;
  const generating = isStreaming || isSubmitting;

  const scrollToBottom = useCallback((behavior: ScrollBehavior = 'smooth') => {
    const el = scrollContainerRef.current;
    shouldStickRef.current = true;
    setShowScrollButton(false);
    setHasUnread(false);
    if (el && typeof el.scrollTo === 'function') {
      el.scrollTo({ top: el.scrollHeight, behavior });
    } else {
      endRef.current?.scrollIntoView?.({ behavior });
    }
  }, []);

  const handleScroll = useCallback(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const atBottom = isNearBottom(el);
    shouldStickRef.current = atBottom;
    setShowScrollButton(!atBottom);
    if (atBottom) setHasUnread(false);
  }, []);

  const handleOpenLightbox = useCallback((url: string, name: string) => {
    setLightbox({ url, name });
  }, []);

  useEffect(() => {
    const grew = messages.length > prevLenRef.current;
    prevLenRef.current = messages.length;
    if (grew) {
      // New message sent/received: ensure user message and start of answer are visible
      scrollToBottom('auto');
      return;
    }
    if (shouldStickRef.current) {
      scrollToBottom('auto');
    } else if (generating) {
      setHasUnread(true);
    }
  }, [messages.length, lastContent, generating, scrollToBottom]);

  if (messages.length === 0) {
    const docReady = selectedDocument && selectedDocument.status === 'ready';
    const docActions: Array<{
      id: DocumentSuggestionAction;
      title: string;
      description: string;
    }> = [
      {
        id: 'summarize',
        title: 'Summarise this document',
        description: 'Structured key takeaways with page and slide references',
      },
      {
        id: 'explain_simple',
        title: 'Explain this document in simple terms',
        description: 'Plain-language breakdown with clear analogies and examples',
      },
      {
        id: 'mcq_20',
        title: 'Generate 20 MCQs',
        description: 'Interactive multiple-choice quiz marked automatically',
      },
      {
        id: 'flashcards',
        title: 'Generate flashcards',
        description: 'Create a spaced-repetition deck directly from this file',
      },
      {
        id: 'exam',
        title: 'Create an examination',
        description: 'Configure a full practice exam with MCQs and theory',
      },
      {
        id: 'ask',
        title: 'Ask questions about this document',
        description: 'Type any specific question and get page-cited answers',
      },
    ];

    return (
      <div className="flex flex-1 flex-col items-center justify-center overflow-y-auto px-4 py-8 text-center sm:px-8">
        <div className="mb-4 inline-flex">
          <BrandLogo variant="mark" size="md" decorative />
        </div>
        <h2 className="font-display text-2xl font-bold tracking-tight text-fg sm:text-3xl">
          What would you like to learn today?
        </h2>
        <p className="mt-2 max-w-lg text-sm leading-relaxed text-muted sm:text-[15px]">
          {docReady
            ? `Studying "${selectedDocument.title}" (${selectedDocument.pageCount || 1} page${(selectedDocument.pageCount || 1) === 1 ? '' : 's'}). Choose an action below or ask your own question.`
            : 'Ask AWAL anything, upload lecture slides or notes, generate flashcards, quizzes, theory questions, or practice examinations.'}
        </p>

        {docReady && onDocumentAction ? (
          <div className="mt-6 grid w-full max-w-2xl gap-2.5 text-left sm:grid-cols-2">
            {docActions.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onDocumentAction(item.id)}
                className="group glass-white flex items-start gap-3 rounded-2xl p-3.5 text-left transition-[transform,border-color,box-shadow] duration-fast ease-soft hover:-translate-y-0.5 hover:border-highlightYellow hover:shadow-md"
              >
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-highlightYellow text-onYellow shadow-sm">
                  <BookOpen className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1">
                    <p className="text-sm font-semibold text-fg group-hover:text-primary-600 dark:group-hover:text-primary-400">
                      {item.title}
                    </p>
                    <ArrowUpRight
                      className="h-3.5 w-3.5 shrink-0 text-muted/60 opacity-0 transition-opacity group-hover:opacity-100"
                      aria-hidden="true"
                    />
                  </div>
                  <p className="mt-0.5 text-xs leading-relaxed text-muted">{item.description}</p>
                </div>
              </button>
            ))}
          </div>
        ) : (
          <StaggerContainer className="mt-7 grid w-full max-w-2xl gap-3 text-left sm:grid-cols-2">
            {STARTER_PROMPTS.map((item) => {
              const Icon = item.icon;
              return (
                <StaggerItem key={item.title} className="flex">
                  <button
                    type="button"
                    onClick={() => onSelectStarterPrompt?.(item.prompt)}
                    className={`group flex w-full items-start gap-3.5 rounded-2xl p-4 text-left transition-[transform,border-color,box-shadow] duration-fast ease-soft hover:-translate-y-0.5 hover:shadow-md active:scale-[0.99] ${
                      item.bright
                        ? 'glass-white hover:border-highlightYellow'
                        : 'border border-line/80 bg-surface p-4 shadow-sm hover:border-primary-400 dark:border-onPrimary/14 dark:bg-surface2/60'
                    }`}
                  >
                    <span
                      className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-transform duration-fast group-hover:scale-105 ${item.tint}`}
                    >
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1">
                        <p className="text-sm font-semibold text-fg group-hover:text-primary-600 dark:group-hover:text-primary-400">
                          {item.title}
                        </p>
                        <ArrowUpRight
                          className="h-3.5 w-3.5 shrink-0 text-muted/50 opacity-0 transition-opacity group-hover:opacity-100 group-hover:text-primary-600"
                          aria-hidden="true"
                        />
                      </div>
                      <p className="mt-0.5 text-xs leading-relaxed text-muted">
                        {item.description}
                      </p>
                    </div>
                  </button>
                </StaggerItem>
              );
            })}
          </StaggerContainer>
        )}
      </div>
    );
  }

  const lastMessage = messages[messages.length - 1];
  const liveAnnouncement =
    !generating && lastMessage?.role === 'assistant' && lastMessage.status === 'complete'
      ? 'AWAL finished responding.'
      : '';

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <div
        ref={scrollContainerRef}
        onScroll={handleScroll}
        className="flex-1 overflow-y-auto px-3 py-4 sm:px-8 sm:py-8"
      >
        <div className="mx-auto max-w-3xl space-y-5 pb-6 sm:space-y-7">
          {messages.map((msg, index) => {
            const isLast = index === messages.length - 1;
            if (msg.role === 'user') {
              return (
                <UserMessageBubble
                  key={msg.id}
                  msg={msg}
                  user={user}
                  onOpenLightbox={handleOpenLightbox}
                  onOpenDocumentAttachment={onOpenDocumentAttachment}
                />
              );
            }
            const prevMsg = index > 0 ? messages[index - 1] : undefined;
            const nextMsg = index < messages.length - 1 ? messages[index + 1] : undefined;
            const isUploadAskPrompt =
              isLast &&
              prevMsg?.role === 'user' &&
              (prevMsg.attachments?.length ?? 0) > 0 &&
              !prevMsg.content.trim() &&
              /what would you like me to do with/i.test(msg.content);
            const uploadChips =
              isUploadAskPrompt && prevMsg?.attachments
                ? getSuggestionChipsForAttachments(prevMsg.attachments)
                : [];
            return (
              <AssistantMessageBubble
                key={msg.id}
                msg={msg}
                isLast={isLast}
                nextUserContent={nextMsg?.role === 'user' ? nextMsg.content : undefined}
                generating={generating}
                showReasoning={showReasoning}
                uploadSuggestionChips={uploadChips}
                onSendFollowUp={onSendFollowUp}
                onPrefillFollowUp={onPrefillFollowUp}
                onRetryLast={onRetryLast}
                onContinueLast={onContinueLast}
              />
            );
          })}
          <div ref={endRef} />
        </div>
      </div>

      <span className="sr-only" aria-live="polite">
        {liveAnnouncement}
      </span>

      <AnimatePresence>
        {showScrollButton ? (
          <motion.button
            key="scroll-to-bottom-btn"
            type="button"
            variants={dropdownVariants}
            initial="initial"
            animate="animate"
            exit="exit"
            onClick={() => scrollToBottom('smooth')}
            aria-label="Scroll to bottom"
            className="absolute bottom-3 right-4 z-10 flex h-9 w-9 items-center justify-center rounded-full border border-line/80 bg-surface/95 text-fg shadow-md backdrop-blur-sm transition-colors hover:border-primary-400 hover:text-primary-600 dark:bg-surface2/95 sm:right-8"
          >
            <ArrowDown className="h-4 w-4" aria-hidden="true" />
            {hasUnread ? (
              <span
                aria-label="New content available"
                className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-primary-600 ring-2 ring-surface"
              />
            ) : null}
          </motion.button>
        ) : null}
      </AnimatePresence>

      <Modal
        open={Boolean(lightbox)}
        onClose={() => setLightbox(null)}
        title={lightbox?.name ?? 'Preview'}
        className="max-w-3xl"
      >
        {lightbox ? (
          <div className="p-2">
            <img
              src={lightbox.url}
              alt={lightbox.name}
              className="mx-auto max-h-[75vh] rounded-xl object-contain"
            />
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
