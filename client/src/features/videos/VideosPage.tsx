import { useMutation, useQuery } from '@tanstack/react-query';
import { AlertCircle, BookOpen, Film, PlusCircle, Search, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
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
  Textarea,
  useToast,
} from '../../design';
import { ApiError } from '../../lib/apiClient';
import { CommunityLayout } from '../community/CommunityLayout';
import { VideoCard } from './VideoCard';
import { getVideosFeed, searchVideos, suggestVideoSource, type VideoCardItem } from './videosApi';
import { getEducationalSuggestions, type VideoSuggestion } from './videoSuggestions';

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

/** Validates that a URL suggestion uses HTTPS and points to youtube.com or youtu.be. */
export function validateYoutubeSuggestionUrl(raw: string): string | null {
  const value = raw.trim();
  if (!value) return 'Please enter a YouTube channel or playlist link.';
  if (/^[a-z]+:\/\//i.test(value)) {
    try {
      const parsed = new URL(value);
      const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
      const isYoutube = host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtu.be';
      if (parsed.protocol !== 'https:') {
        return 'Only https:// YouTube links are allowed.';
      }
      if (!isYoutube) {
        return 'Please enter a link from youtube.com or youtu.be.';
      }
    } catch {
      return 'Please enter a valid YouTube link.';
    }
  }
  return null;
}

export function VideosPage() {
  const exp = useExperience();
  const path = useAppPath();
  const toast = useToast();
  const [selectedCourseId, setSelectedCourseId] = useState<string>('');
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSuggestQuery, setDebouncedSuggestQuery] = useState('');
  const [activeSearch, setActiveSearch] = useState('');
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const searchBoxRef = useRef<HTMLDivElement>(null);
  const [suggestOpen, setSuggestOpen] = useState(false);
  const [suggestKind, setSuggestKind] = useState<'channel' | 'playlist'>('channel');
  const [suggestUrl, setSuggestUrl] = useState('');
  const [suggestCourseId, setSuggestCourseId] = useState('');
  const [suggestNote, setSuggestNote] = useState('');
  const [suggestError, setSuggestError] = useState<string | null>(null);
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
        ...(suggestCourseId || selectedCourseId
          ? { courseId: suggestCourseId || selectedCourseId }
          : {}),
        ...(suggestNote.trim() ? { note: suggestNote.trim() } : {}),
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
      setSuggestNote('');
      setSuggestError(null);
    },
    onError: (err) => {
      const msg = err instanceof ApiError ? err.message : 'Check the YouTube URL.';
      setSuggestError(msg);
      toast.show({
        kind: 'error',
        title: 'Could not submit suggestion',
        description: msg,
      });
    },
  });

  const feed = feedQuery.data;
  const heading = exp.isShs ? 'Videos for your subjects' : 'Videos for your courses';
  const popularTitle = exp.isShs ? 'Popular in your subjects' : 'Popular in your courses';

  useEffect(() => {
    const trimmed = searchInput.trim();
    if (!trimmed) {
      setDebouncedSuggestQuery('');
      return;
    }
    const id = setTimeout(() => setDebouncedSuggestQuery(trimmed), 80);
    return () => clearTimeout(id);
  }, [searchInput]);

  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setSuggestionsOpen(false);
        setHighlightedIndex(-1);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, []);

  const selectedCourseName = useMemo(
    () => feed?.courses.find((c) => c.id === selectedCourseId)?.name ?? null,
    [feed?.courses, selectedCourseId],
  );

  const suggestions = useMemo<VideoSuggestion[]>(() => {
    if (!debouncedSuggestQuery) return [];
    return getEducationalSuggestions(debouncedSuggestQuery, {
      extraSubjects: feed?.courses.map((c) => c.name) ?? [],
      activeSubject: selectedCourseName,
      limit: 6,
    });
  }, [debouncedSuggestQuery, feed?.courses, selectedCourseName]);

  const selectSuggestion = (label: string) => {
    setSearchInput(label);
    setActiveSearch(label);
    setSuggestionsOpen(false);
    setHighlightedIndex(-1);
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (suggestionsOpen && highlightedIndex >= 0 && suggestions[highlightedIndex]) {
      selectSuggestion(suggestions[highlightedIndex]!.label);
      return;
    }
    const trimmed = searchInput.trim();
    setSuggestionsOpen(false);
    setHighlightedIndex(-1);
    if (trimmed.length >= 2) setActiveSearch(trimmed);
    else setActiveSearch('');
  };

  return (
    <CommunityLayout>
      <div className="space-y-6">
        {/* Header & Search */}
        <GlassCard bright className="p-5">
          <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
            <div className="flex min-w-0 flex-1 items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-highlightYellow text-onYellow shadow-sm">
                <Film className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <h1 className="font-display text-xl font-bold tracking-tight text-fg sm:text-2xl">
                  {heading}
                </h1>
                <p className="mt-0.5 text-sm text-muted">
                  {exp.isShs
                    ? 'Safe educational YouTube videos for your SHS subjects, topics, and WASSCE revision.'
                    : 'Curated and cached educational videos matched to your current and planned courses.'}
                </p>
              </div>
            </div>

            <Button
              type="button"
              size="md"
              variant="secondary"
              pill
              className="w-full xl:w-auto"
              onClick={() => {
                setSuggestCourseId(selectedCourseId || '');
                setSuggestError(null);
                setSuggestOpen(true);
              }}
            >
              <PlusCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Suggest a channel</span>
            </Button>
          </div>

          <form
            onSubmit={handleSearchSubmit}
            className="mt-4 flex flex-col gap-2.5 sm:flex-row sm:items-center"
          >
            <div ref={searchBoxRef} className="relative min-w-0 flex-1">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
                aria-hidden="true"
              />
              <input
                type="search"
                role="combobox"
                aria-autocomplete="list"
                aria-expanded={suggestionsOpen && suggestions.length > 0}
                aria-controls="video-search-suggestions"
                aria-activedescendant={
                  suggestionsOpen && highlightedIndex >= 0
                    ? `video-suggestion-${highlightedIndex}`
                    : undefined
                }
                autoComplete="off"
                value={searchInput}
                onFocus={() => {
                  if (searchInput.trim()) setSuggestionsOpen(true);
                }}
                onChange={(e) => {
                  const val = e.target.value;
                  setSearchInput(val);
                  setSuggestionsOpen(Boolean(val.trim()));
                  setHighlightedIndex(-1);
                  if (!val.trim()) setActiveSearch('');
                }}
                onKeyDown={(e) => {
                  if (!suggestionsOpen || suggestions.length === 0) {
                    if (e.key === 'ArrowDown' && suggestions.length > 0) {
                      setSuggestionsOpen(true);
                      setHighlightedIndex(0);
                      e.preventDefault();
                    }
                    return;
                  }
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setHighlightedIndex((prev) => (prev + 1) % suggestions.length);
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setHighlightedIndex((prev) => (prev <= 0 ? suggestions.length - 1 : prev - 1));
                  } else if (e.key === 'Escape') {
                    e.preventDefault();
                    setSuggestionsOpen(false);
                    setHighlightedIndex(-1);
                  }
                }}
                placeholder={
                  exp.isShs ? 'Search videos for your subjects' : 'Search videos for your courses'
                }
                aria-label={
                  exp.isShs ? 'Search videos for your subjects' : 'Search videos for your courses'
                }
                className="h-11 w-full rounded-xl border border-[rgb(var(--color-input-border))] bg-[rgb(var(--color-input-bg))] pl-10 pr-3.5 text-base font-medium text-fg placeholder:text-[rgb(var(--color-placeholder))] focus:border-primary-600 focus:outline-none focus:ring-2 focus:ring-primary-600/15"
              />

              {suggestionsOpen && suggestions.length > 0 ? (
                <ul
                  id="video-search-suggestions"
                  role="listbox"
                  aria-label="Educational search suggestions"
                  className="absolute left-0 right-0 top-[calc(100%+6px)] z-40 max-h-72 overflow-y-auto rounded-2xl border border-[rgb(var(--color-input-border))] bg-[rgb(var(--glass-bg-elevated))] py-1.5 shadow-lg backdrop-blur-[var(--backdrop-blur)]"
                >
                  {suggestions.map((item, idx) => {
                    const active = idx === highlightedIndex;
                    const q = searchInput.trim();
                    const matchIdx = item.label.toLowerCase().indexOf(q.toLowerCase());
                    return (
                      <li
                        key={item.label}
                        id={`video-suggestion-${idx}`}
                        role="option"
                        aria-selected={active}
                        onMouseEnter={() => setHighlightedIndex(idx)}
                        onMouseDown={(e) => {
                          e.preventDefault();
                          selectSuggestion(item.label);
                        }}
                        className={`flex cursor-pointer items-center justify-between gap-3 px-3.5 py-2.5 text-sm transition-colors ${
                          active
                            ? 'bg-primary-100 text-fg dark:bg-onPrimary/[0.14]'
                            : 'text-fg hover:bg-surface2/80 dark:hover:bg-onPrimary/[0.08]'
                        }`}
                      >
                        <span className="flex min-w-0 items-center gap-2.5">
                          <Search className="h-3.5 w-3.5 shrink-0 text-muted" aria-hidden="true" />
                          <span className="truncate font-medium">
                            {matchIdx >= 0 && q.length > 0 ? (
                              <>
                                {item.label.slice(0, matchIdx)}
                                <strong className="font-bold text-fg">
                                  {item.label.slice(matchIdx, matchIdx + q.length)}
                                </strong>
                                {item.label.slice(matchIdx + q.length)}
                              </>
                            ) : (
                              item.label
                            )}
                          </span>
                        </span>
                        <span className="shrink-0 text-[11px] font-semibold text-muted">
                          {item.subject}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              ) : null}
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <Button type="submit" variant="yellow" size="md" className="h-11 w-full sm:w-auto">
                Search
              </Button>
              {activeSearch ? (
                <Button
                  type="button"
                  variant="secondary"
                  size="md"
                  className="h-11 shrink-0"
                  onClick={() => {
                    setSearchInput('');
                    setActiveSearch('');
                  }}
                >
                  <X className="h-4 w-4 shrink-0" aria-hidden="true" />
                  Clear
                </Button>
              ) : null}
            </div>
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
              <GlassCard className="space-y-4 p-8">
                <EmptyState
                  icon={Search}
                  title="No educational videos found. Try searching for a school subject or learning topic."
                  description="LearnSpace strictly shows educational tutorials, explanations, experiments, and exam preparation — never movies, music videos, or entertainment."
                  action={
                    <Button
                      variant="secondary"
                      pill
                      onClick={() => {
                        setSuggestCourseId(selectedCourseId || '');
                        setSuggestError(null);
                        setSuggestOpen(true);
                      }}
                    >
                      Suggest a channel
                    </Button>
                  }
                />
                <div className="flex flex-wrap justify-center gap-2 pt-1">
                  {[
                    'Mathematics',
                    'Photosynthesis',
                    'Computer Networking',
                    'Human Anatomy',
                    'Chemistry experiments',
                    'English Grammar',
                  ].map((topic) => (
                    <button
                      key={topic}
                      type="button"
                      onClick={() => {
                        setSearchInput(topic);
                        setActiveSearch(topic);
                      }}
                      className="rounded-full border border-[rgb(var(--color-input-border))] bg-surface px-3.5 py-1.5 text-xs font-semibold text-fg transition-colors hover:border-primary-600 hover:bg-surface2"
                    >
                      {topic}
                    </button>
                  ))}
                </div>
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
                  <Button variant="primary">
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
        onClose={() => {
          setSuggestOpen(false);
          setSuggestError(null);
        }}
        title="Suggest a YouTube Channel or Playlist"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const validationError = validateYoutubeSuggestionUrl(suggestUrl);
            if (validationError) {
              setSuggestError(validationError);
              return;
            }
            setSuggestError(null);
            suggestMutation.mutate();
          }}
          className="space-y-4"
        >
          <p className="text-sm text-muted">
            Suggestions go to the admin review queue before appearing in the library (up to 5 per
            day).
          </p>
          <label className="block space-y-1.5 text-sm font-semibold text-fg">
            <span>Type</span>
            <select
              value={suggestKind}
              onChange={(e) => setSuggestKind(e.target.value as 'channel' | 'playlist')}
              className="h-11 w-full rounded-xl border border-[rgb(var(--color-input-border))] bg-[rgb(var(--color-input-bg))] px-3 text-base font-medium text-fg focus:border-primary-600 focus:outline-none"
            >
              <option value="channel">YouTube Channel</option>
              <option value="playlist">YouTube Playlist</option>
            </select>
          </label>
          <Input
            label="YouTube URL or ID"
            value={suggestUrl}
            onChange={(e) => {
              setSuggestUrl(e.target.value);
              if (suggestError) setSuggestError(null);
            }}
            placeholder={
              suggestKind === 'channel'
                ? 'https://www.youtube.com/@khanacademy'
                : 'https://www.youtube.com/playlist?list=...'
            }
            error={suggestError ?? undefined}
            required
          />
          {feed && feed.courses.length > 0 ? (
            <label className="block space-y-1.5 text-sm font-semibold text-fg">
              <span>{exp.isShs ? 'Subject (optional)' : 'Course (optional)'}</span>
              <select
                value={suggestCourseId}
                onChange={(e) => setSuggestCourseId(e.target.value)}
                className="h-11 w-full rounded-xl border border-[rgb(var(--color-input-border))] bg-[rgb(var(--color-input-bg))] px-3 text-base font-medium text-fg focus:border-primary-600 focus:outline-none"
              >
                <option value="">Any / general</option>
                {feed.courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code ? `${c.code} · ${c.name}` : c.name}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <Input
            label="Channel or Playlist Name (optional)"
            value={suggestTitle}
            onChange={(e) => setSuggestTitle(e.target.value)}
            placeholder="e.g. MIT OpenCourseWare"
          />
          <Textarea
            label="Why is this helpful? (optional)"
            value={suggestNote}
            onChange={(e) => setSuggestNote(e.target.value)}
            placeholder="Briefly share which topics this explains well."
            rows={2}
            maxLength={500}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setSuggestOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={suggestMutation.isPending}>
              Submit Suggestion
            </Button>
          </div>
        </form>
      </Modal>
    </CommunityLayout>
  );
}
