import type { YoutubeVideoMetadata } from '../../lib/youtube';

const HTML_TAG_RE = /<[^>]*>/g;
const URL_RE = /https?:\/\/[^\s<>()]+/gi;

function stripControlChars(input: string): string {
  let out = '';
  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i);
    if ((code >= 32 && code !== 127) || code === 9 || code === 10 || code === 13) {
      out += input[i];
    }
  }
  return out;
}

/**
 * Normalises a course name into a cross-university course key for curated video matching.
 */
export function normalizeCourseKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
}

/**
 * Strips HTML tags and control characters from external API text before storing or displaying.
 */
export function sanitizeVideoText(text: string | null | undefined, maxLen: number): string {
  if (!text) return '';
  return stripControlChars(text).replace(HTML_TAG_RE, '').trim().slice(0, maxLen);
}

/**
 * Removes outbound URLs from descriptions for SHS accounts so students stay in the safe space.
 */
export function sanitizeShsDescription(description: string): string {
  return sanitizeVideoText(description, 4000).replace(URL_RE, '[link removed]').trim();
}

export function extractUrlsFromText(text: string): string[] {
  const matches = text.match(URL_RE);
  return matches ? matches : [];
}

export function isBlockedByList(
  channelId: string,
  description: string,
  blocklist: Array<{ kind: 'channel' | 'domain'; value: string }>,
): boolean {
  const normalizedChannel = channelId.trim().toLowerCase();
  const blockedDomains = new Set(
    blocklist.filter((b) => b.kind === 'domain').map((b) => b.value.trim().toLowerCase()),
  );
  const blockedChannels = new Set(
    blocklist.filter((b) => b.kind === 'channel').map((b) => b.value.trim().toLowerCase()),
  );

  if (normalizedChannel && blockedChannels.has(normalizedChannel)) {
    return true;
  }

  if (blockedDomains.size > 0) {
    for (const rawUrl of extractUrlsFromText(description)) {
      try {
        const host = new URL(rawUrl).hostname.toLowerCase().replace(/^www\./, '');
        if (blockedDomains.has(host)) return true;
        for (const d of blockedDomains) {
          if (host.endsWith(`.${d}`)) return true;
        }
      } catch {
        /* ignore malformed URLs */
      }
    }
  }
  return false;
}

export interface VideoFilterConfig {
  minSeconds: number;
  maxSeconds: number;
  isSearchResult?: boolean;
  blocklist?: Array<{ kind: 'channel' | 'domain'; value: string }>;
}

/**
 * Enforces embeddability, duration, language, status, and safety rules on YouTube metadata.
 */
export function isEligibleVideo(video: YoutubeVideoMetadata, config: VideoFilterConfig): boolean {
  if (!video.embeddable) return false;
  if (video.privacyStatus !== 'public') return false;
  if (video.uploadStatus !== 'processed') return false;
  if (video.liveBroadcastContent !== 'none') return false;
  if (video.durationSeconds < config.minSeconds || video.durationSeconds > config.maxSeconds) {
    return false;
  }
  if (/#shorts\b/i.test(video.title)) return false;

  if (video.language) {
    const lang = video.language.toLowerCase();
    if (!lang.startsWith('en')) return false;
  }

  if (config.isSearchResult && video.viewCount !== null && video.viewCount < 250) {
    return false;
  }

  if (
    config.blocklist &&
    config.blocklist.length > 0 &&
    isBlockedByList(video.channelId, video.description, config.blocklist)
  ) {
    return false;
  }

  return true;
}
