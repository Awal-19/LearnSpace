import type { InstitutionCategory } from '../../../app/institutionCatalog';
import { API_BASE_URL, ApiError, getAccessToken, request } from '../../../lib/apiClient';

export type LiveVoiceEngine = 'openai_realtime' | 'learnspace_live';
export type AwalVoicePreset = 'jason' | 'leo' | 'ray' | 'pascal';
export type ActiveTtsProvider = 'deepgram' | 'gemini' | 'nvidia_magpie' | 'browser';
export type VocalTone = 'conversational' | 'explaining' | 'encouraging' | 'correcting';

export const AWAL_VOICE_PRESETS: ReadonlyArray<{
  id: AwalVoicePreset;
  name: string;
  description: string;
}> = [
  { id: 'jason', name: 'Jason', description: 'Warm & natural (recommended)' },
  { id: 'leo', name: 'Leo', description: 'Calm & steady' },
  { id: 'ray', name: 'Ray', description: 'Friendly & upbeat' },
  { id: 'pascal', name: 'Pascal', description: 'Clear & articulate' },
];

export interface LiveVoiceSession {
  engine: LiveVoiceEngine;
  ttsProvider: ActiveTtsProvider;
  voice: AwalVoicePreset;
  conversationId: string;
  maxDurationSeconds: number;
  learnerType: InstitutionCategory;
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

export interface SynthesizedAudioChunk {
  blobUrl: string;
  provider: string;
  voiceLabel: string;
}

export function createLiveVoiceSession(payload: {
  conversationId?: string | null;
  studyDocumentId?: string | null;
  courseId?: string | null;
  voice?: AwalVoicePreset;
}): Promise<LiveVoiceSession> {
  return request<LiveVoiceSession>('/ai/live/session', {
    method: 'POST',
    body: {
      ...(payload.conversationId ? { conversationId: payload.conversationId } : {}),
      ...(payload.studyDocumentId ? { studyDocumentId: payload.studyDocumentId } : {}),
      ...(payload.courseId ? { courseId: payload.courseId } : {}),
      ...(payload.voice ? { voice: payload.voice } : {}),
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

/**
 * Fetches high-quality neural spoken audio (WAV/MP3) from LearnSpace's backend TTS service.
 * Supports AbortSignal so interrupting AWAL immediately cancels any in-flight synthesis.
 */
export async function synthesizeLiveSpeech(params: {
  text: string;
  voice: AwalVoicePreset;
  tone?: VocalTone;
  signal?: AbortSignal;
}): Promise<SynthesizedAudioChunk> {
  const token = getAccessToken();
  const res = await fetch(`${API_BASE_URL}/ai/live/speak`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({
      text: params.text,
      voice: params.voice,
      ...(params.tone ? { tone: params.tone } : {}),
    }),
    signal: params.signal,
  });

  if (!res.ok) {
    throw new ApiError(res.status, 'TTS_UNAVAILABLE', 'Neural speech synthesis unavailable');
  }

  const blob = await res.blob();
  const blobUrl = URL.createObjectURL(blob);
  return {
    blobUrl,
    provider: res.headers.get('X-Voice-Provider') ?? 'neural',
    voiceLabel: res.headers.get('X-Voice-Label') ?? 'Neural Voice',
  };
}
