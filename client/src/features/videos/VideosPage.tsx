import { useMutation, useQuery } from '@tanstack/react-query';
import { AlertCircle, BookOpen, Film, PlusCircle, Search, X } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAppPath } from '../../app/basePath';
import { useExperience } from '../../app/experience';
import {
  Badge,
  Button,
  EmptyState,
  ErrorState,
  GlassCard,
  Input,
  Modal,
  Skeleton,
  useToast,
} from '../../design';
import { ApiError } from '../../lib/apiClient';
import { CommunityLayout } from '../community/CommunityLayout';
import { VideoCard } from './VideoCard';
import { getVideosFeed, searchVideos, suggestVideoSource, type VideoCardItem } from './videosApi';

function VideoGridSection({ title, videos }: { title: string; videos: VideoCardItem[] }) {
  if (videos.length === 0) return null;
  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="font-display text-base font-semibold text-fg">{title}</h2>
        <span className="text-xs text-muted tabular-nums">{videos.length}</span>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {videos.map((v) => (
          <VideoCard key={v.id} video={v} />
        ))}
      </div>
    </section>
  );
}

export function VideosPage() {
  const exp = useExperience();
  const path = useAppPath();
  const toast = useToast();
  const [selectedCourseId, setSelectedCourseId] = useState<string>('');
  const [searchInput, setSearchInput] = useState('');
  const [activeSearch, setActiveSearch] = useState('');
  const [suggestOpen, setSuggestOpen] = useState(false);
  const [suggestKind, setSuggestKind] = useState<'channel' | 'playlist'>('channel');
  const [suggestUrl, setSuggestUrl] = useState('');
  const [suggestTitle, setSuggestTitle] = useState('');

  const feedQuery = useQuery({
    queryKey: ['videos', 'feed', selectedCourseId],
    queryFn: () => getVideosFeed(selectedCourseId || undefined),
  });

  const searchQuery = useQuery({
    queryKey: ['videos', 'search', activeSearch, selectedCourseId],
    queryFn: () => searchVideos(activeSearch, selectedCourseId || undefined),
    enabled: activeSearch.trim().length >= 2,
  });

  const suggestMutation = useMutation({
    mutationFn: () =>
      suggestVideoSource({
        kind: suggestKind,
        youtubeInput: suggestUrl.trim(),
        ...(suggestTitle.trim() ? { title: suggestTitle.trim() } : {}),
        ...(selectedCourseId ? { courseId: selectedCourseId } : {}),
      }),
    onSuccess: () => {
      toast.show({
        kind: 'success',
        title: 'Channel suggestion sent',
        description: 'An administrator will review and approve it.',
      });
      setSuggestOpen(false);
      setSuggestUrl('');
      setSuggestTitle('');
    },
    onError: (err) => {
      toast.show({
        kind: 'error',
        title: 'Could not submit suggestion',
        description: err instanceof ApiError ? err.message : 'Check the YouTube URL.',
      });
    },
  });

  const feed = feedQuery.data;
  const heading = exp.isShs ? 'Videos for your subjects' : 'Videos for your courses';
  const popularTitle = exp.isShs ? 'Popular in your subjects' : 'Popular in your courses';

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = searchInput.trim();
    if (trimmed.length >= 2) setActiveSearch(trimmed);
    else setActiveSearch('');
  };

  return (
    <CommunityLayout>
      <div className="space-y-6">
        {/* Header & Search */}
        <GlassCard bright className="p-5">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-highlightYellow text-onYellow shadow-sm">
                <Film className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <h1 className="font-display text-xl font-bold tracking-tight text-fg sm:text-2xl">
                  {heading}
                </h1>
                <p className="mt-0.5 text-xs text-muted sm:text-sm">
                  {exp.isShs
                    ? 'Safe educational YouTube videos for your SHS subjects, topics, and WASSCE revision.'
                    : 'Curated and cached educational videos matched to your current and planned courses.'}
                </p>
              </div>
            </div>

            <Button
              type="button"
              size="sm"
              variant="whiteOutline"
              onClick={() => setSuggestOpen(true)}
            >
              <PlusCircle className="h-4 w-4" aria-hidden="true" />
              Suggest a channel
            </Button>
          </div>

          <form onSubmit={handleSearchSubmit} className="mt-4 flex flex-wrap gap-2">
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchInput}
                onChange={(e) => {
                  setSearchInput(e.target.value);
                  if (!e.target.value.trim()) setActiveSearch('');
                }}
                placeholder={
                  exp.isShs
                    ? 'Search educational videos for any SHS subject or topic...'
                    : 'Search educational videos for the selected course...'
                }
                className="w-full rounded-xl border border-line bg-surface/90 py-2 pl-9 pr-3 text-sm text-fg placeholder:text-muted focus:border-primary-500 focus:outline-none"
              />
            </div>
            <Button type="submit" variant="yellow" size="sm">
              Search
            </Button>
            {activeSearch ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  setSearchInput('');
                  setActiveSearch('');
                }}
              >
                <X className="h-4 w-4" aria-hidden="true" />
                Clear
              </Button>
            ) : null}
          </form>

          {/* Course / Subject Filter Chips */}
          {feed && feed.courses.length > 0 ? (
            <div className="mt-3.5 flex flex-wrap gap-2" role="group" aria-label="Filter by course">
              <button
                type="button"
                onClick={() => setSelectedCourseId('')}
                className={`rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
                  selectedCourseId === ''
                    ? 'border-primary-600 bg-primary-900 text-onPrimary dark:border-highlightYellow dark:bg-highlightYellow dark:text-onYellow'
                    : 'border-line bg-surface/70 text-fg hover:border-primary-400'
                }`}
              >
                All
              </button>
              {feed.courses.map((c) => {
                const active = selectedCourseId === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setSelectedCourseId(c.id)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
                      active
                        ? 'border-primary-600 bg-primary-900 text-onPrimary dark:border-highlightYellow dark:bg-highlightYellow dark:text-onYellow'
                        : 'border-line bg-surface/70 text-fg hover:border-primary-400'
                    }`}
                  >
                    <span>{c.code ? `${c.code} · ${c.name}` : c.name}</span>
                    {c.enrollmentStatus === 'planned' ? <Badge tone="yellow">Planned</Badge> : null}
                  </button>
                );
              })}
            </div>
          ) : null}
        </GlassCard>

        {/* Notices */}
        {(feed?.notices ?? [])
          .concat(searchQuery.data?.notice ? [searchQuery.data.notice] : [])
          .map((notice, idx) => (
            <GlassCard
              key={idx}
              className="flex items-center gap-2.5 border-highlightYellow/50 bg-yellow-50/75 px-4 py-3 text-xs text-fg dark:bg-highlightYellow/12"
            >
              <AlertCircle className="h-4 w-4 shrink-0 text-highlightYellowText dark:text-highlightYellow" />
              <span>{notice}</span>
            </GlassCard>
          ))}

        {/* Loading / Error / Content */}
        {feedQuery.isLoading ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-60 w-full rounded-2xl" />
            ))}
          </div>
        ) : feedQuery.isError ? (
          <ErrorState
            title="Could not load videos"
            message="Please check your connection and try again."
            onRetry={() => void feedQuery.refetch()}
          />
        ) : !feed?.enabled ? (
          <GlassCard className="p-8">
            <EmptyState
              icon={Film}
              title="Videos are currently paused"
              description="An administrator has temporarily turned off Videos for your workspace."
            />
          </GlassCard>
        ) : activeSearch ? (
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-fg">
                Search results for &ldquo;{activeSearch}&rdquo;
              </h2>
              {searchQuery.data ? <Badge tone="primary">{searchQuery.data.source}</Badge> : null}
            </div>
            {searchQuery.isLoading ? (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {Array.from({ length: 3 }).map((_, i) => (
                  <Skeleton key={i} className="h-60 w-full rounded-2xl" />
                ))}
              </div>
            ) : searchQuery.isError ? (
              <ErrorState
                title="Could not search videos"
                message={
                  searchQuery.error instanceof ApiError
                    ? searchQuery.error.message
                    : 'Please check your connection and try again.'
                }
                onRetry={() => void searchQuery.refetch()}
              />
            ) : !searchQuery.data?.items.length ? (
              <GlassCard className="p-8">
                <EmptyState
                  icon={Search}
                  title="No matching videos found"
                  description="Try a different educational keyword or suggest a trusted YouTube channel for this subject."
                  action={
                    <Button variant="yellow" onClick={() => setSuggestOpen(true)}>
                      Suggest a channel
                    </Button>
                  }
                />
              </GlassCard>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {searchQuery.data.items.map((v) => (
                  <VideoCard key={v.id} video={v} />
                ))}
              </div>
            )}
          </section>
        ) : feed.courses.length === 0 ? (
          <GlassCard className="p-8">
            <EmptyState
              icon={BookOpen}
              title={exp.isShs ? 'Pick your SHS subjects first' : 'Add your courses first'}
              description={
                exp.isShs
                  ? 'Choose your Core and Elective subjects for tailored recommendations, or search any SHS topic above.'
                  : 'Add your current or planned courses so we can match educational videos to what you are studying.'
              }
              action={
                <Link to={path('/courses')}>
                  <Button variant="yellow">
                    {exp.isShs ? 'Choose Subjects' : 'Go to Courses'}
                  </Button>
                </Link>
              }
            />
          </GlassCard>
        ) : feed.recommended.length === 0 &&
          feed.continueWatching.length === 0 &&
          feed.savedForLater.length === 0 ? (
          <GlassCard className="p-8">
            <EmptyState
              icon={Film}
              title="No videos for this selection yet"
              description="No curated videos match this course or subject yet. You can suggest a trusted educational channel to the admin."
              action={
                <Button variant="yellow" onClick={() => setSuggestOpen(true)}>
                  Suggest a channel
                </Button>
              }
            />
          </GlassCard>
        ) : (
          <div className="space-y-8">
            <VideoGridSection title="Continue watching" videos={feed.continueWatching} />
            <VideoGridSection title="Recommended for you" videos={feed.recommended} />
            <VideoGridSection title="Saved for later" videos={feed.savedForLater} />
            <VideoGridSection title={popularTitle} videos={feed.popular} />
          </div>
        )}
      </div>

      <Modal
        open={suggestOpen}
        onClose={() => setSuggestOpen(false)}
        title="Suggest a YouTube Channel or Playlist"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            suggestMutation.mutate();
          }}
          className="space-y-4"
        >
          <p className="text-xs text-muted">
            Suggestions go to the admin review queue before appearing in the library.
          </p>
          <label className="block space-y-1 text-xs font-medium text-fg">
            <span>Type</span>
            <select
              value={suggestKind}
              onChange={(e) => setSuggestKind(e.target.value as 'channel' | 'playlist')}
              className="w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm text-fg"
            >
              <option value="channel">YouTube Channel</option>
              <option value="playlist">YouTube Playlist</option>
            </select>
          </label>
          <Input
            label="YouTube URL or ID"
            value={suggestUrl}
            onChange={(e) => setSuggestUrl(e.target.value)}
            placeholder={
              suggestKind === 'channel'
                ? 'https://www.youtube.com/@khanacademy'
                : 'https://www.youtube.com/playlist?list=...'
            }
            required
          />
          <Input
            label="Channel or Playlist Name (optional)"
            value={suggestTitle}
            onChange={(e) => setSuggestTitle(e.target.value)}
            placeholder="e.g. MIT OpenCourseWare"
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setSuggestOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="yellow" loading={suggestMutation.isPending}>
              Submit Suggestion
            </Button>
          </div>
        </form>
      </Modal>
    </CommunityLayout>
  );
}
