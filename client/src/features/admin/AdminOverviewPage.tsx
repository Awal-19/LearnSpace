import { useQuery } from '@tanstack/react-query';
import {
  Activity,
  AlertCircle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  FileText,
  GraduationCap,
  MessageSquare,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  UploadCloud,
  Users,
} from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Avatar,
  Badge,
  Button,
  ChartCard,
  EmptyState,
  GlassCard,
  motion,
  MOTION_SPRING,
  Skeleton,
  StaggerContainer,
  StaggerItem,
  StatCard,
  VerifiedBadge,
} from '../../design';
import {
  CHART_GRID_STROKE,
  CHART_SERIES,
  CHART_SURFACE,
  CHART_TEXT,
  CHART_TICK_FILL,
} from '../../design/palette';
import { fetchAdminOverview, type AdminRange } from './adminApi';

export function AdminOverviewPage() {
  const [range, setRange] = useState<AdminRange>('30d');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

  const query = useQuery({
    queryKey: ['admin', 'overview', range, from, to],
    queryFn: () =>
      fetchAdminOverview({
        range,
        from: range === 'custom' && from ? from : undefined,
        to: range === 'custom' && to ? to : undefined,
      }),
  });

  if (query.isLoading) {
    return (
      <div className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
        </div>
        <Skeleton className="h-72" />
      </div>
    );
  }

  if (query.isError || !query.data) {
    return (
      <GlassCard className="p-6 text-center">
        <p className="text-sm text-danger">Could not load admin overview.</p>
        <Button size="sm" className="mt-3" onClick={() => void query.refetch()}>
          Retry
        </Button>
      </GlassCard>
    );
  }

  const { stats, series, topFeatures, topCourses, recentSignups, recentErrors, systemHealth } =
    query.data;
  const hasSeriesData = series.some(
    (s) => s.signups > 0 || s.dau > 0 || s.aiMessages > 0 || s.uploads > 0,
  );

  const cards = [
    {
      label: 'Total users',
      value: stats.totalUsers,
      sub: `+${stats.newToday} today · +${stats.new7d} (7d) · +${stats.new30d} (30d)`,
      icon: Users,
      accent: 'bg-primary-100 text-primary-700 dark:bg-primary-600/30 dark:text-primary-300',
      bright: false,
    },
    {
      label: 'Active users',
      value: `${stats.dau} / ${stats.wau} / ${stats.mau}`,
      sub: 'DAU / WAU / MAU',
      icon: Activity,
      accent: 'bg-highlightYellow text-onYellow shadow-sm',
      bright: true,
    },
    {
      label: 'Verified / Unverified',
      value: `${stats.verifiedUsers} / ${stats.unverifiedUsers}`,
      sub: 'Email verification status',
      icon: CheckCircle2,
      accent: 'bg-primary-50 text-primary-600 dark:bg-primary-400/22 dark:text-primary-300',
      bright: false,
    },
    {
      label: 'AI messages',
      value: stats.totalAiMessages,
      sub: 'Total chat messages',
      icon: MessageSquare,
      accent: 'bg-coral-100 text-accentRed dark:bg-coral-500/22 dark:text-accentRed',
      bright: true,
    },
    {
      label: 'Uploads',
      value: stats.totalUploads,
      sub: 'Chat files & documents',
      icon: UploadCloud,
      accent:
        'bg-yellow-100 text-highlightYellowText dark:bg-highlightYellow/20 dark:text-highlightYellow',
      bright: true,
    },
    {
      label: 'Documents processed',
      value: stats.totalDocumentsProcessed,
      sub: 'Ready study documents',
      icon: FileText,
      accent: 'bg-primary-100 text-primary-700 dark:bg-primary-600/30 dark:text-primary-300',
      bright: false,
    },
    {
      label: 'Notes created',
      value: stats.totalNotes,
      sub: 'Total student notes',
      icon: BookOpen,
      accent:
        'border border-line bg-surface text-primary-900 dark:border-onPrimary/30 dark:bg-onPrimary/18 dark:text-onPrimary',
      bright: true,
    },
    {
      label: 'Quizzes taken',
      value: stats.totalQuizzesTaken,
      sub: 'Completed quiz attempts',
      icon: GraduationCap,
      accent: 'bg-coral-100 text-accentRed dark:bg-coral-500/22 dark:text-accentRed',
      bright: false,
    },
  ];

  const chartTooltipStyle = {
    borderRadius: '0.75rem',
    border: `1px solid ${CHART_GRID_STROKE}`,
    backgroundColor: CHART_SURFACE,
    color: CHART_TEXT,
    fontSize: '12px',
  };

  return (
    <div className="space-y-6">
      <GlassCard className="admin-hero-band relative overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-yellow-400/60 bg-yellow-100/85 px-2.5 py-0.5 text-xs font-semibold text-highlightYellowText dark:border-highlightYellow/40 dark:bg-highlightYellow/15 dark:text-highlightYellow">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Platform Command Center</span>
            </div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-fg sm:text-3xl">
              Admin Overview
            </h1>
            <p className="text-sm text-muted">
              Live platform metrics from the LearnSpace database.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div
              role="group"
              aria-label="Date range"
              className="inline-flex flex-wrap gap-1 rounded-xl border border-line/70 bg-surface2/80 p-1 dark:border-onPrimary/14 dark:bg-onPrimary/[0.06]"
            >
              {(['7d', '30d', '90d', 'custom'] as AdminRange[]).map((r) => {
                const active = range === r;
                return (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setRange(r)}
                    className={`relative rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors duration-fast ${
                      active ? 'text-onPrimary dark:text-onYellow' : 'text-muted hover:text-fg'
                    }`}
                  >
                    {active ? (
                      <motion.span
                        layoutId="admin-overview-range"
                        transition={MOTION_SPRING}
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 rounded-lg bg-primary-900 shadow-sm dark:bg-highlightYellow"
                      />
                    ) : null}
                    <span className="relative z-10">
                      {r === 'custom' ? 'Custom' : r.toUpperCase()}
                    </span>
                  </button>
                );
              })}
            </div>
            {range === 'custom' ? (
              <div className="flex items-center gap-2">
                <input
                  type="date"
                  value={from}
                  onChange={(e) => setFrom(e.target.value)}
                  className="h-9 rounded-xl border border-line bg-surface px-2.5 text-xs text-fg focus:border-primary-500 focus:outline-none"
                />
                <span className="text-xs text-muted">to</span>
                <input
                  type="date"
                  value={to}
                  onChange={(e) => setTo(e.target.value)}
                  className="h-9 rounded-xl border border-line bg-surface px-2.5 text-xs text-fg focus:border-primary-500 focus:outline-none"
                />
              </div>
            ) : null}
          </div>
        </div>
      </GlassCard>

      <StaggerContainer className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((c) => (
          <StaggerItem key={c.label} className="flex">
            <StatCard
              className="w-full"
              label={c.label}
              value={c.value}
              sub={c.sub}
              icon={c.icon}
              accent={c.accent}
              bright={c.bright}
            />
          </StaggerItem>
        ))}
      </StaggerContainer>

      <div className="grid gap-6 lg:grid-cols-2">
        <ChartCard
          title="Sign-ups & Daily Active Users"
          icon={TrendingUp}
          iconClassName="bg-highlightYellow text-onYellow shadow-sm"
        >
          {!hasSeriesData ? (
            <EmptyState
              icon={Users}
              title="No activity in this range"
              description="Sign-ups and active user trends will appear here once recorded."
            />
          ) : (
            <div className="mt-4 h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={series}>
                  <CartesianGrid stroke={CHART_GRID_STROKE} strokeDasharray="3 3" opacity={0.35} />
                  <XAxis dataKey="date" tick={{ fontSize: 11, fill: CHART_TICK_FILL }} />
                  <YAxis tick={{ fontSize: 11, fill: CHART_TICK_FILL }} allowDecimals={false} />
                  <Tooltip contentStyle={chartTooltipStyle} />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Area
                    type="monotone"
                    dataKey="signups"
                    name="Sign-ups"
                    stroke={CHART_SERIES[0]}
                    strokeWidth={2.5}
                    fill={CHART_SERIES[0]}
                    fillOpacity={0.22}
                  />
                  <Area
                    type="monotone"
                    dataKey="dau"
                    name="DAU"
                    stroke={CHART_SERIES[1]}
                    strokeDasharray="5 4"
                    strokeWidth={2.5}
                    fill={CHART_SERIES[1]}
                    fillOpacity={0.2}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </ChartCard>

        <ChartCard
          title="AI Messages & Uploads per Day"
          icon={MessageSquare}
          iconClassName="bg-coral-100 text-accentRed dark:bg-coral-500/22 dark:text-accentRed"
        >
          {!hasSeriesData ? (
            <EmptyState
              icon={MessageSquare}
              title="No AI or upload activity"
              description="Daily AI messages and uploads will appear here."
            />
          ) : (
            <div className="mt-4 h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={series}>
                  <CartesianGrid stroke={CHART_GRID_STROKE} strokeDasharray="3 3" opacity={0.35} />
                  <XAxis dataKey="date" tick={{ fontSize: 11, fill: CHART_TICK_FILL }} />
                  <YAxis tick={{ fontSize: 11, fill: CHART_TICK_FILL }} allowDecimals={false} />
                  <Tooltip contentStyle={chartTooltipStyle} />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Bar
                    dataKey="aiMessages"
                    name="AI messages"
                    fill={CHART_SERIES[0]}
                    radius={[6, 6, 0, 0]}
                  />
                  <Bar
                    dataKey="uploads"
                    name="Uploads"
                    fill={CHART_SERIES[2]}
                    radius={[6, 6, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </ChartCard>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <GlassCard>
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-fg">Recent Sign-ups</h2>
            <Link
              to="/admin/users"
              className="inline-flex items-center gap-1 text-xs font-semibold text-primary-600 hover:underline dark:text-primary-400"
            >
              View all
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
          {recentSignups.length === 0 ? (
            <p className="mt-4 text-sm text-muted">No users yet.</p>
          ) : (
            <ul className="mt-3 divide-y divide-line/80 text-sm">
              {recentSignups.map((u) => (
                <li
                  key={u.id}
                  className="-mx-2 flex items-center justify-between gap-2.5 rounded-xl px-2 py-2.5 transition-colors hover:bg-surface2/50"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <Avatar name={u.name} size="sm" />
                    <div className="min-w-0">
                      <Link
                        to={`/admin/users/${u.id}`}
                        className="inline-flex max-w-full items-center gap-1 font-medium text-fg hover:text-primary-600 hover:underline"
                      >
                        <span className="truncate">{u.name}</span>
                        {u.emailVerified ? <VerifiedBadge /> : null}
                      </Link>
                      <p className="truncate text-xs text-muted">{u.email}</p>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </GlassCard>

        <GlassCard>
          <h2 className="font-display text-base font-semibold text-fg">
            Active Features &amp; Top Courses
          </h2>
          <div className="mt-4 space-y-4 text-sm">
            {topFeatures.length > 0 ? (
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-muted">
                  AI Features
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {topFeatures.map((f) => (
                    <Badge key={f.feature} tone="primary">
                      {f.feature}: {f.count}
                    </Badge>
                  ))}
                </div>
              </div>
            ) : (
              <p className="text-xs text-muted">No AI feature events in this range.</p>
            )}
            {topCourses.length > 0 ? (
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-muted">
                  Top Courses
                </p>
                <ul className="mt-2 space-y-1.5">
                  {topCourses.map((c) => (
                    <li
                      key={c.id}
                      className="flex items-center justify-between rounded-xl bg-surface2/50 px-3 py-2 text-xs"
                    >
                      <span className="truncate font-medium text-fg">{c.name}</span>
                      <span className="shrink-0 font-semibold text-muted tabular-nums">
                        {c.activityCount} items
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        </GlassCard>

        <GlassCard>
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-success dark:text-success" aria-hidden="true" />
            <h2 className="font-display text-base font-semibold text-fg">
              System Health &amp; Recent Errors
            </h2>
          </div>
          <div className="mt-3 grid grid-cols-1 gap-2.5 text-xs sm:grid-cols-2">
            {Object.entries(systemHealth)
              .filter(([, v]) => typeof v === 'string')
              .map(([k, v]) => (
                <div
                  key={k}
                  className="flex items-center justify-between rounded-xl border border-line/80 bg-surface2/40 px-3 py-2"
                >
                  <span className="capitalize font-medium text-muted">{k}</span>
                  <Badge tone={v === 'up' || v === 'configured' ? 'success' : 'warning'}>
                    {String(v)}
                  </Badge>
                </div>
              ))}
          </div>
          <div className="mt-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted">
              Recent 5xx Errors
            </p>
            {recentErrors.length === 0 ? (
              <div className="mt-2 rounded-xl border border-dashed border-line bg-surface2/30 p-3 text-xs text-muted">
                No server errors logged.
              </div>
            ) : (
              <ul className="mt-2 space-y-1.5 text-xs">
                {recentErrors.slice(0, 4).map((err) => (
                  <li
                    key={err.id}
                    className="flex min-w-0 items-start gap-2 rounded-xl border border-danger/20 bg-danger/5 p-2 text-danger"
                  >
                    <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span className="min-w-0 flex-1 break-words">
                      {err.method} {err.route} — {err.message}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </GlassCard>
      </div>
    </div>
  );
}
