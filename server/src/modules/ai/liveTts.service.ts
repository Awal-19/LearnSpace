import type { PrismaClient } from '@prisma/client';
import type { Logger } from 'pino';
import type { Env } from '../../config/env';
import { AppError } from '../../lib/errors';
import { recordUsageEvent } from '../admin/admin.logging';

export type AwalVoicePreset = 'jason' | 'leo' | 'ray' | 'pascal';
export type VocalTone = 'conversational' | 'explaining' | 'encouraging' | 'correcting';
export type ActiveTtsProvider = 'deepgram' | 'gemini' | 'nvidia_magpie' | 'browser';

export interface SynthesizedSpeech {
  audio: Buffer;
  contentType: string;
  provider: Exclude<ActiveTtsProvider, 'browser'>;
  voiceLabel: string;
}

export interface LiveTtsService {
  getActiveProvider(): ActiveTtsProvider;
  synthesize(
    userId: string,
    input: {
      text: string;
      voice?: AwalVoicePreset;
      tone?: VocalTone;
    },
  ): Promise<SynthesizedSpeech>;
}

/**
 * Normalizes academic terminology, Ghanaian curriculum terms, abbreviations, and math
 * into smooth, natural spoken English so neural TTS engines pronounce them accurately.
 */
export function prepareTextForNaturalSpeech(raw: string): string {
  return (
    raw
      .replace(/```[\s\S]*?```/g, ' Here is the code example shown on screen. ')
      .replace(/`([^`]+)`/g, '$1')
      .replace(/\$\$([^$]+)\$\$/g, ' $1 ')
      .replace(/\$([^$]+)\$/g, '$1')
      // Common LaTeX maths into spoken phrasing
      .replace(/\\frac\{([^}]+)\}\{([^}]+)\}/g, '$1 over $2')
      .replace(/\\sqrt\{([^}]+)\}/g, 'square root of $1')
      .replace(/\\times/g, ' times ')
      .replace(/\\div/g, ' divided by ')
      .replace(/\\pm/g, ' plus or minus ')
      .replace(/\\approx/g, ' is approximately ')
      .replace(/\\neq/g, ' is not equal to ')
      .replace(/\\leq/g, ' is less than or equal to ')
      .replace(/\\geq/g, ' is greater than or equal to ')
      .replace(/\\pi\b/g, ' pi ')
      .replace(/\^2\b/g, ' squared')
      .replace(/\^3\b/g, ' cubed')
      .replace(/\\[a-zA-Z]+/g, ' ')
      // Strip markdown formatting cleanly
      .replace(/^#{1,6}\s*/gm, '')
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      .replace(/\*([^*]+)\*/g, '$1')
      .replace(/__([^_]+)__/g, '$1')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/^\s*[-*+]\s+/gm, '')
      // Natural academic & Ghanaian pronunciation refinements
      .replace(/\bWASSCE\b/g, 'Wass-see')
      .replace(/\bGH₵\s*(\d+(?:\.\d+)?)/g, '$1 Ghana cedis')
      .replace(/\bGHS\s*(\d+(?:\.\d+)?)/g, '$1 Ghana cedis')
      .replace(/\be\.g\.,?/gi, 'for example,')
      .replace(/\bi\.e\.,?/gi, 'that is,')
      .replace(/\betc\./gi, 'and so on')
      .replace(/\bvs\./gi, 'versus')
      .replace(/\bH2O\b/g, 'H 2 O')
      .replace(/\bCO2\b/g, 'C O 2')
      .replace(/\b(\d+)\s*m\/s\b/gi, '$1 meters per second')
      .replace(/\b(\d+)\s*km\/h\b/gi, '$1 kilometers per hour')
      .replace(/\s+/g, ' ')
      .trim()
  );
}

/**
 * Infers subtle vocal tone from spoken text without artificial exaggeration.
 */
export function inferVocalTone(text: string, explicit?: VocalTone): VocalTone {
  if (explicit) return explicit;
  const lower = text.toLowerCase();
  if (
    /\b(no problem|great job|well done|you've got this|good question|nice work|take it slowly)\b/.test(
      lower,
    )
  ) {
    return 'encouraging';
  }
  if (/\b(not quite|close, but|actually,|common mistake|careful here)\b/.test(lower)) {
    return 'correcting';
  }
  if (text.length > 140 || /\b(first,|step|because|for example|works by)\b/.test(lower)) {
    return 'explaining';
  }
  return 'conversational';
}

/**
 * Wraps headerless 16-bit signed little-endian mono PCM audio in a standard 44-byte RIFF WAV header.
 */
export function wrapPcm16AsWav(pcm: Buffer, sampleRate = 24000, channels = 1): Buffer {
  const bitsPerSample = 16;
  const byteRate = (sampleRate * channels * bitsPerSample) / 8;
  const blockAlign = (channels * bitsPerSample) / 8;
  const header = Buffer.alloc(44);
  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write('WAVE', 8, 'ascii');
  header.write('fmt ', 12, 'ascii');
  header.writeUInt32LE(16, 16); // PCM chunk size
  header.writeUInt16LE(1, 20); // AudioFormat = 1 (PCM)
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36, 'ascii');
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

const DEEPGRAM_VOICE_MAP: Record<AwalVoicePreset, string> = {
  jason: 'aura-2-apollo-en',
  leo: 'aura-2-arcas-en',
  ray: 'aura-2-aries-en',
  pascal: 'aura-2-orion-en',
};

const GEMINI_VOICE_MAP: Record<AwalVoicePreset, string> = {
  jason: 'Orus',
  leo: 'Charon',
  ray: 'Puck',
  pascal: 'Fenrir',
};

const MAGPIE_SPEAKER_MAP: Record<
  AwalVoicePreset,
  { base: string; supportsCalm: boolean; supportsHappy: boolean }
> = {
  jason: { base: 'Magpie-Multilingual.EN-US.Jason', supportsCalm: true, supportsHappy: true },
  leo: { base: 'Magpie-Multilingual.EN-US.Leo', supportsCalm: true, supportsHappy: false },
  ray: { base: 'Magpie-Multilingual.EN-US.Ray', supportsCalm: true, supportsHappy: false },
  pascal: { base: 'Magpie-Multilingual.EN-US.Pascal', supportsCalm: false, supportsHappy: false },
};

const GEMINI_TONE_DIRECTION: Record<VocalTone, string> = {
  conversational:
    'Speak warmly, casually, and naturally like a friendly person having a relaxed everyday conversation:',
  explaining:
    'Speak calmly, clearly, and steadily with natural pauses like an attentive friend explaining something:',
  encouraging: 'Speak warmly, gently, and reassuringly without sounding overly excited:',
  correcting: 'Speak politely, calmly, and helpfully as you gently clarify a point:',
};

async function synthesizeWithDeepgram(
  apiKey: string,
  text: string,
  voice: AwalVoicePreset,
  defaultModel: string,
): Promise<SynthesizedSpeech> {
  const model = voice === 'jason' ? defaultModel : DEEPGRAM_VOICE_MAP[voice];
  const url = `https://api.deepgram.com/v1/speak?model=${encodeURIComponent(model)}&encoding=mp3`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Token ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ text }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Deepgram TTS failed (${res.status}): ${errText.slice(0, 200)}`);
  }
  const arrayBuf = await res.arrayBuffer();
  return {
    audio: Buffer.from(arrayBuf),
    contentType: 'audio/mpeg',
    provider: 'deepgram',
    voiceLabel: `Deepgram ${model}`,
  };
}

async function synthesizeWithGemini(
  apiKey: string,
  model: string,
  text: string,
  voice: AwalVoicePreset,
  tone: VocalTone,
): Promise<SynthesizedSpeech> {
  const voiceName = GEMINI_VOICE_MAP[voice] ?? 'Orus';
  const direction = GEMINI_TONE_DIRECTION[tone];
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [
        {
          parts: [{ text: `${direction}\n\n${text}` }],
        },
      ],
      generationConfig: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName },
          },
        },
      },
    }),
    signal: AbortSignal.timeout(18_000),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Gemini TTS failed (${res.status}): ${errText.slice(0, 200)}`);
  }

  const data = (await res.json()) as {
    candidates?: Array<{
      content?: {
        parts?: Array<{
          inlineData?: { mimeType?: string; data?: string };
        }>;
      };
    }>;
  };

  const part = data.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data);
  const inline = part?.inlineData;
  if (!inline?.data) {
    throw new Error('Gemini TTS returned no audio payload');
  }

  const rawBytes = Buffer.from(inline.data, 'base64');
  const mime = (inline.mimeType ?? '').toLowerCase();

  // If Gemini returned already-wrapped WAV or MP3, stream it directly; if raw L16 PCM, wrap in WAV
  if (mime.includes('wav') || rawBytes.subarray(0, 4).toString('ascii') === 'RIFF') {
    return {
      audio: rawBytes,
      contentType: 'audio/wav',
      provider: 'gemini',
      voiceLabel: `Gemini ${voiceName}`,
    };
  }
  if (mime.includes('mpeg') || mime.includes('mp3')) {
    return {
      audio: rawBytes,
      contentType: 'audio/mpeg',
      provider: 'gemini',
      voiceLabel: `Gemini ${voiceName}`,
    };
  }

  const rateMatch = mime.match(/rate=(\d+)/);
  const sampleRate = rateMatch ? Number(rateMatch[1]) : 24_000;
  return {
    audio: wrapPcm16AsWav(rawBytes, Number.isFinite(sampleRate) ? sampleRate : 24_000, 1),
    contentType: 'audio/wav',
    provider: 'gemini',
    voiceLabel: `Gemini ${voiceName}`,
  };
}

async function synthesizeWithNvidiaMagpie(
  apiKey: string,
  functionId: string,
  text: string,
  voice: AwalVoicePreset,
  tone: VocalTone,
): Promise<SynthesizedSpeech> {
  const speaker = MAGPIE_SPEAKER_MAP[voice] ?? MAGPIE_SPEAKER_MAP.jason;
  const baseVoice = speaker.base;
  const styledVoice =
    (tone === 'explaining' || tone === 'correcting') && speaker.supportsCalm
      ? `${baseVoice}.Calm`
      : tone === 'encouraging' && speaker.supportsHappy
        ? `${baseVoice}.Happy`
        : baseVoice;

  const invoke = async (voiceName: string) => {
    const form = new FormData();
    form.append('text', text);
    form.append('language', 'en-US');
    form.append('voice', voiceName);
    form.append('encoding', 'LINEAR_PCM');
    form.append('sample_rate_hz', '22050');

    const url = `https://${encodeURIComponent(functionId)}.invocation.api.nvcf.nvidia.com/v1/audio/synthesize`;
    return fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
      },
      body: form,
      signal: AbortSignal.timeout(15_000),
    });
  };

  let res = await invoke(styledVoice);
  // If a speaker does not support the specific emotion suffix, retry cleanly with neutral base voice
  if (!res.ok && styledVoice !== baseVoice && (res.status === 400 || res.status === 422)) {
    res = await invoke(baseVoice);
  }
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`NVIDIA Magpie TTS failed (${res.status}): ${errText.slice(0, 200)}`);
  }

  const rawBuf = Buffer.from(await res.arrayBuffer());
  const isWav = rawBuf.subarray(0, 4).toString('ascii') === 'RIFF';
  const wavBuf = isWav ? rawBuf : wrapPcm16AsWav(rawBuf, 22_050, 1);

  return {
    audio: wavBuf,
    contentType: 'audio/wav',
    provider: 'nvidia_magpie',
    voiceLabel: `NVIDIA Magpie (${voice})`,
  };
}

export function createLiveTtsService({
  prisma,
  env,
  logger,
}: {
  prisma: PrismaClient;
  env: Env;
  logger: Logger;
}): LiveTtsService {
  const resolveProviderOrder = (): Array<Exclude<ActiveTtsProvider, 'browser'>> => {
    const mode = env.VOICE_TTS_PROVIDER;
    if (mode === 'browser') return [];
    if (mode === 'deepgram') return env.DEEPGRAM_API_KEY ? ['deepgram'] : [];
    if (mode === 'gemini') return env.GEMINI_API_KEY ? ['gemini'] : [];
    if (mode === 'nvidia_magpie') return env.NVIDIA_API_KEY ? ['nvidia_magpie'] : [];

    // Auto priority: fastest lowest-latency conversational neural TTS first
    const order: Array<Exclude<ActiveTtsProvider, 'browser'>> = [];
    if (env.DEEPGRAM_API_KEY) order.push('deepgram');
    if (env.GEMINI_API_KEY) order.push('gemini');
    if (env.NVIDIA_API_KEY) order.push('nvidia_magpie');
    return order;
  };

  return {
    getActiveProvider() {
      return resolveProviderOrder()[0] ?? 'browser';
    },

    async synthesize(userId, input) {
      const cleaned = prepareTextForNaturalSpeech(input.text).slice(0, 1200);
      if (!cleaned) {
        throw new AppError('VALIDATION_ERROR', 'No speakable text was provided.');
      }

      const voice: AwalVoicePreset = input.voice ?? 'jason';
      const tone = inferVocalTone(cleaned, input.tone);
      const providers = resolveProviderOrder();

      if (providers.length === 0) {
        throw new AppError(
          'AI_UNAVAILABLE',
          'Cloud neural TTS is not configured; using browser neural voice.',
        );
      }

      const startedAt = Date.now();
      let lastErr: unknown = null;

      for (const provider of providers) {
        try {
          let result: SynthesizedSpeech;
          if (provider === 'deepgram' && env.DEEPGRAM_API_KEY) {
            result = await synthesizeWithDeepgram(
              env.DEEPGRAM_API_KEY,
              cleaned,
              voice,
              env.DEEPGRAM_TTS_MODEL,
            );
          } else if (provider === 'gemini' && env.GEMINI_API_KEY) {
            result = await synthesizeWithGemini(
              env.GEMINI_API_KEY,
              env.GEMINI_TTS_MODEL,
              cleaned,
              voice,
              tone,
            );
          } else if (provider === 'nvidia_magpie' && env.NVIDIA_API_KEY) {
            result = await synthesizeWithNvidiaMagpie(
              env.NVIDIA_API_KEY,
              env.NVIDIA_TTS_FUNCTION_ID,
              cleaned,
              voice,
              tone,
            );
          } else {
            continue;
          }

          await recordUsageEvent(prisma, {
            userId,
            feature: 'chat',
            model: result.voiceLabel,
            tokensIn: Math.ceil(cleaned.length / 4),
            tokensOut: Math.ceil(result.audio.length / 1200),
            durationMs: Date.now() - startedAt,
            status: 'success',
            route: '/api/v1/ai/live/speak',
          });

          return result;
        } catch (err) {
          lastErr = err;
          logger.warn(
            { err, provider },
            'Neural TTS provider attempt failed; trying next fallback',
          );
        }
      }

      logger.warn({ err: lastErr }, 'All configured neural TTS providers failed');
      throw new AppError(
        'AI_UNAVAILABLE',
        'Neural speech synthesis is temporarily unavailable; falling back to device voice.',
      );
    },
  };
}
