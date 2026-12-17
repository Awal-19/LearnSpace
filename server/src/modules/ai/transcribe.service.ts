import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { unlink, writeFile, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import * as grpc from '@grpc/grpc-js';
import * as protoLoader from '@grpc/proto-loader';
import type { PrismaClient } from '@prisma/client';
import type { Env } from '../../config/env';
import { AppError } from '../../lib/errors';
import type { createLogger } from '../../lib/logger';
import { acquireAiConcurrency, enforceAiQuota } from './aiQuota';

type Logger = ReturnType<typeof createLogger>;

const execFileAsync = promisify(execFile);

export const MAX_AUDIO_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_AUDIO_DURATION_SECONDS = 120; // 2 minutes
const ESTIMATED_STT_USD_PER_MINUTE = 0.006;

export type DetectedAudioMime =
  'audio/webm' | 'audio/mp4' | 'audio/ogg' | 'audio/wav' | 'audio/mpeg';

/**
 * Inspects file magic bytes to verify the upload is genuine audio and not a spoofed file.
 */
export function detectAudioMime(buffer: Buffer): DetectedAudioMime | null {
  if (buffer.length < 12) return null;

  // WebM / Matroska EBML header: 1A 45 DF A3
  if (buffer[0] === 0x1a && buffer[1] === 0x45 && buffer[2] === 0xdf && buffer[3] === 0xa3) {
    return 'audio/webm';
  }
  // Ogg container: "OggS"
  if (buffer.subarray(0, 4).toString('ascii') === 'OggS') {
    return 'audio/ogg';
  }
  // WAV RIFF....WAVE
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WAVE'
  ) {
    return 'audio/wav';
  }
  // MP4 / M4A ISO Base Media: ....ftyp
  if (buffer.subarray(4, 8).toString('ascii') === 'ftyp') {
    return 'audio/mp4';
  }
  // MP3 ID3 tag or MPEG frame sync
  if (
    buffer.subarray(0, 3).toString('ascii') === 'ID3' ||
    (buffer[0] === 0xff && (buffer[1]! & 0xe0) === 0xe0)
  ) {
    return 'audio/mpeg';
  }
  return null;
}

function extFromDetectedMime(mime: DetectedAudioMime): string {
  switch (mime) {
    case 'audio/mp4':
      return 'm4a';
    case 'audio/ogg':
      return 'ogg';
    case 'audio/wav':
      return 'wav';
    case 'audio/mpeg':
      return 'mp3';
    default:
      return 'webm';
  }
}

export interface ConvertedAudio {
  wavBuffer: Buffer;
  durationSeconds: number;
}

/**
 * Converts uploaded browser audio (webm/mp4/ogg/mp3/wav) into 16-bit mono 16kHz PCM WAV
 * using ffmpeg in a temporary file pair that is always deleted immediately in finally.
 */
export async function convertAudioToWav16kMono(
  buffer: Buffer,
  detectedMime: DetectedAudioMime,
): Promise<ConvertedAudio> {
  const id = randomUUID();
  const inPath = join(tmpdir(), `ls-stt-in-${id}.${extFromDetectedMime(detectedMime)}`);
  const outPath = join(tmpdir(), `ls-stt-out-${id}.wav`);

  try {
    await writeFile(inPath, buffer);
    await execFileAsync(
      'ffmpeg',
      ['-y', '-i', inPath, '-vn', '-acodec', 'pcm_s16le', '-ac', '1', '-ar', '16000', outPath],
      { timeout: 25_000 },
    );
    const wavBuffer = await readFile(outPath);
    if (wavBuffer.length <= 44) {
      throw new AppError('VALIDATION_ERROR', 'Audio recording appears to be empty.');
    }
    const pcmBytes = wavBuffer.length - 44;
    const durationSeconds = Math.max(1, Math.round(pcmBytes / (16_000 * 2)));
    return { wavBuffer, durationSeconds };
  } catch (err) {
    if (err instanceof AppError) throw err;
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code === 'ENOENT') {
      throw new AppError(
        'AI_UNAVAILABLE',
        'Audio transcoding is unavailable on this server right now.',
      );
    }
    throw new AppError('VALIDATION_ERROR', 'Could not decode the uploaded audio recording.');
  } finally {
    await Promise.all([
      unlink(inPath).catch(() => undefined),
      unlink(outPath).catch(() => undefined),
    ]);
  }
}

function resolveRivaProtoPath(): string {
  const candidates = [
    join(__dirname, 'riva_asr.proto'),
    resolve(process.cwd(), 'src/modules/ai/riva_asr.proto'),
    resolve(process.cwd(), 'server/src/modules/ai/riva_asr.proto'),
  ];
  const found = candidates.find((p) => existsSync(p));
  if (!found) {
    throw new Error('riva_asr.proto not found');
  }
  return found;
}

interface RivaProtoStub {
  nvidia: {
    riva: {
      asr: {
        RivaSpeechRecognition: new (
          address: string,
          creds: grpc.ChannelCredentials,
        ) => {
          close?: () => void;
          Recognize: (
            req: unknown,
            metadata: grpc.Metadata,
            options: { deadline: Date },
            cb: (
              err: grpc.ServiceError | null,
              res?: {
                results?: Array<{ alternatives?: Array<{ transcript?: string }> }>;
              },
            ) => void,
          ) => void;
        };
      };
    };
  };
}

let cachedRivaClientCtor: RivaProtoStub['nvidia']['riva']['asr']['RivaSpeechRecognition'] | null =
  null;

function getRivaClientCtor() {
  if (cachedRivaClientCtor) return cachedRivaClientCtor;
  const packageDef = protoLoader.loadSync(resolveRivaProtoPath(), {
    keepCase: true,
    longs: String,
    enums: String,
    defaults: true,
    oneofs: true,
  });
  const loaded = grpc.loadPackageDefinition(packageDef) as unknown as RivaProtoStub;
  cachedRivaClientCtor = loaded.nvidia.riva.asr.RivaSpeechRecognition;
  return cachedRivaClientCtor;
}

export type ConcreteSttProvider = 'nvidia_riva' | 'openai_http' | 'gemini';

export interface ProviderTranscriptionOutput {
  text: string;
  detectedLanguage: string | null;
}

const LANGUAGE_NAME_TO_CODE: Record<string, string> = {
  english: 'en',
  french: 'fr',
  spanish: 'es',
  german: 'de',
  portuguese: 'pt',
  arabic: 'ar',
  chinese: 'zh',
  mandarin: 'zh',
  cantonese: 'zh',
  twi: 'tw',
  akan: 'ak',
  fante: 'ak',
  asante: 'tw',
  ewe: 'ee',
  ga: 'gaa',
  yoruba: 'yo',
  hausa: 'ha',
  igbo: 'ig',
  swahili: 'sw',
  italian: 'it',
  dutch: 'nl',
  russian: 'ru',
  japanese: 'ja',
  korean: 'ko',
  hindi: 'hi',
  turkish: 'tr',
  polish: 'pl',
  vietnamese: 'vi',
  indonesian: 'id',
};

/**
 * Normalizes a provider-reported language identifier (ISO-639-1, BCP-47, or Whisper language name)
 * into a clean short code. Returns `null` if unknown, auto, or unrecognisable so callers never
 * fabricate a detected language.
 */
export function normalizeDetectedLanguage(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();
  if (
    lower === 'auto' ||
    lower === 'unknown' ||
    lower === 'und' ||
    lower === 'none' ||
    lower === 'n/a'
  ) {
    return null;
  }
  if (LANGUAGE_NAME_TO_CODE[lower]) {
    return LANGUAGE_NAME_TO_CODE[lower]!;
  }
  const normalizedBcp = lower.replace(/_/g, '-');
  if (/^[a-z]{2,3}(?:-[a-z0-9]{2,8})?$/.test(normalizedBcp)) {
    const [primary, region] = normalizedBcp.split('-');
    return region ? `${primary}-${region.toUpperCase()}` : primary!;
  }
  return null;
}

export function isAutoLanguage(language: string | undefined): boolean {
  if (!language) return true;
  const lower = language.trim().toLowerCase();
  return lower === '' || lower === 'auto';
}

export function resolveSttProviderOrder(env: Env, language: string): ConcreteSttProvider[] {
  const hasGemini = Boolean(env.GEMINI_API_KEY);
  const hasOpenAiHttp = Boolean(env.STT_HTTP_URL && env.STT_HTTP_API_KEY);
  const hasNvidia = Boolean(env.NVIDIA_API_KEY);
  const isConfigured = (p: ConcreteSttProvider): boolean =>
    p === 'gemini' ? hasGemini : p === 'openai_http' ? hasOpenAiHttp : hasNvidia;

  const autoLang = isAutoLanguage(language);

  // Automatic multilingual detection prefers Gemini 2.0 Flash (supports 100+ languages including
  // Twi/Akan and code-switching without ffmpeg) -> OpenAI/Whisper HTTP (99 languages) -> NVIDIA Riva.
  let preferred: ConcreteSttProvider[];
  if (env.STT_PROVIDER === 'auto' || (autoLang && env.STT_PROVIDER === 'nvidia_riva')) {
    preferred = ['gemini', 'openai_http', 'nvidia_riva'];
  } else if (env.STT_PROVIDER === 'gemini') {
    preferred = ['gemini', 'openai_http', 'nvidia_riva'];
  } else if (env.STT_PROVIDER === 'openai_http') {
    preferred = ['openai_http', 'gemini', 'nvidia_riva'];
  } else {
    preferred = ['nvidia_riva', 'gemini', 'openai_http'];
  }

  const configured = preferred.filter(isConfigured);
  return configured.length > 0 ? configured : [preferred[0]!];
}

async function transcribeViaNvidiaRiva(params: {
  env: Env;
  wavBuffer: Buffer;
  language: string;
  hints: string[];
}): Promise<ProviderTranscriptionOutput> {
  if (!params.env.NVIDIA_API_KEY) {
    throw new AppError('AI_UNAVAILABLE', 'Voice transcription is not configured on the server.');
  }
  const ClientCtor = getRivaClientCtor();
  const client = new ClientCtor(params.env.NVIDIA_ASR_GRPC_URL, grpc.credentials.createSsl());

  const metadata = new grpc.Metadata();
  metadata.set('function-id', params.env.NVIDIA_ASR_FUNCTION_ID);
  metadata.set('authorization', `Bearer ${params.env.NVIDIA_API_KEY}`);

  // Strip 44-byte WAV header for raw LINEAR_PCM payload expected by Riva
  const pcmAudio =
    params.wavBuffer.length > 44 && params.wavBuffer.subarray(0, 4).toString('ascii') === 'RIFF'
      ? params.wavBuffer.subarray(44)
      : params.wavBuffer;

  const speechContexts =
    params.hints.length > 0 ? [{ phrases: params.hints.slice(0, 25), boost: 10 }] : [];

  const rivaLang =
    isAutoLanguage(params.language) || params.language.toLowerCase().startsWith('en')
      ? 'en-US'
      : params.language;

  const transcript = await new Promise<string>((resolvePromise, rejectPromise) => {
    const deadline = new Date(Date.now() + 30_000);
    client.Recognize(
      {
        config: {
          encoding: 'LINEAR_PCM',
          sample_rate_hertz: 16000,
          audio_channel_count: 1,
          language_code: rivaLang,
          max_alternatives: 1,
          enable_automatic_punctuation: true,
          enable_word_time_offsets: false,
          speech_contexts: speechContexts,
        },
        audio: pcmAudio,
      },
      metadata,
      { deadline },
      (err, response) => {
        client.close?.();
        if (err) {
          rejectPromise(err);
          return;
        }
        const joined = (response?.results ?? [])
          .map((r) => r.alternatives?.[0]?.transcript ?? '')
          .join(' ')
          .trim();
        resolvePromise(joined);
      },
    );
  });

  // NVIDIA Riva Parakeet does not perform automatic multilingual detection
  return { text: transcript, detectedLanguage: null };
}

async function transcribeViaOpenAiHttp(params: {
  env: Env;
  wavBuffer: Buffer;
  language: string;
  hints: string[];
}): Promise<ProviderTranscriptionOutput> {
  if (!params.env.STT_HTTP_URL || !params.env.STT_HTTP_API_KEY) {
    throw new AppError('AI_UNAVAILABLE', 'HTTP transcription provider is not configured.');
  }
  const autoLang = isAutoLanguage(params.language);
  const form = new FormData();
  form.append(
    'file',
    new Blob([new Uint8Array(params.wavBuffer)], { type: 'audio/wav' }),
    'audio.wav',
  );
  form.append('model', params.env.STT_HTTP_MODEL);
  if (autoLang) {
    // Omit `language` so Whisper automatically detects the spoken language and returns it.
    form.append('response_format', 'verbose_json');
  } else {
    const iso = params.language.split('-')[0];
    if (iso) form.append('language', iso);
  }
  if (params.hints.length > 0) {
    form.append('prompt', `Academic terms: ${params.hints.slice(0, 20).join(', ')}`);
  }

  const res = await fetch(params.env.STT_HTTP_URL, {
    method: 'POST',
    headers: { Authorization: `Bearer ${params.env.STT_HTTP_API_KEY}` },
    body: form,
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) {
    throw new AppError('AI_UNAVAILABLE', 'Transcription provider returned an error.');
  }
  const data = (await res.json()) as { text?: string; language?: string };
  return {
    text: (data.text ?? '').trim(),
    detectedLanguage: normalizeDetectedLanguage(data.language),
  };
}

export function parseGeminiTranscriptionResponse(raw: string): ProviderTranscriptionOutput {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { text: '', detectedLanguage: null };
  }
  const cleaned = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    const parsed = JSON.parse(cleaned) as { text?: unknown; language?: unknown };
    if (typeof parsed?.text === 'string') {
      return {
        text: parsed.text.trim(),
        detectedLanguage: normalizeDetectedLanguage(parsed.language),
      };
    }
  } catch {
    // Fall back to raw transcript text if Gemini did not return JSON
  }
  return { text: trimmed, detectedLanguage: null };
}

async function transcribeViaGemini(params: {
  env: Env;
  audioBuffer: Buffer;
  mimeType: string;
  language: string;
  hints: string[];
}): Promise<ProviderTranscriptionOutput> {
  if (!params.env.GEMINI_API_KEY) {
    throw new AppError('AI_UNAVAILABLE', 'Gemini transcription provider is not configured.');
  }
  const hintLine =
    params.hints.length > 0
      ? ` Optional academic vocabulary hints: ${params.hints.slice(0, 20).join(', ')}.`
      : '';
  const langInstruction = isAutoLanguage(params.language)
    ? 'Automatically detect the spoken language(s) in this audio (for example English, French, Spanish, German, Portuguese, Arabic, Chinese, Twi/Akan, or any other language, including mixed/code-switched speech).'
    : `Detect the spoken language(s) in this audio (likely ${params.language}, but follow whatever language is actually spoken).`;

  const prompt =
    [
      langInstruction,
      'Transcribe the speech verbatim in the EXACT language(s) spoken, using natural punctuation.',
      'NEVER translate the speech into English or any other language.',
      'Preserve code-switching and mixed languages accurately.',
      'If the audio contains only silence or unintelligible noise, return an empty string for text and "unknown" for language.',
      'Return ONLY a JSON object with keys "text" (string) and "language" (ISO 639-1 or BCP-47 code of the primary spoken language, e.g. "en", "fr", "es", "de", "pt", "ar", "zh", "tw", or "unknown").',
    ].join(' ') + hintLine;

  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(params.env.GEMINI_API_KEY)}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      generationConfig: {
        temperature: 0,
        responseMimeType: 'application/json',
      },
      contents: [
        {
          parts: [
            { text: prompt },
            {
              inlineData: {
                mimeType: params.mimeType,
                data: params.audioBuffer.toString('base64'),
              },
            },
          ],
        },
      ],
    }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) {
    throw new AppError('AI_UNAVAILABLE', 'Gemini transcription failed.');
  }
  const json = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const raw = json.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
  return parseGeminiTranscriptionResponse(raw);
}

export interface TranscribeServiceDeps {
  prisma: PrismaClient;
  env: Env;
  logger: Logger;
  convertAudio?: (buffer: Buffer, mime: DetectedAudioMime) => Promise<ConvertedAudio>;
  providerOverride?: (params: {
    provider: Env['STT_PROVIDER'];
    wavBuffer: Buffer;
    rawBuffer: Buffer;
    detectedMime: DetectedAudioMime;
    language: string;
    hints: string[];
  }) => Promise<string | ProviderTranscriptionOutput>;
}

export interface TranscribeResult {
  text: string;
  language: string;
  detectedLanguage?: string;
  duration: number;
}

export function createTranscribeService(deps: TranscribeServiceDeps) {
  const { prisma, env, logger } = deps;
  const convertAudio = deps.convertAudio ?? convertAudioToWav16kMono;

  return {
    async transcribe(params: {
      userId: string;
      buffer: Buffer;
      reportedDuration?: number;
      language?: string;
      hints?: string[];
    }): Promise<TranscribeResult> {
      const { userId, buffer, reportedDuration } = params;
      if (!buffer || buffer.length === 0) {
        throw new AppError('VALIDATION_ERROR', 'Audio file is required.');
      }
      if (buffer.length > MAX_AUDIO_BYTES) {
        throw new AppError('PAYLOAD_TOO_LARGE', 'Audio recording must be 10 MB or smaller.');
      }
      if (
        typeof reportedDuration === 'number' &&
        Number.isFinite(reportedDuration) &&
        reportedDuration > MAX_AUDIO_DURATION_SECONDS
      ) {
        throw new AppError('VALIDATION_ERROR', 'Audio recording exceeds the 2-minute limit.');
      }

      const detectedMime = detectAudioMime(buffer);
      if (!detectedMime) {
        throw new AppError(
          'UNSUPPORTED_MEDIA_TYPE',
          'Unsupported audio format. Please record WebM, MP4, OGG, WAV, or MP3 audio.',
        );
      }

      const releaseConcurrency = acquireAiConcurrency(userId);
      const startedAt = Date.now();
      const rawLanguage = (params.language ?? '').trim();
      const language = (rawLanguage || 'auto').slice(0, 16);
      const hints = (params.hints ?? [])
        .map((h) => h.trim())
        .filter((h) => h.length > 0 && h.length <= 60)
        .slice(0, 25);

      try {
        await enforceAiQuota(prisma, userId, env.AI_DAILY_TOKEN_LIMIT ?? null);

        // Enforce dedicated per-user daily transcription quota
        const now = new Date();
        const dayStart = new Date(
          Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
        );
        const maybePrisma = prisma as unknown as {
          usageEvent?: {
            count?: (args: unknown) => Promise<number>;
            aggregate?: (args: unknown) => Promise<{ _sum?: { costUsd?: number | null } }>;
            create?: (args: unknown) => Promise<unknown>;
          };
          aiUsageDaily?: {
            upsert?: (args: unknown) => Promise<unknown>;
          };
        };

        if (maybePrisma.usageEvent?.count) {
          const todayCount = await maybePrisma.usageEvent
            .count({
              where: {
                userId,
                route: '/api/v1/ai/transcribe',
                createdAt: { gte: dayStart },
              },
            })
            .catch(() => 0);
          if (todayCount >= env.AI_DAILY_TRANSCRIPTION_LIMIT) {
            throw new AppError(
              'RATE_LIMITED',
              `Daily voice transcription limit (${env.AI_DAILY_TRANSCRIPTION_LIMIT}) reached. Please type or use browser dictation.`,
            );
          }
        }

        let convertedCache: ConvertedAudio | null = null;
        const ensureConvertedWav = async (): Promise<ConvertedAudio> => {
          if (!convertedCache) {
            convertedCache = await convertAudio(buffer, detectedMime);
            if (convertedCache.durationSeconds > MAX_AUDIO_DURATION_SECONDS) {
              throw new AppError(
                'VALIDATION_ERROR',
                'Audio recording is longer than the 2-minute maximum.',
              );
            }
          }
          return convertedCache;
        };

        let text = '';
        let detectedLanguage: string | null = null;
        let activeProvider: ConcreteSttProvider = 'gemini';
        let durationSeconds =
          typeof reportedDuration === 'number' &&
          Number.isFinite(reportedDuration) &&
          reportedDuration > 0
            ? Math.max(1, Math.min(MAX_AUDIO_DURATION_SECONDS, Math.round(reportedDuration)))
            : Math.max(1, Math.min(MAX_AUDIO_DURATION_SECONDS, Math.round(buffer.length / 8_000)));

        if (deps.providerOverride) {
          const converted = await ensureConvertedWav();
          durationSeconds = converted.durationSeconds;
          const overrideRes = await deps.providerOverride({
            provider: env.STT_PROVIDER,
            wavBuffer: converted.wavBuffer,
            rawBuffer: buffer,
            detectedMime,
            language,
            hints,
          });
          if (typeof overrideRes === 'string') {
            text = overrideRes;
          } else {
            text = overrideRes.text;
            detectedLanguage = normalizeDetectedLanguage(overrideRes.detectedLanguage);
          }
          activeProvider = env.STT_PROVIDER === 'auto' ? 'gemini' : env.STT_PROVIDER;
        } else {
          // If a custom convertAudio hook was injected (e.g. tests), validate duration up front.
          if (deps.convertAudio) {
            const converted = await ensureConvertedWav();
            durationSeconds = converted.durationSeconds;
          }

          const providerOrder = resolveSttProviderOrder(env, language);
          let lastError: unknown = null;
          let succeeded = false;

          for (const provider of providerOrder) {
            try {
              activeProvider = provider;
              if (provider === 'gemini') {
                const res = await transcribeViaGemini({
                  env,
                  audioBuffer: buffer,
                  mimeType: detectedMime,
                  language,
                  hints,
                });
                text = res.text;
                detectedLanguage = res.detectedLanguage;
              } else {
                const converted = await ensureConvertedWav();
                durationSeconds = converted.durationSeconds;
                const res =
                  provider === 'openai_http'
                    ? await transcribeViaOpenAiHttp({
                        env,
                        wavBuffer: converted.wavBuffer,
                        language,
                        hints,
                      })
                    : await transcribeViaNvidiaRiva({
                        env,
                        wavBuffer: converted.wavBuffer,
                        language,
                        hints,
                      });
                text = res.text;
                detectedLanguage = res.detectedLanguage;
              }
              succeeded = true;
              break;
            } catch (providerErr) {
              if (providerErr instanceof AppError && providerErr.code === 'VALIDATION_ERROR') {
                throw providerErr;
              }
              lastError = providerErr;
              logger.warn(
                { err: providerErr, provider, fallbackRemaining: providerOrder.length > 1 },
                'Voice transcription attempt failed',
              );
            }
          }

          if (!succeeded) {
            throw lastError ?? new AppError('AI_UNAVAILABLE', 'Voice transcription failed.');
          }
        }

        const modelLabel =
          activeProvider === 'nvidia_riva'
            ? 'nvidia/parakeet-tdt-0.6b-v2'
            : activeProvider === 'openai_http'
              ? env.STT_HTTP_MODEL
              : 'gemini-2.0-flash';

        const costUsd = Number(((durationSeconds / 60) * ESTIMATED_STT_USD_PER_MINUTE).toFixed(6));
        const durationMs = Date.now() - startedAt;

        if (maybePrisma.usageEvent?.create) {
          await maybePrisma.usageEvent
            .create({
              data: {
                userId,
                feature: 'chat',
                model: modelLabel,
                tokensIn: 0,
                tokensOut: 0,
                costUsd,
                durationMs,
                status: 'success',
                route: '/api/v1/ai/transcribe',
              },
            })
            .catch(() => undefined);
        }

        if (maybePrisma.aiUsageDaily?.upsert) {
          await maybePrisma.aiUsageDaily
            .upsert({
              where: { userId_day: { userId, day: dayStart } },
              create: { userId, day: dayStart, inputTokens: 0, outputTokens: 0, requests: 1 },
              update: { requests: { increment: 1 } },
            })
            .catch(() => undefined);
        }

        // Spending/usage alert check (never logs transcript text)
        if (maybePrisma.usageEvent?.aggregate) {
          const agg = await maybePrisma.usageEvent
            .aggregate({
              where: { route: '/api/v1/ai/transcribe', createdAt: { gte: dayStart } },
              _sum: { costUsd: true },
            })
            .catch(() => null);
          const totalTodayUsd = agg?._sum?.costUsd ?? 0;
          if (totalTodayUsd >= env.AI_TRANSCRIPTION_COST_ALERT_USD) {
            logger.warn(
              { totalTodayUsd, thresholdUsd: env.AI_TRANSCRIPTION_COST_ALERT_USD },
              'Daily voice transcription usage/cost alert threshold reached',
            );
          }
        }

        return {
          text: text.trim(),
          language: detectedLanguage ?? language,
          ...(detectedLanguage ? { detectedLanguage } : {}),
          duration: durationSeconds,
        };
      } catch (err) {
        if (err instanceof AppError) throw err;
        logger.warn({ err, provider: env.STT_PROVIDER }, 'Voice transcription provider error');
        throw new AppError(
          'AI_UNAVAILABLE',
          'Voice transcription is temporarily unavailable. Please try again or type your message.',
        );
      } finally {
        releaseConcurrency();
      }
    },
  };
}

export type TranscribeService = ReturnType<typeof createTranscribeService>;
