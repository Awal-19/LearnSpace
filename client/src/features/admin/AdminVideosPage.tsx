import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  EyeOff,
  Film,
  Flame,
  Gauge,
  Plus,
  RefreshCw,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { useState } from 'react';
import {
  Badge,
  Button,
  EmptyState,
  GlassCard,
  Input,
  Skeleton,
  StatCard,
  Tabs,
  useToast,
} from '../../design';
import { ApiError, ADMIN_API_BASE_URL, request } from '../../lib/apiClient';
import {
  addAdminVideoBlocklist,
  createAdminVideoSource,
  getAdminVideoCoverage,
  getAdminVideosOverview,
  listAdminVideoBlocklist,
  listAdminVideoReports,
  listAdminVideoSources,
  removeAdminVideoBlocklist,
  resolveAdminVideoReport,
  syncAdminVideoSource,
  updateAdminVideoSettings,
  updateAdminVideoSourceStatus,
} from '../videos/videosApi';

type AdminVideosTab = 'sources' | 'reports' | 'coverage' | 'blocklist' | 'settings';

export function AdminVideosPage() {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<AdminVideosTab>('sources');
  const [sourceFilter, setSourceFilter] = useState<string>('');

  // Add source form
  const [kind, setKind] = useState<'channel' | 'playlist'>('channel');
  const [youtubeInput, setYoutubeInput] = useState('');
  const [title, setTitle] = useState('');
  const [learnerScope, setLearnerScope] = useState<'university' | 'shs'>('university');
  const [targetType, setTargetType] = useState<'course_key' | 'subject'>('course_key');
  const [courseKey, setCourseKey] = useState('');
  const [courseCode, setCourseCode] = useState('');
  const [subjectId, setSubjectId] = useState('');

  // Blocklist form
  const [blockKind, setBlockKind] = useState<'channel' | 'domain'>('channel');
  const [blockValue, setBlockValue] = useState('');
  const [blockReason, setBlockReason] = useState('');

  const overviewQuery = useQuery({
    queryKey: ['admin', 'videos', 'overview'],
    queryFn: getAdminVideosOverview,
  });

  const sourcesQuery = useQuery({
    queryKey: ['admin', 'videos', 'sources', sourceFilter],
    queryFn: () => listAdminVideoSources(sourceFilter || undefined),
  });

  const reportsQuery = useQuery({
    queryKey: ['admin', 'videos', 'reports'],
    queryFn: () => listAdminVideoReports(),
    enabled: tab === 'reports',
  });

  const coverageQuery = useQuery({
    queryKey: ['admin', 'videos', 'coverage'],
    queryFn: getAdminVideoCoverage,
    enabled: tab === 'coverage',
  });

  const blocklistQuery = useQuery({
    queryKey: ['admin', 'videos', 'blocklist'],
    queryFn: listAdminVideoBlocklist,
    enabled: tab === 'blocklist',
  });

  const shsSubjectsQuery = useQuery({
    queryKey: ['admin', 'shs', 'subjects-list'],
    queryFn: () =>
      request<{ items: Array<{ id: string; name: string; code: string | null }> }>(
        '/shs/subjects',
        { baseUrl: ADMIN_API_BASE_URL },
      ).catch(() => ({ items: [] })),
  });

  const invalidateAll = () => {
    void queryClient.invalidateQueries({ queryKey: ['admin', 'videos'] });
  };

  const addSourceMutation = useMutation({
    mutationFn: () =>
      createAdminVideoSource({
        kind,
        youtubeInput: youtubeInput.trim(),
        ...(title.trim() ? { title: title.trim() } : {}),
        learnerScope,
        targetType: learnerScope === 'shs' ? 'subject' : targetType,
        ...(learnerScope === 'university' && courseKey.trim()
          ? { courseKey: courseKey.trim(), courseCode: courseCode.trim() || undefined }
          : {}),
        ...(learnerScope === 'shs' && subjectId ? { subjectId } : {}),
        status: 'approved',
      }),
    onSuccess: () => {
      toast.show({ kind: 'success', title: 'Source added & approved' });
      setYoutubeInput('');
      setTitle('');
      setCourseKey('');
      setCourseCode('');
      invalidateAll();
    },
    onError: (err) => {
      toast.show({
        kind: 'error',
        title: 'Could not add source',
        description: err instanceof ApiError ? err.message : 'Check the YouTube URL or ID.',
      });
    },
  });

  const sourceStatusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: 'pending' | 'approved' | 'blocked' }) =>
      updateAdminVideoSourceStatus(id, status),
    onSuccess: () => {
      toast.show({ kind: 'success', title: 'Source status updated' });
      invalidateAll();
    },
  });

  const syncMutation = useMutation({
    mutationFn: (id: string) => syncAdminVideoSource(id),
    onSuccess: (res) => {
      if (res.error) {
        toast.show({ kind: 'info', title: 'Sync finished with notice', description: res.error });
      } else {
        toast.show({ kind: 'success', title: `Synced ${res.syncedCount} eligible videos` });
      }
      invalidateAll();
    },
    onError: (err) => {
      toast.show({
        kind: 'error',
        title: 'Sync failed',
        description: err instanceof ApiError ? err.message : 'Try again shortly.',
      });
    },
  });

  const resolveReportMutation = useMutation({
    mutationFn: ({
      id,
      action,
    }: {
      id: string;
      action: 'dismiss' | 'hide_video' | 'block_channel';
    }) => resolveAdminVideoReport(id, { action }),
    onSuccess: () => {
      toast.show({ kind: 'success', title: 'Report resolved' });
      invalidateAll();
    },
  });

  const addBlockMutation = useMutation({
    mutationFn: () =>
      addAdminVideoBlocklist({
        kind: blockKind,
        value: blockValue.trim(),
        ...(blockReason.trim() ? { reason: blockReason.trim() } : {}),
      }),
    onSuccess: () => {
      toast.show({ kind: 'success', title: 'Added to blocklist' });
      setBlockValue('');
      setBlockReason('');
      invalidateAll();
    },
  });

  const removeBlockMutation = useMutation({
    mutationFn: (id: string) => removeAdminVideoBlocklist(id),
    onSuccess: () => {
      toast.show({ kind: 'success', title: 'Removed from blocklist' });
      invalidateAll();
    },
  });

  const settingsMutation = useMutation({
    mutationFn: updateAdminVideoSettings,
    onSuccess: () => {
      toast.show({ kind: 'success', title: 'Video settings updated' });
      invalidateAll();
    },
  });

  const overview = overviewQuery.data;

  return (
    <div className="space-y-6">
      <div className="admin-hero-band rounded-2xl p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-highlightYellow text-onYellow shadow-sm">
              <Film className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-display text-2xl font-bold tracking-tight text-fg">
                  Community Videos
                </h1>
                <Badge tone={overview?.youtubeConfigured ? 'primary' : 'coral'}>
                  {overview?.youtubeConfigured ? 'YouTube API Connected' : 'Curated / Cache Only'}
                </Badge>
              </div>
              <p className="mt-0.5 text-sm text-muted">
                Manage curated channels &amp; playlists, API quota budget, SHS safety, and reported
                videos.
              </p>
            </div>
          </div>

          {overview ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                variant={overview.settings.featureVideosUniversity ? 'yellow' : 'whiteOutline'}
                onClick={() =>
                  settingsMutation.mutate({
                    featureVideosUniversity: !overview.settings.featureVideosUniversity,
                  })
                }
              >
                University: {overview.settings.featureVideosUniversity ? 'ON' : 'OFF'}
              </Button>
              <Button
                size="sm"
                variant={overview.settings.featureVideosShs ? 'yellow' : 'whiteOutline'}
                onClick={() =>
                  settingsMutation.mutate({
                    featureVideosShs: !overview.settings.featureVideosShs,
                  })
                }
              >
                SHS: {overview.settings.featureVideosShs ? 'ON' : 'OFF'}
              </Button>
            </div>
          ) : null}
        </div>
      </div>

      {overview?.today.warned80 ? (
        <GlassCard className="flex items-center gap-3 border-highlightYellow/60 bg-yellow-50/80 p-4 dark:bg-highlightYellow/12">
          <AlertTriangle className="h-5 w-5 shrink-0 text-highlightYellowText dark:text-highlightYellow" />
          <p className="text-sm font-medium text-fg">
            YouTube API usage has reached{' '}
            {Math.max(overview.today.searchPct, overview.today.unitPct)}% of today&apos;s budget.
            Live search automatically pauses at 100% while curated and cached videos stay online.
          </p>
        </GlassCard>
      ) : null}

      {overviewQuery.isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-28 w-full rounded-2xl" />
          ))}
        </div>
      ) : overview ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard
            label="Daily Search Budget"
            value={`${overview.today.searchCalls} / ${overview.today.dailySearchBudget}`}
            sub={`${overview.today.searchPct}% used · ${overview.today.unitsUsed} API units`}
            icon={Gauge}
            accent="bg-highlightYellow/25 text-highlightYellowText dark:text-highlightYellow"
          />
          <StatCard
            label="Cache Hit Rate"
            value={`${overview.today.cacheHitRate}%`}
            sub={`${overview.today.cacheHits} hits · ${overview.today.cacheMisses} misses`}
            icon={Flame}
            accent="bg-primary-100 text-primary-700 dark:bg-primary-500/20 dark:text-primary-300"
            bright
          />
          <StatCard
            label="Approved Sources"
            value={overview.counts.approvedSources}
            sub={`${overview.counts.pendingSources} pending · ${overview.counts.activeVideos} active videos`}
            icon={CheckCircle2}
            accent="bg-primary-50 text-primary-600 dark:bg-primary-400/20 dark:text-primary-300"
          />
          <StatCard
            label="Open Reports"
            value={overview.counts.openReports}
            sub="Moderation queue"
            icon={ShieldAlert}
            accent="bg-coral-100 text-accentRed dark:bg-coral-500/22 dark:text-accentRed"
            bright
          />
        </div>
      ) : null}

      <Tabs
        value={tab}
        onChange={setTab}
        items={[
          { id: 'sources', label: 'Curated Sources' },
          { id: 'reports', label: `Reports (${overview?.counts.openReports ?? 0})` },
          { id: 'coverage', label: 'Coverage & Popular' },
          { id: 'blocklist', label: 'Blocklist' },
          { id: 'settings', label: 'Settings' },
        ]}
      />

      {tab === 'sources' ? (
        <div className="space-y-6">
          <GlassCard bright className="p-5">
            <h2 className="font-display text-base font-semibold text-fg">
              Add Channel or Playlist
            </h2>
            <p className="mt-0.5 text-xs text-muted">
              Attach a trusted YouTube channel or playlist to a university course key or an SHS
              subject.
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                addSourceMutation.mutate();
              }}
              className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
            >
              <label className="space-y-1 text-xs font-medium text-fg">
                <span>Source Type</span>
                <select
                  value={kind}
                  onChange={(e) => setKind(e.target.value as 'channel' | 'playlist')}
                  className="w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm text-fg"
                >
                  <option value="channel">YouTube Channel</option>
                  <option value="playlist">YouTube Playlist</option>
                </select>
              </label>

              <Input
                label={kind === 'channel' ? 'Channel URL, @handle, or UC ID' : 'Playlist URL or ID'}
                value={youtubeInput}
                onChange={(e) => setYoutubeInput(e.target.value)}
                placeholder={
                  kind === 'channel'
                    ? '@khanacademy or UC...'
                    : 'https://youtube.com/playlist?list=...'
                }
                required
              />

              <label className="space-y-1 text-xs font-medium text-fg">
                <span>Learner Scope</span>
                <select
                  value={learnerScope}
                  onChange={(e) => {
                    const next = e.target.value as 'university' | 'shs';
                    setLearnerScope(next);
                    setTargetType(next === 'shs' ? 'subject' : 'course_key');
                  }}
                  className="w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm text-fg"
                >
                  <option value="university">University</option>
                  <option value="shs">SHS (Approved Only)</option>
                </select>
              </label>

              {learnerScope === 'university' ? (
                <Input
                  label="Course Name (Normalised Key)"
                  value={courseKey}
                  onChange={(e) => setCourseKey(e.target.value)}
                  placeholder="e.g. Data Structures & Algorithms"
                  required
                />
              ) : (
                <label className="space-y-1 text-xs font-medium text-fg">
                  <span>SHS Subject</span>
                  <select
                    value={subjectId}
                    onChange={(e) => setSubjectId(e.target.value)}
                    required
                    className="w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm text-fg"
                  >
                    <option value="">Select subject...</option>
                    {(shsSubjectsQuery.data?.items ?? []).map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              <Input
                label="Display Title (optional)"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Auto-filled from YouTube if blank"
              />

              {learnerScope === 'university' ? (
                <Input
                  label="Course Code (optional)"
                  value={courseCode}
                  onChange={(e) => setCourseCode(e.target.value)}
                  placeholder="e.g. CS 204"
                />
              ) : null}

              <div className="flex items-end sm:col-span-2 lg:col-span-2">
                <Button type="submit" variant="yellow" loading={addSourceMutation.isPending}>
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Add &amp; Approve Source
                </Button>
              </div>
            </form>
          </GlassCard>

          <GlassCard className="p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display text-base font-semibold text-fg">
                Configured &amp; Student-Suggested Sources
              </h2>
              <select
                aria-label="Filter sources by status"
                value={sourceFilter}
                onChange={(e) => setSourceFilter(e.target.value)}
                className="rounded-xl border border-line bg-surface px-3 py-1.5 text-xs text-fg"
              >
                <option value="">All statuses</option>
                <option value="pending">Pending review</option>
                <option value="approved">Approved</option>
                <option value="blocked">Blocked</option>
              </select>
            </div>

            {sourcesQuery.isLoading ? (
              <Skeleton className="h-40 w-full" />
            ) : !sourcesQuery.data?.items.length ? (
              <EmptyState
                icon={Film}
                title="No video sources yet"
                description="Add a trusted YouTube channel or playlist above to populate student video feeds."
              />
            ) : (
              <>
                <div className="space-y-3 md:hidden">
                  {sourcesQuery.data.items.map((src) => (
                    <div
                      key={src.id}
                      className="space-y-2.5 rounded-2xl border border-line/75 bg-surface2/45 p-3.5 text-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="truncate font-semibold text-fg">{src.title}</div>
                          <div className="truncate text-[11px] text-muted">
                            {src.kind} · {src.youtubeId}
                            {src.suggestedByStudent ? ' · Student suggestion' : ''}
                          </div>
                        </div>
                        <Badge
                          tone={
                            src.status === 'approved'
                              ? 'success'
                              : src.status === 'blocked'
                                ? 'danger'
                                : 'yellow'
                          }
                        >
                          {src.status}
                        </Badge>
                      </div>
                      {src.syncError ? (
                        <div className="text-[11px] text-danger">{src.syncError}</div>
                      ) : null}
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Badge tone={src.learnerScope === 'shs' ? 'yellow' : 'primary'}>
                            {src.learnerScope.toUpperCase()}
                          </Badge>
                          <span className="text-muted">
                            {src.subject?.name ?? src.courseKey ?? 'General'} ·{' '}
                            {src._count?.items ?? 0} videos
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {src.status !== 'approved' ? (
                            <Button
                              size="sm"
                              variant="yellow"
                              onClick={() =>
                                sourceStatusMutation.mutate({ id: src.id, status: 'approved' })
                              }
                            >
                              Approve
                            </Button>
                          ) : (
                            <Button
                              size="sm"
                              variant="secondary"
                              loading={syncMutation.isPending}
                              onClick={() => syncMutation.mutate(src.id)}
                            >
                              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                              Sync
                            </Button>
                          )}
                          {src.status !== 'blocked' ? (
                            <Button
                              size="sm"
                              variant="danger"
                              onClick={() =>
                                sourceStatusMutation.mutate({ id: src.id, status: 'blocked' })
                              }
                            >
                              Block
                            </Button>
                          ) : null}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="hidden overflow-x-auto md:block">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-line/70 text-[11px] uppercase tracking-wider text-muted">
                      <tr>
                        <th className="py-2.5 pr-3">Source</th>
                        <th className="py-2.5 pr-3">Scope / Target</th>
                        <th className="py-2.5 pr-3">Videos</th>
                        <th className="py-2.5 pr-3">Status</th>
                        <th className="py-2.5 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line/50">
                      {sourcesQuery.data.items.map((src) => (
                        <tr key={src.id} className="hover:bg-onPrimary/[0.04]">
                          <td className="py-3 pr-3">
                            <div className="font-semibold text-fg">{src.title}</div>
                            <div className="text-[11px] text-muted">
                              {src.kind} · {src.youtubeId}
                              {src.suggestedByStudent ? ' · Student suggestion' : ''}
                            </div>
                            {src.syncError ? (
                              <div className="mt-0.5 text-[11px] text-danger">{src.syncError}</div>
                            ) : null}
                          </td>
                          <td className="py-3 pr-3">
                            <Badge tone={src.learnerScope === 'shs' ? 'yellow' : 'primary'}>
                              {src.learnerScope.toUpperCase()}
                            </Badge>
                            <div className="mt-1 text-muted">
                              {src.subject?.name ?? src.courseKey ?? 'General'}
                            </div>
                          </td>
                          <td className="py-3 pr-3 tabular-nums text-fg">
                            {src._count?.items ?? 0}
                          </td>
                          <td className="py-3 pr-3">
                            <Badge
                              tone={
                                src.status === 'approved'
                                  ? 'success'
                                  : src.status === 'blocked'
                                    ? 'danger'
                                    : 'yellow'
                              }
                            >
                              {src.status}
                            </Badge>
                          </td>
                          <td className="py-3 text-right">
                            <div className="inline-flex flex-wrap justify-end gap-1.5">
                              {src.status !== 'approved' ? (
                                <Button
                                  size="sm"
                                  variant="yellow"
                                  onClick={() =>
                                    sourceStatusMutation.mutate({ id: src.id, status: 'approved' })
                                  }
                                >
                                  Approve
                                </Button>
                              ) : (
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  loading={syncMutation.isPending}
                                  onClick={() => syncMutation.mutate(src.id)}
                                >
                                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                                  Sync
                                </Button>
                              )}
                              {src.status !== 'blocked' ? (
                                <Button
                                  size="sm"
                                  variant="danger"
                                  onClick={() =>
                                    sourceStatusMutation.mutate({ id: src.id, status: 'blocked' })
                                  }
                                >
                                  Block
                                </Button>
                              ) : null}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </GlassCard>
        </div>
      ) : null}

      {tab === 'reports' ? (
        <GlassCard className="p-5">
          <h2 className="mb-4 font-display text-base font-semibold text-fg">
            Reported Videos Queue
          </h2>
          {reportsQuery.isLoading ? (
            <Skeleton className="h-32 w-full" />
          ) : !reportsQuery.data?.items.length ? (
            <EmptyState
              icon={CheckCircle2}
              title="No video reports"
              description="Student reports on videos will appear here for quick moderation."
            />
          ) : (
            <div className="space-y-3">
              {reportsQuery.data.items.map((rep) => (
                <div
                  key={rep.id}
                  className="flex flex-col justify-between gap-3 rounded-xl border border-line/70 bg-surface/60 p-4 sm:flex-row sm:items-center"
                >
                  <div className="flex items-start gap-3">
                    <img
                      src={rep.video.thumbnailUrl}
                      alt=""
                      className="h-14 w-24 shrink-0 rounded-lg object-cover"
                      loading="lazy"
                    />
                    <div className="space-y-1 text-xs">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-fg">{rep.video.title}</span>
                        <Badge tone={rep.status === 'open' ? 'coral' : 'neutral'}>
                          {rep.status}
                        </Badge>
                        <Badge tone="neutral">{rep.reason}</Badge>
                      </div>
                      <p className="text-muted">
                        Channel: {rep.video.channelTitle} · Reported by {rep.user.name} (
                        {rep.learnerScope.toUpperCase()})
                      </p>
                      {rep.details ? <p className="text-fg">&ldquo;{rep.details}&rdquo;</p> : null}
                    </div>
                  </div>

                  {rep.status === 'open' ? (
                    <div className="flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() =>
                          resolveReportMutation.mutate({ id: rep.id, action: 'dismiss' })
                        }
                      >
                        Dismiss
                      </Button>
                      <Button
                        size="sm"
                        variant="danger"
                        onClick={() =>
                          resolveReportMutation.mutate({ id: rep.id, action: 'hide_video' })
                        }
                      >
                        <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                        Hide for everyone
                      </Button>
                      <Button
                        size="sm"
                        variant="danger"
                        onClick={() =>
                          resolveReportMutation.mutate({ id: rep.id, action: 'block_channel' })
                        }
                      >
                        <Ban className="h-3.5 w-3.5" aria-hidden="true" />
                        Block channel
                      </Button>
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </GlassCard>
      ) : null}

      {tab === 'coverage' ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <GlassCard className="p-5">
            <h2 className="mb-3 font-display text-base font-semibold text-fg">
              Most Watched Videos
            </h2>
            {coverageQuery.isLoading ? (
              <Skeleton className="h-32 w-full" />
            ) : !coverageQuery.data?.mostWatched.length ? (
              <p className="text-xs text-muted">No watch activity recorded yet.</p>
            ) : (
              <div className="space-y-2.5">
                {coverageQuery.data.mostWatched.map((v) => (
                  <div
                    key={v.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-line/60 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-fg">{v.title}</p>
                      <p className="text-muted">{v.channelTitle}</p>
                    </div>
                    <div className="shrink-0 text-right tabular-nums">
                      <p className="font-semibold text-fg">{v.watchers} learners</p>
                      <p className="text-muted">{Math.round(v.totalWatchedSeconds / 60)} min</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </GlassCard>

          <GlassCard className="p-5">
            <h2 className="mb-3 font-display text-base font-semibold text-fg">
              Courses &amp; Subjects Without Curated Videos
            </h2>
            {coverageQuery.isLoading ? (
              <Skeleton className="h-32 w-full" />
            ) : (
              <div className="space-y-4 text-xs">
                <div>
                  <p className="mb-1.5 font-semibold text-fg">
                    SHS Subjects ({coverageQuery.data?.missingShsSubjects.length ?? 0})
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {(coverageQuery.data?.missingShsSubjects ?? []).slice(0, 12).map((s) => (
                      <Badge key={s.id} tone="coral">
                        {s.name}
                      </Badge>
                    ))}
                  </div>
                </div>
                <div>
                  <p className="mb-1.5 font-semibold text-fg">
                    Top University Courses ({coverageQuery.data?.missingUniCourses.length ?? 0})
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {(coverageQuery.data?.missingUniCourses ?? []).slice(0, 12).map((c) => (
                      <Badge key={c.courseKey} tone="yellow">
                        {c.name} ({c.studentCount})
                      </Badge>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </GlassCard>
        </div>
      ) : null}

      {tab === 'blocklist' ? (
        <div className="space-y-4">
          <GlassCard bright className="p-5">
            <h2 className="mb-3 font-display text-base font-semibold text-fg">
              Add Channel or Domain to Blocklist
            </h2>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                addBlockMutation.mutate();
              }}
              className="grid gap-3 sm:grid-cols-4"
            >
              <label className="space-y-1 text-xs font-medium text-fg">
                <span>Type</span>
                <select
                  value={blockKind}
                  onChange={(e) => setBlockKind(e.target.value as 'channel' | 'domain')}
                  className="w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm text-fg"
                >
                  <option value="channel">YouTube Channel ID</option>
                  <option value="domain">Outbound Domain</option>
                </select>
              </label>
              <Input
                label="Value"
                value={blockValue}
                onChange={(e) => setBlockValue(e.target.value)}
                placeholder={blockKind === 'channel' ? 'UC...' : 'spam-domain.com'}
                required
              />
              <Input
                label="Reason (optional)"
                value={blockReason}
                onChange={(e) => setBlockReason(e.target.value)}
                placeholder="Off-topic or unsafe"
              />
              <div className="flex items-end">
                <Button type="submit" variant="danger" loading={addBlockMutation.isPending}>
                  Block
                </Button>
              </div>
            </form>
          </GlassCard>

          <GlassCard className="p-5">
            {!blocklistQuery.data?.items.length ? (
              <p className="text-xs text-muted">No blocked channels or domains.</p>
            ) : (
              <div className="divide-y divide-line/60">
                {blocklistQuery.data.items.map((b) => (
                  <div key={b.id} className="flex items-center justify-between py-2.5 text-xs">
                    <div>
                      <Badge tone="danger">{b.kind}</Badge>{' '}
                      <span className="ml-2 font-mono font-semibold text-fg">{b.value}</span>
                      {b.reason ? <span className="ml-2 text-muted">— {b.reason}</span> : null}
                    </div>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => removeBlockMutation.mutate(b.id)}
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </GlassCard>
        </div>
      ) : null}

      {tab === 'settings' && overview ? (
        <GlassCard className="p-5">
          <h2 className="mb-4 font-display text-base font-semibold text-fg">
            Quota &amp; Quality Filters
          </h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Input
              label="Daily Search Budget (calls)"
              type="number"
              defaultValue={overview.settings.videoDailySearchBudget}
              onBlur={(e) => {
                const v = Number(e.target.value);
                if (Number.isFinite(v) && v >= 0) {
                  settingsMutation.mutate({ videoDailySearchBudget: v });
                }
              }}
            />
            <Input
              label="Search Cache Days (1–30)"
              type="number"
              defaultValue={overview.settings.videoSearchCacheDays}
              onBlur={(e) => {
                const v = Number(e.target.value);
                if (Number.isFinite(v) && v >= 1 && v <= 30) {
                  settingsMutation.mutate({ videoSearchCacheDays: v });
                }
              }}
            />
            <Input
              label="Min Video Seconds"
              type="number"
              defaultValue={overview.settings.videoMinSeconds}
              onBlur={(e) => {
                const v = Number(e.target.value);
                if (Number.isFinite(v) && v >= 30) {
                  settingsMutation.mutate({ videoMinSeconds: v });
                }
              }}
            />
            <Input
              label="Max Video Seconds"
              type="number"
              defaultValue={overview.settings.videoMaxSeconds}
              onBlur={(e) => {
                const v = Number(e.target.value);
                if (Number.isFinite(v) && v >= 300) {
                  settingsMutation.mutate({ videoMaxSeconds: v });
                }
              }}
            />
          </div>
        </GlassCard>
      ) : null}
    </div>
  );
}
