import {
  AlertCircle,
  ArrowUp,
  AudioLines,
  Camera,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  Loader2,
  Paperclip,
  Presentation,
  RotateCcw,
  Square,
  X,
} from 'lucide-react';
import {
  memo,
  useEffect,
  useRef,
  useState,
  type ClipboardEvent,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import { useQuery } from '@tanstack/react-query';
import { useExperience } from '../../app/experience';
import {
  AnimatePresence,
  dropdownVariants,
  motion,
  MOTION_FAST,
  useReducedMotion,
} from '../../design';
import { listCourses } from '../courses/coursesApi';
import { DictationMicButton, DictationStatusBar } from '../dictation/DictationControls';
import { useDictation } from '../dictation/useDictation';
import { CameraCaptureModal } from './CameraCaptureModal';
import type { AiAction, MessageAttachment, ResponseStyle } from './chatApi';
import { formatBytes } from './imagePrep';
import { getSuggestionChipsForAttachments } from './suggestionChips';

export interface DraftAttachment {
  localId: string;
  file: File;
  previewUrl?: string;
  kind: 'image' | 'document';
  progress: number;
  status: 'preparing' | 'uploading' | 'ready' | 'error';
  showPreparing?: boolean;
  error?: string;
  uploaded?: MessageAttachment;
}

export interface ComposerStudyDocument {
  id: string;
  title: string;
  originalName: string;
  mimeType: string;
  type: 'past_question' | 'slides' | 'notes';
  sizeBytes: number;
  pageCount: number;
  status: 'uploaded' | 'extracting' | 'ready' | 'failed';
  errorMessage?: string | null;
}

export interface UploadingStudyDocument {
  localId: string;
  file: File;
  progress: number;
  status: 'uploading' | 'error';
  error?: string;
}

interface ComposerProps {
  disabled?: boolean;
  isStreaming: boolean;
  isEmptyConversation?: boolean;
  attachments: DraftAttachment[];
  attachedDocument?: ComposerStudyDocument | null;
  savedDocuments?: ComposerStudyDocument[];
  uploadingDocuments?: UploadingStudyDocument[];
  retryingDocumentId?: string | null;
  prefillText?: string;
  onPrefillConsumed?: () => void;
  onFilesSelected: (files: File[]) => void;
  onRemoveAttachment: (localId: string) => void;
  onRetryAttachment?: (localId: string) => void;
  onSelectSavedDocument?: (doc: ComposerStudyDocument) => void;
  onRemoveDocument?: () => void;
  onRetryDocument?: (id: string) => void;
  onPreviewDocument?: (doc: ComposerStudyDocument) => void;
  onPreviewAttachment?: (att: DraftAttachment) => void;
  focusSignal?: number;
  onDismissUploadingDocument?: (localId: string) => void;
  onRetryUploadingDocument?: (localId: string) => void;
  onSend: (content: string, action: AiAction | null) => void;
  onStop: () => void;
  onOpenLiveVoice?: () => void;
  responseStyle?: ResponseStyle;
  onResponseStyleChange?: (style: ResponseStyle) => void;
}

function getFileTypeMeta(fileName: string, mimeType: string) {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.pdf') || mimeType === 'application/pdf') {
    return {
      label: 'PDF',
      Icon: FileText,
      toneClass: 'bg-coral-100 text-accentRed dark:bg-coral-500/20 dark:text-accentRed',
    };
  }
  if (
    lower.endsWith('.pptx') ||
    lower.endsWith('.ppt') ||
    mimeType.includes('presentation') ||
    mimeType.includes('powerpoint')
  ) {
    return {
      label: lower.endsWith('.ppt') ? 'PPT' : 'PPTX',
      Icon: Presentation,
      toneClass:
        'bg-yellow-100 text-highlightYellowText dark:bg-yellow-400/20 dark:text-highlightYellow',
    };
  }
  if (
    lower.endsWith('.docx') ||
    lower.endsWith('.doc') ||
    mimeType.includes('wordprocessing') ||
    mimeType === 'application/msword'
  ) {
    return {
      label: lower.endsWith('.doc') ? 'DOC' : 'DOCX',
      Icon: FileText,
      toneClass: 'bg-primary-100 text-primary-700 dark:bg-primary-500/20 dark:text-primary-300',
    };
  }
  if (lower.endsWith('.csv') || mimeType === 'text/csv') {
    return {
      label: 'CSV',
      Icon: FileSpreadsheet,
      toneClass: 'bg-successScale-100 text-success dark:bg-successScale-500/20 dark:text-success',
    };
  }
  const ext = lower.includes('.') ? lower.split('.').pop()?.toUpperCase() : '';
  return {
    label: ext && ext.length <= 5 ? ext : 'FILE',
    Icon: FileText,
    toneClass: 'bg-primary-100 text-primary-700 dark:bg-primary-500/20 dark:text-primary-300',
  };
}

const StudyDocumentAttachmentCard = memo(function StudyDocumentAttachmentCard({
  doc,
  retrying,
  onRemove,
  onRetry,
  onPreview,
}: {
  doc: ComposerStudyDocument;
  retrying?: boolean;
  onRemove?: () => void;
  onRetry?: (id: string) => void;
  onPreview?: (doc: ComposerStudyDocument) => void;
}) {
  const reduced = useReducedMotion();
  const isProcessing = doc.status === 'uploaded' || doc.status === 'extracting';
  const isFailed = doc.status === 'failed';
  const isClickable = Boolean(onPreview && !isFailed);
  const { label, Icon, toneClass } = getFileTypeMeta(doc.originalName || doc.title, doc.mimeType);

  const unitLabel = doc.type === 'slides' ? 'slide' : 'page';
  const infoText = isProcessing
    ? `${label} · Processing…`
    : isFailed
      ? doc.errorMessage || 'Processing failed'
      : doc.pageCount > 0
        ? `${label} · ${doc.pageCount} ${unitLabel}${doc.pageCount === 1 ? '' : 's'}`
        : `${label} · ${formatBytes(doc.sizeBytes)}`;

  const handleOpenPreview = () => {
    if (isClickable) {
      onPreview?.(doc);
    }
  };

  return (
    <motion.div
      layout="position"
      initial={reduced ? { opacity: 1 } : { opacity: 0, scale: 0.94, y: 4 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.94, y: 2 }}
      transition={MOTION_FAST}
      data-testid="composer-document-attachment"
      role={isClickable ? 'button' : undefined}
      tabIndex={isClickable ? 0 : undefined}
      aria-label={isClickable ? `Open ${doc.title}` : undefined}
      title={isClickable ? `Open ${doc.title}` : doc.title}
      onClick={handleOpenPreview}
      onKeyDown={(e) => {
        if (!isClickable || e.target !== e.currentTarget) return;
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          handleOpenPreview();
        }
      }}
      className={`group relative flex h-14 max-w-[calc(100%-0.25rem)] items-center gap-2.5 rounded-2xl border px-2.5 py-2 text-xs shadow-xs transition-all sm:max-w-[270px] ${
        isFailed
          ? 'border-danger/50 bg-danger/10 text-danger'
          : isClickable
            ? 'cursor-pointer border-line/85 bg-surface/95 text-fg hover:border-primary-400/80 hover:bg-surface hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/40 dark:border-onPrimary/16 dark:bg-surface2/90 dark:hover:border-primary-400/50 dark:hover:bg-surface2'
            : 'border-line/85 bg-surface/95 text-fg dark:border-onPrimary/16 dark:bg-surface2/90'
      }`}
    >
      <div
        className={`relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-transform duration-150 ${
          isClickable ? 'group-hover:scale-[1.03]' : ''
        } ${isFailed ? 'bg-danger/15 text-danger' : toneClass}`}
      >
        {isProcessing ? (
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        ) : isFailed ? (
          <AlertCircle className="h-4 w-4" aria-hidden="true" />
        ) : (
          <Icon className="h-4 w-4" aria-hidden="true" />
        )}
      </div>

      <div className="min-w-0 flex-1 pr-1">
        <p className="truncate font-semibold leading-tight text-fg" title={doc.title}>
          {doc.title}
        </p>
        <p
          className={`mt-0.5 truncate text-[11px] font-medium ${
            isFailed ? 'text-danger' : 'text-muted'
          }`}
          title={infoText}
        >
          {infoText}
        </p>
      </div>

      <div className="flex shrink-0 items-center gap-0.5">
        {isFailed && onRetry ? (
          <button
            type="button"
            disabled={retrying}
            aria-label={`Retry processing ${doc.title}`}
            title="Retry processing"
            onClick={(e) => {
              e.stopPropagation();
              onRetry(doc.id);
            }}
            className="inline-flex h-6 w-6 items-center justify-center rounded-full text-danger transition-colors hover:bg-danger/15 disabled:opacity-40"
          >
            <RotateCcw
              className={`h-3.5 w-3.5 ${retrying ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
          </button>
        ) : null}
        {onRemove ? (
          <button
            type="button"
            aria-label={`Remove ${doc.title}`}
            title="Remove document"
            onClick={(e) => {
              e.stopPropagation();
              onRemove();
            }}
            className="inline-flex h-6 w-6 items-center justify-center rounded-full text-muted transition-colors hover:bg-surface2 hover:text-fg dark:hover:bg-onPrimary/12"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        ) : null}
      </div>
    </motion.div>
  );
});

const UploadingStudyDocumentCard = memo(function UploadingStudyDocumentCard({
  item,
  onDismiss,
  onRetry,
}: {
  item: UploadingStudyDocument;
  onDismiss?: (localId: string) => void;
  onRetry?: (localId: string) => void;
}) {
  const reduced = useReducedMotion();
  const isError = item.status === 'error';
  const { label, Icon, toneClass } = getFileTypeMeta(item.file.name, item.file.type);

  return (
    <motion.div
      layout="position"
      initial={reduced ? { opacity: 1 } : { opacity: 0, scale: 0.94, y: 4 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.94, y: 2 }}
      transition={MOTION_FAST}
      data-testid="composer-uploading-document"
      className={`relative flex h-14 max-w-[270px] items-center gap-2.5 rounded-2xl border px-2.5 py-2 text-xs shadow-xs ${
        isError
          ? 'border-danger/50 bg-danger/10 text-danger'
          : 'border-line/85 bg-surface/95 text-fg dark:border-onPrimary/16 dark:bg-surface2/90'
      }`}
    >
      <div
        className={`relative flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-xl ${
          isError ? 'bg-danger/15 text-danger' : toneClass
        }`}
      >
        {isError ? (
          <AlertCircle className="h-4 w-4" aria-hidden="true" />
        ) : (
          <>
            <Icon className="h-4 w-4 opacity-40" aria-hidden="true" />
            <Loader2 className="absolute h-4 w-4 animate-spin" aria-hidden="true" />
          </>
        )}
      </div>

      <div className="min-w-0 flex-1 pr-1">
        <p className="truncate font-semibold leading-tight text-fg" title={item.file.name}>
          {item.file.name}
        </p>
        {isError ? (
          <p className="mt-0.5 truncate text-[11px] font-medium text-danger" title={item.error}>
            {item.error ?? 'Upload failed'}
          </p>
        ) : (
          <div className="mt-1 space-y-1">
            <p className="truncate text-[11px] font-medium text-muted tabular-nums">
              {label} · {item.progress > 0 ? `Uploading ${item.progress}%` : 'Uploading…'}
            </p>
            <div className="h-1 w-full overflow-hidden rounded-full bg-surface2">
              <div
                className="h-full rounded-full bg-primary-600 transition-[width] duration-100 motion-reduce:transition-none"
                style={{ width: `${Math.max(8, item.progress)}%` }}
              />
            </div>
          </div>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-0.5">
        {isError && onRetry ? (
          <button
            type="button"
            aria-label={`Retry uploading ${item.file.name}`}
            title="Retry upload"
            onClick={() => onRetry(item.localId)}
            className="inline-flex h-6 w-6 items-center justify-center rounded-full text-danger transition-colors hover:bg-danger/15"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        ) : null}
        {onDismiss ? (
          <button
            type="button"
            aria-label={`Remove ${item.file.name}`}
            title={isError ? 'Dismiss' : 'Cancel'}
            onClick={() => onDismiss(item.localId)}
            className="inline-flex h-6 w-6 items-center justify-center rounded-full text-muted transition-colors hover:bg-surface2 hover:text-fg dark:hover:bg-onPrimary/12"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        ) : null}
      </div>
    </motion.div>
  );
});

const DraftAttachmentChip = memo(function DraftAttachmentChip({
  att,
  onRemove,
  onRetry,
  onPreview,
}: {
  att: DraftAttachment;
  onRemove: (localId: string) => void;
  onRetry?: (localId: string) => void;
  onPreview?: (att: DraftAttachment) => void;
}) {
  const reduced = useReducedMotion();
  const isBusy = att.status === 'uploading' || att.status === 'preparing';
  const isClickable = Boolean(onPreview && att.status !== 'error');
  const { label, Icon, toneClass } = getFileTypeMeta(att.file.name, att.file.type);
  const statusText =
    att.status === 'preparing'
      ? att.showPreparing
        ? 'Preparing…'
        : formatBytes(att.file.size)
      : att.status === 'uploading'
        ? `Uploading ${att.progress}%`
        : att.status === 'error'
          ? (att.error ?? 'Upload failed')
          : `${att.kind === 'image' ? 'Image' : label} · ${formatBytes(att.file.size)}`;

  const handleOpenPreview = () => {
    if (isClickable) {
      onPreview?.(att);
    }
  };

  return (
    <motion.div
      layout="position"
      initial={reduced ? { opacity: 1 } : { opacity: 0, scale: 0.94, y: 4 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.94, y: 2 }}
      transition={MOTION_FAST}
      role={isClickable ? 'button' : undefined}
      tabIndex={isClickable ? 0 : undefined}
      aria-label={isClickable ? `Open ${att.file.name}` : undefined}
      title={isClickable ? `Open ${att.file.name}` : att.file.name}
      onClick={handleOpenPreview}
      onKeyDown={(e) => {
        if (!isClickable || e.target !== e.currentTarget) return;
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          handleOpenPreview();
        }
      }}
      className={`group relative flex h-14 max-w-[calc(100%-0.25rem)] items-center gap-2.5 rounded-2xl border px-2.5 py-2 text-xs shadow-xs transition-all sm:max-w-[260px] ${
        att.status === 'error'
          ? 'border-danger/50 bg-danger/10 text-danger'
          : isClickable
            ? 'cursor-pointer border-line/85 bg-surface/95 text-fg hover:border-primary-400/80 hover:bg-surface hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/40 dark:border-onPrimary/16 dark:bg-surface2/90 dark:hover:border-primary-400/50 dark:hover:bg-surface2'
            : 'border-line/85 bg-surface/95 text-fg dark:border-onPrimary/16 dark:bg-surface2/90'
      }`}
    >
      <div
        className={`relative flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-xl ${
          att.previewUrl ? 'bg-surface2' : toneClass
        }`}
      >
        {att.previewUrl ? (
          <img src={att.previewUrl} alt={att.file.name} className="h-full w-full object-cover" />
        ) : (
          <Icon className="h-4 w-4" aria-hidden="true" />
        )}
        {isBusy ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-primary-950/65 px-1">
            <span className="text-[10px] font-semibold text-onPrimary tabular-nums">
              {att.status === 'preparing' && att.showPreparing ? '…' : `${att.progress}%`}
            </span>
            <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-onPrimary/30">
              <div
                className="h-full bg-onPrimary transition-[width] duration-100 motion-reduce:transition-none"
                style={{ width: `${att.progress}%` }}
              />
            </div>
          </div>
        ) : null}
      </div>

      <div className="min-w-0 flex-1 pr-1">
        <p className="truncate font-semibold leading-tight text-fg" title={att.file.name}>
          {att.file.name}
        </p>
        <p className="mt-0.5 truncate text-[11px] font-medium text-muted" title={statusText}>
          {statusText}
        </p>
      </div>

      <div className="flex shrink-0 items-center gap-0.5">
        {att.status === 'error' && onRetry ? (
          <button
            type="button"
            aria-label={`Retry ${att.file.name}`}
            onClick={(e) => {
              e.stopPropagation();
              onRetry(att.localId);
            }}
            className="inline-flex h-6 w-6 items-center justify-center rounded-full text-danger transition-colors hover:bg-danger/15"
            title="Retry upload"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        ) : null}
        <button
          type="button"
          aria-label={`Remove ${att.file.name}`}
          onClick={(e) => {
            e.stopPropagation();
            onRemove(att.localId);
          }}
          className="inline-flex h-6 w-6 items-center justify-center rounded-full text-muted transition-colors hover:bg-surface2 hover:text-fg dark:hover:bg-onPrimary/12"
          title={isBusy ? 'Cancel upload' : 'Remove'}
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    </motion.div>
  );
});

function isTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  return 'ontouchstart' in window || navigator.maxTouchPoints > 0;
}

export function Composer({
  disabled,
  isStreaming,
  isEmptyConversation = false,
  attachments,
  attachedDocument = null,
  savedDocuments = [],
  uploadingDocuments = [],
  retryingDocumentId = null,
  prefillText,
  onPrefillConsumed,
  onFilesSelected,
  onRemoveAttachment,
  onRetryAttachment,
  onSelectSavedDocument,
  onRemoveDocument,
  onRetryDocument,
  onPreviewDocument,
  onPreviewAttachment,
  focusSignal,
  onDismissUploadingDocument,
  onRetryUploadingDocument,
  onSend,
  onStop,
  onOpenLiveVoice,
}: ComposerProps) {
  const exp = useExperience();
  const [text, setText] = useState('');
  const [action, setAction] = useState<AiAction | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [isFocused, setIsFocused] = useState(false);
  const [keyboardInset, setKeyboardInset] = useState(0);

  useEffect(() => {
    if (!prefillText) return;
    setText(prefillText);
    onPrefillConsumed?.();
    requestAnimationFrame(() => textareaRef.current?.focus());
  }, [prefillText, onPrefillConsumed]);

  useEffect(() => {
    if (!focusSignal) return;
    requestAnimationFrame(() => textareaRef.current?.focus());
  }, [focusSignal]);

  const docInputRef = useRef<HTMLInputElement>(null);
  const imgInputRef = useRef<HTMLInputElement>(null);
  const mobileCamRef = useRef<HTMLInputElement>(null);
  const menuContainerRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const coursesQuery = useQuery({
    queryKey: ['courses', 'active'],
    queryFn: () => listCourses({ archived: 'active', enrollmentStatus: 'current' }),
    staleTime: 5 * 60_000,
  });
  const vocabularyHints = (coursesQuery.data ?? []).map((c) => c.name);

  const dictation = useDictation({
    value: text,
    onChange: setText,
    inputRef: textareaRef,
    vocabularyHints,
    onAutoSend: (finalText) => {
      if (!disabled && !isStreaming && finalText.trim()) {
        onSend(finalText.trim(), action);
        setText('');
        setAction(null);
      }
    },
  });

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    // Auto-grow up to ~5 lines (120px) and then scroll internally
    el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
  }, [text]);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.visualViewport) return;
    const vv = window.visualViewport;
    const updateInset = () => {
      const inset = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
      setKeyboardInset(inset > 80 ? inset : 0);
    };
    updateInset();
    vv.addEventListener('resize', updateInset);
    vv.addEventListener('scroll', updateInset);
    return () => {
      vv.removeEventListener('resize', updateInset);
      vv.removeEventListener('scroll', updateInset);
    };
  }, []);

  const hasUploading =
    attachments.some((a) => a.status === 'uploading' || a.status === 'preparing') ||
    uploadingDocuments.some((d) => d.status === 'uploading');
  const hasReadyAttachment = attachments.some((a) => a.status === 'ready');
  const canSend =
    !disabled &&
    !isStreaming &&
    !hasUploading &&
    (Boolean(text.trim()) || Boolean(action) || hasReadyAttachment);

  const submit = () => {
    if (!canSend) return;
    if (dictation.status === 'listening' || dictation.status === 'requesting') {
      dictation.stop();
    }
    onSend(text.trim(), action);
    setText('');
    setAction(null);
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => textareaRef.current?.focus());
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    submit();
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    // On desktop, Enter sends and Shift+Enter adds a newline.
    // On touch/mobile devices, Enter adds a newline and the Send button submits.
    if (e.key === 'Enter' && !e.shiftKey && !isTouchDevice()) {
      e.preventDefault();
      submit();
    }
  };

  const handlePaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const items = Array.from(e.clipboardData?.items ?? []);
    const pastedImages: File[] = [];
    for (const item of items) {
      if (item.kind === 'file' && item.type.startsWith('image/')) {
        const f = item.getAsFile();
        if (f) pastedImages.push(f);
      }
    }
    if (pastedImages.length > 0) {
      e.preventDefault();
      onFilesSelected(pastedImages);
    }
  };

  const handleTakePhoto = () => {
    setMenuOpen(false);
    if (isTouchDevice()) {
      mobileCamRef.current?.click();
    } else {
      setCameraOpen(true);
    }
  };

  const showQuickActions = isFocused || isEmptyConversation || action !== null;

  return (
    <form
      onSubmit={handleSubmit}
      onFocus={() => setIsFocused(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setIsFocused(false);
        }
      }}
      style={{
        paddingBottom:
          keyboardInset > 0 ? `${keyboardInset}px` : 'max(0.5rem, env(safe-area-inset-bottom))',
      }}
      className="shrink-0 bg-gradient-to-t from-app/80 via-app/45 to-transparent px-3 pt-1.5 dark:from-primary-950/75 dark:via-primary-950/35 sm:px-6 sm:pb-3"
    >
      <div className="mx-auto w-full max-w-3xl space-y-1.5">
        {showQuickActions ? (
          <div
            className="flex flex-nowrap items-center gap-1.5 overflow-x-auto pb-0.5 sm:justify-center"
            role="group"
            aria-label="Quick actions"
          >
            {exp.aiQuickActions.map((opt) => {
              const selected = action === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={disabled || isStreaming}
                  aria-pressed={selected}
                  onClick={() => setAction(selected ? null : opt.id)}
                  className={`shrink-0 rounded-full border px-3 py-1 text-xs font-medium transition-all ${
                    selected
                      ? 'border-primary-600 bg-primary-600 text-onPrimary shadow-sm'
                      : 'border-line/80 bg-surface text-muted shadow-sm hover:border-primary-300 hover:text-primary-600 dark:bg-surface2 dark:hover:text-primary-300'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        ) : null}

        <div className="liquid-glass-subcard rounded-[28px] p-2 shadow-lg transition-all focus-within:border-primary-400 focus-within:ring-4 focus-within:ring-primary-500/10 dark:focus-within:border-highlightYellow/60 dark:focus-within:ring-highlightYellow/15 sm:p-2.5">
          {attachedDocument || uploadingDocuments.length > 0 || attachments.length > 0 ? (
            <div className="mb-2 max-h-32 space-y-1.5 overflow-y-auto px-1">
              <div className="flex flex-wrap gap-2" aria-label="Selected attachments">
                <AnimatePresence initial={false}>
                  {attachedDocument ? (
                    <StudyDocumentAttachmentCard
                      key={`doc-${attachedDocument.id}`}
                      doc={attachedDocument}
                      retrying={retryingDocumentId === attachedDocument.id}
                      onRemove={onRemoveDocument}
                      onRetry={onRetryDocument}
                      onPreview={onPreviewDocument}
                    />
                  ) : null}
                  {uploadingDocuments.map((item) => (
                    <UploadingStudyDocumentCard
                      key={item.localId}
                      item={item}
                      onDismiss={onDismissUploadingDocument}
                      onRetry={onRetryUploadingDocument}
                    />
                  ))}
                  {attachments.map((att) => (
                    <DraftAttachmentChip
                      key={att.localId}
                      att={att}
                      onRemove={onRemoveAttachment}
                      onRetry={onRetryAttachment}
                      onPreview={onPreviewAttachment}
                    />
                  ))}
                </AnimatePresence>
              </div>

              {hasReadyAttachment && !isStreaming ? (
                <div
                  className="flex flex-nowrap gap-1.5 overflow-x-auto pb-0.5"
                  aria-label="Attachment quick actions"
                >
                  {getSuggestionChipsForAttachments(
                    attachments
                      .filter((a) => a.status === 'ready')
                      .map((a) => ({
                        originalName: a.file.name,
                        mimeType: a.file.type,
                        kind: a.kind,
                      })),
                  ).map((chip) => (
                    <button
                      key={chip.id}
                      type="button"
                      disabled={hasUploading || disabled}
                      onClick={() => {
                        if (chip.prefillOnly) {
                          setText(chip.prompt);
                          textareaRef.current?.focus();
                        } else {
                          onSend(chip.prompt, null);
                          setText('');
                          setAction(null);
                        }
                      }}
                      className="shrink-0 rounded-full border border-primary-200 bg-primary-50 px-2.5 py-1 text-xs font-medium text-primary-700 transition-colors hover:bg-primary-100 dark:border-primary-500/30 dark:bg-primary-500/15 dark:text-primary-300"
                    >
                      {chip.label}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}

          <DictationStatusBar dictation={dictation} />

          <textarea
            ref={textareaRef}
            rows={1}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={handleKeyDown}
            onPaste={handlePaste}
            disabled={disabled || isStreaming}
            placeholder="Ask AWAL"
            aria-label="Message to AWAL"
            className="min-h-[38px] max-h-[120px] w-full resize-none overflow-y-auto border-0 bg-transparent px-2.5 py-1 text-base leading-relaxed text-fg placeholder:text-muted focus:outline-none focus-visible:ring-0 focus-visible:ring-offset-0 disabled:opacity-60 sm:text-[15px]"
          />

          <div className="mt-1.5 flex items-center justify-between gap-2 px-1">
            <div ref={menuContainerRef} className="relative flex items-center gap-1">
              <button
                type="button"
                disabled={disabled || isStreaming || attachments.length >= 5}
                aria-label="Attach file, image, or photo"
                aria-expanded={menuOpen}
                onClick={() => setMenuOpen((v) => !v)}
                className="flex h-11 w-11 items-center justify-center rounded-full text-muted transition-colors hover:bg-primary-50 hover:text-primary-600 disabled:opacity-40 dark:hover:bg-onPrimary/[0.08] dark:hover:text-primary-400 sm:h-9 sm:w-9"
              >
                <Paperclip className="h-[18px] w-[18px]" aria-hidden="true" />
              </button>

              <AnimatePresence>
                {menuOpen ? (
                  <motion.div
                    key="composer-attach-menu"
                    role="menu"
                    aria-label="Attachment options"
                    variants={dropdownVariants}
                    initial="initial"
                    animate="animate"
                    exit="exit"
                    className="absolute bottom-full left-0 z-20 mb-2 max-h-60 w-56 origin-bottom-left overflow-y-auto rounded-2xl border border-line bg-surface p-1.5 shadow-xl dark:bg-surface2"
                  >
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        docInputRef.current?.click();
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm text-fg transition-colors hover:bg-primary-50/70 hover:text-primary-700 dark:hover:bg-onPrimary/[0.08]"
                    >
                      <FileText
                        className="h-4 w-4 text-primary-600 dark:text-primary-400"
                        aria-hidden="true"
                      />
                      Upload file (PDF, DOCX...)
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        imgInputRef.current?.click();
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm text-fg transition-colors hover:bg-primary-50/70 hover:text-primary-700 dark:hover:bg-onPrimary/[0.08]"
                    >
                      <ImageIcon
                        className="h-4 w-4 text-success dark:text-success"
                        aria-hidden="true"
                      />
                      Upload image
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={handleTakePhoto}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm text-fg transition-colors hover:bg-primary-50/70 hover:text-primary-700 dark:hover:bg-onPrimary/[0.08]"
                    >
                      <Camera
                        className="h-4 w-4 text-primary-600 dark:text-primary-400"
                        aria-hidden="true"
                      />
                      Take photo
                    </button>

                    {savedDocuments.length > 0 && onSelectSavedDocument ? (
                      <div className="mt-1.5 border-t border-line/70 pt-1.5">
                        <p className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-muted">
                          Saved documents
                        </p>
                        {savedDocuments.slice(0, 5).map((doc) => (
                          <button
                            key={doc.id}
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setMenuOpen(false);
                              onSelectSavedDocument(doc);
                            }}
                            className="flex w-full items-center gap-2 rounded-xl px-3 py-1.5 text-left text-xs text-fg transition-colors hover:bg-primary-50/70 hover:text-primary-700 dark:hover:bg-onPrimary/[0.08]"
                          >
                            <FileText
                              className="h-3.5 w-3.5 shrink-0 text-muted"
                              aria-hidden="true"
                            />
                            <span className="min-w-0 flex-1 truncate font-medium">{doc.title}</span>
                          </button>
                        ))}
                      </div>
                    ) : null}
                  </motion.div>
                ) : null}
              </AnimatePresence>

              <input
                ref={docInputRef}
                type="file"
                multiple
                accept=".pdf,.docx,.txt,.pptx,.csv,application/pdf,text/plain,text/csv"
                className="sr-only"
                aria-label="Choose document files"
                onChange={(e) => {
                  const files = Array.from(e.target.files ?? []);
                  e.target.value = '';
                  if (files.length > 0) onFilesSelected(files);
                }}
              />
              <input
                ref={imgInputRef}
                type="file"
                multiple
                accept="image/jpeg,image/png,image/webp,image/heic,.heic"
                className="sr-only"
                aria-label="Choose image files"
                onChange={(e) => {
                  const files = Array.from(e.target.files ?? []);
                  e.target.value = '';
                  if (files.length > 0) onFilesSelected(files);
                }}
              />
              <input
                ref={mobileCamRef}
                type="file"
                accept="image/*"
                capture="environment"
                className="sr-only"
                aria-label="Capture photo with camera"
                onChange={(e) => {
                  const files = Array.from(e.target.files ?? []);
                  e.target.value = '';
                  if (files.length > 0) onFilesSelected(files);
                }}
              />
            </div>

            <div className="flex items-center gap-1.5">
              <DictationMicButton dictation={dictation} disabled={disabled || isStreaming} />

              {onOpenLiveVoice && !isStreaming ? (
                <button
                  type="button"
                  disabled={disabled}
                  onClick={onOpenLiveVoice}
                  aria-label="Start AWAL Live voice conversation"
                  title="AWAL Live voice conversation"
                  className="inline-flex h-11 min-w-[44px] items-center justify-center gap-1.5 rounded-full bg-primary-900 px-3 text-xs font-bold text-highlightYellow shadow-sm transition-transform hover:scale-[1.02] hover:bg-primary-800 disabled:opacity-40 dark:bg-highlightYellow/20 dark:text-highlightYellow dark:hover:bg-highlightYellow/30 sm:h-9"
                >
                  <AudioLines className="h-4 w-4" aria-hidden="true" />
                  <span className="hidden sm:inline">Live</span>
                </button>
              ) : null}

              {isStreaming ? (
                <button
                  type="button"
                  onClick={onStop}
                  aria-label="Stop generating"
                  className="flex h-11 w-11 items-center justify-center rounded-full bg-primary-600 text-onPrimary shadow-sm transition-opacity hover:bg-primary-700 sm:h-9 sm:w-9"
                >
                  <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={!canSend}
                  aria-label="Send message"
                  className={`flex h-11 w-11 items-center justify-center rounded-full transition-all sm:h-9 sm:w-9 ${
                    canSend
                      ? 'bg-highlightYellow text-onYellow shadow-[var(--glow-sun)] hover:scale-[1.03] hover:bg-highlightYellowHover'
                      : 'bg-surface2 text-muted/60 dark:bg-onPrimary/[0.08]'
                  }`}
                >
                  <ArrowUp className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        </div>

        {text.trim().length === 0 ? (
          <p className="hidden text-center text-[11px] text-muted/80 sm:block">
            AWAL can make mistakes. Verify important details.
          </p>
        ) : null}
      </div>

      <CameraCaptureModal
        open={cameraOpen}
        onClose={() => setCameraOpen(false)}
        onCapture={(file) => onFilesSelected([file])}
      />
    </form>
  );
}
