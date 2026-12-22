import { useCallback, useEffect, useRef, useState } from 'react';
import { API_BASE_URL, ApiError, getAccessToken } from '../../../lib/apiClient';
import { parseSseEvents } from '../../chat/useChatStream';
import { transcribeAudio } from '../../dictation/dictationApi';
import { getSpeechRecognitionCtor, pickSupportedAudioMime } from '../../dictation/useDictation';
import {
  createLiveVoiceSession,
  fetchLiveDocumentContext,
  saveLiveVoiceTranscript,
  synthesizeLiveSpeech,
  type ActiveTtsProvider,
  type AwalVoicePreset,
  type LiveVoiceEngine,
  type LiveVoiceSession,
  type SynthesizedAudioChunk,
} from './liveVoiceApi';

export type AwalLiveState =
  | 'connecting'
  | 'listening'
  | 'processing'
  | 'speaking'
  | 'interrupted'
  | 'reconnecting'
  | 'disconnected'
  | 'error';

export interface LiveTranscriptItem {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  isFinal: boolean;
  timestamp: string;
  sources?: Array<{ filename: string; section: number }>;
}

export interface LiveVoiceError {
  code:
    | 'insecure_context'
    | 'permission_denied'
    | 'no_microphone'
    | 'microphone_busy'
    | 'network'
    | 'server_error'
    | 'unsupported';
  message: string;
  recoverySteps?: string;
}

export interface AudioDeviceOption {
  deviceId: string;
  label: string;
}

const VOICE_PRESET_STORAGE_KEY = 'learnspace:awal-live-voice-v2';

function loadSavedVoicePreset(): AwalVoicePreset {
  if (typeof window === 'undefined') return 'jason';
  const raw = window.localStorage.getItem(VOICE_PRESET_STORAGE_KEY);
  if (raw === 'jason' || raw === 'leo' || raw === 'ray' || raw === 'pascal') return raw;
  return 'jason';
}

/** Converts markdown/LaTeX and academic abbreviations into smooth natural spoken English. */
export function cleanTextForSpeech(raw: string): string {
  return raw
    .replace(/```[\s\S]*?```/g, ' Here is the code example shown on screen. ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\$\$([^$]+)\$\$/g, ' $1 ')
    .replace(/\$([^$]+)\$/g, '$1')
    .replace(/\\frac\{([^}]+)\}\{([^}]+)\}/g, '$1 over $2')
    .replace(/\\sqrt\{([^}]+)\}/g, 'square root of $1')
    .replace(/\\times/g, ' times ')
    .replace(/\\div/g, ' divided by ')
    .replace(/\\pm/g, ' plus or minus ')
    .replace(/\^2\b/g, ' squared')
    .replace(/\^3\b/g, ' cubed')
    .replace(/\\[a-zA-Z]+/g, ' ')
    .replace(/^#{1,6}\s*/gm, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/\bWASSCE\b/g, 'Wass-see')
    .replace(/\bGH₵\s*(\d+(?:\.\d+)?)/g, '$1 Ghana cedis')
    .replace(/\bGHS\s*(\d+(?:\.\d+)?)/g, '$1 Ghana cedis')
    .replace(/\be\.g\.,?/gi, 'for example,')
    .replace(/\bi\.e\.,?/gi, 'that is,')
    .replace(/\betc\./gi, 'and so on')
    .replace(/\bvs\./gi, 'versus')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Selects the highest-quality natural/neural browser voice available as a fallback when cloud
 * neural TTS is unavailable, avoiding legacy monotone voices like Microsoft David/Zira.
 */
export function pickBestBrowserVoice(_preset: AwalVoicePreset): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return null;

  const englishVoices = voices.filter((v) => v.lang.toLowerCase().startsWith('en'));
  const pool = englishVoices.length > 0 ? englishVoices : voices;

  const scoreVoice = (v: SpeechSynthesisVoice): number => {
    const name = v.name.toLowerCase();
    let score = 0;

    // Prioritize natural/neural male voices across Windows Edge, macOS, iOS, ChromeOS, Android
    if (name.includes('natural')) score += 65;
    if (name.includes('neural')) score += 60;
    if (name.includes('online')) score += 30;
    if (name.includes('enhanced') || name.includes('premium')) score += 45;
    if (name.includes('google')) score += 40;

    if (
      /\b(andrew|brian|guy|ryan|daniel|arthur|liam|christopher|eric|roger|steffan|george|male)\b/.test(
        name,
      )
    ) {
      score += 55;
    }
    if (
      /\b(ava|emma|aria|jenny|sonia|libby|samantha|karen|serena|victoria|zoe|zira|female)\b/.test(
        name,
      )
    ) {
      score -= 35;
    }

    // Penalize older robotic SAPI5 / eSpeak voices
    if (/\b(david|zira|mark|espeak|festival)\b/.test(name) && !name.includes('natural')) {
      score -= 35;
    }

    if (v.lang.toLowerCase() === 'en-gb' || v.lang.toLowerCase() === 'en-us') score += 8;
    if (!v.localService) score += 6;
    return score;
  };

  return [...pool].sort((a, b) => scoreVoice(b) - scoreVoice(a))[0] ?? null;
}

/**
 * Extracts natural spoken chunks from streaming text so audio begins rapidly without
 * chopping short sentences into awkward 2-word robotic fragments.
 */
export function extractNextSpeakableChunk(buffer: string): {
  chunk: string | null;
  rest: string;
} {
  // Complete sentence boundary once we have a natural phrase (~35+ chars) so first audio starts quickly
  const sentenceMatch = buffer.match(/^([\s\S]{35,}?[.!?](?:["”’)]*)?(?:\s+|$))/);
  if (sentenceMatch && sentenceMatch[1]) {
    return {
      chunk: sentenceMatch[1].trim(),
      rest: buffer.slice(sentenceMatch[1].length),
    };
  }
  // If a sentence runs very long (>170 chars), split smoothly at a comma/semicolon/colon
  if (buffer.length > 170) {
    const clauseMatch = buffer.match(/^([\s\S]{90,190}?[,;:\u2014](?:\s+|$))/);
    if (clauseMatch && clauseMatch[1]) {
      return {
        chunk: clauseMatch[1].trim(),
        rest: buffer.slice(clauseMatch[1].length),
      };
    }
  }
  return { chunk: null, rest: buffer };
}

function getMicRecoverySteps(): string {
  if (typeof navigator === 'undefined') {
    return 'Enable microphone permission in your browser settings and retry.';
  }
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/i.test(ua) && /Safari/i.test(ua)) {
    return 'iPhone Safari: tap "aA" or the lock icon in the address bar → Website Settings → Microphone → Allow, then retry.';
  }
  if (/Android/i.test(ua)) {
    return 'Android Chrome: tap the tune/lock icon next to the URL → Permissions → Microphone → Allow.';
  }
  return 'Desktop browser: click the lock/tune icon in the address bar → Microphone → Allow, then retry.';
}

function classifyMicError(err: unknown): LiveVoiceError {
  const name = err instanceof DOMException ? err.name : ((err as { name?: string })?.name ?? '');
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return {
      code: 'permission_denied',
      message: 'Microphone permission was denied.',
      recoverySteps: getMicRecoverySteps(),
    };
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return {
      code: 'no_microphone',
      message: 'No microphone was found on this device.',
      recoverySteps: 'Connect a microphone or headset and try again.',
    };
  }
  if (name === 'NotReadableError' || name === 'TrackStartError' || name === 'AbortError') {
    return {
      code: 'microphone_busy',
      message: 'Your microphone is currently in use by another app.',
      recoverySteps: 'Close other calls or recording apps and retry.',
    };
  }
  return {
    code: 'unsupported',
    message: 'Could not access your microphone in this browser.',
    recoverySteps: 'Use a modern HTTPS browser such as Chrome, Safari, or Edge.',
  };
}

interface SpeechRecLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult:
    | ((e: {
        resultIndex: number;
        results: {
          length: number;
          [idx: number]: { isFinal: boolean; 0?: { transcript?: string } };
        };
      }) => void)
    | null;
  onerror: ((e: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort?: () => void;
}

interface QueuedAudioItem {
  text: string;
  fetchPromise: Promise<SynthesizedAudioChunk | null>;
}

export interface UseAwalLiveVoiceParams {
  conversationId: string | null;
  studyDocumentId: string | null;
  courseId?: string | null;
  onConversationResolved?: (conversationId: string) => void;
  onSessionSaved?: (conversationId: string) => void;
}

export function useAwalLiveVoice({
  conversationId,
  studyDocumentId,
  courseId = null,
  onConversationResolved,
  onSessionSaved,
}: UseAwalLiveVoiceParams) {
  const [state, setState] = useState<AwalLiveState>('disconnected');
  const [engine, setEngine] = useState<LiveVoiceEngine | null>(null);
  const [ttsProvider, setTtsProvider] = useState<ActiveTtsProvider>('browser');
  const [activeVoiceLabel, setActiveVoiceLabel] = useState<string>('');
  const [voicePreset, setVoicePresetState] = useState<AwalVoicePreset>(loadSavedVoicePreset);
  const [sessionInfo, setSessionInfo] = useState<LiveVoiceSession | null>(null);
  const [transcript, setTranscript] = useState<LiveTranscriptItem[]>([]);
  const [interimUserText, setInterimUserText] = useState('');
  const [liveChoices, setLiveChoices] = useState<string[]>([]);
  const [muted, setMuted] = useState(false);
  const [volume, setVolumeState] = useState(0.92);
  const [audioLevel, setAudioLevel] = useState(0);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [error, setError] = useState<LiveVoiceError | null>(null);
  const [inputDevices, setInputDevices] = useState<AudioDeviceOption[]>([]);
  const [outputDevices, setOutputDevices] = useState<AudioDeviceOption[]>([]);
  const [selectedInputId, setSelectedInputId] = useState('');
  const [selectedOutputId, setSelectedOutputId] = useState('');

  const stateRef = useRef<AwalLiveState>('disconnected');
  const setVoiceState = useCallback((next: AwalLiveState) => {
    stateRef.current = next;
    setState(next);
  }, []);

  const activeSessionRef = useRef<LiveVoiceSession | null>(null);
  const voicePresetRef = useRef<AwalVoicePreset>(voicePreset);
  voicePresetRef.current = voicePreset;
  const ttsProviderRef = useRef<ActiveTtsProvider>('browser');
  const cloudTtsFailedCountRef = useRef(0);
  const mutedRef = useRef(false);
  const volumeRef = useRef(0.92);
  const disposedRef = useRef(false);
  const startedAtRef = useRef<number>(0);

  // Media / WebRTC / AudioContext refs
  const micStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const outputAudioCtxRef = useRef<AudioContext | null>(null);
  const outputAnalyserRef = useRef<AnalyserNode | null>(null);
  const rafRef = useRef<number | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const dcRef = useRef<RTCDataChannel | null>(null);
  const remoteAudioElRef = useRef<HTMLAudioElement | null>(null);

  // Neural TTS streaming playback queue refs
  const neuralQueueRef = useRef<QueuedAudioItem[]>([]);
  const isPlayingNeuralRef = useRef(false);
  const activeNeuralAudioRef = useRef<HTMLAudioElement | null>(null);
  const activeNeuralBlobUrlRef = useRef<string | null>(null);
  const ttsAbortRef = useRef<AbortController | null>(null);
  const playbackGenerationRef = useRef(0);

  // Turn-taking, noise-floor, and speech recognition refs
  const speechRecRef = useRef<SpeechRecLike | null>(null);
  const pendingUtteranceRef = useRef('');
  const silenceTimerRef = useRef<number | null>(null);
  const sseAbortRef = useRef<AbortController | null>(null);
  const ambientRmsRef = useRef(0.015);
  const bargeInFramesRef = useRef(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const vadRecordingChunksRef = useRef<Blob[]>([]);
  const vadSilenceStartedAtRef = useRef<number | null>(null);
  const vadSpeechStartedAtRef = useRef<number>(0);
  const vadHasSpeechRef = useRef(false);
  const vadEnabledRef = useRef(false);
  const vadFailureCountRef = useRef(0);
  const startSpeechLoopRef = useRef<(() => boolean) | null>(null);

  // OpenAI Realtime transcript tracking
  const realtimeUnsavedTurnsRef = useRef<Array<{ role: 'user' | 'assistant'; content: string }>>(
    [],
  );
  const activeAssistantItemIdRef = useRef<string | null>(null);
  const onConversationResolvedRef = useRef(onConversationResolved);
  onConversationResolvedRef.current = onConversationResolved;
  const onSessionSavedRef = useRef(onSessionSaved);
  onSessionSavedRef.current = onSessionSaved;

  const setVoicePreset = useCallback((next: AwalVoicePreset) => {
    voicePresetRef.current = next;
    setVoicePresetState(next);
    try {
      window.localStorage.setItem(VOICE_PRESET_STORAGE_KEY, next);
    } catch {
      /* ignore storage restrictions */
    }
  }, []);

  const refreshDevices = useCallback(async () => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) return;
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const ins = devices
        .filter((d) => d.kind === 'audioinput')
        .map((d, idx) => ({
          deviceId: d.deviceId,
          label: d.label || `Microphone ${idx + 1}`,
        }));
      const outs = devices
        .filter((d) => d.kind === 'audiooutput')
        .map((d, idx) => ({
          deviceId: d.deviceId,
          label: d.label || `Speaker ${idx + 1}`,
        }));
      setInputDevices(ins);
      setOutputDevices(outs);
    } catch {
      /* ignore enumeration errors */
    }
  }, []);

  const stopAllSpeechOutput = useCallback(() => {
    playbackGenerationRef.current += 1;
    ttsAbortRef.current?.abort();
    ttsAbortRef.current = null;
    neuralQueueRef.current = [];
    isPlayingNeuralRef.current = false;

    if (activeNeuralAudioRef.current) {
      try {
        activeNeuralAudioRef.current.pause();
        activeNeuralAudioRef.current.src = '';
      } catch {
        /* ignore */
      }
      activeNeuralAudioRef.current = null;
    }
    if (activeNeuralBlobUrlRef.current) {
      URL.revokeObjectURL(activeNeuralBlobUrlRef.current);
      activeNeuralBlobUrlRef.current = null;
    }

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }, []);

  const stopAllMediaAndTimers = useCallback(() => {
    if (silenceTimerRef.current !== null) {
      window.clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    sseAbortRef.current?.abort();
    sseAbortRef.current = null;

    if (speechRecRef.current) {
      try {
        speechRecRef.current.onend = null;
        speechRecRef.current.onerror = null;
        speechRecRef.current.onresult = null;
        speechRecRef.current.abort?.();
        speechRecRef.current.stop();
      } catch {
        /* ignore */
      }
      speechRecRef.current = null;
    }

    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        /* ignore */
      }
      mediaRecorderRef.current = null;
    }

    stopAllSpeechOutput();

    if (dcRef.current) {
      try {
        dcRef.current.close();
      } catch {
        /* ignore */
      }
      dcRef.current = null;
    }

    if (pcRef.current) {
      try {
        pcRef.current.close();
      } catch {
        /* ignore */
      }
      pcRef.current = null;
    }

    if (remoteAudioElRef.current) {
      remoteAudioElRef.current.srcObject = null;
      remoteAudioElRef.current.remove();
      remoteAudioElRef.current = null;
    }

    if (micStreamRef.current) {
      for (const track of micStreamRef.current.getTracks()) {
        track.stop();
      }
      micStreamRef.current = null;
    }

    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => undefined);
      audioCtxRef.current = null;
      analyserRef.current = null;
    }

    if (outputAudioCtxRef.current) {
      void outputAudioCtxRef.current.close().catch(() => undefined);
      outputAudioCtxRef.current = null;
      outputAnalyserRef.current = null;
    }

    setAudioLevel(0);
    setInterimUserText('');
    pendingUtteranceRef.current = '';
  }, [stopAllSpeechOutput]);

  // Interrupt AWAL immediately (hands-free barge-in or button tap)
  const interrupt = useCallback(() => {
    const sess = activeSessionRef.current;
    if (!sess) return;

    if (sess.engine === 'openai_realtime' && dcRef.current?.readyState === 'open') {
      try {
        dcRef.current.send(JSON.stringify({ type: 'response.cancel' }));
        dcRef.current.send(JSON.stringify({ type: 'output_audio_buffer.clear' }));
      } catch {
        /* ignore */
      }
    } else {
      sseAbortRef.current?.abort();
      sseAbortRef.current = null;
      stopAllSpeechOutput();
    }

    setVoiceState('interrupted');
    window.setTimeout(() => {
      if (!disposedRef.current && stateRef.current === 'interrupted') {
        setVoiceState('listening');
      }
    }, 320);
  }, [setVoiceState, stopAllSpeechOutput]);

  // Fallback natural browser voice playback when cloud neural TTS is unavailable
  const playWithBestBrowserVoice = useCallback((text: string, gen: number): Promise<void> => {
    return new Promise((resolve) => {
      if (
        typeof window === 'undefined' ||
        !('speechSynthesis' in window) ||
        gen !== playbackGenerationRef.current
      ) {
        resolve();
        return;
      }
      try {
        window.speechSynthesis.cancel();
        window.speechSynthesis.resume();
      } catch {
        /* ignore */
      }
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(safetyTimer);
        resolve();
      };
      const safetyTimer = window.setTimeout(
        finish,
        Math.min(18_000, Math.max(4_500, text.length * 110)),
      );
      const utterance = new SpeechSynthesisUtterance(text);
      const best = pickBestBrowserVoice(voicePresetRef.current);
      if (best) {
        utterance.voice = best;
        utterance.lang = best.lang;
        setActiveVoiceLabel(best.name.replace(/Microsoft |Google /i, '').trim());
      }
      utterance.volume = volumeRef.current;
      utterance.rate = 0.98;
      utterance.pitch = 1.0;
      utterance.onend = finish;
      utterance.onerror = finish;
      window.speechSynthesis.speak(utterance);
    });
  }, []);

  // Play a synthesized neural audio blob URL seamlessly through HTMLAudioElement.
  // Only attach Web Audio AnalyserNode when outputAudioCtx is actively running so a suspended
  // mobile AudioContext never mutes native <audio> playback.
  const playNeuralBlobUrl = useCallback(
    (blobUrl: string, gen: number, fallbackText: string): Promise<void> => {
      return new Promise((resolve) => {
        if (gen !== playbackGenerationRef.current || disposedRef.current) {
          URL.revokeObjectURL(blobUrl);
          resolve();
          return;
        }
        const audio = new Audio(blobUrl);
        audio.volume = volumeRef.current;
        activeNeuralAudioRef.current = audio;
        activeNeuralBlobUrlRef.current = blobUrl;

        // Wire output analyzer only when AudioContext is already unlocked and running
        try {
          const outCtx = outputAudioCtxRef.current;
          if (outCtx && outCtx.state === 'running') {
            const analyser = outCtx.createAnalyser();
            analyser.fftSize = 256;
            analyser.smoothingTimeConstant = 0.72;
            const mediaSource = outCtx.createMediaElementSource(audio);
            mediaSource.connect(analyser);
            analyser.connect(outCtx.destination);
            outputAnalyserRef.current = analyser;
          } else {
            outputAnalyserRef.current = null;
          }
        } catch {
          outputAnalyserRef.current = null;
        }

        if (selectedOutputId && 'setSinkId' in audio) {
          void (
            audio as HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> }
          ).setSinkId?.(selectedOutputId);
        }

        let settled = false;
        const cleanupAndResolve = () => {
          if (settled) return;
          settled = true;
          outputAnalyserRef.current = null;
          if (activeNeuralAudioRef.current === audio) {
            activeNeuralAudioRef.current = null;
          }
          if (activeNeuralBlobUrlRef.current === blobUrl) {
            activeNeuralBlobUrlRef.current = null;
          }
          URL.revokeObjectURL(blobUrl);
          resolve();
        };

        audio.onended = cleanupAndResolve;
        audio.onerror = () => {
          cleanupAndResolve();
        };
        audio.play().catch(() => {
          outputAnalyserRef.current = null;
          if (activeNeuralAudioRef.current === audio) {
            activeNeuralAudioRef.current = null;
          }
          if (activeNeuralBlobUrlRef.current === blobUrl) {
            activeNeuralBlobUrlRef.current = null;
          }
          URL.revokeObjectURL(blobUrl);
          // Fall back to browser speechSynthesis if <audio> playback was blocked
          void playWithBestBrowserVoice(fallbackText, gen).then(() => {
            if (!settled) {
              settled = true;
              resolve();
            }
          });
        });
      });
    },
    [playWithBestBrowserVoice, selectedOutputId],
  );

  // Drain prefetched neural audio queue sequentially with near-zero gaps between sentences
  const pumpNeuralAudioQueue = useCallback(async () => {
    if (isPlayingNeuralRef.current) return;
    const gen = playbackGenerationRef.current;
    isPlayingNeuralRef.current = true;

    try {
      while (neuralQueueRef.current.length > 0) {
        if (gen !== playbackGenerationRef.current || disposedRef.current) break;
        const nextItem = neuralQueueRef.current.shift()!;
        const chunk = await nextItem.fetchPromise;

        if (gen !== playbackGenerationRef.current || disposedRef.current) {
          if (chunk?.blobUrl) URL.revokeObjectURL(chunk.blobUrl);
          break;
        }

        setVoiceState('speaking');

        if (chunk?.blobUrl) {
          setActiveVoiceLabel(chunk.voiceLabel);
          await playNeuralBlobUrl(chunk.blobUrl, gen, nextItem.text);
        } else {
          await playWithBestBrowserVoice(nextItem.text, gen);
        }
      }
    } finally {
      isPlayingNeuralRef.current = false;
      if (
        gen === playbackGenerationRef.current &&
        !disposedRef.current &&
        neuralQueueRef.current.length === 0 &&
        !sseAbortRef.current &&
        stateRef.current === 'speaking'
      ) {
        setVoiceState('listening');
      }
    }
  }, [playNeuralBlobUrl, playWithBestBrowserVoice, setVoiceState]);

  // Immediately starts prefetching neural audio for each streamed sentence chunk
  const enqueueSpokenChunk = useCallback(
    (rawChunk: string) => {
      const cleaned = cleanTextForSpeech(rawChunk);
      if (!cleaned) return;

      if (!ttsAbortRef.current) {
        ttsAbortRef.current = new AbortController();
      }
      const signal = ttsAbortRef.current.signal;
      const shouldUseCloud =
        ttsProviderRef.current !== 'browser' && cloudTtsFailedCountRef.current < 2;

      const fetchPromise: Promise<SynthesizedAudioChunk | null> = shouldUseCloud
        ? synthesizeLiveSpeech({
            text: cleaned,
            voice: voicePresetRef.current,
            signal,
          })
            .then((res) => {
              cloudTtsFailedCountRef.current = 0;
              return res;
            })
            .catch((err) => {
              if ((err as { name?: string })?.name !== 'AbortError') {
                cloudTtsFailedCountRef.current += 1;
              }
              return null;
            })
        : Promise.resolve(null);

      neuralQueueRef.current.push({ text: cleaned, fetchPromise });
      void pumpNeuralAudioQueue();
    },
    [pumpNeuralAudioQueue],
  );

  // Send a completed spoken turn in LearnSpace Live mode via /conversations/:id/messages with voiceMode=true
  const sendLearnSpaceLiveTurn = useCallback(
    async (spokenText: string) => {
      const trimmed = spokenText.trim();
      const sess = activeSessionRef.current;
      if (!trimmed || !sess || disposedRef.current) return;

      const userItemId = `live-u-${Date.now()}`;
      const assistantItemId = `live-a-${Date.now()}`;
      const nowIso = new Date().toISOString();

      setInterimUserText('');
      setLiveChoices([]);
      setTranscript((prev) => [
        ...prev,
        { id: userItemId, role: 'user', content: trimmed, isFinal: true, timestamp: nowIso },
        { id: assistantItemId, role: 'assistant', content: '', isFinal: false, timestamp: nowIso },
      ]);
      setVoiceState('processing');

      sseAbortRef.current?.abort();
      const controller = new AbortController();
      sseAbortRef.current = controller;
      let timedOut = false;
      const responseTimeoutId = window.setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, 25_000);

      let sentenceBuffer = '';
      let fullReply = '';

      try {
        const token = getAccessToken();
        const res = await fetch(`${API_BASE_URL}/conversations/${sess.conversationId}/messages`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'text/event-stream',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({
            content: trimmed,
            action: null,
            voiceMode: true,
            ...(sess.selectedDocument?.status === 'ready'
              ? { studyDocumentId: sess.selectedDocument.id }
              : {}),
          }),
          signal: controller.signal,
        });

        if (!res.ok || !res.body) {
          throw new ApiError(res.status || 500, 'STREAM_ERROR', 'Could not reach AWAL right now.');
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let sseBuffer = '';

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          sseBuffer += decoder.decode(value, { stream: true });
          const { events, rest } = parseSseEvents(sseBuffer);
          sseBuffer = rest;

          for (const evt of events) {
            let parsed: Record<string, unknown>;
            try {
              parsed = JSON.parse(evt.data) as Record<string, unknown>;
            } catch {
              continue;
            }

            if (evt.event === 'meta' && Array.isArray(parsed.sources)) {
              const sources = parsed.sources as Array<{ filename: string; section: number }>;
              setTranscript((prev) =>
                prev.map((item) => (item.id === assistantItemId ? { ...item, sources } : item)),
              );
            } else if (evt.event === 'delta' && typeof parsed.text === 'string') {
              fullReply += parsed.text;
              sentenceBuffer += parsed.text;
              setTranscript((prev) =>
                prev.map((item) =>
                  item.id === assistantItemId ? { ...item, content: fullReply } : item,
                ),
              );

              // Extract smooth natural spoken chunks and start prefetching neural audio immediately
              let extracted = extractNextSpeakableChunk(sentenceBuffer);
              while (extracted.chunk) {
                enqueueSpokenChunk(extracted.chunk);
                sentenceBuffer = extracted.rest;
                extracted = extractNextSpeakableChunk(sentenceBuffer);
              }
            } else if (evt.event === 'replace' && typeof parsed.text === 'string') {
              fullReply = parsed.text;
              setTranscript((prev) =>
                prev.map((item) =>
                  item.id === assistantItemId ? { ...item, content: fullReply } : item,
                ),
              );
            } else if (evt.event === 'choices' && Array.isArray(parsed.choices)) {
              const nextChoices = parsed.choices.filter(
                (c): c is string => typeof c === 'string' && c.trim().length > 0,
              );
              if (nextChoices.length >= 2) {
                setLiveChoices(nextChoices.slice(0, 4));
              }
            } else if (evt.event === 'error' && typeof parsed.message === 'string') {
              throw new Error(parsed.message);
            }
          }
        }

        if (sentenceBuffer.trim()) {
          enqueueSpokenChunk(sentenceBuffer);
          sentenceBuffer = '';
        }

        setTranscript((prev) =>
          prev.map((item) => (item.id === assistantItemId ? { ...item, isFinal: true } : item)),
        );
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError' && !timedOut) {
          return;
        }
        setTranscript((prev) => prev.filter((i) => i.id !== assistantItemId || i.content.trim()));
        if (timedOut) {
          setError({
            code: 'network',
            message: 'AWAL took too long to respond.',
            recoverySteps: 'Check your connection or tap Retry.',
          });
          setVoiceState('error');
        } else if (!navigator.onLine) {
          setVoiceState('reconnecting');
        } else {
          setError({
            code: 'network',
            message: err instanceof Error ? err.message : 'Connection interrupted.',
            recoverySteps: 'Check your connection or tap Retry.',
          });
          setVoiceState('error');
        }
      } finally {
        window.clearTimeout(responseTimeoutId);
        if (sseAbortRef.current === controller) {
          sseAbortRef.current = null;
        }
        if (
          !disposedRef.current &&
          !isPlayingNeuralRef.current &&
          neuralQueueRef.current.length === 0 &&
          (stateRef.current === 'processing' || stateRef.current === 'speaking')
        ) {
          setVoiceState('listening');
        }
      }
    },
    [enqueueSpokenChunk, setVoiceState],
  );

  // Web Audio monitor: drives orb + noise-adaptive hands-free barge-in + Firefox fallback VAD
  const startAudioMonitor = useCallback(
    (stream: MediaStream, sess: LiveVoiceSession, useFallbackVadRecorder: boolean) => {
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const ctx = new AudioCtx();
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        analyser.smoothingTimeConstant = 0.8;
        source.connect(analyser);

        audioCtxRef.current = ctx;
        analyserRef.current = analyser;
        const data = new Uint8Array(analyser.frequencyBinCount);

        const tick = () => {
          if (disposedRef.current || !analyserRef.current) return;
          analyserRef.current.getByteTimeDomainData(data);
          let sumSq = 0;
          for (let i = 0; i < data.length; i++) {
            const v = (data[i]! - 128) / 128;
            sumSq += v * v;
          }
          const rms = Math.sqrt(sumSq / data.length);

          // Track rolling ambient noise floor during quiet listening so room fans/traffic don't cut AWAL off
          if (stateRef.current === 'listening' && rms < 0.06 && !mutedRef.current) {
            ambientRmsRef.current = ambientRmsRef.current * 0.96 + rms * 0.04;
          }

          const normalized = mutedRef.current ? 0 : Math.min(1, rms * 5.0);

          // Sample AWAL's real outgoing audio level whenever AWAL is speaking
          let outputLevel = 0;
          if (stateRef.current === 'speaking' && outputAnalyserRef.current) {
            const outData = new Uint8Array(outputAnalyserRef.current.frequencyBinCount);
            outputAnalyserRef.current.getByteTimeDomainData(outData);
            let outSumSq = 0;
            for (let i = 0; i < outData.length; i++) {
              const v = (outData[i]! - 128) / 128;
              outSumSq += v * v;
            }
            outputLevel = Math.min(1, Math.sqrt(outSumSq / outData.length) * 4.4);
          }

          const effectiveLevel =
            stateRef.current === 'speaking'
              ? outputLevel > 0.01
                ? outputLevel
                : Math.max(normalized, 0.22 + Math.abs(Math.sin(performance.now() / 180)) * 0.28)
              : normalized;
          setAudioLevel(effectiveLevel);

          // Noise-adaptive hands-free barge-in during LearnSpace Live speaking
          if (
            sess.engine === 'learnspace_live' &&
            stateRef.current === 'speaking' &&
            !mutedRef.current
          ) {
            const bargeThreshold = Math.max(0.09, ambientRmsRef.current * 2.6);
            if (rms > bargeThreshold) {
              bargeInFramesRef.current += 1;
              if (bargeInFramesRef.current >= 14) {
                bargeInFramesRef.current = 0;
                interrupt();
              }
            } else {
              bargeInFramesRef.current = Math.max(0, bargeInFramesRef.current - 1);
            }
          }

          // Multilingual server VAD segmentation (or Firefox fallback)
          if (
            useFallbackVadRecorder &&
            vadEnabledRef.current &&
            sess.engine === 'learnspace_live' &&
            stateRef.current === 'listening' &&
            !mutedRef.current
          ) {
            const vadThreshold = Math.max(0.045, ambientRmsRef.current * 2.2);
            const speakingNow = rms > vadThreshold;
            if (speakingNow) {
              vadSilenceStartedAtRef.current = null;
              if (!vadHasSpeechRef.current && typeof MediaRecorder !== 'undefined') {
                vadHasSpeechRef.current = true;
                vadSpeechStartedAtRef.current = performance.now();
                vadRecordingChunksRef.current = [];
                const mime = pickSupportedAudioMime();
                const rec = mime
                  ? new MediaRecorder(stream, { mimeType: mime })
                  : new MediaRecorder(stream);
                rec.ondataavailable = (ev) => {
                  if (ev.data.size > 0) vadRecordingChunksRef.current.push(ev.data);
                };
                rec.onstop = async () => {
                  const blob = new Blob(vadRecordingChunksRef.current, {
                    type: mime || 'audio/webm',
                  });
                  const elapsedSecs = Math.max(
                    1,
                    Math.round((performance.now() - vadSpeechStartedAtRef.current) / 1000),
                  );
                  vadRecordingChunksRef.current = [];
                  vadHasSpeechRef.current = false;
                  if (blob.size < 1200 || disposedRef.current) return;
                  setVoiceState('processing');
                  try {
                    const res = await transcribeAudio({
                      blob,
                      mimeType: mime || 'audio/webm',
                      language: 'auto',
                      durationSeconds: elapsedSecs,
                    });
                    vadFailureCountRef.current = 0;
                    if (res.text?.trim()) {
                      void sendLearnSpaceLiveTurn(res.text.trim());
                    } else {
                      setVoiceState('listening');
                    }
                  } catch {
                    vadFailureCountRef.current += 1;
                    // If server transcription repeatedly fails, fall back cleanly to browser speech recognition
                    if (vadFailureCountRef.current >= 2 && startSpeechLoopRef.current?.()) {
                      vadEnabledRef.current = false;
                    }
                    setVoiceState('listening');
                  }
                };
                mediaRecorderRef.current = rec;
                rec.start();
              }
            } else if (vadHasSpeechRef.current) {
              if (vadSilenceStartedAtRef.current === null) {
                vadSilenceStartedAtRef.current = performance.now();
              } else if (performance.now() - vadSilenceStartedAtRef.current > 1500) {
                vadSilenceStartedAtRef.current = null;
                if (mediaRecorderRef.current?.state === 'recording') {
                  mediaRecorderRef.current.stop();
                }
              }
            }
          }

          rafRef.current = window.requestAnimationFrame(tick);
        };

        rafRef.current = window.requestAnimationFrame(tick);
      } catch {
        /* Web Audio optional */
      }
    },
    [interrupt, sendLearnSpaceLiveTurn, setVoiceState],
  );

  // Adaptive silence turn-taking loop (never cuts off slow thinkers, responds fast to complete questions)
  const startSpeechRecognitionLoop = useCallback(() => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return false;

    const rec = new Ctor() as unknown as SpeechRecLike;
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = (typeof navigator !== 'undefined' && navigator.language) || '';

    rec.onresult = (event) => {
      if (mutedRef.current || disposedRef.current) return;
      if (stateRef.current === 'speaking' || stateRef.current === 'processing') {
        interrupt();
      }

      let interim = '';
      let finalChunk = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        const piece = res?.[0]?.transcript ?? '';
        if (res?.isFinal) finalChunk += `${piece} `;
        else interim += piece;
      }

      if (finalChunk.trim()) {
        pendingUtteranceRef.current = `${pendingUtteranceRef.current} ${finalChunk}`.trim();
      }
      const combinedPreview = `${pendingUtteranceRef.current} ${interim}`.trim();
      setInterimUserText(combinedPreview);

      if (silenceTimerRef.current !== null) {
        window.clearTimeout(silenceTimerRef.current);
      }
      if (combinedPreview) {
        const hasInterim = interim.trim().length > 0;
        const hasEndPunctuation = /[?!.]$/.test(combinedPreview);
        const wordCount = combinedPreview.split(/\s+/).filter(Boolean).length;
        // When recognizer already finalized the phrase and no interim speech remains, submit briskly;
        // keep a generous window while interim words are still forming so pauses aren't cut off.
        const waitMs = !hasInterim ? (hasEndPunctuation || wordCount <= 4 ? 350 : 550) : 1400;

        silenceTimerRef.current = window.setTimeout(() => {
          const toSend = (pendingUtteranceRef.current || combinedPreview).trim();
          pendingUtteranceRef.current = '';
          if (
            toSend &&
            !mutedRef.current &&
            (stateRef.current === 'listening' || stateRef.current === 'interrupted')
          ) {
            if (stateRef.current === 'interrupted') {
              setVoiceState('listening');
            }
            void sendLearnSpaceLiveTurn(toSend);
          }
        }, waitMs);
      }
    };

    rec.onerror = (ev) => {
      if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
        setError({
          code: 'permission_denied',
          message: 'Speech recognition permission was denied.',
          recoverySteps: getMicRecoverySteps(),
        });
        setVoiceState('error');
      }
    };

    rec.onend = () => {
      if (
        !disposedRef.current &&
        activeSessionRef.current?.engine === 'learnspace_live' &&
        stateRef.current !== 'disconnected' &&
        stateRef.current !== 'error'
      ) {
        const restartWithRetry = (attempt: number) => {
          window.setTimeout(
            () => {
              if (
                disposedRef.current ||
                speechRecRef.current !== rec ||
                stateRef.current === 'disconnected' ||
                stateRef.current === 'error'
              ) {
                return;
              }
              try {
                rec.start();
              } catch {
                if (attempt < 3) {
                  restartWithRetry(attempt + 1);
                }
              }
            },
            220 * (attempt + 1),
          );
        };
        restartWithRetry(0);
      }
    };

    speechRecRef.current = rec;
    try {
      rec.start();
      return true;
    } catch {
      return false;
    }
  }, [interrupt, sendLearnSpaceLiveTurn, setVoiceState]);

  // OpenAI Realtime WebRTC peer connection & DataChannel
  const connectOpenAiRealtime = useCallback(
    async (sess: LiveVoiceSession, micStream: MediaStream) => {
      if (!sess.realtime) throw new Error('Missing Realtime credentials');

      const pc = new RTCPeerConnection();
      pcRef.current = pc;

      const audioEl = document.createElement('audio');
      audioEl.autoplay = true;
      audioEl.volume = volumeRef.current;
      remoteAudioElRef.current = audioEl;

      if (selectedOutputId && 'setSinkId' in audioEl) {
        void (
          audioEl as HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> }
        ).setSinkId?.(selectedOutputId);
      }

      pc.ontrack = (event) => {
        if (event.streams[0]) {
          audioEl.srcObject = event.streams[0];
          // Connect remote WebRTC speech stream into output AnalyserNode for real orb reactivity
          try {
            const AudioCtx =
              window.AudioContext ||
              (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
            if (!outputAudioCtxRef.current || outputAudioCtxRef.current.state === 'closed') {
              outputAudioCtxRef.current = new AudioCtx();
            }
            const outCtx = outputAudioCtxRef.current;
            const analyser = outCtx.createAnalyser();
            analyser.fftSize = 256;
            analyser.smoothingTimeConstant = 0.72;
            const streamSource = outCtx.createMediaStreamSource(event.streams[0]);
            streamSource.connect(analyser);
            outputAnalyserRef.current = analyser;
          } catch {
            /* ignore optional analyzer error */
          }
        }
      };

      for (const track of micStream.getAudioTracks()) {
        pc.addTrack(track, micStream);
      }

      const dc = pc.createDataChannel('oai-events');
      dcRef.current = dc;

      dc.onmessage = (event) => {
        if (disposedRef.current) return;
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(String(event.data)) as Record<string, unknown>;
        } catch {
          return;
        }

        const type = typeof msg.type === 'string' ? msg.type : '';
        if (type === 'input_audio_buffer.speech_started') {
          if (stateRef.current === 'speaking') {
            setVoiceState('interrupted');
            window.setTimeout(() => {
              if (!disposedRef.current && stateRef.current === 'interrupted') {
                setVoiceState('listening');
              }
            }, 250);
          } else {
            setVoiceState('listening');
          }
        } else if (type === 'input_audio_buffer.speech_stopped') {
          setVoiceState('processing');
        } else if (
          type === 'conversation.item.input_audio_transcription.completed' &&
          typeof msg.transcript === 'string'
        ) {
          const text = msg.transcript.trim();
          if (text) {
            realtimeUnsavedTurnsRef.current.push({ role: 'user', content: text });
            setTranscript((prev) => [
              ...prev,
              {
                id: `rt-u-${Date.now()}`,
                role: 'user',
                content: text,
                isFinal: true,
                timestamp: new Date().toISOString(),
              },
            ]);
          }
        } else if (type === 'response.audio_transcript.delta' && typeof msg.delta === 'string') {
          setVoiceState('speaking');
          const delta = msg.delta;
          if (!activeAssistantItemIdRef.current) {
            const newId = `rt-a-${Date.now()}`;
            activeAssistantItemIdRef.current = newId;
            setTranscript((prev) => [
              ...prev,
              {
                id: newId,
                role: 'assistant',
                content: delta,
                isFinal: false,
                timestamp: new Date().toISOString(),
              },
            ]);
          } else {
            const id = activeAssistantItemIdRef.current;
            setTranscript((prev) =>
              prev.map((item) =>
                item.id === id ? { ...item, content: item.content + delta } : item,
              ),
            );
          }
        } else if (type === 'response.audio_transcript.done') {
          const finalText = typeof msg.transcript === 'string' ? msg.transcript.trim() : '';
          const id = activeAssistantItemIdRef.current;
          activeAssistantItemIdRef.current = null;
          if (finalText) {
            realtimeUnsavedTurnsRef.current.push({ role: 'assistant', content: finalText });
            if (id) {
              setTranscript((prev) =>
                prev.map((item) =>
                  item.id === id ? { ...item, content: finalText, isFinal: true } : item,
                ),
              );
            }
          }
        } else if (type === 'response.done') {
          if (stateRef.current !== 'interrupted') {
            setVoiceState('listening');
          }
        } else if (
          type === 'response.function_call_arguments.done' &&
          msg.name === 'get_document_context' &&
          typeof msg.call_id === 'string' &&
          sess.selectedDocument
        ) {
          const callId = msg.call_id;
          let query = '';
          try {
            const parsedArgs = JSON.parse(String(msg.arguments ?? '{}')) as { query?: string };
            query = parsedArgs.query ?? '';
          } catch {
            query = '';
          }
          void (async () => {
            try {
              const ctx = await fetchLiveDocumentContext({
                studyDocumentId: sess.selectedDocument!.id,
                query: query || sess.selectedDocument!.title,
              });
              if (dc.readyState === 'open') {
                dc.send(
                  JSON.stringify({
                    type: 'conversation.item.create',
                    item: {
                      type: 'function_call_output',
                      call_id: callId,
                      output: ctx.summaryText,
                    },
                  }),
                );
                dc.send(JSON.stringify({ type: 'response.create' }));
              }
            } catch {
              if (dc.readyState === 'open') {
                dc.send(
                  JSON.stringify({
                    type: 'conversation.item.create',
                    item: {
                      type: 'function_call_output',
                      call_id: callId,
                      output: 'Could not retrieve document text right now.',
                    },
                  }),
                );
                dc.send(JSON.stringify({ type: 'response.create' }));
              }
            }
          })();
        }
      };

      pc.oniceconnectionstatechange = () => {
        if (disposedRef.current) return;
        if (pc.iceConnectionState === 'disconnected') {
          setVoiceState('reconnecting');
        } else if (pc.iceConnectionState === 'connected' || pc.iceConnectionState === 'completed') {
          if (stateRef.current === 'reconnecting' || stateRef.current === 'connecting') {
            setVoiceState('listening');
          }
        } else if (pc.iceConnectionState === 'failed') {
          setError({
            code: 'network',
            message: 'Voice connection was lost.',
            recoverySteps: 'Check your internet connection and tap Reconnect.',
          });
          setVoiceState('error');
        }
      };

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);

      const sdpResponse = await fetch(sess.realtime.webrtcUrl, {
        method: 'POST',
        body: offer.sdp,
        headers: {
          Authorization: `Bearer ${sess.realtime.clientSecret}`,
          'Content-Type': 'application/sdp',
        },
      });
      if (!sdpResponse.ok) {
        throw new Error('Could not complete WebRTC audio handshake.');
      }

      const answerSdp = await sdpResponse.text();
      await pc.setRemoteDescription({ type: 'answer', sdp: answerSdp });
      setActiveVoiceLabel(`Realtime (${sess.realtime.voice})`);
      setVoiceState('listening');
    },
    [selectedOutputId, setVoiceState],
  );

  // Start AWAL Live session
  const start = useCallback(async () => {
    setError(null);
    disposedRef.current = false;
    cloudTtsFailedCountRef.current = 0;

    if (typeof window !== 'undefined' && !window.isSecureContext) {
      setError({
        code: 'insecure_context',
        message: 'Microphone access requires a secure HTTPS connection.',
        recoverySteps: 'Open LearnSpace over HTTPS to use AWAL Live voice.',
      });
      setVoiceState('error');
      return;
    }

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setError({
        code: 'unsupported',
        message: 'Live microphone capture is not supported in this browser.',
        recoverySteps: 'Try Chrome, Safari, or Edge on desktop or mobile.',
      });
      setVoiceState('error');
      return;
    }

    // Warm up browser voice list and unlock AudioContext synchronously inside user gesture
    if (typeof window !== 'undefined') {
      if ('speechSynthesis' in window) {
        window.speechSynthesis.getVoices();
      }
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) {
          if (!outputAudioCtxRef.current || outputAudioCtxRef.current.state === 'closed') {
            outputAudioCtxRef.current = new AudioCtx();
          }
          if (outputAudioCtxRef.current.state === 'suspended') {
            void outputAudioCtxRef.current.resume().catch(() => undefined);
          }
        }
      } catch {
        /* AudioContext optional */
      }
    }

    setVoiceState('connecting');
    stopAllMediaAndTimers();

    let micStream: MediaStream;
    try {
      micStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          ...(selectedInputId ? { deviceId: { exact: selectedInputId } } : {}),
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      micStreamRef.current = micStream;
      void refreshDevices();
    } catch (err) {
      setError(classifyMicError(err));
      setVoiceState('error');
      return;
    }

    let sess: LiveVoiceSession;
    try {
      sess = await createLiveVoiceSession({
        conversationId,
        studyDocumentId,
        courseId,
        voice: voicePresetRef.current,
      });
      activeSessionRef.current = sess;
      ttsProviderRef.current = sess.ttsProvider;
      setTtsProvider(sess.ttsProvider);
      setSessionInfo(sess);
      setEngine(sess.engine);
      startedAtRef.current = Date.now();
      setElapsedSeconds(0);
      onConversationResolvedRef.current?.(sess.conversationId);
    } catch (err) {
      stopAllMediaAndTimers();
      setError({
        code: 'server_error',
        message:
          err instanceof ApiError
            ? err.message
            : 'Could not start AWAL Live voice session right now.',
        recoverySteps: 'Please try again in a moment or continue in text chat.',
      });
      setVoiceState('error');
      return;
    }

    try {
      if (sess.engine === 'openai_realtime') {
        startAudioMonitor(micStream, sess, false);
        await connectOpenAiRealtime(sess, micStream);
      } else {
        // Prefer instant local SpeechRecognition whenever the browser supports it (Chrome/Edge/Safari)
        // so turn-taking has zero upload latency; use MediaRecorder server VAD on browsers without SpeechRecognition.
        startSpeechLoopRef.current = startSpeechRecognitionLoop;
        vadFailureCountRef.current = 0;
        const speechStarted = startSpeechRecognitionLoop();
        const useServerVad =
          !speechStarted && sess.serverTranscribeAvailable && typeof MediaRecorder !== 'undefined';
        vadEnabledRef.current = useServerVad;
        if (!speechStarted && !useServerVad) {
          stopAllMediaAndTimers();
          setError({
            code: 'unsupported',
            message: 'Live speech recognition is not supported in this browser.',
            recoverySteps: 'Use Chrome, Edge, or Safari, or configure server transcription.',
          });
          setVoiceState('error');
          return;
        }
        startAudioMonitor(micStream, sess, useServerVad);
        setVoiceState('listening');
      }
    } catch (err) {
      stopAllMediaAndTimers();
      setError({
        code: 'network',
        message: err instanceof Error ? err.message : 'Failed to connect live audio.',
        recoverySteps: 'Check your internet connection and tap Retry.',
      });
      setVoiceState('error');
    }
  }, [
    connectOpenAiRealtime,
    conversationId,
    courseId,
    refreshDevices,
    selectedInputId,
    setVoiceState,
    startAudioMonitor,
    startSpeechRecognitionLoop,
    stopAllMediaAndTimers,
    studyDocumentId,
  ]);

  const endSession = useCallback(async (): Promise<string | null> => {
    const sess = activeSessionRef.current;
    const elapsed =
      startedAtRef.current > 0
        ? Math.max(1, Math.round((Date.now() - startedAtRef.current) / 1000))
        : 0;

    disposedRef.current = true;
    stopAllMediaAndTimers();
    setVoiceState('disconnected');
    activeSessionRef.current = null;

    if (sess) {
      const unsaved = realtimeUnsavedTurnsRef.current.splice(0);
      if (sess.engine === 'openai_realtime' && (unsaved.length > 0 || elapsed > 0)) {
        await saveLiveVoiceTranscript({
          conversationId: sess.conversationId,
          engine: sess.engine,
          durationSeconds: elapsed,
          turns: unsaved,
        }).catch(() => undefined);
      }
      onSessionSavedRef.current?.(sess.conversationId);
      return sess.conversationId;
    }
    return conversationId;
  }, [conversationId, setVoiceState, stopAllMediaAndTimers]);

  const toggleMute = useCallback(() => {
    const next = !mutedRef.current;
    mutedRef.current = next;
    setMuted(next);
    if (micStreamRef.current) {
      for (const track of micStreamRef.current.getAudioTracks()) {
        track.enabled = !next;
      }
    }
  }, []);

  const setVolume = useCallback((nextVol: number) => {
    const clamped = Math.max(0, Math.min(1, nextVol));
    volumeRef.current = clamped;
    setVolumeState(clamped);
    if (remoteAudioElRef.current) {
      remoteAudioElRef.current.volume = clamped;
    }
    if (activeNeuralAudioRef.current) {
      activeNeuralAudioRef.current.volume = clamped;
    }
  }, []);

  const setOutputDevice = useCallback(async (deviceId: string) => {
    setSelectedOutputId(deviceId);
    for (const el of [remoteAudioElRef.current, activeNeuralAudioRef.current]) {
      const target = el as
        (HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> }) | null;
      if (target && typeof target.setSinkId === 'function') {
        await target.setSinkId(deviceId).catch(() => undefined);
      }
    }
  }, []);

  useEffect(() => {
    if (state === 'disconnected' || state === 'error' || state === 'connecting' || !sessionInfo) {
      return;
    }
    const timer = window.setInterval(() => {
      const secs = Math.floor((Date.now() - startedAtRef.current) / 1000);
      setElapsedSeconds(secs);
      if (secs >= sessionInfo.maxDurationSeconds) {
        void endSession();
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [endSession, sessionInfo, state]);

  useEffect(() => {
    const handleOffline = () => {
      if (stateRef.current !== 'disconnected' && stateRef.current !== 'error') {
        setVoiceState('reconnecting');
      }
    };
    const handleOnline = () => {
      if (stateRef.current === 'reconnecting') {
        if (activeSessionRef.current?.engine === 'learnspace_live') {
          setVoiceState('listening');
        } else {
          void start();
        }
      }
    };
    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);
    return () => {
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
    };
  }, [setVoiceState, start]);

  useEffect(() => {
    const handlePageHide = () => {
      stopAllMediaAndTimers();
    };
    window.addEventListener('pagehide', handlePageHide);
    return () => {
      window.removeEventListener('pagehide', handlePageHide);
      disposedRef.current = true;
      stopAllMediaAndTimers();
    };
  }, [stopAllMediaAndTimers]);

  const selectLiveChoice = useCallback(
    (choice: string) => {
      const trimmed = choice.trim();
      if (!trimmed) return;
      setLiveChoices([]);
      if (activeSessionRef.current?.engine === 'learnspace_live') {
        void sendLearnSpaceLiveTurn(trimmed);
      }
    },
    [sendLearnSpaceLiveTurn],
  );

  return {
    state,
    engine,
    ttsProvider,
    activeVoiceLabel,
    voicePreset,
    setVoicePreset,
    sessionInfo,
    transcript,
    interimUserText,
    liveChoices,
    muted,
    volume,
    audioLevel,
    elapsedSeconds,
    error,
    inputDevices,
    outputDevices,
    selectedInputId,
    selectedOutputId,
    setSelectedInputId,
    setOutputDevice,
    start,
    endSession,
    toggleMute,
    setVolume,
    interrupt,
    selectLiveChoice,
  };
}
