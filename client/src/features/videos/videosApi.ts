import { ADMIN_API_BASE_URL, request } from '../../lib/apiClient';

export interface VideoCardItem {
  id: string;
  title: string;
  description?: string;
  channelId: string;
  channelTitle: string;
  durationSeconds: number;
  thumbnailUrl: string;
  publishedAt: string | null;
  courseId: string | null;
  courseLabel: string | null;
  reason: string;
  sourceType: 'curated' | 'cache' | 'live';
  saved: boolean;
  progressPercent: number;
  positionSeconds: number;
  completed: boolean;
  watchCount: number;
}

export interface VideoCourseChip {
  id: string;
  name: string;
  code: string | null;
  enrollmentStatus: 'current' | 'planned';
  type: 'course' | 'subject';
  courseKey: string;
  subjectId: string | null;
}

export interface VideosFeedResponse {
  enabled: boolean;
  learnerType: 'university' | 'shs';
  courses: VideoCourseChip[];
  recommended: VideoCardItem[];
  continueWatching: VideoCardItem[];
  savedForLater: VideoCardItem[];
  popular: VideoCardItem[];
  notices: string[];
}

export interface VideoSearchResponse {
  items: VideoCardItem[];
  source: 'curated' | 'cache' | 'live';
  notice: string | null;
}

export interface VideoNoteEntry {
  id: string;
  noteId: string;
  timestampSeconds: number | null;
  body: string;
  createdAt: string;
}

export interface VideoDetailResponse {
  video: {
    id: string;
    title: string;
    description: string;
    channelId: string;
    channelTitle: string;
    durationSeconds: number;
    thumbnailUrl: string;
    publishedAt: string | null;
    youtubeWatchUrl: string | null;
  };
  matchedCourse: {
    id: string;
    name: string;
    code: string | null;
    communityId?: string | null;
  } | null;
  saved: boolean;
  progress: {
    positionSeconds: number;
    durationSeconds: number;
    percent: number;
    watchedSeconds: number;
    completedAt: string | null;
  };
  notes: VideoNoteEntry[];
  upNext?: VideoCardItem[];
  moreForCourse?: VideoCardItem[];
  communityQuestions?: Array<{
    id: string;
    communityId: string;
    title: string;
    status: string;
    replyCount: number;
    authorName: string;
    createdAt: string;
  }>;
  learnerType: 'university' | 'shs';
}

export interface AdminVideosOverview {
  youtubeConfigured: boolean;
  day: string;
  today: {
    unitsUsed: number;
    dailyUnitCap: number;
    unitPct: number;
    searchCalls: number;
    dailySearchBudget: number;
    searchPct: number;
    listCalls: number;
    cacheHits: number;
    cacheMisses: number;
    cacheHitRate: number;
    errors: number;
    warned80: boolean;
  };
  recentUsage: Array<{
    day: string;
    unitsUsed: number;
    searchCalls: number;
    listCalls: number;
    cacheHits: number;
    cacheMisses: number;
  }>;
  counts: {
    approvedSources: number;
    pendingSources: number;
    openReports: number;
    activeVideos: number;
  };
  settings: {
    featureVideosUniversity: boolean;
    featureVideosShs: boolean;
    videoDailySearchBudget: number;
    videoSearchCacheDays: number;
    videoMinSeconds: number;
    videoMaxSeconds: number;
  };
}

export interface AdminVideoSource {
  id: string;
  kind: 'channel' | 'playlist';
  youtubeId: string;
  title: string;
  channelId: string | null;
  channelTitle: string | null;
  learnerScope: 'university' | 'shs';
  targetType: 'course_key' | 'subject' | 'subject_topic';
  courseKey: string | null;
  courseCode: string | null;
  subjectId: string | null;
  topicId: string | null;
  status: 'pending' | 'approved' | 'blocked';
  suggestedByStudent: boolean;
  lastSyncedAt: string | null;
  syncError: string | null;
  subject?: { id: string; name: string; code: string | null } | null;
  topic?: { id: string; title: string } | null;
  _count?: { items: number };
}

export interface AdminVideoReport {
  id: string;
  videoId: string;
  reason: string;
  details: string | null;
  learnerScope: 'university' | 'shs';
  status: 'open' | 'dismissed' | 'actioned';
  createdAt: string;
  video: {
    id: string;
    title: string;
    channelId: string;
    channelTitle: string;
    status: 'active' | 'hidden' | 'unavailable';
    thumbnailUrl: string;
  };
  user: {
    id: string;
    name: string;
    email: string;
    learnerType: 'university' | 'shs';
  };
}

export interface AdminBlocklistEntry {
  id: string;
  kind: 'channel' | 'domain';
  value: string;
  reason: string | null;
  createdAt: string;
}

export interface AdminCoverageResponse {
  missingShsSubjects: Array<{ id: string; name: string; code: string | null }>;
  missingUniCourses: Array<{ name: string; courseKey: string; studentCount: number }>;
  mostWatched: Array<{
    id: string;
    title: string;
    channelTitle: string;
    status: string;
    thumbnailUrl: string;
    watchers: number;
    totalWatchedSeconds: number;
  }>;
}

export function formatVideoDuration(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  return `${m}:${String(sec).padStart(2, '0')}`;
}

export function getVideosFeed(courseId?: string) {
  const qs = courseId ? `?courseId=${encodeURIComponent(courseId)}` : '';
  return request<VideosFeedResponse>(`/videos/feed${qs}`);
}

export function searchVideos(q: string, courseId?: string) {
  const params = new URLSearchParams({ q });
  if (courseId) params.set('courseId', courseId);
  return request<VideoSearchResponse>(`/videos/search?${params.toString()}`);
}

export function getVideoDetail(videoId: string) {
  return request<VideoDetailResponse>(`/videos/${encodeURIComponent(videoId)}`);
}

export function updateVideoProgress(
  videoId: string,
  body: {
    courseId?: string | null;
    positionSeconds: number;
    durationSeconds: number;
    deltaWatchedSeconds?: number;
  },
) {
  return request(`/videos/${encodeURIComponent(videoId)}/progress`, {
    method: 'PUT',
    body,
  });
}

export function saveVideo(videoId: string, courseId?: string | null) {
  return request<{ saved: boolean }>(`/videos/${encodeURIComponent(videoId)}/save`, {
    method: 'POST',
    body: { courseId: courseId ?? null },
  });
}

export function unsaveVideo(videoId: string) {
  return request<{ saved: boolean }>(`/videos/${encodeURIComponent(videoId)}/save`, {
    method: 'DELETE',
  });
}

export function createVideoNote(
  videoId: string,
  body: { courseId?: string | null; timestampSeconds?: number | null; body: string },
) {
  return request<VideoNoteEntry>(`/videos/${encodeURIComponent(videoId)}/notes`, {
    method: 'POST',
    body,
  });
}

export function deleteVideoNote(noteEntryId: string) {
  return request<{ deleted: boolean }>(`/videos/notes/${encodeURIComponent(noteEntryId)}`, {
    method: 'DELETE',
  });
}

export function shareVideoToGroup(videoId: string, groupId: string, caption?: string) {
  return request(`/videos/${encodeURIComponent(videoId)}/share`, {
    method: 'POST',
    body: { groupId, ...(caption ? { caption } : {}) },
  });
}

export function reportVideo(
  videoId: string,
  body: {
    reason: 'inappropriate' | 'wrong_subject' | 'misleading' | 'broken' | 'other';
    details?: string;
  },
) {
  return request(`/videos/${encodeURIComponent(videoId)}/report`, {
    method: 'POST',
    body,
  });
}

export function reportVideoEmbedError(videoId: string, errorCode: number) {
  return request<{ flagged: boolean }>(`/videos/${encodeURIComponent(videoId)}/embed-error`, {
    method: 'POST',
    body: { errorCode },
  });
}

export function suggestVideoSource(body: {
  kind: 'channel' | 'playlist';
  youtubeInput: string;
  title?: string;
  courseId?: string;
  note?: string;
}) {
  return request(`/videos/suggest-source`, {
    method: 'POST',
    body,
  });
}

export function askAwalAboutVideo(
  videoId: string,
  body: { question: string; pastedNotes?: string },
) {
  return request<{ answer: string }>(`/videos/${encodeURIComponent(videoId)}/ask-awal`, {
    method: 'POST',
    body,
  });
}

// Admin API
function adminReq<T>(path: string, options: Parameters<typeof request>[1] = {}) {
  return request<T>(path, { ...options, baseUrl: ADMIN_API_BASE_URL });
}

export function getAdminVideosOverview() {
  return adminReq<AdminVideosOverview>('/videos/overview');
}

export function listAdminVideoSources(status?: string) {
  const qs = status ? `?status=${encodeURIComponent(status)}` : '';
  return adminReq<{ items: AdminVideoSource[] }>(`/videos/sources${qs}`);
}

export function createAdminVideoSource(body: {
  kind: 'channel' | 'playlist';
  youtubeInput: string;
  title?: string;
  learnerScope: 'university' | 'shs';
  targetType: 'course_key' | 'subject' | 'subject_topic';
  courseKey?: string;
  courseCode?: string;
  subjectId?: string;
  topicId?: string;
  status?: 'pending' | 'approved' | 'blocked';
}) {
  return adminReq<AdminVideoSource>('/videos/sources', { method: 'POST', body });
}

export function updateAdminVideoSourceStatus(
  id: string,
  status: 'pending' | 'approved' | 'blocked',
) {
  return adminReq<AdminVideoSource>(`/videos/sources/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: { status },
  });
}

export function syncAdminVideoSource(id: string) {
  return adminReq<{ syncedCount: number; error: string | null }>(
    `/videos/sources/${encodeURIComponent(id)}/sync`,
    { method: 'POST' },
  );
}

export function listAdminVideoReports(status?: string) {
  const qs = status ? `?status=${encodeURIComponent(status)}` : '';
  return adminReq<{ items: AdminVideoReport[] }>(`/videos/reports${qs}`);
}

export function resolveAdminVideoReport(
  id: string,
  body: { action: 'dismiss' | 'hide_video' | 'block_channel'; reason?: string },
) {
  return adminReq(`/videos/reports/${encodeURIComponent(id)}`, { method: 'PATCH', body });
}

export function setAdminVideoHidden(videoId: string, hidden: boolean, reason?: string) {
  return adminReq(`/videos/catalog/${encodeURIComponent(videoId)}/hide`, {
    method: 'PATCH',
    body: { hidden, ...(reason ? { reason } : {}) },
  });
}

export function listAdminVideoBlocklist() {
  return adminReq<{ items: AdminBlocklistEntry[] }>('/videos/blocklist');
}

export function addAdminVideoBlocklist(body: {
  kind: 'channel' | 'domain';
  value: string;
  reason?: string;
}) {
  return adminReq<AdminBlocklistEntry>('/videos/blocklist', { method: 'POST', body });
}

export function removeAdminVideoBlocklist(id: string) {
  return adminReq<{ deleted: boolean }>(`/videos/blocklist/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export function getAdminVideoCoverage() {
  return adminReq<AdminCoverageResponse>('/videos/coverage');
}

export function updateAdminVideoSettings(body: Partial<AdminVideosOverview['settings']>) {
  return adminReq('/videos/settings', { method: 'PATCH', body });
}
