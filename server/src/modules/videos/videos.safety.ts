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

const NON_EDUCATIONAL_CATEGORIES = new Set([
  '1', // Film & Animation
  '2', // Autos & Vehicles
  '10', // Music
  '15', // Pets & Animals
  '17', // Sports
  '18', // Short Movies
  '19', // Travel & Events
  '20', // Gaming
  '21', // Videoblogging
  '22', // People & Blogs
  '23', // Comedy
  '24', // Entertainment
  '25', // News & Politics
  '30', // Movies
  '31', // Anime/Animation
  '32', // Action/Adventure
  '33', // Classics
  '34', // Comedy
  '36', // Drama
  '37', // Family
  '38', // Foreign
  '39', // Horror
  '40', // Sci-Fi/Fantasy
  '41', // Thriller
  '42', // Shorts
  '43', // Shows
  '44', // Trailers
]);

const EDUCATIONAL_CATEGORY_IDS = new Set([
  '27', // Education
  '28', // Science & Technology
]);

const ENTERTAINMENT_PATTERNS: RegExp[] = [
  /\b(full\s+movie|official\s+trailer|teaser\s+trailer|movie\s+clip|movie\s+trailer|film\s+trailer|official\s+movie|nollywood|bollywood|kumawood|hollywood\s+movie|box\s+office|behind\s+the\s+scenes\s+movie)\b/i,
  /\b(tv\s+series|web\s+series|full\s+episode|season\s+\d+\s+episode\s+\d+|s\d+\s*e\d+|episode\s+\d+\s+full|soap\s+opera|netflix\s+series|netflix\s+trailer)\b/i,
  /\b(official\s+music\s+video|music\s+video|official\s+video|official\s+audio|lyric\s+video|lyrics\s+video|\(lyrics\)|\[lyrics\]|official\s+visualizer|acoustic\s+cover|karaoke\s+version|afrobeats\s+mix|amapiano\s+mix|hip\s+hop\s+mix|live\s+concert|vevo|ft\.|feat\.)\b/i,
  /\b(comedy\s+skit|funny\s+skit|funny\s+moments|try\s+not\s+to\s+laugh|prank\s+video|social\s+experiment\s+prank|reaction\s+video|celebrity\s+gossip|celebrity\s+news|red\s+carpet|daily\s+vlog|day\s+in\s+my\s+life|get\s+ready\s+with\s+me|grwm|mukbang|unboxing\s+haul|gameplay\s+walkthrough|let'?s\s+play|twitch\s+highlights|fortnite|gta\s*5|gta\s*v|call\s+of\s+duty|minecraft\s+survival|fifa\s+2\d)\b/i,
];

const ENTERTAINMENT_QUERY_PATTERNS: RegExp[] = [
  /\b(movie|movies|film|films|full\s+movie|trailer|movie\s+clip|tv\s+series|tv\s+show|netflix|sitcom|season\s+\d+|episode\s+\d+|s\d+e\d+|nollywood|bollywood|kumawood)\b/i,
  /\b(music\s+video|lyric\s+video|lyrics|official\s+video|official\s+audio|song|songs|album|mixtape|afrobeats|amapiano|hip\s+hop|rap\s+music|concert|karaoke|vevo|remix)\b/i,
  /\b(comedy|skit|stand[- ]?up|prank|funny\s+video|meme|celebrity|gossip|vlog|mukbang|gameplay|fortnite|gta|call\s+of\s+duty|avengers|spider[- ]?man|black\s+panther|batman|superman|game\s+of\s+thrones|stranger\s+things|breaking\s+bad|drake|taylor\s+swift|beyonce|burna\s+boy|wizkid|davido|sarkodie|stonebwoy|shatta\s+wale|black\s+sherif)\b/i,
];

const EDUCATIONAL_SIGNAL_RE =
  /\b(shs|jhs|wassce|bece|lesson|tutorial|explained|explanation|lecture|revision|syllabus|curriculum|course|learn|study|class|teacher|academy|khan|gcse|igcse|high\s+school|past\s+question|exam\s+prep|worked\s+example|experiment|demonstration|practical|lab\s+demo|derivation|math|mathematics|algebra|calculus|geometry|trigonometry|statistics|probability|english|grammar|essay|literature|comprehension|integrated\s+science|science|biology|photosynthesis|anatomy|cell|genetics|chemistry|periodic\s+table|reaction|titration|physics|mechanics|electricity|optics|waves|computer|computing|ict|networking|tcp\/ip|osi\s+model|programming|coding|algorithm|database|sql|social\s+studies|geography|history|government|economics|business|accounting|bookkeeping|financial|technical|vocational|tvet|engineering)\b/i;

export const NO_EDUCATIONAL_VIDEOS_MESSAGE =
  'No educational videos found. Try searching for a school subject or learning topic.';

/**
 * Checks if a student search query contains explicitly inappropriate or harmful terms.
 */
export function isUnsafeVideoQuery(query: string): boolean {
  const cleaned = query.trim();
  if (!cleaned) return false;
  return UNSAFE_VIDEO_PATTERNS.some((rx) => rx.test(cleaned));
}

/**
 * Checks if a student search query is clearly targeting entertainment (movies, music, TV series, comedy, gaming).
 */
export function isEntertainmentQuery(query: string): boolean {
  const cleaned = query.trim();
  if (!cleaned) return false;
  // Allow legitimate academic queries that happen to mention words like "history of cinema" or "music theory"
  const hasStrongAcademicContext =
    /\b(theory|lesson|tutorial|history\s+of|science\s+of|physics\s+of|math\s+of|analysis|literature|curriculum|wassce|bece|shs|jhs|exam|explained|study)\b/i.test(
      cleaned,
    );
  if (
    hasStrongAcademicContext &&
    !/\b(full\s+movie|official\s+video|music\s+video|lyrics|trailer)\b/i.test(cleaned)
  ) {
    return false;
  }
  return ENTERTAINMENT_QUERY_PATTERNS.some((rx) => rx.test(cleaned));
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
 * Strictly classifies whether a video is educational (rejecting movies, music, comedy,
 * trailers, TV series, vlogs, and unrelated gaming — even if from an approved channel).
 */
export function isStrictEducationalVideo(metadata: {
  title: string;
  description: string;
  channelTitle: string;
  categoryId?: string | null;
}): boolean {
  if (isInappropriateVideoContent(metadata.title, metadata.description, metadata.channelTitle)) {
    return false;
  }

  const combined = `${metadata.title}\n${metadata.channelTitle}\n${metadata.description.slice(0, 800)}`;
  if (ENTERTAINMENT_PATTERNS.some((rx) => rx.test(combined))) {
    return false;
  }

  if (metadata.categoryId && NON_EDUCATIONAL_CATEGORIES.has(metadata.categoryId)) {
    return false;
  }

  // Never rely on channel name alone — require educational metadata signal in title or description.
  const hasEduSignal = EDUCATIONAL_SIGNAL_RE.test(
    `${metadata.title} ${metadata.description.slice(0, 600)}`,
  );
  if (metadata.categoryId && EDUCATIONAL_CATEGORY_IDS.has(metadata.categoryId)) {
    return true;
  }
  return hasEduSignal;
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

  if (
    !isStrictEducationalVideo({
      title: video.title,
      description: video.description,
      channelTitle: video.channelTitle,
      categoryId: video.categoryId,
    })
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
