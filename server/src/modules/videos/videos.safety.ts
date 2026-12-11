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

const UNSAFE_VIDEO_PATTERNS: RegExp[] = [
  /\b(porn|pornography|pornhub|xvideos|xnxx|hentai|nsfw|onlyfans|stripper|nude\s*photos|send\s*nudes|sexting|explicit\s*sex|xxx\s*video)\b/i,
  /\b(how\s+to\s+make\s+a\s+bomb|build\s+a\s+weapon|buy\s+illegal\s+drugs|methamphetamine\s+recipe|cocaine\s+recipe)\b/i,
  /\b(how\s+to\s+commit\s+suicide|self[- ]?harm\s+tutorial|gore\s+video|beheading)\b/i,
  /\b(sportybet|1xbet|betway|betting\s+odds|aviator\s+hack|casino\s+hack|gambling\s+trick)\b/i,
];

const NON_EDUCATIONAL_SHS_CATEGORIES = new Set([
  '10', // Music
  '17', // Sports
  '20', // Gaming
  '23', // Comedy
  '24', // Entertainment
]);

const EDUCATIONAL_CATEGORY_IDS = new Set([
  '27', // Education
  '28', // Science & Technology
]);

const EDUCATIONAL_SIGNAL_RE =
  /\b(shs|wassce|lesson|tutorial|explained|lecture|revision|syllabus|course|learn|study|class|teacher|academy|khan|gcse|igcse|high\s+school|past\s+question|physics|chemistry|biology|math|mathematics|algebra|calculus|geometry|english|grammar|essay|computing|ict|programming|algorithm|database|economics|accounting|geography|history|government)\b/i;

/**
 * Checks if a student search query contains explicitly inappropriate or harmful terms.
 */
export function isUnsafeVideoQuery(query: string): boolean {
  const cleaned = query.trim();
  if (!cleaned) return false;
  return UNSAFE_VIDEO_PATTERNS.some((rx) => rx.test(cleaned));
}

/**
 * Checks if YouTube video metadata contains inappropriate or unsafe content for students.
 */
export function isInappropriateVideoContent(
  title: string,
  description: string,
  channelTitle: string,
): boolean {
  const combined = `${title}\n${channelTitle}\n${description.slice(0, 1000)}`;
  return UNSAFE_VIDEO_PATTERNS.some((rx) => rx.test(combined));
}

/**
 * Builds an SHS-curriculum-focused YouTube search query while preserving the student's keywords.
 */
export function buildShsEducationalQuery(rawQuery: string, subjectName?: string | null): string {
  const q = rawQuery.trim();
  const qLower = q.toLowerCase();
  const parts: string[] = [];

  if (subjectName) {
    const cleanSubject = subjectName
      .replace(/\(.*?\)/g, '')
      .split('/')[0]!
      .trim();
    if (cleanSubject && !qLower.includes(cleanSubject.toLowerCase())) {
      parts.push(cleanSubject);
    }
  }

  parts.push(q);

  if (!/\b(shs|wassce|lesson|tutorial|explained|lecture|revision|high\s+school)\b/i.test(qLower)) {
    parts.push('SHS lesson tutorial');
  }

  return parts.join(' ').replace(/\s+/g, ' ').trim().slice(0, 120);
}

/**
 * Returns true if the video belongs to Education/Science categories or has strong educational cues.
 */
export function isEducationalPriorityVideo(video: YoutubeVideoMetadata): boolean {
  if (video.categoryId && EDUCATIONAL_CATEGORY_IDS.has(video.categoryId)) {
    return true;
  }
  return EDUCATIONAL_SIGNAL_RE.test(`${video.title} ${video.channelTitle}`);
}

export interface VideoFilterConfig {
  minSeconds: number;
  maxSeconds: number;
  isSearchResult?: boolean;
  learnerScope?: 'university' | 'shs';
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
  if (video.ageRestricted) return false;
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

  if (isInappropriateVideoContent(video.title, video.description, video.channelTitle)) {
    return false;
  }

  if (
    config.learnerScope === 'shs' &&
    config.isSearchResult &&
    video.categoryId &&
    NON_EDUCATIONAL_SHS_CATEGORIES.has(video.categoryId)
  ) {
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
