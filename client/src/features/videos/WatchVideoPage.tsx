import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Bookmark,
  Bot,
  Clock,
  ExternalLink,
  Flag,
  NotebookPen,
  Play,
  Send,
  Share2,
  Trash2,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAppPath } from '../../app/basePath';
import { useExperience } from '../../app/experience';
import { Badge, Button, ErrorState, GlassCard, Modal, Skeleton, useToast } from '../../design';
import { ApiError } from '../../lib/apiClient';
import { fetchCommunityGroupsHub } from '../community/communityApi';
import { CommunityLayout } from '../community/CommunityLayout';
import {
  askAwalAboutVideo,
  createVideoNote,
  deleteVideoNote,
  formatVideoDuration,
  getVideoDetail,
  reportVideo,
  saveVideo,
  shareVideoToGroup,
  unsaveVideo,
  updateVideoProgress,
} from './videosApi';

declare global {
  interface Window {
    YT?: {
      Player: new (
        el: HTMLElement | string,
        opts: {
          videoId: string;
          host?: string;
          playerVars?: Record<string, string | number>;
          events?: {
            onReady?: (e: { target: YTPlayer }) => void;
            onStateChange?: (e: { data: number; target: YTPlayer }) => void;
          };
        },
      ) => YTPlayer;
      PlayerState?: { PLAYING: number; PAUSED: number; ENDED: number };
    };
    onYouTubeIframeAPIReady?: () => void;
  }
}

interface YTPlayer {
  getCurrentTime(): number;
  getDuration(): number;
  destroy(): void;
}

function loadYoutubeIframeApi(): Promise<void> {
  if (window.YT?.Player) return Promise.resolve();
  return new Promise((resolve) => {
    const existing = document.querySelector('script[src="https://www.youtube.com/iframe_api"]');
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prev?.();
      resolve();
    };
    if (!existing) {
      const s = document.createElement('script');
      s.src = 'https://www.youtube.com/iframe_api';
      s.async = true;
      document.head.appendChild(s);
    }
  });
}

export function WatchVideoPage() {
  const { videoId = '' } = useParams();
  const path = useAppPath();
  const exp = useExperience();
  const toast = useToast();
  const qc = useQueryClient();

  const [playerActive, setPlayerActive] = useState(false);
  const playerHostRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<YTPlayer | null>(null);
  const lastSavedPosRef = useRef(0);

  const [noteBody, setNoteBody] = useState('');
  const [noteTimestamp, setNoteTimestamp] = useState<number | null>(null);
  const noteInputRef = useRef<HTMLTextAreaElement | null>(null);

  const [shareOpen, setShareOpen] = useState(false);
  const [shareGroupId, setShareGroupId] = useState('');
  const [shareCaption, setShareCaption] = useState('');

  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState<
    'inappropriate' | 'wrong_subject' | 'misleading' | 'broken' | 'other'
  >('inappropriate');
  const [reportDetails, setReportDetails] = useState('');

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
  const detailRef = useRef(detail);
  detailRef.current = detail;

  // Mount official YouTube IFrame API only when the student taps play
  useEffect(() => {
    const currentDetail = detailRef.current;
    if (!playerActive || !currentDetail || !playerHostRef.current) return;
    let cancelled = false;
    let intervalId: number | undefined;

    const sendProgress = (deltaSeconds: number) => {
      const player = playerRef.current;
      const latest = detailRef.current;
      if (!player || !latest) return;
      const pos = Math.floor(player.getCurrentTime?.() ?? 0);
      const dur = Math.floor(player.getDuration?.() ?? latest.video.durationSeconds ?? 0);
      lastSavedPosRef.current = pos;
      void updateVideoProgress(latest.video.id, {
        courseId: latest.matchedCourse?.id ?? null,
        positionSeconds: pos,
        durationSeconds: dur,
        deltaWatchedSeconds: deltaSeconds,
      }).catch(() => undefined);
    };

    void loadYoutubeIframeApi().then(() => {
      if (cancelled || !playerHostRef.current || !window.YT?.Player) return;
      playerRef.current = new window.YT.Player(playerHostRef.current, {
        videoId: currentDetail.video.id,
        host: 'https://www.youtube-nocookie.com',
        playerVars: {
          autoplay: 1,
          rel: 0,
          modestbranding: 1,
          playsinline: 1,
          start:
            currentDetail.progress.positionSeconds > 5 ? currentDetail.progress.positionSeconds : 0,
        },
        events: {
          onStateChange: (ev) => {
            if (ev.data === 1) {
              if (!intervalId) {
                intervalId = window.setInterval(() => sendProgress(15), 15_000);
              }
            } else if (ev.data === 2 || ev.data === 0) {
              if (intervalId) {
                window.clearInterval(intervalId);
                intervalId = undefined;
              }
              sendProgress(ev.data === 0 ? 5 : 2);
            }
          },
        },
      });
    });

    return () => {
      cancelled = true;
      if (intervalId) window.clearInterval(intervalId);
      playerRef.current?.destroy?.();
      playerRef.current = null;
    };
  }, [playerActive, videoId]);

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
    mutationFn: () =>
      createVideoNote(videoId, {
        courseId: detail?.matchedCourse?.id ?? null,
        timestampSeconds: noteTimestamp,
        body: noteBody.trim(),
      }),
    onSuccess: () => {
      toast.show({
        kind: 'success',
        title: 'Saved to My Notes',
        description: detail?.matchedCourse
          ? `Filed under ${detail.matchedCourse.name}.`
          : 'Added to your Notes.',
      });
      setNoteBody('');
      setNoteTimestamp(null);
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

  const captureTimestamp = () => {
    const t = Math.floor(playerRef.current?.getCurrentTime?.() ?? lastSavedPosRef.current ?? 0);
    setNoteTimestamp(t);
    noteInputRef.current?.focus();
  };

  return (
    <CommunityLayout>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <Link
            to={path('/community/videos')}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-fg"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back to Videos
          </Link>
        </div>

        {detailQuery.isLoading ? (
          <Skeleton className="aspect-video w-full rounded-2xl" />
        ) : detailQuery.isError || !detail ? (
          <ErrorState
            title="Video unavailable"
            message="This video could not be loaded or is not approved for your workspace."
            onRetry={() => void detailQuery.refetch()}
          />
        ) : (
          <div className="grid gap-6 lg:grid-cols-3">
            {/* Left 2 columns: Player + Details + Ask AWAL */}
            <div className="space-y-5 lg:col-span-2">
              <GlassCard className="overflow-hidden">
                <div className="relative aspect-video w-full bg-primary-950">
                  {playerActive ? (
                    <div ref={playerHostRef} className="h-full w-full" />
                  ) : (
                    <button
                      type="button"
                      onClick={() => setPlayerActive(true)}
                      aria-label={`Play ${detail.video.title}`}
                      className="group relative h-full w-full text-left"
                    >
                      <img
                        src={detail.video.thumbnailUrl}
                        alt={detail.video.title}
                        className="h-full w-full object-cover"
                      />
                      <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-primary-950/40 transition-colors group-hover:bg-primary-950/55">
                        <span className="flex h-16 w-16 items-center justify-center rounded-full bg-highlightYellow text-onYellow shadow-xl transition-transform group-hover:scale-105">
                          <Play className="ml-1 h-7 w-7 fill-current" aria-hidden="true" />
                        </span>
                        <span className="rounded-full bg-primary-950/80 px-3 py-1 text-xs font-semibold text-onPrimary">
                          Tap to load player · {formatVideoDuration(detail.video.durationSeconds)}
                        </span>
                      </div>
                    </button>
                  )}
                </div>

                <div className="space-y-4 p-5">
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
                    <h1 className="font-display text-lg font-bold text-fg sm:text-xl">
                      {detail.video.title}
                    </h1>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
                      <span>Channel: {detail.video.channelTitle}</span>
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

                  {/* Action Buttons */}
                  <div className="flex flex-wrap gap-2 border-y border-line/60 py-3">
                    <Button
                      size="sm"
                      variant={detail.saved ? 'yellow' : 'secondary'}
                      onClick={() => saveMutation.mutate()}
                      loading={saveMutation.isPending}
                    >
                      <Bookmark className="h-4 w-4" aria-hidden="true" />
                      {detail.saved ? 'Saved' : 'Save for later'}
                    </Button>

                    <Button size="sm" variant="secondary" onClick={() => setShareOpen(true)}>
                      <Share2 className="h-4 w-4" aria-hidden="true" />
                      Share to study group
                    </Button>

                    <Button size="sm" variant="secondary" onClick={captureTimestamp}>
                      <NotebookPen className="h-4 w-4" aria-hidden="true" />
                      Add to my notes
                    </Button>

                    <Button size="sm" variant="ghost" onClick={() => setReportOpen(true)}>
                      <Flag className="h-4 w-4 text-accentRed" aria-hidden="true" />
                      Report
                    </Button>
                  </div>

                  {detail.video.description ? (
                    <p className="whitespace-pre-line text-xs leading-relaxed text-muted">
                      {detail.video.description}
                    </p>
                  ) : null}
                </div>
              </GlassCard>

              {/* Honest AI Help */}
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
                        AWAL cannot watch videos. It uses only the title, description, and the notes
                        you write or paste.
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
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={awalQuestion}
                          onChange={(e) => setAwalQuestion(e.target.value)}
                          placeholder="Ask a question about the topic or your notes..."
                          className="flex-1 rounded-xl border border-line bg-surface/90 px-3 py-2 text-xs text-fg placeholder:text-muted focus:border-primary-500 focus:outline-none"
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
                      <div className="rounded-xl border border-line/70 bg-surface/80 p-3.5 text-xs leading-relaxed text-fg whitespace-pre-line">
                        {awalAnswer}
                      </div>
                    ) : null}
                  </div>
                </div>
              </GlassCard>
            </div>

            {/* Right column: My Notes */}
            <div className="space-y-4">
              <GlassCard className="p-5">
                <h2 className="font-display text-base font-semibold text-fg">My notes</h2>
                <p className="mt-0.5 text-xs text-muted">
                  Saved automatically to your Notes
                  {detail.matchedCourse ? ` under ${detail.matchedCourse.name}` : ''}.
                </p>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (noteBody.trim()) addNoteMutation.mutate();
                  }}
                  className="mt-3 space-y-2.5"
                >
                  {noteTimestamp !== null ? (
                    <div className="flex items-center justify-between rounded-lg bg-highlightYellow/20 px-2.5 py-1 text-xs font-medium text-fg">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3 w-3" aria-hidden="true" />
                        Timestamp: {formatVideoDuration(noteTimestamp)}
                      </span>
                      <button
                        type="button"
                        onClick={() => setNoteTimestamp(null)}
                        className="text-[11px] text-muted hover:text-fg"
                      >
                        Remove
                      </button>
                    </div>
                  ) : null}

                  <textarea
                    ref={noteInputRef}
                    rows={3}
                    value={noteBody}
                    onChange={(e) => setNoteBody(e.target.value)}
                    placeholder="Write a key takeaway or formula..."
                    className="w-full rounded-xl border border-line bg-surface/90 p-2.5 text-xs text-fg placeholder:text-muted focus:border-primary-500 focus:outline-none"
                  />

                  <div className="flex items-center justify-between gap-2">
                    <Button type="button" size="sm" variant="ghost" onClick={captureTimestamp}>
                      <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                      Timestamp
                    </Button>
                    <Button
                      type="submit"
                      size="sm"
                      variant="yellow"
                      loading={addNoteMutation.isPending}
                      disabled={!noteBody.trim()}
                    >
                      Save note
                    </Button>
                  </div>
                </form>

                <div className="mt-4 space-y-2.5">
                  {detail.notes.length === 0 ? (
                    <p className="text-xs text-muted">No notes for this video yet.</p>
                  ) : (
                    detail.notes.map((n) => (
                      <div
                        key={n.id}
                        className="rounded-xl border border-line/60 bg-surface/65 p-3 text-xs"
                      >
                        <div className="mb-1 flex items-center justify-between">
                          {n.timestampSeconds !== null ? (
                            <Badge tone="yellow">{formatVideoDuration(n.timestampSeconds)}</Badge>
                          ) : (
                            <span className="text-[10px] text-muted">Note</span>
                          )}
                          <button
                            type="button"
                            aria-label="Delete note"
                            onClick={() => deleteNoteMutation.mutate(n.id)}
                            className="text-muted hover:text-danger"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                        <p className="whitespace-pre-line text-fg">{n.body}</p>
                      </div>
                    ))
                  )}
                </div>
              </GlassCard>
            </div>
          </div>
        )}
      </div>

      {/* Share to Study Group Modal */}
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

      {/* Report Modal */}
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
    </CommunityLayout>
  );
}
