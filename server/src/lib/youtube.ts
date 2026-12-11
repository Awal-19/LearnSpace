const YOUTUBE_API_BASE = 'https://www.googleapis.com/youtube/v3';
const DEFAULT_TIMEOUT_MS = 8_000;
const MAX_RETRIES = 2;

export class YoutubeApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly reason: string | null = null,
  ) {
    super(message);
    this.name = 'YoutubeApiError';
  }

  get isQuotaExceeded(): boolean {
    return (
      this.reason === 'quotaExceeded' ||
      this.reason === 'dailyLimitExceeded' ||
      this.reason === 'rateLimitExceeded'
    );
  }
}

export interface YoutubeChannelInfo {
  channelId: string;
  title: string;
  uploadsPlaylistId: string | null;
}

export interface YoutubePlaylistInfo {
  playlistId: string;
  title: string;
  channelId: string | null;
  channelTitle: string | null;
}

export interface YoutubeVideoMetadata {
  id: string;
  title: string;
  description: string;
  channelId: string;
  channelTitle: string;
  durationSeconds: number;
  embeddable: boolean;
  privacyStatus: string;
  uploadStatus: string;
  liveBroadcastContent: string;
  language: string | null;
  thumbnailUrl: string;
  publishedAt: Date | null;
  viewCount: number | null;
  categoryId?: string | null;
  ageRestricted?: boolean;
}

/**
 * Parses ISO 8601 duration strings from YouTube (e.g. "PT15M33S", "PT1H2M5S", "PT45S").
 */
export function parseIso8601Duration(iso: string | undefined | null): number {
  if (!iso || typeof iso !== 'string') return 0;
  const m = iso.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/i);
  if (!m) return 0;
  const hours = Number(m[1] ?? 0);
  const minutes = Number(m[2] ?? 0);
  const seconds = Number(m[3] ?? 0);
  return hours * 3600 + minutes * 60 + seconds;
}

/**
 * Parses a YouTube channel ID, handle, playlist ID, or full URL into a canonical ID/handle.
 */
export function parseYoutubeSourceInput(
  rawInput: string,
  kind: 'channel' | 'playlist',
): { id?: string; handle?: string } | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  if (kind === 'playlist') {
    if (/^[A-Za-z0-9_-]{10,64}$/.test(trimmed) && !trimmed.startsWith('http')) {
      return { id: trimmed };
    }
    try {
      const url = new URL(trimmed);
      const list = url.searchParams.get('list');
      if (list && /^[A-Za-z0-9_-]{10,64}$/.test(list)) {
        return { id: list };
      }
    } catch {
      return null;
    }
    return null;
  }

  // Channel
  if (/^UC[A-Za-z0-9_-]{20,40}$/.test(trimmed)) {
    return { id: trimmed };
  }
  if (/^@[A-Za-z0-9._-]{2,60}$/.test(trimmed)) {
    return { handle: trimmed };
  }
  try {
    const url = new URL(trimmed);
    const segments = url.pathname.split('/').filter(Boolean);
    if (segments[0] === 'channel' && segments[1] && /^UC[A-Za-z0-9_-]{20,40}$/.test(segments[1])) {
      return { id: segments[1] };
    }
    if (segments[0]?.startsWith('@')) {
      return { handle: segments[0] };
    }
    if ((segments[0] === 'c' || segments[0] === 'user') && segments[1]) {
      return { handle: `@${segments[1]}` };
    }
  } catch {
    return null;
  }
  return null;
}

async function fetchYoutubeJson<T>(
  path: string,
  params: Record<string, string>,
  apiKey: string,
  signal?: AbortSignal,
): Promise<T> {
  if (!apiKey.trim()) {
    throw new YoutubeApiError('YouTube API key is not configured', 503, 'missingKey');
  }
  const searchParams = new URLSearchParams({ ...params, key: apiKey.trim() });
  const url = `${YOUTUBE_API_BASE}${path}?${searchParams.toString()}`;

  let lastError: unknown;
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), DEFAULT_TIMEOUT_MS);
    const onParentAbort = () => controller.abort();
    if (signal) {
      if (signal.aborted) controller.abort();
      else signal.addEventListener('abort', onParentAbort, { once: true });
    }

    try {
      const res = await fetch(url, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });

      if (res.ok) {
        return (await res.json()) as T;
      }

      const body = (await res.json().catch(() => ({}))) as {
        error?: { message?: string; errors?: Array<{ reason?: string }> };
      };
      const reason = body.error?.errors?.[0]?.reason ?? null;
      const message = body.error?.message ?? `YouTube API HTTP ${res.status}`;
      const apiErr = new YoutubeApiError(message, res.status, reason);

      if (apiErr.isQuotaExceeded || (res.status >= 400 && res.status < 500 && res.status !== 429)) {
        throw apiErr;
      }

      lastError = apiErr;
      if (attempt < MAX_RETRIES) {
        await new Promise((r) => setTimeout(r, 400 * Math.pow(2, attempt)));
        continue;
      }
      throw apiErr;
    } catch (err) {
      if (
        err instanceof YoutubeApiError &&
        !((err.status >= 500 || err.status === 429) && !err.isQuotaExceeded)
      ) {
        throw err;
      }
      lastError = err;
      if (signal?.aborted || attempt >= MAX_RETRIES) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, 400 * Math.pow(2, attempt)));
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onParentAbort);
    }
  }

  throw lastError instanceof Error ? lastError : new YoutubeApiError('YouTube request failed', 502);
}

export interface YoutubeClient {
  isConfigured(): boolean;
  resolveChannel(
    input: { id?: string; handle?: string },
    signal?: AbortSignal,
  ): Promise<YoutubeChannelInfo | null>;
  resolvePlaylist(playlistId: string, signal?: AbortSignal): Promise<YoutubePlaylistInfo | null>;
  listPlaylistVideoIds(
    playlistId: string,
    maxPages?: number,
    signal?: AbortSignal,
  ): Promise<{ videoIds: string[]; calls: number }>;
  fetchVideosMetadata(
    videoIds: string[],
    signal?: AbortSignal,
  ): Promise<{ videos: YoutubeVideoMetadata[]; calls: number }>;
  searchVideos(
    query: string,
    opts?: { maxResults?: number; channelId?: string; signal?: AbortSignal },
  ): Promise<{ videoIds: string[]; calls: number }>;
}

export function createYoutubeClient(apiKey: string | undefined): YoutubeClient {
  const key = (apiKey ?? '').trim();

  return {
    isConfigured: () => Boolean(key),

    async resolveChannel(input, signal) {
      const params: Record<string, string> = {
        part: 'snippet,contentDetails',
        maxResults: '1',
      };
      if (input.id) params.id = input.id;
      else if (input.handle) params.forHandle = input.handle;
      else return null;

      const data = await fetchYoutubeJson<{
        items?: Array<{
          id?: string;
          snippet?: { title?: string };
          contentDetails?: { relatedPlaylists?: { uploads?: string } };
        }>;
      }>('/channels', params, key, signal);

      const item = data.items?.[0];
      if (!item?.id) return null;
      return {
        channelId: item.id,
        title: (item.snippet?.title ?? 'YouTube Channel').trim().slice(0, 180),
        uploadsPlaylistId: item.contentDetails?.relatedPlaylists?.uploads ?? null,
      };
    },

    async resolvePlaylist(playlistId, signal) {
      const data = await fetchYoutubeJson<{
        items?: Array<{
          id?: string;
          snippet?: { title?: string; channelId?: string; channelTitle?: string };
        }>;
      }>('/playlists', { part: 'snippet', id: playlistId, maxResults: '1' }, key, signal);
      const item = data.items?.[0];
      if (!item?.id) return null;
      return {
        playlistId: item.id,
        title: (item.snippet?.title ?? 'YouTube Playlist').trim().slice(0, 240),
        channelId: item.snippet?.channelId ?? null,
        channelTitle: item.snippet?.channelTitle?.trim().slice(0, 180) ?? null,
      };
    },

    async listPlaylistVideoIds(playlistId, maxPages = 2, signal) {
      const videoIds: string[] = [];
      let pageToken: string | undefined;
      let calls = 0;
      const pages = Math.max(1, Math.min(4, maxPages));

      for (let i = 0; i < pages; i += 1) {
        const params: Record<string, string> = {
          part: 'contentDetails',
          playlistId,
          maxResults: '50',
        };
        if (pageToken) params.pageToken = pageToken;

        const data = await fetchYoutubeJson<{
          nextPageToken?: string;
          items?: Array<{ contentDetails?: { videoId?: string } }>;
        }>('/playlistItems', params, key, signal);
        calls += 1;

        for (const item of data.items ?? []) {
          const id = item.contentDetails?.videoId;
          if (id && /^[A-Za-z0-9_-]{6,20}$/.test(id) && !videoIds.includes(id)) {
            videoIds.push(id);
          }
        }
        if (!data.nextPageToken) break;
        pageToken = data.nextPageToken;
      }

      return { videoIds, calls };
    },

    async fetchVideosMetadata(videoIds, signal) {
      const unique = Array.from(new Set(videoIds.filter((id) => /^[A-Za-z0-9_-]{6,20}$/.test(id))));
      const videos: YoutubeVideoMetadata[] = [];
      let calls = 0;

      for (let i = 0; i < unique.length; i += 50) {
        const batch = unique.slice(i, i + 50);
        const data = await fetchYoutubeJson<{
          items?: Array<{
            id?: string;
            snippet?: {
              title?: string;
              description?: string;
              channelId?: string;
              channelTitle?: string;
              publishedAt?: string;
              defaultAudioLanguage?: string;
              defaultLanguage?: string;
              liveBroadcastContent?: string;
              categoryId?: string;
              thumbnails?: {
                high?: { url?: string };
                medium?: { url?: string };
                default?: { url?: string };
              };
            };
            contentDetails?: {
              duration?: string;
              contentRating?: { ytRating?: string };
            };
            status?: {
              embeddable?: boolean;
              privacyStatus?: string;
              uploadStatus?: string;
            };
            statistics?: { viewCount?: string };
          }>;
        }>(
          '/videos',
          { part: 'snippet,contentDetails,status,statistics', id: batch.join(',') },
          key,
          signal,
        );
        calls += 1;

        for (const item of data.items ?? []) {
          if (!item.id) continue;
          const thumbs = item.snippet?.thumbnails;
          const thumbnailUrl =
            thumbs?.high?.url ??
            thumbs?.medium?.url ??
            thumbs?.default?.url ??
            `https://i.ytimg.com/vi/${item.id}/hqdefault.jpg`;
          const rawViews = item.statistics?.viewCount ? Number(item.statistics.viewCount) : null;
          videos.push({
            id: item.id,
            title: (item.snippet?.title ?? 'Untitled Video').trim().slice(0, 240),
            description: (item.snippet?.description ?? '').trim().slice(0, 4000),
            channelId: (item.snippet?.channelId ?? '').trim().slice(0, 80),
            channelTitle: (item.snippet?.channelTitle ?? 'YouTube').trim().slice(0, 180),
            durationSeconds: parseIso8601Duration(item.contentDetails?.duration),
            embeddable: item.status?.embeddable !== false,
            privacyStatus: item.status?.privacyStatus ?? 'public',
            uploadStatus: item.status?.uploadStatus ?? 'processed',
            liveBroadcastContent: item.snippet?.liveBroadcastContent ?? 'none',
            language: item.snippet?.defaultAudioLanguage ?? item.snippet?.defaultLanguage ?? null,
            thumbnailUrl,
            publishedAt: item.snippet?.publishedAt ? new Date(item.snippet.publishedAt) : null,
            viewCount: rawViews !== null && Number.isFinite(rawViews) ? rawViews : null,
            categoryId: item.snippet?.categoryId ?? null,
            ageRestricted: item.contentDetails?.contentRating?.ytRating === 'ytAgeRestricted',
          });
        }
      }

      return { videos, calls };
    },

    async searchVideos(query, opts) {
      const params: Record<string, string> = {
        part: 'snippet',
        type: 'video',
        q: query.trim().slice(0, 120),
        maxResults: String(Math.min(25, Math.max(5, opts?.maxResults ?? 15))),
        videoEmbeddable: 'true',
        safeSearch: 'strict',
        relevanceLanguage: 'en',
        regionCode: 'GH',
      };
      if (opts?.channelId) {
        params.channelId = opts.channelId;
      }

      const data = await fetchYoutubeJson<{
        items?: Array<{ id?: { videoId?: string } }>;
      }>('/search', params, key, opts?.signal);

      const videoIds = (data.items ?? [])
        .map((i) => i.id?.videoId)
        .filter((id): id is string => Boolean(id && /^[A-Za-z0-9_-]{6,20}$/.test(id)));

      return { videoIds: Array.from(new Set(videoIds)), calls: 1 };
    },
  };
}
