import { request } from '../../../lib/apiClient';

export type LiveVoiceEngine = 'openai_realtime' | 'learnspace_live';

export interface LiveVoiceSession {
  engine: LiveVoiceEngine;
  conversationId: string;
  maxDurationSeconds: number;
  learnerType: 'university' | 'shs';
  serverTranscribeAvailable: boolean;
  selectedDocument: {
    id: string;
    title: string;
    pageCount: number;
    status: string;
  } | null;
  realtime?: {
    clientSecret: string;
    expiresAt: number;
    model: string;
    voice: string;
    webrtcUrl: string;
  };
  notice?: string;
}

export interface LiveDocumentContext {
  documentId: string;
  title: string;
  excerpts: Array<{ index: number; label: string; text: string }>;
  summaryText: string;
}

export function createLiveVoiceSession(payload: {
  conversationId?: string | null;
  studyDocumentId?: string | null;
  courseId?: string | null;
}): Promise<LiveVoiceSession> {
  return request<LiveVoiceSession>('/ai/live/session', {
    method: 'POST',
    body: {
      ...(payload.conversationId ? { conversationId: payload.conversationId } : {}),
      ...(payload.studyDocumentId ? { studyDocumentId: payload.studyDocumentId } : {}),
      ...(payload.courseId ? { courseId: payload.courseId } : {}),
    },
  });
}

export function fetchLiveDocumentContext(payload: {
  studyDocumentId: string;
  query: string;
}): Promise<LiveDocumentContext> {
  return request<LiveDocumentContext>('/ai/live/document-context', {
    method: 'POST',
    body: payload,
  });
}

export function saveLiveVoiceTranscript(payload: {
  conversationId: string;
  engine: LiveVoiceEngine;
  durationSeconds?: number;
  turns: Array<{ role: 'user' | 'assistant'; content: string }>;
}): Promise<{ savedCount: number; conversationId: string; title?: string }> {
  return request<{ savedCount: number; conversationId: string; title?: string }>(
    '/ai/live/transcript',
    {
      method: 'POST',
      body: payload,
    },
  );
}
