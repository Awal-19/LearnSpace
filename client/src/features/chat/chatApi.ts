import { API_BASE_URL, ApiError, getAccessToken, request } from '../../lib/apiClient';

export type AiAction = 'explain_simple' | 'example' | 'quiz_me' | 'summarize';
export type ResponseStyle = 'short' | 'normal' | 'detailed';

export interface MessageAttachment {
  id: string;
  originalName: string;
  mimeType: string;
  kind: 'image' | 'document';
  sizeBytes: number;
  truncated: boolean;
  url: string;
  createdAt: string;
}

export interface Conversation {
  id: string;
  title: string;
  courseId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface RagSource {
  filename: string;
  section: number;
}

export type QuizQuestionType =
  'single_choice' | 'true_false' | 'fill_blank' | 'multi_select' | 'short_answer' | 'theory';

export interface QuizOption {
  id: string;
  text: string;
}

export interface PublicQuizQuestion {
  id: string;
  position: number;
  type: QuizQuestionType;
  stem: string;
  options: QuizOption[];
  topic: string | null;
  difficulty: string | null;
  sourceRef: string | null;
}

export interface PublicQuizAttemptResult {
  attemptId: string;
  score: number;
  total: number;
  percentage: number;
  durationSeconds: number | null;
  summary: string;
  takenAt: string;
  weakTopics: Array<{
    topic: string;
    mistakes: number;
    total: number;
    lessonId?: string | null;
    deckId?: string | null;
  }>;
  results: Array<{
    questionId: string;
    type: QuizQuestionType;
    stem: string;
    options: QuizOption[];
    topic: string | null;
    sourceRef: string | null;
    correct: boolean;
    studentAnswer: unknown;
    correctAnswer: unknown;
    explanation: string;
    aiFeedback?: string | null;
  }>;
}

export interface PublicChatQuiz {
  id: string;
  title: string;
  topic: string | null;
  quizType: string;
  difficulty: string;
  sourceLabel: string | null;
  courseId: string | null;
  savedToStudy: boolean;
  questionCount: number;
  questions: PublicQuizQuestion[];
  draftAnswers: Record<string, unknown> | null;
  latestAttempt: PublicQuizAttemptResult | null;
}

export interface PublicChatFlashcard {
  id: string;
  front: string;
  back: string;
  topic: string | null;
  position: number;
  mastered: boolean;
  intervalHints: {
    again: string;
    hard: string;
    good: string;
    easy: string;
  };
}

export interface PublicChatFlashcardDeck {
  deckId: string;
  title: string;
  topic: string | null;
  sourceLabel: string | null;
  cardCount: number;
  cards: PublicChatFlashcard[];
  savedDecks?: Array<{ id: string; title: string; cardCount: number }>;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  reasoning?: string;
  promptVersion?: string;
  status: 'complete' | 'partial' | 'error';
  action: AiAction | null;
  createdAt: string;
  sources?: RagSource[];
  attachments?: MessageAttachment[];
  quizStatus?: { message: string; progress?: number; total?: number } | null;
  quiz?: PublicChatQuiz | null;
  flashcards?: PublicChatFlashcardDeck | null;
  choices?: string[];
  errorMessage?: string;
}

export interface StudyDocument {
  id: string;
  courseId: string | null;
  filename: string;
  sizeBytes: number;
  pageCount: number;
  chunkCount: number;
  createdAt: string;
}

export interface AiUsage {
  day: string;
  tokensUsed: number;
  tokenLimit: number | null;
  requestsPerMinute: number;
  resetsAt: string;
}

export function listConversations(q?: string, courseId?: string) {
  const params = new URLSearchParams();
  if (q?.trim()) params.set('q', q.trim());
  if (courseId) params.set('courseId', courseId);
  const qs = params.toString();
  return request<{ items: Conversation[]; nextCursor: string | null }>(
    `/conversations${qs ? `?${qs}` : ''}`,
  );
}

export function createConversation(
  titleOrOpts?: string | { title?: string; courseId?: string | null },
) {
  const body =
    typeof titleOrOpts === 'string'
      ? titleOrOpts
        ? { title: titleOrOpts }
        : {}
      : titleOrOpts
        ? {
            ...(titleOrOpts.title ? { title: titleOrOpts.title } : {}),
            ...(titleOrOpts.courseId !== undefined ? { courseId: titleOrOpts.courseId } : {}),
          }
        : {};
  return request<Conversation>('/conversations', {
    method: 'POST',
    body,
  });
}

export function getConversation(id: string) {
  return request<{ conversation: Conversation; messages: ChatMessage[]; hasMore: boolean }>(
    `/conversations/${id}`,
  );
}

export function updateConversation(
  id: string,
  patch: { title?: string; courseId?: string | null },
) {
  return request<Conversation>(`/conversations/${id}`, {
    method: 'PATCH',
    body: patch,
  });
}

export function renameConversation(id: string, title: string) {
  return updateConversation(id, { title });
}

export function deleteConversation(id: string) {
  return request<void>(`/conversations/${id}`, { method: 'DELETE' });
}

export function getAiUsage() {
  return request<AiUsage>('/ai/usage');
}

export function listDocuments() {
  return request<StudyDocument[]>('/ai/documents');
}

export function uploadLecturePdf(file: File, courseId?: string | null) {
  const formData = new FormData();
  formData.append('file', file);
  if (courseId) formData.append('courseId', courseId);
  return request<StudyDocument>('/ai/upload-notes', {
    method: 'POST',
    body: formData,
  });
}

export function deleteDocument(id: string) {
  return request<void>(`/ai/documents/${id}`, { method: 'DELETE' });
}

export interface UploadAttachmentOptions {
  onProgress?: (percent: number) => void;
  signal?: AbortSignal;
}

export function uploadChatAttachment(
  conversationId: string,
  file: File,
  options?: UploadAttachmentOptions | ((percent: number) => void),
): Promise<MessageAttachment> {
  const { onProgress, signal } =
    typeof options === 'function' ? { onProgress: options, signal: undefined } : (options ?? {});

  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new ApiError(0, 'ABORTED', 'Upload cancelled'));
      return;
    }

    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${API_BASE_URL}/ai/attachments`);
    const token = getAccessToken();
    if (token) {
      xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    }

    let lastProgressAt = 0;
    let lastPercent = -1;
    xhr.upload.onprogress = (event) => {
      if (!event.lengthComputable || !onProgress) return;
      const pct = Math.round((event.loaded / event.total) * 100);
      const now = Date.now();
      if (pct === 100 || (pct !== lastPercent && now - lastProgressAt >= 100)) {
        lastProgressAt = now;
        lastPercent = pct;
        onProgress(pct);
      }
    };

    const handleAbort = () => {
      xhr.abort();
      reject(new ApiError(0, 'ABORTED', 'Upload cancelled'));
    };

    if (signal) {
      signal.addEventListener('abort', handleAbort, { once: true });
    }

    const cleanup = () => {
      if (signal) {
        signal.removeEventListener('abort', handleAbort);
      }
    };

    xhr.onload = () => {
      cleanup();
      try {
        const payload = JSON.parse(xhr.responseText || '{}') as MessageAttachment & {
          error?: { code?: string; message?: string };
        };
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve(payload);
        } else {
          reject(
            new ApiError(
              xhr.status,
              payload.error?.code ?? 'UPLOAD_FAILED',
              payload.error?.message ?? 'Could not upload file',
            ),
          );
        }
      } catch {
        reject(new ApiError(xhr.status, 'UPLOAD_FAILED', 'Could not upload file'));
      }
    };

    xhr.onerror = () => {
      cleanup();
      reject(new ApiError(0, 'NETWORK_ERROR', 'Upload failed due to a network error'));
    };

    xhr.onabort = () => {
      cleanup();
    };

    const formData = new FormData();
    formData.append('conversationId', conversationId);
    formData.append('file', file);
    xhr.send(formData);
  });
}

export function deleteChatAttachment(id: string) {
  return request<void>(`/ai/attachments/${id}`, { method: 'DELETE' });
}

export async function fetchAttachmentBlob(url: string): Promise<Blob> {
  const token = getAccessToken();
  const res = await fetch(url, {
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
  });
  if (!res.ok) {
    throw new Error('Could not load attachment');
  }
  return res.blob();
}

export function saveChatQuizDraft(quizId: string, draftAnswers: Record<string, unknown>) {
  return request<{ ok: true }>(`/ai/quizzes/${quizId}/draft`, {
    method: 'PATCH',
    body: { draftAnswers },
  });
}

export function submitChatQuiz(
  quizId: string,
  body: { answers: Record<string, unknown>; durationSeconds?: number },
) {
  return request<PublicQuizAttemptResult>(`/ai/quizzes/${quizId}/submit`, {
    method: 'POST',
    body,
  });
}

export function selfMarkChatQuiz(
  quizId: string,
  body: { attemptId: string; questionId: string; isCorrect: boolean },
) {
  return request<PublicQuizAttemptResult>(`/ai/quizzes/${quizId}/self-mark`, {
    method: 'POST',
    body,
  });
}

export function saveChatQuizToStudy(quizId: string, courseId?: string | null) {
  return request<{ id: string; savedToStudy: boolean; courseId: string | null }>(
    `/ai/quizzes/${quizId}/save-to-study`,
    {
      method: 'POST',
      body: courseId !== undefined ? { courseId } : {},
    },
  );
}

export function createFlashcardsFromMistakes(quizId: string) {
  return request<{ deckId: string; title: string; cardCount: number }>(
    `/ai/quizzes/${quizId}/flashcards-from-mistakes`,
    { method: 'POST' },
  );
}

export function getWeakTopics() {
  return request<Array<{ topic: string; mistakes: number; total: number }>>('/ai/weak-topics');
}
