import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Bookmark,
  Bot,
  ExternalLink,
  Flag,
  Maximize2,
  MessageSquare,
  Minimize2,
  MoreVertical,
  NotebookPen,
  Play,
  Send,
  Share2,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAppPath } from '../../app/basePath';
import { useExperience } from '../../app/experience';
import {
  Badge,
  Button,
  ErrorState,
  GlassCard,
  Modal,
  Skeleton,
  Tabs,
  useToast,
} from '../../design';
import { ApiError } from '../../lib/apiClient';
import { createCommunityPost, fetchCommunityGroupsHub } from '../community/communityApi';
import { CommunityLayout } from '../community/CommunityLayout';
import { VideoNotesPanel } from './VideoNotesPanel';
import {
  askAwalAboutVideo,
  createVideoNote,
  deleteVideoNote,
  formatVideoDuration,
  getVideoDetail,
  reportVideo,
  reportVideoEmbedError,
  saveVideo,
  shareVideoToGroup,
  unsaveVideo,
  updateVideoProgress,
  type VideoCardItem,
} from './videosApi';
import { YoutubePlayer, type YoutubePlayerHandle } from './YoutubePlayer';

type WatchTab = 'about' | 'notes' | 'community';

function CompactVideoCard({ video }: { video: VideoCardItem }) {
  const path = useAppPath();
  return (
    <Link
      to={path(`/community/videos/${video.id}`)}
      className="group flex gap-3 rounded-xl border border-line/60 bg-surface/65 p-2 transition-colors hover:border-highlightYellow/60 hover:bg-surface"
    >
      <div className="relative aspect-video w-28 shrink-0 overflow-hidden rounded-lg bg-primary-950">
        <img
          src={video.thumbnailUrl}
          alt={video.title}
          loading="lazy"
          className="h-full w-full object-cover"
        />
        <span className="absolute inset-0 flex items-center justify-center bg-primary-950/20 opacity-0 transition-opacity group-hover:opacity-100">
          <Play className="h-5 w-5 fill-highlightYellow text-highlightYellow" aria-hidden="true" />
        </span>
        {video.durationSeconds > 0 ? (
          <span className="absolute bottom-1 right-1 rounded bg-primary-950/85 px-1.5 py-0.5 text-[10px] font-semibold text-onPrimary tabular-nums">
            {formatVideoDuration(video.durationSeconds)}
          </span>
        ) : null}
      </div>
      <div className="min-w-0 flex-1 space-y-1">
        <p className="line-clamp-2 text-xs font-semibold leading-snug text-fg group-hover:text-primary-600 dark:group-hover:text-highlightYellow">
          {video.title}
        </p>
        <p className="truncate text-[11px] text-muted">{video.channelTitle}</p>
        {video.courseLabel ? (
          <span className="inline-block truncate text-[10px] font-medium text-primary-600 dark:text-primary-400">
            {video.courseLabel}
          </span>
        ) : null}
      </div>
    </Link>
  );
}

export function WatchVideoPage() {
  const { videoId = '' } = useParams();
  const path = useAppPath();
  const exp = useExperience();
  const toast = useToast();
  const qc = useQueryClient();

  const playerRef = useRef<YoutubePlayerHandle | null>(null);
  const noteInputRef = useRef<HTMLTextAreaElement>(null);

  const [tab, setTab] = useState<WatchTab>('about');
  const [theatreMode, setTheatreMode] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [noteTimestamp, setNoteTimestamp] = useState<number | null>(null);

  const [shareOpen, setShareOpen] = useState(false);
  const [shareGroupId, setShareGroupId] = useState('');
  const [shareCaption, setShareCaption] = useState('');

  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState<
    'inappropriate' | 'wrong_subject' | 'misleading' | 'broken' | 'other'
  >('inappropriate');
  const [reportDetails, setReportDetails] = useState('');

  const [askCommunityOpen, setAskCommunityOpen] = useState(false);
  const [communityQuestionTitle, setCommunityQuestionTitle] = useState('');
  const [communityQuestionBody, setCommunityQuestionBody] = useState('');

  const [awalQuestion, setAwalQuestion] = useState('');
  const [awalPastedNotes, setAwalPastedNotes] = useState('');
  const [awalAnswer, setAwalAnswer] = useState<string | null>(null);

  const detailQuery = useQuery({
    queryKey: ['videos', 'detail', videoId],
    queryFn: () => getVideoDetail(videoId),
    enabled: Boolean(videoId),
  });

  const groupsQuery = useQuery({
    queryKey: ['community', 'groups-hub'],
    queryFn: () => fetchCommunityGroupsHub(),
    enabled: shareOpen,
  });

  const detail = detailQuery.data;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === 'k' || e.key === ' ') {
        e.preventDefault();
        playerRef.current?.togglePlayPause();
      } else if (e.key === 't') {
        setTheatreMode((prev) => !prev);
      } else if (e.key === 'n') {
        setTab('notes');
        window.setTimeout(() => noteInputRef.current?.focus(), 60);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!detail) return;
      if (detail.saved) return unsaveVideo(detail.video.id);
      return saveVideo(detail.video.id, detail.matchedCourse?.id ?? null);
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['videos', 'detail', videoId] });
      void qc.invalidateQueries({ queryKey: ['videos', 'feed'] });
    },
  });

  const addNoteMutation = useMutation({
    mutationFn: ({ body, timestampSeconds }: { body: string; timestampSeconds: number | null }) =>
      createVideoNote(videoId, {
        courseId: detail?.matchedCourse?.id ?? null,
        timestampSeconds,
        body,
      }),
    onSuccess: () => {
      toast.show({
        kind: 'success',
        title: 'Saved to My Notes',
        description: detail?.matchedCourse
          ? `Filed under ${detail.matchedCourse.name}.`
          : 'Added to your Notes.',
      });
      void qc.invalidateQueries({ queryKey: ['videos', 'detail', videoId] });
    },
  });

  const deleteNoteMutation = useMutation({
    mutationFn: (entryId: string) => deleteVideoNote(entryId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['videos', 'detail', videoId] });
    },
  });

  const shareMutation = useMutation({
    mutationFn: () => shareVideoToGroup(videoId, shareGroupId, shareCaption),
    onSuccess: () => {
      toast.show({ kind: 'success', title: 'Shared to study group' });
      setShareOpen(false);
      setShareCaption('');
    },
    onError: (err) => {
      toast.show({
        kind: 'error',
        title: 'Could not share',
        description: err instanceof ApiError ? err.message : 'Please select a group.',
      });
    },
  });

  const reportMutation = useMutation({
    mutationFn: () =>
      reportVideo(videoId, {
        reason: reportReason,
        ...(reportDetails.trim() ? { details: reportDetails.trim() } : {}),
      }),
    onSuccess: () => {
      toast.show({
        kind: 'success',
        title: 'Report submitted',
        description: 'Moderators will review this video.',
      });
      setReportOpen(false);
      setReportDetails('');
    },
  });

  const askCommunityMutation = useMutation({
    mutationFn: () => {
      const communityId = detail?.matchedCourse?.communityId;
      if (!communityId) throw new Error('Join a course community first.');
      return createCommunityPost(communityId, {
        type: 'question',
        title: communityQuestionTitle.trim(),
        body: `${communityQuestionBody.trim()}\n\nVideo reference: ${detail?.video.title} (/community/videos/${videoId})`,
        topicTag: 'video-help',
      });
    },
    onSuccess: () => {
      toast.show({ kind: 'success', title: 'Question posted to community' });
      setAskCommunityOpen(false);
      setCommunityQuestionTitle('');
      setCommunityQuestionBody('');
      void qc.invalidateQueries({ queryKey: ['videos', 'detail', videoId] });
    },
    onError: (err) => {
      toast.show({
        kind: 'error',
        title: 'Could not post question',
        description: err instanceof Error ? err.message : 'Try again shortly.',
      });
    },
  });

  const awalMutation = useMutation({
    mutationFn: () =>
      askAwalAboutVideo(videoId, {
        question: awalQuestion.trim(),
        ...(awalPastedNotes.trim() ? { pastedNotes: awalPastedNotes.trim() } : {}),
      }),
    onSuccess: (res) => {
      setAwalAnswer(res.answer);
    },
  });

  const handleAddToNotesClick = () => {
    const t = playerRef.current?.getCurrentTime?.() ?? 0;
    setNoteTimestamp(t);
    setTab('notes');
    window.setTimeout(() => noteInputRef.current?.focus(), 60);
  };

  const upNext = detail?.upNext ?? [];
  const moreForCourse = detail?.moreForCourse ?? [];
  const [showAllRelated, setShowAllRelated] = useState(false);

  useEffect(() => {
    setShowAllRelated(false);
  }, [videoId]);

  const relatedVideos = (() => {
    const seen = new Set<string>([videoId]);
    const list: VideoCardItem[] = [];
    for (const v of [...upNext, ...moreForCourse]) {
      if (!seen.has(v.id)) {
        seen.add(v.id);
        list.push(v);
      }
    }
    return list;
  })();
  const visibleRelated = showAllRelated ? relatedVideos : relatedVideos.slice(0, 6);
  const communityQuestions = detail?.communityQuestions ?? [];

  return (
    <CommunityLayout focusMode>
      <div className="min-w-0 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Link
            to={path('/community/videos')}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-fg"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back to Videos
          </Link>

          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => setTheatreMode((prev) => !prev)}
            className="hidden xl:inline-flex"
          >
            {theatreMode ? (
              <>
                <Minimize2 className="h-4 w-4" aria-hidden="true" />
                Default view
              </>
            ) : (
              <>
                <Maximize2 className="h-4 w-4" aria-hidden="true" />
                Theatre mode
              </>
            )}
          </Button>
        </div>

        {detailQuery.isLoading ? (
          <div className="space-y-4">
            <Skeleton className="aspect-video w-full rounded-2xl" />
            <Skeleton className="h-28 w-full rounded-2xl" />
          </div>
        ) : detailQuery.isError || !detail ? (
          <ErrorState
            title="Video unavailable"
            message="This video could not be loaded or is currently unavailable."
            onRetry={() => void detailQuery.refetch()}
          />
        ) : (
          <div
            className={
              theatreMode
                ? 'grid grid-cols-1 gap-6'
                : 'grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,68fr)_minmax(0,32fr)]'
            }
          >
            <div className="min-w-0 space-y-4">
              <GlassCard className="sticky top-14 z-10 overflow-hidden p-1.5 sm:static sm:p-2">
                <YoutubePlayer
                  ref={playerRef}
                  videoId={detail.video.id}
                  title={detail.video.title}
                  thumbnailUrl={detail.video.thumbnailUrl}
                  durationSeconds={detail.video.durationSeconds}
                  startSeconds={detail.progress.positionSeconds}
                  youtubeWatchUrl={detail.video.youtubeWatchUrl}
                  isShs={exp.isShs}
                  onProgress={(pos, dur, delta) => {
                    void updateVideoProgress(detail.video.id, {
                      courseId: detail.matchedCourse?.id ?? null,
                      positionSeconds: pos,
                      durationSeconds: dur,
                      deltaWatchedSeconds: delta,
                    }).catch(() => undefined);
                  }}
                  onEmbedError={(code) => {
                    void reportVideoEmbedError(detail.video.id, code).catch(() => undefined);
                  }}
                  onReportClick={() => {
                    setReportReason('broken');
                    setReportOpen(true);
                  }}
                />
              </GlassCard>

              <GlassCard className="space-y-3.5 p-4 sm:p-5">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    {detail.matchedCourse ? (
                      <Badge tone="primary">
                        {detail.matchedCourse.code
                          ? `${detail.matchedCourse.code} · ${detail.matchedCourse.name}`
                          : detail.matchedCourse.name}
                      </Badge>
                    ) : null}
                    {detail.progress.percent > 0 ? (
                      <Badge tone="yellow">{detail.progress.percent}% watched</Badge>
                    ) : null}
                  </div>
                  <h1 className="break-words font-display text-lg font-bold text-fg sm:text-xl">
                    {detail.video.title}
                  </h1>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
                    <span className="font-medium text-fg">{detail.video.channelTitle}</span>
                    {detail.video.youtubeWatchUrl && !exp.isShs ? (
                      <a
                        href={detail.video.youtubeWatchUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-medium text-primary-600 hover:underline dark:text-primary-400"
                      >
                        Watch on YouTube
                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      </a>
                    ) : null}
                  </div>
                </div>

                <div className="relative flex items-center justify-between gap-2 border-t border-line/60 pt-3">
                  <div className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto pb-1 sm:pb-0">
                    <Button
                      size="sm"
                      variant={detail.saved ? 'yellow' : 'secondary'}
                      onClick={() => saveMutation.mutate()}
                      loading={saveMutation.isPending}
                      className="shrink-0"
                    >
                      <Bookmark className="h-4 w-4" aria-hidden="true" />
                      {detail.saved ? 'Saved' : 'Save for later'}
                    </Button>

                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => setShareOpen(true)}
                      className="shrink-0"
                    >
                      <Share2 className="h-4 w-4" aria-hidden="true" />
                      Share to study group
                    </Button>

                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={handleAddToNotesClick}
                      className="shrink-0"
                    >
                      <NotebookPen className="h-4 w-4" aria-hidden="true" />
                      Add to my notes
                    </Button>
                  </div>

                  <div className="relative shrink-0">
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      aria-label="More actions"
                      aria-expanded={menuOpen}
                      onClick={() => setMenuOpen((o) => !o)}
                    >
                      <MoreVertical className="h-4 w-4" aria-hidden="true" />
                    </Button>
                    {menuOpen ? (
                      <div className="absolute right-0 top-full z-20 mt-1 w-44 rounded-xl border border-line bg-surface p-1 shadow-lg">
                        <button
                          type="button"
                          onClick={() => {
                            setMenuOpen(false);
                            setReportOpen(true);
                          }}
                          className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-accentRed hover:bg-surface2"
                        >
                          <Flag className="h-3.5 w-3.5" aria-hidden="true" />
                          Report video
                        </button>
                      </div>
                    ) : null}
                  </div>
                </div>
              </GlassCard>

              <Tabs
                value={tab}
                onChange={setTab}
                items={[
                  { id: 'about', label: 'About' },
                  { id: 'notes', label: `My notes (${detail.notes.length})` },
                  { id: 'community', label: `Ask the community (${communityQuestions.length})` },
                ]}
              />

              {tab === 'about' ? (
                <div className="space-y-4">
                  <GlassCard className="p-5">
                    <h2 className="mb-2 font-display text-sm font-semibold text-fg">
                      About this video
                    </h2>
                    {detail.video.description ? (
                      <p className="whitespace-pre-line break-words text-xs leading-relaxed text-muted sm:text-sm">
                        {detail.video.description}
                      </p>
                    ) : (
                      <p className="text-xs text-muted">No description provided.</p>
                    )}
                  </GlassCard>

                  <GlassCard bright className="p-5">
                    <div className="flex items-start gap-3">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-highlightYellow text-onYellow">
                        <Bot className="h-4 w-4" aria-hidden="true" />
                      </div>
                      <div className="min-w-0 flex-1 space-y-3">
                        <div>
                          <h2 className="font-display text-sm font-semibold text-fg">
                            Ask AWAL about this video
                          </h2>
                          <p className="mt-0.5 text-xs text-muted">
                            AWAL cannot watch videos. It uses only the title, description, and the
                            notes you write or paste.
                          </p>
                        </div>

                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            if (awalQuestion.trim().length >= 2) awalMutation.mutate();
                          }}
                          className="space-y-2.5"
                        >
                          <textarea
                            rows={2}
                            value={awalPastedNotes}
                            onChange={(e) => setAwalPastedNotes(e.target.value)}
                            placeholder="Optional: paste a section or key quote from the video..."
                            className="w-full rounded-xl border border-line bg-surface/90 p-2.5 text-xs text-fg placeholder:text-muted focus:border-primary-500 focus:outline-none"
                          />
                          <div className="flex flex-wrap gap-2">
                            <input
                              type="text"
                              value={awalQuestion}
                              onChange={(e) => setAwalQuestion(e.target.value)}
                              placeholder="Ask a question about the topic or your notes..."
                              className="min-w-0 flex-1 rounded-xl border border-line bg-surface/90 px-3 py-2 text-xs text-fg placeholder:text-muted focus:border-primary-500 focus:outline-none"
                            />
                            <Button
                              type="submit"
                              size="sm"
                              variant="yellow"
                              loading={awalMutation.isPending}
                            >
                              <Send className="h-3.5 w-3.5" aria-hidden="true" />
                              Ask
                            </Button>
                          </div>
                        </form>

                        {awalAnswer ? (
                          <div className="whitespace-pre-line rounded-xl border border-line/70 bg-surface/80 p-3.5 text-xs leading-relaxed text-fg">
                            {awalAnswer}
                          </div>
                        ) : null}
                      </div>
                    </div>
                  </GlassCard>
                </div>
              ) : null}

              {tab === 'notes' ? (
                <VideoNotesPanel
                  videoId={videoId}
                  courseName={detail.matchedCourse?.name ?? null}
                  notes={detail.notes}
                  saving={addNoteMutation.isPending}
                  inputRef={noteInputRef}
                  externalTimestamp={noteTimestamp}
                  onClearExternalTimestamp={() => setNoteTimestamp(null)}
                  onCaptureTimestamp={() => playerRef.current?.getCurrentTime?.() ?? 0}
                  onSaveNote={async (body, timestampSeconds) => {
                    await addNoteMutation.mutateAsync({ body, timestampSeconds });
                  }}
                  onDeleteNote={(entryId) => deleteNoteMutation.mutate(entryId)}
                  onSeekToTimestamp={(sec) => {
                    playerRef.current?.seekTo(sec);
                  }}
                />
              ) : null}

              {tab === 'community' ? (
                <GlassCard className="space-y-4 p-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="font-display text-base font-semibold text-fg">
                        Ask the community
                      </h2>
                      <p className="mt-0.5 text-xs text-muted">
                        Questions from classmates in {detail.matchedCourse?.name ?? 'this subject'}.
                      </p>
                    </div>
                    {detail.matchedCourse?.communityId ? (
                      <Button
                        size="sm"
                        variant="yellow"
                        onClick={() => {
                          setCommunityQuestionTitle(
                            `Question on: ${detail.video.title.slice(0, 120)}`,
                          );
                          setAskCommunityOpen(true);
                        }}
                      >
                        <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                        Ask a question about this video
                      </Button>
                    ) : (
                      <Link to={path('/community/discover')}>
                        <Button size="sm" variant="yellow">
                          Join course community to ask
                        </Button>
                      </Link>
                    )}
                  </div>

                  {communityQuestions.length === 0 ? (
                    <p className="text-xs text-muted">
                      No questions linked to this course yet. Start the discussion above!
                    </p>
                  ) : (
                    <div className="divide-y divide-line/60">
                      {communityQuestions.map((q) => (
                        <Link
                          key={q.id}
                          to={path(`/community/courses/${q.communityId}?post=${q.id}`)}
                          className="block py-3 transition-colors hover:text-primary-600"
                        >
                          <p className="text-sm font-medium text-fg">{q.title}</p>
                          <p className="mt-0.5 text-[11px] text-muted">
                            {q.authorName} · {q.replyCount} replies · {q.status}
                          </p>
                        </Link>
                      ))}
                    </div>
                  )}
                </GlassCard>
              ) : null}
            </div>

            <aside
              aria-label="Related educational videos"
              className={
                theatreMode
                  ? 'min-w-0 space-y-4'
                  : 'min-w-0 space-y-4 xl:sticky xl:top-20 xl:max-h-[calc(100dvh-6rem)] xl:self-start xl:overflow-y-auto xl:pr-1'
              }
            >
              <GlassCard className="space-y-3 p-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display text-sm font-bold text-fg">
                    Related educational videos
                  </h2>
                  {relatedVideos.length > 0 ? (
                    <Badge tone="neutral" className="tabular-nums">
                      {relatedVideos.length}
                    </Badge>
                  ) : null}
                </div>

                {visibleRelated.length === 0 ? (
                  <div className="space-y-2.5 py-2">
                    <p className="text-xs leading-relaxed text-muted">
                      No related educational videos are available for this topic yet. Explore the
                      Videos library to search another learning topic.
                    </p>
                    <Link to={path('/community/videos')} className="inline-block">
                      <Button size="sm" variant="secondary" pill>
                        Explore videos
                      </Button>
                    </Link>
                  </div>
                ) : (
                  <>
                    <div className="space-y-2.5">
                      {visibleRelated.map((v) => (
                        <CompactVideoCard key={v.id} video={v} />
                      ))}
                    </div>
                    {relatedVideos.length > 6 ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        pill
                        className="w-full"
                        onClick={() => setShowAllRelated((prev) => !prev)}
                      >
                        {showAllRelated
                          ? 'Show fewer videos'
                          : `More related videos (${relatedVideos.length - 6})`}
                      </Button>
                    ) : null}
                  </>
                )}
              </GlassCard>
            </aside>
          </div>
        )}
      </div>

      <Modal
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        title="Share Video to a Study Group"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (shareGroupId) shareMutation.mutate();
          }}
          className="space-y-4"
        >
          <label className="block space-y-1 text-xs font-medium text-fg">
            <span>Select one of your study groups</span>
            <select
              value={shareGroupId}
              onChange={(e) => setShareGroupId(e.target.value)}
              required
              className="w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm text-fg"
            >
              <option value="">Choose a study group...</option>
              {(groupsQuery.data?.myGroups ?? []).map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          </label>
          <textarea
            rows={2}
            value={shareCaption}
            onChange={(e) => setShareCaption(e.target.value)}
            placeholder="Optional note for your group..."
            className="w-full rounded-xl border border-line bg-surface p-2.5 text-sm text-fg"
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setShareOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="yellow" loading={shareMutation.isPending}>
              Share Video
            </Button>
          </div>
        </form>
      </Modal>

      <Modal open={reportOpen} onClose={() => setReportOpen(false)} title="Report this video">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            reportMutation.mutate();
          }}
          className="space-y-4"
        >
          <label className="block space-y-1 text-xs font-medium text-fg">
            <span>Reason</span>
            <select
              value={reportReason}
              onChange={(e) =>
                setReportReason(
                  e.target.value as
                    'inappropriate' | 'wrong_subject' | 'misleading' | 'broken' | 'other',
                )
              }
              className="w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm text-fg"
            >
              <option value="inappropriate">Inappropriate or unsafe</option>
              <option value="wrong_subject">Wrong course or subject</option>
              <option value="misleading">Misleading or inaccurate</option>
              <option value="broken">Broken or won&apos;t play</option>
              <option value="other">Other</option>
            </select>
          </label>
          <textarea
            rows={3}
            value={reportDetails}
            onChange={(e) => setReportDetails(e.target.value)}
            placeholder="Optional details for the moderators..."
            className="w-full rounded-xl border border-line bg-surface p-2.5 text-sm text-fg"
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setReportOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="danger" loading={reportMutation.isPending}>
              Submit Report
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={askCommunityOpen}
        onClose={() => setAskCommunityOpen(false)}
        title="Ask a question about this video"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (communityQuestionTitle.trim() && communityQuestionBody.trim()) {
              askCommunityMutation.mutate();
            }
          }}
          className="space-y-4"
        >
          <input
            type="text"
            value={communityQuestionTitle}
            onChange={(e) => setCommunityQuestionTitle(e.target.value)}
            placeholder="Question title"
            required
            className="w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm text-fg"
          />
          <textarea
            rows={4}
            value={communityQuestionBody}
            onChange={(e) => setCommunityQuestionBody(e.target.value)}
            placeholder="Describe what you need help with from this video..."
            required
            className="w-full rounded-xl border border-line bg-surface p-2.5 text-sm text-fg"
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setAskCommunityOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="yellow" loading={askCommunityMutation.isPending}>
              Post Question
            </Button>
          </div>
        </form>
      </Modal>
    </CommunityLayout>
  );
}
