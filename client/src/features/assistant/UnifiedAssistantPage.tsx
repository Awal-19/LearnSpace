import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  FileText,
  FileUp,
  Layers,
  LayoutGrid,
  Loader2,
  Menu,
  MessageSquare,
  MessageSquarePlus,
  PanelLeftOpen,
  RotateCcw,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import {
  useInRouterContext,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from 'react-router-dom';
import { useAuth } from '../../app/AuthContext';
import { useAppPath } from '../../app/basePath';
import { useWorkspaceNav } from '../../app/layouts/WorkspaceNavContext';
import { ThemeToggle } from '../../app/ThemeToggle';
import {
  AnimatePresence,
  Badge,
  Button,
  drawerBackdropVariants,
  ErrorState,
  motion,
  MOTION_FAST,
  MOTION_SPRING,
  useToast,
  cn,
} from '../../design';
import { ApiError, request } from '../../lib/apiClient';
import {
  createConversation,
  deleteChatAttachment,
  deleteConversation,
  getConversation,
  listConversations,
  renameConversation,
  updateConversation,
  uploadChatAttachment,
  type AiAction,
  type ChatMessage,
  type Conversation,
} from '../chat/chatApi';
import { Composer, type DraftAttachment } from '../chat/Composer';
import { prepareImageForUpload } from '../chat/imagePrep';
import { MessageList, type DocumentSuggestionAction } from '../chat/MessageList';
import {
  createTrackedBlobUrl,
  registerAttachmentPreview,
  revokeTrackedBlobUrl,
} from '../chat/previewCache';
import { useChatStream } from '../chat/useChatStream';
import { CourseBadge } from '../courses/CourseBadge';
import { CourseSelect } from '../courses/CourseSelect';
import { listCourses } from '../courses/coursesApi';
import { DocumentsPage } from '../documents/DocumentsPage';
import {
  deleteDocument as deleteStudyDocument,
  listDocuments as listStudyDocuments,
  retryDocumentProcessing,
  uploadDocument as uploadStudyDocument,
  type StudyDoc,
} from '../documents/documentsApi';
import { DecksTab } from '../study/DecksTab';
import { QuizzesTab } from '../study/QuizzesTab';
import { generateDeck, getDueSummary, listDecks, listQuizzes } from '../study/studyApi';
import { AssistantSidebar, type SidebarTab } from './AssistantSidebar';
import { AwalLiveOverlay } from './live/AwalLiveOverlay';
import {
  PracticeExamModal,
  StudyToolsPanel,
  type PracticeExamConfig,
  type StudyToolId,
} from './StudyToolsPanel';

export type AssistantWorkspaceView = 'chat' | 'documents' | 'flashcards' | 'quizzes';

const DOCUMENT_UPLOAD_EXTENSIONS = ['.pdf', '.doc', '.docx', '.ppt', '.pptx', '.txt', '.csv'];

function isLibraryDocumentFile(file: File): boolean {
  const name = file.name.toLowerCase();
  if (DOCUMENT_UPLOAD_EXTENSIONS.some((ext) => name.endsWith(ext))) return true;
  return (
    file.type === 'application/pdf' ||
    file.type.includes('wordprocessingml') ||
    file.type.includes('presentationml') ||
    file.type === 'application/msword' ||
    file.type === 'application/vnd.ms-powerpoint' ||
    file.type === 'text/plain' ||
    file.type === 'text/csv'
  );
}

interface UnifiedAssistantViewProps {
  routeConversationId?: string | null;
  initialView?: AssistantWorkspaceView;
  initialDocId?: string | null;
  initialDeckId?: string | null;
  initialPrefill?: string;
  initialCourseId?: string | null;
  onSyncUrl?: (patch: {
    conversationId?: string | null;
    view?: AssistantWorkspaceView;
    docId?: string | null;
    deckId?: string | null;
  }) => void;
  onExitAssistant?: () => void;
}

function UnifiedAssistantView({
  routeConversationId = null,
  initialView = 'chat',
  initialDocId = null,
  initialDeckId = null,
  initialPrefill,
  initialCourseId = null,
  onSyncUrl,
  onExitAssistant,
}: UnifiedAssistantViewProps) {
  const { user } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();
  const workspaceNav = useWorkspaceNav();

  const [view, setView] = useState<AssistantWorkspaceView>(initialView);
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>(
    initialView === 'documents'
      ? 'documents'
      : initialView === 'flashcards' || initialView === 'quizzes'
        ? 'study'
        : 'chats',
  );
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [examModalOpen, setExamModalOpen] = useState(false);
  const [liveVoiceOpen, setLiveVoiceOpen] = useState(false);

  // Selected document (used for document-grounded AI chat & quick suggestions)
  const [selectedDocumentId, setSelectedDocumentId] = useState<string | null>(initialDocId);
  const [studioDocId, setStudioDocId] = useState<string | null>(
    initialView === 'documents' ? initialDocId : null,
  );
  const [activeDeckId, setActiveDeckId] = useState<string | null>(initialDeckId);
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [generatingFlashcards, setGeneratingFlashcards] = useState(false);
  const [retryingDocId, setRetryingDocId] = useState<string | null>(null);
  const [showDocSuggestionsBar, setShowDocSuggestionsBar] = useState(true);

  // Chat state
  const [search, setSearch] = useState('');
  const [courseFilter, setCourseFilter] = useState('');
  const [pendingCourseId, setPendingCourseId] = useState<string>(initialCourseId ?? '');
  const [prefillText, setPrefillText] = useState<string | undefined>(initialPrefill);
  const [activeId, setActiveId] = useState<string | null>(routeConversationId);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draftAttachments, setDraftAttachments] = useState<DraftAttachment[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [lastPrompt, setLastPrompt] = useState<{ content: string; action: AiAction | null } | null>(
    null,
  );

  const abortControllersRef = useRef<Map<string, AbortController>>(new Map());
  const draftAttachmentsRef = useRef<DraftAttachment[]>([]);
  draftAttachmentsRef.current = draftAttachments;
  const activeIdRef = useRef<string | null>(activeId);
  activeIdRef.current = activeId;
  const loadedConvIdRef = useRef<string | null>(null);
  const manualBlankRef = useRef(
    Boolean(!routeConversationId && (initialPrefill || initialCourseId || initialDocId)),
  );
  const isSendingRef = useRef(false);
  const pendingCreateRef = useRef<Promise<string | null> | null>(null);
  const pendingCourseIdRef = useRef(pendingCourseId);
  pendingCourseIdRef.current = pendingCourseId;
  const courseFilterRef = useRef(courseFilter);
  courseFilterRef.current = courseFilter;
  const lastRouteConvIdRef = useRef<string | null>(routeConversationId);
  const pendingRouteTargetRef = useRef<string | null | undefined>(undefined);
  const onSyncUrlRef = useRef(onSyncUrl);
  onSyncUrlRef.current = onSyncUrl;
  const messagesRef = useRef<ChatMessage[]>(messages);
  messagesRef.current = messages;
  const quickDocInputRef = useRef<HTMLInputElement>(null);

  const { isStreaming, send, stop } = useChatStream();
  const isStreamingRef = useRef(isStreaming);
  isStreamingRef.current = isStreaming;

  useEffect(() => {
    const controllers = abortControllersRef.current;
    return () => {
      for (const ctrl of controllers.values()) ctrl.abort();
      controllers.clear();
      for (const att of draftAttachmentsRef.current) {
        revokeTrackedBlobUrl(att.previewUrl);
      }
    };
  }, []);

  useEffect(() => {
    if (initialPrefill) setPrefillText(initialPrefill);
  }, [initialPrefill]);

  useEffect(() => {
    if (initialCourseId) setPendingCourseId(initialCourseId);
  }, [initialCourseId]);

  useEffect(() => {
    setView(initialView);
    if (initialView === 'documents' && initialDocId) {
      setStudioDocId(initialDocId);
      setSelectedDocumentId(initialDocId);
    }
    if (initialView === 'flashcards' && initialDeckId) {
      setActiveDeckId(initialDeckId);
    }
  }, [initialView, initialDocId, initialDeckId]);

  useEffect(() => {
    if (pendingRouteTargetRef.current !== undefined) {
      if (routeConversationId === pendingRouteTargetRef.current) {
        pendingRouteTargetRef.current = undefined;
        lastRouteConvIdRef.current = routeConversationId;
      }
      return;
    }
    if (routeConversationId !== lastRouteConvIdRef.current) {
      lastRouteConvIdRef.current = routeConversationId;
      if (routeConversationId && routeConversationId !== activeIdRef.current) {
        manualBlankRef.current = false;
        loadedConvIdRef.current = null;
        setMessages([]);
        setActiveId(routeConversationId);
      }
    }
  }, [routeConversationId]);

  const switchView = useCallback(
    (
      nextView: AssistantWorkspaceView,
      opts?: { docId?: string | null; deckId?: string | null; conversationId?: string | null },
    ) => {
      setView(nextView);
      if (nextView === 'documents') {
        setSidebarTab('documents');
        if (opts?.docId !== undefined) setStudioDocId(opts.docId);
      } else if (nextView === 'flashcards') {
        setSidebarTab('study');
        if (opts?.deckId !== undefined) setActiveDeckId(opts.deckId);
      } else if (nextView === 'quizzes') {
        setSidebarTab('study');
      } else {
        setSidebarTab('chats');
      }
      onSyncUrlRef.current?.({
        view: nextView,
        docId: opts?.docId !== undefined ? opts.docId : studioDocId,
        deckId: opts?.deckId !== undefined ? opts.deckId : activeDeckId,
        conversationId:
          opts?.conversationId !== undefined ? opts.conversationId : activeIdRef.current,
      });
    },
    [studioDocId, activeDeckId],
  );

  // Queries
  const coursesQuery = useQuery({
    queryKey: ['courses', 'active'],
    queryFn: () => listCourses({ archived: 'active', enrollmentStatus: 'current' }).catch(() => []),
  });
  const courses = useMemo(() => coursesQuery.data ?? [], [coursesQuery.data]);
  const courseById = useMemo(() => new Map(courses.map((c) => [c.id, c])), [courses]);

  const listQuery = useQuery({
    queryKey: ['conversations', search, courseFilter],
    queryFn: () => listConversations(search, courseFilter),
  });

  const studyDocsQuery = useQuery({
    queryKey: ['documents', 'list', { type: 'all', courseId: 'all', q: '' }],
    queryFn: () => listStudyDocuments({ page: 1, pageSize: 50 }),
    staleTime: 20_000,
    refetchOnWindowFocus: false,
  });
  const studyDocs = useMemo(
    () => studyDocsQuery.data?.documents ?? [],
    [studyDocsQuery.data?.documents],
  );
  const selectedDocument = useMemo(
    () => studyDocs.find((d) => d.id === selectedDocumentId) ?? null,
    [studyDocs, selectedDocumentId],
  );

  // Poll documents list while any uploaded document is still processing
  const hasProcessingDocs = useMemo(
    () => studyDocs.some((d) => d.status === 'uploaded' || d.status === 'extracting'),
    [studyDocs],
  );
  const studyDocsRefetchRef = useRef(studyDocsQuery.refetch);
  studyDocsRefetchRef.current = studyDocsQuery.refetch;

  useEffect(() => {
    if (!hasProcessingDocs) return;
    let cancelled = false;
    const timer = window.setInterval(() => {
      if (!cancelled && document.visibilityState === 'visible') {
        void studyDocsRefetchRef.current();
      }
    }, 3500);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [hasProcessingDocs]);

  const decksQuery = useQuery({
    queryKey: ['decks', ''],
    queryFn: () => listDecks().catch(() => ({ items: [], nextCursor: null })),
    staleTime: 30_000,
  });

  const quizzesQuery = useQuery({
    queryKey: ['quizzes', ''],
    queryFn: () => listQuizzes().catch(() => ({ items: [] })),
    staleTime: 30_000,
  });

  const dueSummaryQuery = useQuery({
    queryKey: ['decks', 'due-summary'],
    queryFn: () =>
      getDueSummary().catch(() => ({
        dueTodayCount: 0,
        reviewedTodayCount: 0,
        streakDays: 0,
        decks: [],
      })),
    staleTime: 60_000,
  });
  const dueTodayCount = dueSummaryQuery.data?.dueTodayCount ?? 0;

  const convQuery = useQuery({
    queryKey: ['conversation', activeId],
    queryFn: () => getConversation(activeId!),
    enabled: Boolean(activeId),
    refetchOnWindowFocus: false,
  });

  useEffect(() => {
    const first = listQuery.data?.items[0];
    if (!activeId && !manualBlankRef.current && first && view === 'chat') {
      loadedConvIdRef.current = null;
      setActiveId(first.id);
    }
  }, [activeId, listQuery.data, view]);

  useEffect(() => {
    const data = convQuery.data;
    if (!data) return;
    if (data.conversation.id !== activeIdRef.current) return;
    if (isStreamingRef.current || isSendingRef.current) return;
    if (loadedConvIdRef.current === data.conversation.id) return;

    loadedConvIdRef.current = data.conversation.id;
    setMessages(data.messages);
  }, [convQuery.data, activeId]);

  useEffect(() => {
    if (
      convQuery.isError &&
      convQuery.error instanceof ApiError &&
      convQuery.error.status === 404
    ) {
      loadedConvIdRef.current = null;
      setActiveId(null);
      setMessages([]);
      onSyncUrlRef.current?.({ conversationId: null, view });
    }
  }, [convQuery.isError, convQuery.error, view]);

  const settingsQuery = useQuery({
    queryKey: ['users', 'me', 'settings'],
    queryFn: () => request<{ aiShowReasoning?: boolean }>('/users/me/settings'),
    staleTime: 5 * 60_000,
  });
  const showReasoning = Boolean(settingsQuery.data?.aiShowReasoning);

  const syncConversationCaches = useCallback(
    (
      convId: string,
      nextMessages: ChatMessage[],
      meta?: { title?: string; updatedAt?: string },
    ) => {
      const existingConvDetail = qc.getQueryData<{
        conversation: Conversation;
        messages: ChatMessage[];
        hasMore: boolean;
      }>(['conversation', convId]);

      if (existingConvDetail) {
        qc.setQueryData(['conversation', convId], {
          ...existingConvDetail,
          conversation: {
            ...existingConvDetail.conversation,
            ...(meta?.title ? { title: meta.title } : {}),
            ...(meta?.updatedAt ? { updatedAt: meta.updatedAt } : {}),
          },
          messages: nextMessages,
        });
      }

      qc.setQueriesData<{ items: Conversation[]; nextCursor: string | null }>(
        { queryKey: ['conversations'] },
        (old) => {
          if (!old) return old;
          const idx = old.items.findIndex((c) => c.id === convId);
          if (idx === -1) return old;
          const current = old.items[idx]!;
          const updated: Conversation = {
            ...current,
            ...(meta?.title ? { title: meta.title } : {}),
            ...(meta?.updatedAt ? { updatedAt: meta.updatedAt } : {}),
          };
          return {
            ...old,
            items: [updated, ...old.items.filter((c) => c.id !== convId)],
          };
        },
      );
    },
    [qc],
  );

  const registerCreatedConversation = useCallback(
    (conv: Conversation) => {
      loadedConvIdRef.current = conv.id;
      manualBlankRef.current = false;

      qc.setQueryData(['conversation', conv.id], {
        conversation: conv,
        messages: messagesRef.current,
        hasMore: false,
      });

      const upsertListCache = (
        old: { items: Conversation[]; nextCursor: string | null } | undefined,
      ) => {
        if (!old) return { items: [conv], nextCursor: null };
        return {
          ...old,
          items: [conv, ...old.items.filter((c) => c.id !== conv.id)],
        };
      };

      qc.setQueryData<{ items: Conversation[]; nextCursor: string | null }>(
        ['conversations', '', ''],
        upsertListCache,
      );
      setActiveId(conv.id);
      pendingRouteTargetRef.current = conv.id;
      onSyncUrlRef.current?.({ conversationId: conv.id, view: 'chat' });
    },
    [qc],
  );

  const ensureConversation = useCallback(async (): Promise<string | null> => {
    if (activeIdRef.current) return activeIdRef.current;
    if (pendingCreateRef.current) return pendingCreateRef.current;

    const promise = (async () => {
      try {
        const createCourseId =
          pendingCourseIdRef.current ||
          (courseFilterRef.current && courseFilterRef.current !== 'none'
            ? courseFilterRef.current
            : '');
        const conv = await (createCourseId
          ? createConversation({ courseId: createCourseId })
          : createConversation());
        registerCreatedConversation(conv);
        void qc.invalidateQueries({ queryKey: ['conversations'] });
        return conv.id;
      } catch (err) {
        toast.show({
          kind: 'error',
          title: 'Could not start chat',
          description: err instanceof ApiError ? err.message : 'Please try again.',
        });
        return null;
      } finally {
        pendingCreateRef.current = null;
      }
    })();

    pendingCreateRef.current = promise;
    return promise;
  }, [qc, registerCreatedConversation, toast]);

  const handleCreateConversation = async () => {
    stop();
    setIsCreating(true);
    setView('chat');
    setSidebarTab('chats');
    try {
      const createCourseId =
        pendingCourseIdRef.current ||
        (courseFilterRef.current && courseFilterRef.current !== 'none'
          ? courseFilterRef.current
          : '');
      const conv = await (createCourseId
        ? createConversation({ courseId: createCourseId })
        : createConversation());
      messagesRef.current = [];
      setMessages([]);
      registerCreatedConversation(conv);
      setSidebarOpen(false);
      void qc.invalidateQueries({ queryKey: ['conversations'] });
      void qc.invalidateQueries({ queryKey: ['courses'] });
    } catch (err) {
      toast.show({
        kind: 'error',
        title: 'Could not start chat',
        description: err instanceof ApiError ? err.message : 'Please try again.',
      });
    } finally {
      setIsCreating(false);
    }
  };

  const handleCourseTagChange = async (nextCourseId: string) => {
    const id = activeIdRef.current;
    if (!id) {
      setPendingCourseId(nextCourseId);
      return;
    }
    try {
      const updated = await updateConversation(id, { courseId: nextCourseId || null });
      qc.setQueryData<{
        conversation: Conversation;
        messages: ChatMessage[];
        hasMore: boolean;
      }>(['conversation', id], (old) => (old ? { ...old, conversation: updated } : old));
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['conversations'] }),
        qc.invalidateQueries({ queryKey: ['courses'] }),
      ]);
      toast.show({ kind: 'success', title: 'Course context updated' });
    } catch (err) {
      toast.show({
        kind: 'error',
        title: 'Could not update course',
        description: err instanceof ApiError ? err.message : 'Please try again.',
      });
    }
  };

  const handleRenameConversation = async (id: string, title: string) => {
    try {
      await renameConversation(id, title);
      await qc.invalidateQueries({ queryKey: ['conversations'] });
      await qc.invalidateQueries({ queryKey: ['conversation', id] });
    } catch (err) {
      toast.show({
        kind: 'error',
        title: 'Rename failed',
        description: err instanceof ApiError ? err.message : 'Could not rename chat.',
      });
    }
  };

  const handleDeleteConversation = async (id: string) => {
    try {
      if (activeIdRef.current === id) {
        stop();
        manualBlankRef.current = true;
        loadedConvIdRef.current = null;
        setActiveId(null);
        setMessages([]);
        pendingRouteTargetRef.current = null;
        onSyncUrlRef.current?.({ conversationId: null, view });
      }
      await deleteConversation(id);
      qc.removeQueries({ queryKey: ['conversation', id] });
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['conversations'] }),
        qc.invalidateQueries({ queryKey: ['courses'] }),
      ]);
    } catch (err) {
      toast.show({
        kind: 'error',
        title: 'Delete failed',
        description: err instanceof ApiError ? err.message : 'Could not delete chat.',
      });
    }
  };

  // Document Library actions inside Unified Assistant
  const handleUploadLibraryDocument = useCallback(
    async (rawFile: File) => {
      if (!user?.emailVerified) {
        toast.show({
          kind: 'error',
          title: 'Verify your email first',
          description: 'Verify your email address to upload documents.',
        });
        return;
      }
      setUploadingDoc(true);
      try {
        const prepared = rawFile.type.startsWith('image/')
          ? await prepareImageForUpload(rawFile)
          : rawFile;
        const lower = rawFile.name.toLowerCase();
        const inferredType = lower.endsWith('.pptx') || lower.endsWith('.ppt') ? 'slides' : 'notes';
        const targetCourseId =
          (activeIdRef.current
            ? convQuery.data?.conversation.courseId
            : pendingCourseIdRef.current) || undefined;

        const res = await uploadStudyDocument({
          file: prepared,
          type: inferredType,
          courseId: targetCourseId,
        });
        setSelectedDocumentId(res.document.id);
        setShowDocSuggestionsBar(true);
        toast.show({
          kind: 'success',
          title: 'Document uploaded',
          description: `Processing "${res.document.title}" so AWAL can study it with you.`,
        });
        await Promise.all([
          qc.invalidateQueries({ queryKey: ['documents'] }),
          qc.invalidateQueries({ queryKey: ['courses'] }),
        ]);
      } catch (err) {
        toast.show({
          kind: 'error',
          title: 'Document upload failed',
          description: err instanceof ApiError ? err.message : 'Check file format and size.',
        });
      } finally {
        setUploadingDoc(false);
      }
    },
    [convQuery.data?.conversation.courseId, qc, toast, user?.emailVerified],
  );

  const handleDeleteStudyDocument = async (id: string) => {
    try {
      await deleteStudyDocument(id);
      if (selectedDocumentId === id) setSelectedDocumentId(null);
      if (studioDocId === id) setStudioDocId(null);
      toast.show({ kind: 'success', title: 'Document removed' });
      await qc.invalidateQueries({ queryKey: ['documents'] });
    } catch (err) {
      toast.show({
        kind: 'error',
        title: 'Could not delete document',
        description: err instanceof ApiError ? err.message : 'Please try again.',
      });
    }
  };

  const handleRetryStudyDocument = async (id: string) => {
    setRetryingDocId(id);
    try {
      await retryDocumentProcessing(id);
      toast.show({ kind: 'info', title: 'Re-processing document…' });
      await qc.invalidateQueries({ queryKey: ['documents'] });
    } catch (err) {
      toast.show({
        kind: 'error',
        title: 'Retry failed',
        description: err instanceof ApiError ? err.message : 'Please try again.',
      });
    } finally {
      setRetryingDocId(null);
    }
  };

  // Chat attachment upload (for images / inline chat files)
  const uploadSingleAttachment = useCallback(
    async (localId: string, fileToUpload: File, convId: string, previewUrl?: string) => {
      const controller = new AbortController();
      abortControllersRef.current.set(localId, controller);
      try {
        const uploaded = await uploadChatAttachment(convId, fileToUpload, {
          signal: controller.signal,
          onProgress: (progress) => {
            setDraftAttachments((prev) =>
              prev.map((a) => (a.localId === localId ? { ...a, progress } : a)),
            );
          },
        });
        if (previewUrl) registerAttachmentPreview(uploaded.id, previewUrl);
        setDraftAttachments((prev) =>
          prev.map((a) =>
            a.localId === localId
              ? { ...a, file: fileToUpload, progress: 100, status: 'ready', uploaded }
              : a,
          ),
        );
      } catch (err) {
        if (err instanceof ApiError && err.code === 'ABORTED') return;
        const msg = err instanceof ApiError ? err.message : 'Upload failed';
        setDraftAttachments((prev) =>
          prev.map((a) => (a.localId === localId ? { ...a, status: 'error', error: msg } : a)),
        );
      } finally {
        abortControllersRef.current.delete(localId);
      }
    },
    [],
  );

  const handleFilesSelected = async (rawFiles: File[]) => {
    if (!user?.emailVerified) {
      toast.show({
        kind: 'error',
        title: 'Verify your email first',
        description: 'Verify your email address to upload files.',
      });
      return;
    }

    // Separate full study documents (PDF/DOCX/PPTX/TXT) -> persistent Document Library
    // from images -> inline chat vision attachments!
    const docFiles = rawFiles.filter(isLibraryDocumentFile);
    const otherFiles = rawFiles.filter((f) => !isLibraryDocumentFile(f));

    for (const docFile of docFiles) {
      await handleUploadLibraryDocument(docFile);
    }

    if (otherFiles.length === 0) return;

    const remainingSlots = Math.max(0, 5 - draftAttachments.length);
    if (remainingSlots === 0) {
      toast.show({ kind: 'info', title: 'Maximum 5 attachments per message' });
      return;
    }

    const filesToProcess = otherFiles.slice(0, remainingSlots);
    const convId = await ensureConversation();
    if (!convId) return;

    const preparedEntries = filesToProcess.map((rawFile) => {
      const isImage =
        rawFile.type.startsWith('image/') || rawFile.name.toLowerCase().endsWith('.heic');
      const localId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const previewUrl = isImage ? createTrackedBlobUrl(rawFile) : undefined;
      return { localId, rawFile, isImage, previewUrl };
    });

    setDraftAttachments((prev) => [
      ...prev,
      ...preparedEntries.map(({ localId, rawFile, isImage, previewUrl }): DraftAttachment => ({
        localId,
        file: rawFile,
        previewUrl,
        kind: isImage ? 'image' : 'document',
        progress: 0,
        status: isImage ? 'preparing' : 'uploading',
        showPreparing: false,
      })),
    ]);

    for (const { localId, rawFile, isImage, previewUrl } of preparedEntries) {
      let fileToUpload = rawFile;
      if (isImage) {
        fileToUpload = await prepareImageForUpload(rawFile);
        setDraftAttachments((prev) =>
          prev.map((a) =>
            a.localId === localId ? { ...a, file: fileToUpload, status: 'uploading' } : a,
          ),
        );
      }
      await uploadSingleAttachment(localId, fileToUpload, convId, previewUrl);
    }
  };

  const handleRemoveAttachment = useCallback((localId: string) => {
    const controller = abortControllersRef.current.get(localId);
    if (controller) {
      controller.abort();
      abortControllersRef.current.delete(localId);
    }
    const target = draftAttachmentsRef.current.find((a) => a.localId === localId);
    revokeTrackedBlobUrl(target?.previewUrl);
    if (target?.uploaded) {
      void deleteChatAttachment(target.uploaded.id).catch(() => undefined);
    }
    setDraftAttachments((prev) => prev.filter((a) => a.localId !== localId));
  }, []);

  const handleRetryAttachment = useCallback(
    async (localId: string) => {
      const target = draftAttachmentsRef.current.find((a) => a.localId === localId);
      if (!target || target.status !== 'error') return;
      const convId = await ensureConversation();
      if (!convId) return;
      setDraftAttachments((prev) =>
        prev.map((a) =>
          a.localId === localId ? { ...a, status: 'uploading', progress: 0, error: undefined } : a,
        ),
      );
      await uploadSingleAttachment(localId, target.file, convId, target.previewUrl);
    },
    [ensureConversation, uploadSingleAttachment],
  );

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const files = Array.from(e.dataTransfer?.files ?? []);
    if (files.length > 0) void handleFilesSelected(files);
  };

  const handleSend = async (
    content: string,
    action: AiAction | null,
    options?: { retryFromEmptyError?: boolean },
  ) => {
    if (!user?.emailVerified) {
      toast.show({
        kind: 'error',
        title: 'Verify your email first',
        description: 'Verify your email address to use the Assistant.',
      });
      return;
    }

    if (isSendingRef.current || isStreamingRef.current) return;
    setView('chat');
    isSendingRef.current = true;
    setIsSubmitting(true);

    try {
      const readyAttachments = draftAttachments
        .filter((a) => a.status === 'ready' && a.uploaded)
        .map((a) => a.uploaded!);
      const attachmentIds = readyAttachments.map((a) => a.id);

      for (const a of draftAttachments) {
        if (a.status !== 'ready' || !a.uploaded) {
          revokeTrackedBlobUrl(a.previewUrl);
        }
      }
      setDraftAttachments([]);

      const targetId = await ensureConversation();
      if (!targetId) return;

      const now = new Date().toISOString();
      const optimisticUserId = `temp-user-${Date.now()}`;
      const optimisticAssistantId = `temp-ai-${Date.now()}`;

      const displayText =
        content.trim() ||
        (action
          ? `Quick action: ${action.replace('_', ' ')}`
          : `Sent ${readyAttachments.length} attachment(s)`);

      setLastPrompt({ content, action });

      setMessages((prev) => {
        const base = options?.retryFromEmptyError && prev.length >= 2 ? prev.slice(0, -2) : prev;
        const next: ChatMessage[] = [
          ...base,
          {
            id: optimisticUserId,
            role: 'user',
            content: displayText,
            status: 'complete',
            action,
            createdAt: now,
            ...(readyAttachments.length > 0 ? { attachments: readyAttachments } : {}),
          },
          {
            id: optimisticAssistantId,
            role: 'assistant',
            content: '',
            status: 'partial',
            action: null,
            createdAt: now,
          },
        ];
        messagesRef.current = next;
        syncConversationCaches(targetId, next, { updatedAt: now });
        return next;
      });

      let currentAssistantId = optimisticAssistantId;
      const activeStudyDocId =
        selectedDocument && selectedDocument.status === 'ready' ? selectedDocument.id : null;

      await send({
        conversationId: targetId,
        content,
        action,
        showReasoning,
        attachmentIds,
        studyDocumentId: activeStudyDocId,
        handlers: {
          onMeta: ({ userMessageId, assistantMessageId, sources, attachments, promptVersion }) => {
            currentAssistantId = assistantMessageId;
            setMessages((prev) => {
              const next = prev.map((m) => {
                if (m.id === optimisticUserId) {
                  return {
                    ...m,
                    id: userMessageId,
                    ...(attachments ? { attachments } : {}),
                  };
                }
                if (m.id === optimisticAssistantId) {
                  return {
                    ...m,
                    id: assistantMessageId,
                    sources,
                    ...(promptVersion ? { promptVersion } : {}),
                  };
                }
                return m;
              });
              messagesRef.current = next;
              syncConversationCaches(targetId, next);
              return next;
            });
          },
          onDelta: (text) => {
            setMessages((prev) => {
              const next = prev.map((m) =>
                m.id === currentAssistantId ? { ...m, content: m.content + text } : m,
              );
              messagesRef.current = next;
              return next;
            });
          },
          onReplace: (text) => {
            setMessages((prev) => {
              const next = prev.map((m) =>
                m.id === currentAssistantId ? { ...m, content: text } : m,
              );
              messagesRef.current = next;
              return next;
            });
          },
          onReasoning: (text) => {
            setMessages((prev) => {
              const next = prev.map((m) =>
                m.id === currentAssistantId ? { ...m, reasoning: (m.reasoning ?? '') + text } : m,
              );
              messagesRef.current = next;
              return next;
            });
          },
          onQuizStatus: (quizStatus) => {
            setMessages((prev) => {
              const next = prev.map((m) =>
                m.id === currentAssistantId ? { ...m, quizStatus } : m,
              );
              messagesRef.current = next;
              return next;
            });
          },
          onQuiz: (quiz) => {
            setMessages((prev) => {
              const next = prev.map((m) =>
                m.id === currentAssistantId ? { ...m, quiz, quizStatus: null } : m,
              );
              messagesRef.current = next;
              syncConversationCaches(targetId, next, { updatedAt: new Date().toISOString() });
              return next;
            });
            void qc.invalidateQueries({ queryKey: ['quizzes'] });
          },
          onDone: ({ title }) => {
            setMessages((prev) => {
              const next = prev.map((m) =>
                m.id === currentAssistantId ? { ...m, status: 'complete' as const } : m,
              );
              messagesRef.current = next;
              syncConversationCaches(targetId, next, {
                ...(title ? { title } : {}),
                updatedAt: new Date().toISOString(),
              });
              return next;
            });
            void qc.invalidateQueries({ queryKey: ['conversations'] });
          },
          onError: (_code, message) => {
            setMessages((prev) => {
              const next = prev.map((m) =>
                m.id === currentAssistantId
                  ? {
                      ...m,
                      status: (m.content.length > 0 ? 'partial' : 'error') as 'partial' | 'error',
                      errorMessage: message,
                    }
                  : m,
              );
              messagesRef.current = next;
              syncConversationCaches(targetId, next);
              return next;
            });
            toast.show({ kind: 'error', title: 'Assistant', description: message });
          },
        },
      });
    } finally {
      isSendingRef.current = false;
      setIsSubmitting(false);
    }
  };

  // Generate real spaced-repetition flashcards from the selected document
  const handleGenerateFlashcardsFromDoc = async (doc: StudyDoc) => {
    setGeneratingFlashcards(true);
    try {
      const deck = await generateDeck({
        documentId: doc.id,
        courseId: doc.courseId ?? null,
        count: 12,
      });
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['decks'] }),
        qc.invalidateQueries({ queryKey: ['decks', 'due-summary'] }),
      ]);
      toast.show({
        kind: 'success',
        title: 'Flashcards ready',
        description: `Created ${deck.cardCount} flashcards from "${doc.title}".`,
      });
      switchView('flashcards', { deckId: deck.id });
    } catch (err) {
      toast.show({
        kind: 'error',
        title: 'Could not generate flashcards',
        description: err instanceof ApiError ? err.message : 'Please try again.',
      });
    } finally {
      setGeneratingFlashcards(false);
    }
  };

  // Automatic Document Suggestions handler
  const handleDocumentAction = (action: DocumentSuggestionAction) => {
    if (!selectedDocument || selectedDocument.status !== 'ready') return;
    const title = selectedDocument.title;
    switch (action) {
      case 'summarize':
        void handleSend(
          `Summarise "${title}" into clear, structured key notes and cite page or slide numbers.`,
          null,
        );
        break;
      case 'explain_simple':
        void handleSend(
          `Explain "${title}" in simple, easy-to-understand terms with clear examples and cite the relevant pages or slides.`,
          null,
        );
        break;
      case 'mcq_20':
        void handleSend(
          `Generate 20 multiple-choice questions based strictly on "${title}".`,
          null,
        );
        break;
      case 'flashcards':
        void handleGenerateFlashcardsFromDoc(selectedDocument);
        break;
      case 'exam':
        setExamModalOpen(true);
        break;
      case 'ask':
        setPrefillText(`In "${title}", `);
        break;
    }
  };

  // All 9 Study Tools handler
  const handleTriggerStudyTool = (toolId: StudyToolId) => {
    const docReady = selectedDocument && selectedDocument.status === 'ready';
    const docSuffix = docReady ? ` based strictly on "${selectedDocument.title}"` : '';
    setToolsOpen(false);

    switch (toolId) {
      case 'summarise_notes':
        if (docReady) {
          void handleSend(
            `Summarise "${selectedDocument.title}" into structured revision notes with page/slide references.`,
            null,
          );
        } else {
          setPrefillText('Summarise these notes into key revision points: ');
        }
        break;
      case 'explain_topics':
        if (docReady) {
          void handleSend(
            `Explain the main topics in "${selectedDocument.title}" step by step with simple analogies and examples.`,
            null,
          );
        } else {
          setPrefillText('Explain this topic clearly step by step with an example: ');
        }
        break;
      case 'generate_flashcards':
        if (docReady) {
          void handleGenerateFlashcardsFromDoc(selectedDocument);
        } else {
          switchView('flashcards');
          toast.show({
            kind: 'info',
            title: 'Flashcards Studio',
            description: 'Enter a topic or select a document to generate flashcards.',
          });
        }
        break;
      case 'generate_mcq':
        void handleSend(
          docReady
            ? `Generate 10 multiple-choice questions${docSuffix}.`
            : 'Generate 10 multiple-choice questions on our current topic.',
          null,
        );
        break;
      case 'generate_theory':
        void handleSend(
          docReady
            ? `Generate 5 theory questions with marking schemes${docSuffix}.`
            : 'Generate 5 theory questions with marking schemes on our current topic.',
          null,
        );
        break;
      case 'create_exam':
        setExamModalOpen(true);
        break;
      case 'quiz_me':
        void handleSend(
          docReady ? `Quiz me with 10 questions${docSuffix}.` : 'Quiz me with 10 questions.',
          'quiz_me',
        );
        break;
      case 'mark_answers':
        setPrefillText(
          docReady
            ? `Mark my answers using "${selectedDocument.title}" and show my score, corrections, and explanations:\n`
            : 'Mark my answers below and give me a score, corrections, and explanations:\n',
        );
        break;
      case 'explain_mistakes':
        if (messages.length > 0) {
          void handleSend(
            `Review my recent answers and mistakes${docSuffix}, explain why each mistake happened, and show the correct reasoning step by step.`,
            null,
          );
        } else {
          setPrefillText('Here is what I got wrong — explain my mistakes step by step: ');
        }
        break;
    }
  };

  // Practice Exam Builder submit handler
  const handleStartPracticeExam = (config: PracticeExamConfig) => {
    const typePhraseMap: Record<PracticeExamConfig['questionType'], string> = {
      mixed: 'mixed practice examination',
      single_choice: 'multiple-choice practice examination',
      theory: 'theory practice examination',
      true_false: 'true or false practice examination',
      fill_blank: 'fill-in-the-blank practice examination',
      short_answer: 'short-answer practice examination',
    };
    const docReady = selectedDocument && selectedDocument.status === 'ready';
    const focus = config.topic
      ? docReady
        ? ` focusing on "${config.topic}" from "${selectedDocument.title}"`
        : ` on "${config.topic}"`
      : docReady
        ? ` covering "${selectedDocument.title}"`
        : '';
    const prompt = `Create a ${config.count}-question ${config.difficulty} ${typePhraseMap[config.questionType]}${focus}.`;
    setView('chat');
    void handleSend(prompt, null);
  };

  const activeConversation =
    convQuery.data?.conversation ?? listQuery.data?.items.find((c) => c.id === activeId) ?? null;
  const activeCourseId = activeId ? (activeConversation?.courseId ?? '') : pendingCourseId;

  const modeTabs: Array<{
    id: AssistantWorkspaceView;
    label: string;
    icon: typeof MessageSquare;
    badge?: number;
  }> = [
    { id: 'chat', label: 'Chat', icon: MessageSquare },
    { id: 'documents', label: 'Documents', icon: FileText, badge: studyDocs.length || undefined },
    {
      id: 'flashcards',
      label: 'Flashcards',
      icon: Layers,
      badge: dueTodayCount > 0 ? dueTodayCount : undefined,
    },
    { id: 'quizzes', label: 'Quizzes & Exams', icon: ClipboardCheck },
  ];

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        if (!isDragging) setIsDragging(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) {
          setIsDragging(false);
        }
      }}
      onDrop={handleDrop}
      className="relative flex h-full min-h-0 w-full flex-1 overflow-hidden bg-transparent"
    >
      {isDragging ? (
        <div className="pointer-events-none absolute inset-0 z-40 flex flex-col items-center justify-center gap-2 border-2 border-dashed border-highlightYellow bg-primary-950/75 text-onPrimary backdrop-blur-md">
          <FileUp className="h-9 w-9 text-highlightYellow" aria-hidden="true" />
          <p className="font-display text-lg font-bold">
            Drop documents (PDF, DOCX, PPTX, TXT) or images here
          </p>
          <p className="text-xs text-onPrimary/80">
            Documents are saved to your library and automatically prepared for AWAL
          </p>
        </div>
      ) : null}

      {/* Mobile Sidebar Backdrop */}
      <AnimatePresence>
        {sidebarOpen ? (
          <motion.button
            key="assistant-mobile-backdrop"
            type="button"
            aria-label="Close sidebar overlay"
            variants={drawerBackdropVariants}
            initial="initial"
            animate="animate"
            exit="exit"
            onClick={() => setSidebarOpen(false)}
            className="fixed inset-0 z-20 bg-primary-900/45 backdrop-blur-sm md:hidden"
          />
        ) : null}
      </AnimatePresence>

      {/* Collapsible Left Sidebar */}
      <div
        className={`${
          sidebarOpen ? 'fixed inset-y-0 left-0 z-30 w-72' : 'hidden'
        } h-full shrink-0 transition-[width] duration-base ease-soft md:static md:block ${
          sidebarCollapsed ? 'md:w-0 md:overflow-hidden' : 'md:w-[292px]'
        }`}
      >
        <AssistantSidebar
          activeTab={sidebarTab}
          onTabChange={setSidebarTab}
          conversations={listQuery.data?.items ?? []}
          activeConversationId={activeId}
          search={search}
          onSearchChange={setSearch}
          onSelectConversation={(id) => {
            setView('chat');
            if (id === activeIdRef.current) {
              setSidebarOpen(false);
              return;
            }
            stop();
            manualBlankRef.current = false;
            loadedConvIdRef.current = null;
            setMessages([]);
            setActiveId(id);
            pendingRouteTargetRef.current = id;
            onSyncUrlRef.current?.({ conversationId: id, view: 'chat' });
            setSidebarOpen(false);
          }}
          onCreateConversation={() => void handleCreateConversation()}
          onRenameConversation={handleRenameConversation}
          onDeleteConversation={handleDeleteConversation}
          isLoadingConversations={listQuery.isLoading}
          isCreatingConversation={isCreating}
          courses={courses}
          courseFilter={courseFilter}
          onCourseFilterChange={setCourseFilter}
          documents={studyDocs}
          selectedDocumentId={selectedDocumentId}
          isLoadingDocuments={studyDocsQuery.isLoading}
          isUploadingDocument={uploadingDoc}
          onSelectDocument={(doc) => {
            setSelectedDocumentId(doc.id);
            setShowDocSuggestionsBar(true);
            setView('chat');
            setSidebarOpen(false);
            toast.show({
              kind: 'info',
              title: `Selected "${doc.title}"`,
              description:
                doc.status === 'ready'
                  ? 'Ask questions or choose a suggested study action.'
                  : doc.status === 'failed'
                    ? 'Processing failed — click Retry to extract text.'
                    : 'Still extracting text…',
            });
          }}
          onOpenDocumentStudio={(docId) => {
            setSelectedDocumentId(docId);
            switchView('documents', { docId });
            setSidebarOpen(false);
          }}
          onUploadDocumentFile={(file) => void handleUploadLibraryDocument(file)}
          onDeleteDocument={handleDeleteStudyDocument}
          onRetryDocument={handleRetryStudyDocument}
          decks={decksQuery.data?.items ?? []}
          quizzes={quizzesQuery.data?.items ?? []}
          dueTodayCount={dueTodayCount}
          onOpenDeck={(deckId) => {
            switchView('flashcards', { deckId });
            setSidebarOpen(false);
          }}
          onOpenQuizzes={() => {
            switchView('quizzes');
            setSidebarOpen(false);
          }}
          onOpenFlashcards={() => {
            switchView('flashcards');
            setSidebarOpen(false);
          }}
          onToggleCollapse={() => setSidebarCollapsed(true)}
          onMobileClose={() => setSidebarOpen(false)}
          onExitAssistant={onExitAssistant}
        />
      </div>

      {/* Main Unified Workspace Area */}
      <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col bg-transparent">
        {/* Top Assistant Header */}
        <header className="shrink-0 border-b border-line/70 bg-surface/82 px-3 py-2.5 backdrop-blur-2xl backdrop-saturate-150 dark:border-onPrimary/12 dark:bg-primary-950/68 sm:px-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              {workspaceNav.available ? (
                <button
                  type="button"
                  onClick={workspaceNav.open}
                  aria-label="Open navigation menu"
                  aria-expanded={workspaceNav.isOpen}
                  title="Switch LearnSpace workspace"
                  className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-line/80 bg-surface2/75 px-2.5 text-xs font-semibold text-fg transition-colors hover:border-primary-400/60 hover:bg-surface hover:text-primary-600 dark:border-onPrimary/14 dark:bg-onPrimary/[0.06] dark:text-onPrimary dark:hover:bg-onPrimary/12"
                >
                  <LayoutGrid className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="hidden lg:inline">Workspaces</span>
                </button>
              ) : null}

              {onExitAssistant ? (
                <button
                  type="button"
                  onClick={onExitAssistant}
                  aria-label="Back to Dashboard"
                  title="Back to LearnSpace Dashboard"
                  className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-line/80 bg-surface2/75 px-2.5 text-xs font-semibold text-fg transition-colors hover:border-primary-400/60 hover:bg-surface hover:text-primary-600 dark:border-onPrimary/14 dark:bg-onPrimary/[0.06] dark:text-onPrimary dark:hover:bg-onPrimary/12"
                >
                  <ArrowLeft className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="hidden sm:inline">Dashboard</span>
                </button>
              ) : null}

              <button
                type="button"
                onClick={() => setSidebarOpen((v) => !v)}
                aria-label={sidebarOpen ? 'Close workspace sidebar' : 'Open workspace sidebar'}
                className="rounded-xl p-1.5 text-fg transition-colors hover:bg-surface2 md:hidden"
              >
                {sidebarOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
              </button>

              {sidebarCollapsed ? (
                <div className="hidden items-center gap-1 md:flex">
                  <button
                    type="button"
                    onClick={() => setSidebarCollapsed(false)}
                    aria-label="Expand sidebar"
                    title="Expand sidebar"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-xl text-muted transition-colors hover:bg-surface2 hover:text-fg"
                  >
                    <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCreateConversation()}
                    disabled={isCreating}
                    aria-label="New chat shortcut"
                    title="New chat"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-xl text-muted transition-colors hover:bg-surface2 hover:text-fg"
                  >
                    <MessageSquarePlus className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              ) : null}

              {/* Inline Mode Switcher */}
              <div
                role="tablist"
                aria-label="Assistant workspace modes"
                className="flex items-center gap-1 overflow-x-auto rounded-full border border-line/80 bg-surface2/75 p-1"
              >
                {modeTabs.map((tab) => {
                  const active = view === tab.id;
                  const Icon = tab.icon;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => switchView(tab.id)}
                      className={cn(
                        'relative inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition-colors',
                        active
                          ? 'text-onYellow dark:text-onYellow'
                          : 'text-fg hover:text-primary-600 dark:text-muted dark:hover:text-onPrimary',
                      )}
                    >
                      {active ? (
                        <motion.span
                          layoutId="assistant-mode-pill"
                          transition={MOTION_SPRING}
                          aria-hidden="true"
                          className="absolute inset-0 rounded-full bg-highlightYellow shadow-xs"
                        />
                      ) : null}
                      <Icon className="relative z-10 h-3.5 w-3.5" aria-hidden="true" />
                      <span className="relative z-10 whitespace-nowrap">{tab.label}</span>
                      {tab.badge ? (
                        <span
                          className={cn(
                            'relative z-10 rounded-full px-1.5 py-0.2 text-[10px] font-bold tabular-nums',
                            tab.id === 'flashcards'
                              ? 'bg-accentRedFill text-onPrimary'
                              : active
                                ? 'bg-primary-900/15 text-onYellow'
                                : 'bg-surface text-muted',
                          )}
                        >
                          {tab.badge > 99 ? '99+' : tab.badge}
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Right Controls */}
            <div className="flex items-center gap-1.5">
              <input
                ref={quickDocInputRef}
                type="file"
                accept=".pdf,.doc,.docx,.ppt,.pptx,.txt,.csv,image/*"
                className="sr-only"
                aria-label="Upload document"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (file) void handleUploadLibraryDocument(file);
                }}
              />

              {courses.length > 0 && view === 'chat' ? (
                <CourseSelect
                  ariaLabel="Conversation course context"
                  mode="assign"
                  emptyLabel="All courses"
                  value={activeCourseId}
                  onChange={(val) => void handleCourseTagChange(val)}
                  courses={courses}
                  className="hidden h-8 max-w-[155px] text-xs xl:block"
                />
              ) : null}

              <Button
                type="button"
                size="sm"
                variant="secondary"
                loading={uploadingDoc}
                disabled={!user?.emailVerified}
                onClick={() => quickDocInputRef.current?.click()}
                className="h-8 rounded-full px-3 text-xs font-semibold"
              >
                <FileUp className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Upload</span>
              </Button>

              {view === 'chat' ? (
                <Button
                  type="button"
                  size="sm"
                  variant={toolsOpen ? 'primary' : 'secondary'}
                  onClick={() => setToolsOpen((v) => !v)}
                  aria-expanded={toolsOpen}
                  className="h-8 rounded-full px-3 text-xs font-semibold"
                >
                  <Wrench className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Study Tools</span>
                </Button>
              ) : null}

              {view === 'chat' && activeId ? (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={isStreaming || isSubmitting}
                  onClick={() => void handleDeleteConversation(activeId)}
                  aria-label="Clear conversation"
                  title="Delete conversation"
                  className="h-8 rounded-full px-2 text-muted hover:text-danger"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </Button>
              ) : null}

              <ThemeToggle />
            </div>
          </div>

          {/* Sub-header info for current conversation */}
          {view === 'chat' && activeConversation ? (
            <div className="mt-1.5 flex items-center gap-2 text-xs text-muted">
              <span className="truncate font-semibold text-fg">{activeConversation.title}</span>
              {activeCourseId && courseById.has(activeCourseId) ? (
                <CourseBadge course={courseById.get(activeCourseId)} />
              ) : null}
            </div>
          ) : null}
        </header>

        {/* Collapsible 9-Tool Study Tools Panel */}
        {view === 'chat' ? (
          <StudyToolsPanel
            open={toolsOpen}
            selectedDocument={selectedDocument}
            disabled={!user?.emailVerified || isStreaming || isSubmitting}
            generatingFlashcards={generatingFlashcards}
            onClose={() => setToolsOpen(false)}
            onTriggerTool={handleTriggerStudyTool}
          />
        ) : null}

        {/* Active Selected Document Indicator + Automatic Document Suggestions */}
        {view === 'chat' && selectedDocument ? (
          <div className="shrink-0 border-b border-line/70 bg-highlightYellow/12 px-4 py-2.5 dark:bg-highlightYellow/10 sm:px-6">
            <div className="mx-auto max-w-4xl space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2 text-xs">
                  {selectedDocument.status === 'uploaded' ||
                  selectedDocument.status === 'extracting' ? (
                    <Loader2
                      className="h-4 w-4 shrink-0 animate-spin text-primary-600"
                      aria-hidden="true"
                    />
                  ) : selectedDocument.status === 'failed' ? (
                    <AlertCircle className="h-4 w-4 shrink-0 text-danger" aria-hidden="true" />
                  ) : (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-success" aria-hidden="true" />
                  )}
                  <span className="font-bold text-fg">Active document:</span>
                  <span className="max-w-[240px] truncate font-semibold text-fg sm:max-w-xs">
                    {selectedDocument.title}
                  </span>
                  <Badge
                    tone={
                      selectedDocument.status === 'ready'
                        ? 'success'
                        : selectedDocument.status === 'failed'
                          ? 'danger'
                          : 'warning'
                    }
                  >
                    {selectedDocument.status === 'ready'
                      ? `${selectedDocument.pageCount || 1} page${(selectedDocument.pageCount || 1) === 1 ? '' : 's'}`
                      : selectedDocument.status === 'failed'
                        ? 'Extraction failed'
                        : 'Processing…'}
                  </Badge>
                </div>

                <div className="flex items-center gap-1.5">
                  {selectedDocument.status === 'failed' ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      loading={retryingDocId === selectedDocument.id}
                      onClick={() => void handleRetryStudyDocument(selectedDocument.id)}
                      className="h-7 rounded-full px-2.5 text-[11px]"
                    >
                      <RotateCcw className="h-3 w-3" aria-hidden="true" />
                      Retry
                    </Button>
                  ) : null}
                  {selectedDocument.status === 'ready' && messages.length > 0 ? (
                    <button
                      type="button"
                      onClick={() => setShowDocSuggestionsBar((v) => !v)}
                      className="rounded-full px-2 py-1 text-[11px] font-semibold text-primary-700 hover:bg-surface/60 dark:text-highlightYellow"
                    >
                      {showDocSuggestionsBar ? 'Hide suggestions' : 'Show suggestions'}
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => switchView('documents', { docId: selectedDocument.id })}
                    className="rounded-full px-2 py-1 text-[11px] font-semibold text-fg hover:bg-surface/60"
                  >
                    Open Studio
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedDocumentId(null)}
                    aria-label="Clear selected document"
                    title="Clear selected document"
                    className="rounded-full p-1 text-muted hover:bg-surface/60 hover:text-fg"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>

              {selectedDocument.status === 'failed' && selectedDocument.errorMessage ? (
                <p className="text-xs font-medium text-danger">{selectedDocument.errorMessage}</p>
              ) : null}

              {/* Automatic Document Suggestions chips (visible during active chats too) */}
              {selectedDocument.status === 'ready' &&
              showDocSuggestionsBar &&
              messages.length > 0 ? (
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {(
                    [
                      { id: 'summarize', label: 'Summarise this document' },
                      { id: 'explain_simple', label: 'Explain in simple terms' },
                      { id: 'mcq_20', label: 'Generate 20 MCQs' },
                      {
                        id: 'flashcards',
                        label: generatingFlashcards
                          ? 'Generating flashcards…'
                          : 'Generate flashcards',
                      },
                      { id: 'exam', label: 'Create an examination' },
                      { id: 'ask', label: 'Ask questions' },
                    ] as const
                  ).map((chip) => (
                    <button
                      key={chip.id}
                      type="button"
                      disabled={isStreaming || isSubmitting || generatingFlashcards}
                      onClick={() => handleDocumentAction(chip.id)}
                      className="rounded-full border border-line/80 bg-surface/90 px-2.5 py-1 text-[11px] font-semibold text-fg shadow-xs transition-colors hover:border-highlightYellow hover:bg-highlightYellow/20 disabled:opacity-50"
                    >
                      {chip.label}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          </div>
        ) : null}

        {/* VIEW 1: MAIN CONVERSATION AREA */}
        {view === 'chat' ? (
          <>
            {convQuery.isError && messages.length === 0 ? (
              <div className="p-6">
                <ErrorState
                  title="Could not load conversation"
                  message="Please try again."
                  onRetry={() => void convQuery.refetch()}
                />
              </div>
            ) : (
              <MessageList
                messages={messages}
                isStreaming={isStreaming}
                isSubmitting={isSubmitting}
                showReasoning={showReasoning}
                selectedDocument={selectedDocument}
                onDocumentAction={handleDocumentAction}
                onQuickAction={(action) => void handleSend('', action)}
                onSendFollowUp={(prompt) => void handleSend(prompt, null)}
                onPrefillFollowUp={(prompt) => setPrefillText(prompt)}
                onRetryLast={() => {
                  if (!lastPrompt) return;
                  const lastMsg = messages[messages.length - 1];
                  const isEmptyErr = lastMsg?.status === 'error' && !lastMsg.content;
                  void handleSend(lastPrompt.content, lastPrompt.action, {
                    retryFromEmptyError: isEmptyErr,
                  });
                }}
                onContinueLast={() => void handleSend('Continue from where you stopped.', null)}
                onSelectStarterPrompt={(prompt) => void handleSend(prompt, null)}
              />
            )}

            <Composer
              disabled={!user?.emailVerified}
              isStreaming={isStreaming || isSubmitting}
              isEmptyConversation={messages.length === 0}
              attachments={draftAttachments}
              prefillText={prefillText}
              onPrefillConsumed={() => setPrefillText(undefined)}
              onFilesSelected={(files) => void handleFilesSelected(files)}
              onRemoveAttachment={handleRemoveAttachment}
              onRetryAttachment={(localId) => void handleRetryAttachment(localId)}
              onSend={(content, action) => void handleSend(content, action)}
              onStop={stop}
              onOpenLiveVoice={() => {
                if (!user?.emailVerified) {
                  toast.show({
                    kind: 'error',
                    title: 'Verify your email first',
                    description: 'Verify your email address to start an AWAL Live voice session.',
                  });
                  return;
                }
                setLiveVoiceOpen(true);
              }}
            />
          </>
        ) : null}

        {/* VIEW 2: INTEGRATED DOCUMENT STUDIO (Upload, Manage, Past Questions, Slide Exam Generator) */}
        {view === 'documents' ? (
          <motion.div
            key="assistant-view-documents"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={MOTION_FAST}
            className="min-h-0 flex-1 overflow-y-auto px-4 py-5 sm:px-6"
          >
            <div className="mx-auto max-w-6xl pb-12">
              <DocumentsPage
                embedded
                selectedDocumentId={studioDocId}
                onSelectDocumentId={(id) => {
                  setStudioDocId(id);
                  if (id) setSelectedDocumentId(id);
                  onSyncUrlRef.current?.({ view: 'documents', docId: id });
                }}
                onAskAssistantAboutDoc={(doc) => {
                  setSelectedDocumentId(doc.id);
                  setShowDocSuggestionsBar(true);
                  switchView('chat');
                }}
                onOpenFlashcardsDeck={(deckId) => {
                  switchView('flashcards', { deckId });
                }}
              />
            </div>
          </motion.div>
        ) : null}

        {/* VIEW 3: INTEGRATED FLASHCARDS */}
        {view === 'flashcards' ? (
          <motion.div
            key="assistant-view-flashcards"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={MOTION_FAST}
            className="min-h-0 flex-1 overflow-y-auto px-4 py-5 sm:px-6"
          >
            <div className="mx-auto max-w-6xl space-y-5 pb-12">
              {selectedDocument && selectedDocument.status === 'ready' ? (
                <div className="glass-white flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4">
                  <div className="flex items-center gap-3">
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-highlightYellow text-onYellow">
                      <BookOpen className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div>
                      <p className="text-sm font-bold text-fg">
                        Generate flashcards from “{selectedDocument.title}”
                      </p>
                      <p className="text-xs text-muted">
                        Create a new spaced-repetition deck directly from your selected document.
                      </p>
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant="yellow"
                    loading={generatingFlashcards}
                    onClick={() => void handleGenerateFlashcardsFromDoc(selectedDocument)}
                  >
                    <Layers className="h-4 w-4" aria-hidden="true" />
                    Generate Flashcards
                  </Button>
                </div>
              ) : null}
              <DecksTab initialDeckId={activeDeckId} />
            </div>
          </motion.div>
        ) : null}

        {/* VIEW 4: INTEGRATED QUIZZES & PRACTICE EXAMINATIONS */}
        {view === 'quizzes' ? (
          <motion.div
            key="assistant-view-quizzes"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={MOTION_FAST}
            className="min-h-0 flex-1 overflow-y-auto px-4 py-5 sm:px-6"
          >
            <div className="mx-auto max-w-6xl space-y-5 pb-12">
              <div className="glass-white flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4">
                <div>
                  <h2 className="font-display text-lg font-bold text-fg">
                    Quizzes & Practice Examinations
                  </h2>
                  <p className="text-xs text-muted">
                    Build a custom MCQ, theory, or mixed examination — or review saved quizzes and
                    past attempts.
                  </p>
                </div>
                <Button size="sm" variant="yellow" onClick={() => setExamModalOpen(true)}>
                  <ClipboardCheck className="h-4 w-4" aria-hidden="true" />
                  Create Practice Examination
                </Button>
              </div>
              <QuizzesTab />
            </div>
          </motion.div>
        ) : null}
      </div>

      {/* Practice Examination Builder Modal */}
      <PracticeExamModal
        open={examModalOpen}
        selectedDocument={selectedDocument}
        onClose={() => setExamModalOpen(false)}
        onStartExam={handleStartPracticeExam}
      />

      {/* AWAL Live Real-Time Voice Conversation */}
      <AwalLiveOverlay
        open={liveVoiceOpen}
        conversationId={activeId}
        studyDocument={selectedDocument}
        courseId={activeCourseId || null}
        onConversationResolved={(resolvedId) => {
          if (resolvedId && resolvedId !== activeIdRef.current) {
            manualBlankRef.current = false;
            setActiveId(resolvedId);
            pendingRouteTargetRef.current = resolvedId;
            onSyncUrlRef.current?.({ conversationId: resolvedId, view: 'chat' });
          }
        }}
        onSessionSaved={(savedConvId) => {
          loadedConvIdRef.current = null;
          void qc.invalidateQueries({ queryKey: ['conversations'] });
          void qc.invalidateQueries({ queryKey: ['conversation', savedConvId] });
        }}
        onClose={(resolvedId) => {
          setLiveVoiceOpen(false);
          const targetConvId = resolvedId ?? activeIdRef.current;
          if (targetConvId) {
            loadedConvIdRef.current = null;
            setActiveId(targetConvId);
            void qc.invalidateQueries({ queryKey: ['conversations'] });
            void qc.invalidateQueries({ queryKey: ['conversation', targetConvId] });
          }
        }}
      />
    </div>
  );
}

function UnifiedAssistantRouted() {
  const { conversationId } = useParams<{ conversationId?: string }>();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const path = useAppPath();

  const routeState = location.state as
    { prefill?: string; courseId?: string | null; docId?: string | null } | null | undefined;

  const rawView = searchParams.get('view');
  const initialView: AssistantWorkspaceView =
    rawView === 'documents' || rawView === 'flashcards' || rawView === 'quizzes' ? rawView : 'chat';
  const initialDocId = searchParams.get('doc') ?? routeState?.docId ?? null;
  const initialDeckId = searchParams.get('deckId') ?? null;

  const handleSyncUrl = useCallback(
    (patch: {
      conversationId?: string | null;
      view?: AssistantWorkspaceView;
      docId?: string | null;
      deckId?: string | null;
    }) => {
      const nextView = patch.view ?? 'chat';
      const nextParams = new URLSearchParams();
      if (nextView !== 'chat') nextParams.set('view', nextView);
      if (nextView === 'documents' && patch.docId) nextParams.set('doc', patch.docId);
      if (nextView === 'flashcards' && patch.deckId) nextParams.set('deckId', patch.deckId);

      const baseRoute =
        nextView === 'chat' && patch.conversationId
          ? `/assistant/${patch.conversationId}`
          : '/assistant';
      const qs = nextParams.toString();
      navigate(path(qs ? `${baseRoute}?${qs}` : baseRoute), { replace: true });
    },
    [navigate, path],
  );

  const handleExitAssistant = useCallback(() => {
    navigate(path('/'));
  }, [navigate, path]);

  return (
    <UnifiedAssistantView
      routeConversationId={conversationId ?? null}
      initialView={initialView}
      initialDocId={initialDocId}
      initialDeckId={initialDeckId}
      initialPrefill={routeState?.prefill}
      initialCourseId={routeState?.courseId ?? null}
      onSyncUrl={handleSyncUrl}
      onExitAssistant={handleExitAssistant}
    />
  );
}

export function UnifiedAssistantPage() {
  const inRouter = useInRouterContext();
  return inRouter ? <UnifiedAssistantRouted /> : <UnifiedAssistantView />;
}
