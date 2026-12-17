import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Headphones,
  RefreshCw,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import { useState } from 'react';
import { Badge, Button, GlassCard, Skeleton, useToast } from '../../design';
import { ApiError } from '../../lib/apiClient';
import {
  approveAdminInstitutionRequest,
  fetchAdminErrorLogs,
  fetchAdminInstitutionRequests,
  fetchAdminLiveRoomsHealth,
  fetchAdminLoginHistory,
  fetchAdminSystemHealth,
  rejectAdminInstitutionRequest,
  runAdminLiveRoomsHealthCheck,
  type AdminLiveRoomsHealthResponse,
} from './adminApi';

function checkTone(
  status: 'ok' | 'warn' | 'fail' | 'skipped' | 'healthy' | 'degraded' | 'unhealthy',
): 'success' | 'warning' | 'danger' | 'neutral' {
  if (status === 'ok' || status === 'healthy') return 'success';
  if (status === 'warn' || status === 'degraded') return 'warning';
  if (status === 'fail' || status === 'unhealthy') return 'danger';
  return 'neutral';
}

export function AdminSystemPage() {
  const toast = useToast();
  const qc = useQueryClient();
  const [suspiciousOnly, setSuspiciousOnly] = useState(false);
  const [runningRoomCheck, setRunningRoomCheck] = useState(false);
  const [liveRoomsResult, setLiveRoomsResult] = useState<AdminLiveRoomsHealthResponse | null>(null);

  const healthQuery = useQuery({
    queryKey: ['admin', 'health'],
    queryFn: fetchAdminSystemHealth,
  });
  const roomsHealthQuery = useQuery({
    queryKey: ['admin', 'live-rooms-health'],
    queryFn: () => fetchAdminLiveRoomsHealth(false),
  });
  const loginsQuery = useQuery({
    queryKey: ['admin', 'login-history', suspiciousOnly],
    queryFn: () => fetchAdminLoginHistory(suspiciousOnly),
  });
  const errorsQuery = useQuery({
    queryKey: ['admin', 'error-logs'],
    queryFn: fetchAdminErrorLogs,
  });
  const institutionRequestsQuery = useQuery({
    queryKey: ['admin', 'institution-requests'],
    queryFn: fetchAdminInstitutionRequests,
  });
  const [busyInstReqId, setBusyInstReqId] = useState<string | null>(null);

  const handleInstitutionRequestAction = async (id: string, action: 'approve' | 'reject') => {
    setBusyInstReqId(id);
    try {
      if (action === 'approve') {
        await approveAdminInstitutionRequest(id);
      } else {
        await rejectAdminInstitutionRequest(id);
      }
      await qc.invalidateQueries({ queryKey: ['admin', 'institution-requests'] });
      toast.show({
        kind: 'success',
        title:
          action === 'approve' ? 'Institution approved & added' : 'Institution request rejected',
      });
    } catch (err) {
      toast.show({
        kind: 'error',
        title: 'Could not update institution request',
        description: err instanceof ApiError ? err.message : 'Please try again.',
      });
    } finally {
      setBusyInstReqId(null);
    }
  };

  const roomHealth = liveRoomsResult ?? roomsHealthQuery.data;

  const handleRunRoomChecks = async () => {
    setRunningRoomCheck(true);
    try {
      const res = await runAdminLiveRoomsHealthCheck();
      setLiveRoomsResult(res);
      qc.setQueryData(['admin', 'live-rooms-health'], res);
      toast.show({
        kind: res.overall === 'healthy' ? 'success' : 'error',
        title:
          res.overall === 'healthy'
            ? 'Live Rooms checks passed'
            : 'Live Rooms check found an issue',
        description:
          res.overall === 'healthy'
            ? 'Auth and test room create/delete round-trip succeeded.'
            : res.authCheck.status === 'fail'
              ? res.authCheck.detail
              : res.urlCheck.status === 'fail'
                ? res.urlCheck.detail
                : res.roundTripCheck.detail,
      });
    } catch (err) {
      toast.show({
        kind: 'error',
        title: 'Could not run Live Rooms checks',
        description: err instanceof ApiError ? err.message : 'Please try again.',
      });
    } finally {
      setRunningRoomCheck(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-4 rounded-2xl border border-primary-200/80 bg-gradient-to-br from-primary-50 via-surface to-primary-50/70 p-5 shadow-sm dark:border-line/90 dark:from-primary-600/10 dark:via-surface dark:to-primary-500/10 sm:p-6">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-successScale-500/15 text-success dark:text-success">
          <Activity className="h-5 w-5" aria-hidden="true" />
        </div>
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-fg">
            System &amp; Security
          </h1>
          <p className="mt-0.5 text-sm text-muted">
            Service health, LiveKit study rooms diagnostics, login history, and server error logs.
          </p>
        </div>
      </div>

      {healthQuery.isLoading ? (
        <Skeleton className="h-28 rounded-2xl" />
      ) : healthQuery.data ? (
        <GlassCard className="p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-base font-semibold">Service Health</h2>
            <span className="rounded-full bg-surface2 px-3 py-1 text-xs font-medium text-muted">
              v{healthQuery.data.version} · {healthQuery.data.nodeVersion} · Uptime{' '}
              {healthQuery.data.uptimeSeconds}s
            </span>
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-5">
            {[
              { name: 'API', val: healthQuery.data.api },
              {
                name: `Database (${healthQuery.data.dbLatencyMs}ms)`,
                val: healthQuery.data.database,
              },
              {
                name: `Email (${healthQuery.data.emailProvider ?? 'auto'})`,
                val: healthQuery.data.email,
              },
              { name: 'AI Provider', val: healthQuery.data.ai },
              { name: 'Storage', val: healthQuery.data.storage },
            ].map((s) => (
              <div
                key={s.name}
                className="flex flex-col gap-2 rounded-xl border border-line/80 bg-surface2/40 p-3.5 text-sm"
              >
                <p className="text-xs font-medium text-muted">{s.name}</p>
                <div>
                  <Badge tone={s.val === 'up' || s.val === 'configured' ? 'success' : 'warning'}>
                    {s.val}
                  </Badge>
                </div>
              </div>
            ))}
          </div>
        </GlassCard>
      ) : null}

      {/* Admin-Only Live Rooms Health Panel */}
      <GlassCard className="space-y-4 p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary-500/15 text-primary-600 dark:text-primary-400">
              <Headphones className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-base font-bold text-fg">Live Rooms Health</h2>
                {roomHealth ? (
                  <Badge tone={checkTone(roomHealth.overall)}>{roomHealth.overall}</Badge>
                ) : null}
                {roomHealth ? <Badge tone="neutral">Provider: {roomHealth.provider}</Badge> : null}
                {roomHealth?.fallbackActive ? (
                  <Badge tone="success">WebRTC Fallback Active</Badge>
                ) : null}
              </div>
              <p className="text-xs font-medium text-muted">
                Verifies feature switches, environment variables (presence only, never secrets),
                LiveKit URL format, API key/secret authentication, and test room create/delete.
              </p>
            </div>
          </div>

          <Button
            size="sm"
            variant="primary"
            pill
            loading={runningRoomCheck}
            onClick={() => void handleRunRoomChecks()}
            className="min-h-[40px]"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Run checks
          </Button>
        </div>

        {roomsHealthQuery.isLoading && !roomHealth ? (
          <Skeleton className="h-36 rounded-xl" />
        ) : roomHealth ? (
          <div className="space-y-4">
            {/* Environment variable presence table (yes/no ONLY — never prints values) */}
            <div className="rounded-xl border border-line/80 bg-surface2/40 p-3.5">
              <p className="text-xs font-bold uppercase tracking-wide text-muted">
                Environment Variables (Presence Only)
              </p>
              <div className="mt-2.5 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                {roomHealth.envVars.map((v) => (
                  <div
                    key={v.name}
                    className="flex flex-col gap-1 rounded-lg border border-line/70 bg-surface px-3 py-2 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-semibold text-fg">{v.name}</span>
                      {v.present ? (
                        <span className="inline-flex items-center gap-1 font-bold text-success">
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> Yes
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 font-bold text-danger">
                          <XCircle className="h-3.5 w-3.5" aria-hidden="true" /> Missing
                        </span>
                      )}
                    </div>
                    {v.rawDiffers ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-warning">
                        <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
                        Whitespace/quotes trimmed
                      </span>
                    ) : null}
                  </div>
                ))}
              </div>
            </div>

            {/* Safe LiveKit Configuration Diagnostics (no secrets revealed) */}
            {roomHealth.livekitDiagnostics ? (
              <div className="rounded-xl border border-line/80 bg-surface2/40 p-3.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-bold uppercase tracking-wide text-muted">
                    LiveKit Credential &amp; URL Diagnostics (Safe Metadata Only)
                  </p>
                  {roomHealth.livekitDiagnostics.rawDiffers.any ? (
                    <Badge tone="warning">Copy-paste whitespace/quotes detected</Badge>
                  ) : (
                    <Badge tone="success">Raw values clean</Badge>
                  )}
                </div>

                <div className="mt-2.5 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                  <div className="rounded-lg border border-line/70 bg-surface px-3 py-2">
                    <p className="text-[11px] font-semibold text-muted">
                      API Key (prefix &amp; length)
                    </p>
                    <p className="mt-0.5 font-mono font-bold text-fg">
                      {roomHealth.livekitDiagnostics.keyPrefix
                        ? `${roomHealth.livekitDiagnostics.keyPrefix}…`
                        : 'Missing'}{' '}
                      <span className="font-sans font-semibold text-muted">
                        ({roomHealth.livekitDiagnostics.keyLength} chars)
                      </span>
                    </p>
                  </div>

                  <div className="rounded-lg border border-line/70 bg-surface px-3 py-2">
                    <p className="text-[11px] font-semibold text-muted">API Secret (length only)</p>
                    <p className="mt-0.5 font-bold text-fg">
                      {roomHealth.livekitDiagnostics.secretLength} chars
                      {roomHealth.livekitDiagnostics.secretLooksMasked ? (
                        <span className="ml-1.5 text-danger">· Contains masked • / * chars!</span>
                      ) : null}
                    </p>
                  </div>

                  <div className="rounded-lg border border-line/70 bg-surface px-3 py-2">
                    <p className="text-[11px] font-semibold text-muted">Project Host (from URL)</p>
                    <p className="mt-0.5 break-all font-mono font-bold text-fg">
                      {roomHealth.livekitDiagnostics.projectHost ?? 'Unparsed'}
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-2 rounded-lg border border-line/70 bg-surface px-3 py-2">
                    <span className="font-semibold text-muted">URL starts with wss://</span>
                    <Badge
                      tone={roomHealth.livekitDiagnostics.urlStartsWithWss ? 'success' : 'danger'}
                    >
                      {roomHealth.livekitDiagnostics.urlStartsWithWss ? 'Yes' : 'No'}
                    </Badge>
                  </div>

                  <div className="flex items-center justify-between gap-2 rounded-lg border border-line/70 bg-surface px-3 py-2">
                    <span className="font-semibold text-muted">URL ends with .livekit.cloud</span>
                    <Badge
                      tone={
                        roomHealth.livekitDiagnostics.urlEndsWithLivekitCloud
                          ? 'success'
                          : 'warning'
                      }
                    >
                      {roomHealth.livekitDiagnostics.urlEndsWithLivekitCloud ? 'Yes' : 'No'}
                    </Badge>
                  </div>

                  <div className="flex items-center justify-between gap-2 rounded-lg border border-line/70 bg-surface px-3 py-2">
                    <span className="font-semibold text-muted">Trimmed differs from raw</span>
                    <Badge
                      tone={roomHealth.livekitDiagnostics.rawDiffers.any ? 'warning' : 'success'}
                    >
                      {roomHealth.livekitDiagnostics.rawDiffers.any
                        ? 'Yes (check copy-paste)'
                        : 'No'}
                    </Badge>
                  </div>
                </div>

                {roomHealth.livekitDiagnostics.rawDiffers.any ? (
                  <p className="mt-2.5 rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 font-medium text-fg">
                    Copy-paste hint: extra spaces, line breaks, or surrounding quotes were stripped
                    from{' '}
                    <span className="font-mono font-bold">
                      {(['LIVEKIT_URL', 'LIVEKIT_API_KEY', 'LIVEKIT_API_SECRET'] as const)
                        .filter((k) => roomHealth.livekitDiagnostics?.rawDiffers[k])
                        .join(', ')}
                    </span>
                    . Re-save clean values in Railway variables to prevent mismatches.
                  </p>
                ) : null}

                {roomHealth.livekitDiagnostics.secretLooksMasked ? (
                  <p className="mt-2.5 rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 font-semibold text-danger">
                    LIVEKIT_API_SECRET contains bullet (•) or asterisk (*) characters. LiveKit Cloud
                    only reveals the secret once at creation — create a new key in LiveKit Cloud
                    (Settings → Keys) for project{' '}
                    <span className="font-mono">
                      {roomHealth.livekitDiagnostics.projectHost ?? 'your project'}
                    </span>{' '}
                    and copy the secret immediately.
                  </p>
                ) : null}
              </div>
            ) : null}

            {/* Individual Check Cards */}
            <div className="grid gap-3 md:grid-cols-2">
              {(
                [
                  {
                    title: 'Feature Switches',
                    status: roomHealth.switchesCheck.status,
                    detail: roomHealth.switchesCheck.detail,
                  },
                  {
                    title: 'LiveKit URL Format (wss://…)',
                    status: roomHealth.urlCheck.status,
                    detail: roomHealth.urlCheck.detail,
                    hint: roomHealth.urlCheck.hint,
                  },
                  {
                    title: 'LiveKit Key & Secret Auth Test',
                    status: roomHealth.authCheck.status,
                    detail: roomHealth.authCheck.detail,
                    hint: roomHealth.authCheck.hint,
                    latencyMs: roomHealth.authCheck.latencyMs,
                  },
                  {
                    title: 'Test Room Create & Delete',
                    status: roomHealth.roundTripCheck.status,
                    detail: roomHealth.roundTripCheck.detail,
                    hint: roomHealth.roundTripCheck.hint,
                    latencyMs: roomHealth.roundTripCheck.latencyMs,
                  },
                ] as Array<{
                  title: string;
                  status: 'ok' | 'warn' | 'fail' | 'skipped';
                  detail: string;
                  hint?: string;
                  latencyMs?: number;
                }>
              ).map((item) => (
                <div
                  key={item.title}
                  className="rounded-xl border border-line/80 bg-surface2/40 p-3.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-fg">{item.title}</span>
                    <div className="flex items-center gap-1.5">
                      {typeof item.latencyMs === 'number' ? (
                        <span className="text-[11px] text-muted">{item.latencyMs}ms</span>
                      ) : null}
                      <Badge tone={checkTone(item.status)}>{item.status.toUpperCase()}</Badge>
                    </div>
                  </div>
                  <p className="mt-1.5 font-medium text-muted">{item.detail}</p>
                  {item.hint ? (
                    <p className="mt-2 rounded-lg border border-warning/30 bg-warning/10 px-2.5 py-1.5 font-semibold text-fg">
                      Hint: {item.hint}
                    </p>
                  ) : null}
                </div>
              ))}
            </div>

            {/* Recent Room Provider Errors (with requestId) */}
            {roomHealth.recentRoomErrors.length > 0 ? (
              <div className="rounded-xl border border-danger/30 bg-danger/5 p-3.5">
                <div className="flex items-center gap-1.5 text-xs font-bold text-danger">
                  <ShieldAlert className="h-4 w-4" aria-hidden="true" />
                  Recent Live Room Provider Errors
                </div>
                <ul className="mt-2 max-h-48 divide-y divide-line overflow-y-auto text-xs">
                  {roomHealth.recentRoomErrors.map((e) => (
                    <li key={e.id} className="py-2">
                      <div className="flex flex-wrap justify-between gap-2">
                        <span className="font-semibold text-fg">
                          {e.route} {e.requestId ? `· req:${e.requestId.slice(0, 8)}` : ''}
                        </span>
                        <span className="text-muted">{new Date(e.createdAt).toLocaleString()}</span>
                      </div>
                      <p className="mt-0.5 font-medium text-danger">{e.message}</p>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            <p className="text-[11px] text-muted">
              Last checked: {new Date(roomHealth.checkedAt).toLocaleString()}
            </p>
          </div>
        ) : null}
      </GlassCard>

      <div className="grid gap-6 lg:grid-cols-2">
        <GlassCard className="p-5">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-semibold">Login History</h2>
            <Button
              size="sm"
              variant={suspiciousOnly ? 'primary' : 'secondary'}
              onClick={() => setSuspiciousOnly((v) => !v)}
            >
              {suspiciousOnly ? 'Showing suspicious' : 'Suspicious only'}
            </Button>
          </div>
          {loginsQuery.isLoading ? (
            <Skeleton className="mt-3 h-40" />
          ) : (
            <ul className="mt-3 max-h-80 divide-y divide-line overflow-y-auto text-xs">
              {loginsQuery.data?.items.map((l) => (
                <li key={l.id} className="flex items-center justify-between py-2">
                  <div>
                    <span className="font-medium">{l.email}</span> ({l.method}){' '}
                    <Badge tone={l.success ? 'success' : 'danger'}>
                      {l.success ? 'OK' : 'Failed'}
                    </Badge>
                    {l.suspicious ? <Badge tone="warning">Suspicious</Badge> : null}
                    {l.reason ? <p className="text-muted">{l.reason}</p> : null}
                  </div>
                  <span className="text-muted">{new Date(l.createdAt).toLocaleString()}</span>
                </li>
              ))}
            </ul>
          )}
        </GlassCard>

        <GlassCard className="p-5">
          <h2 className="font-display text-base font-semibold">Recent Server Errors</h2>
          {errorsQuery.isLoading ? (
            <Skeleton className="mt-3 h-40" />
          ) : (errorsQuery.data?.items.length ?? 0) === 0 ? (
            <p className="mt-3 text-sm text-muted">No server errors logged.</p>
          ) : (
            <ul className="mt-3 max-h-80 divide-y divide-line overflow-y-auto text-xs">
              {errorsQuery.data?.items.map((e) => (
                <li key={e.id} className="py-2">
                  <div className="flex justify-between">
                    <span className="font-semibold text-danger">
                      {e.statusCode} {e.method} {e.route}
                    </span>
                    <span className="text-muted">{new Date(e.createdAt).toLocaleString()}</span>
                  </div>
                  <p className="mt-0.5 text-muted">{e.message}</p>
                </li>
              ))}
            </ul>
          )}
        </GlassCard>
      </div>

      <GlassCard className="p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-semibold">Institution Requests</h2>
            <p className="text-xs text-muted">
              Review student requests to add missing schools, colleges or universities.
            </p>
          </div>
          <Badge tone="neutral">
            {institutionRequestsQuery.data?.items.filter((i) => i.status === 'pending').length ?? 0}{' '}
            pending
          </Badge>
        </div>

        {institutionRequestsQuery.isLoading ? (
          <Skeleton className="mt-3 h-28" />
        ) : (institutionRequestsQuery.data?.items.length ?? 0) === 0 ? (
          <p className="mt-3 text-sm text-muted">No institution requests submitted yet.</p>
        ) : (
          <ul className="mt-3 max-h-80 divide-y divide-line overflow-y-auto text-xs">
            {institutionRequestsQuery.data!.items.map((reqItem) => (
              <li
                key={reqItem.id}
                className="flex flex-wrap items-center justify-between gap-3 py-2.5"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-fg">{reqItem.name}</span>
                    <Badge tone="neutral">{reqItem.category}</Badge>
                    <Badge
                      tone={
                        reqItem.status === 'approved'
                          ? 'success'
                          : reqItem.status === 'rejected'
                            ? 'danger'
                            : 'warning'
                      }
                    >
                      {reqItem.status}
                    </Badge>
                  </div>
                  <p className="mt-0.5 text-muted">
                    {[reqItem.city, reqItem.country, reqItem.requestedByEmail]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                  {reqItem.notes ? <p className="mt-0.5 text-muted">{reqItem.notes}</p> : null}
                </div>

                {reqItem.status === 'pending' ? (
                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      loading={busyInstReqId === reqItem.id}
                      onClick={() => void handleInstitutionRequestAction(reqItem.id, 'approve')}
                    >
                      Approve
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={busyInstReqId === reqItem.id}
                      onClick={() => void handleInstitutionRequestAction(reqItem.id, 'reject')}
                    >
                      Reject
                    </Button>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </GlassCard>

      {(healthQuery.data?.recentEmailErrors?.length ?? 0) > 0 ? (
        <GlassCard className="p-5">
          <h2 className="font-display text-base font-semibold">Recent Email Provider Errors</h2>
          <ul className="mt-3 max-h-72 divide-y divide-line overflow-y-auto text-xs">
            {healthQuery.data!.recentEmailErrors!.map((e) => (
              <li key={e.id} className="py-2">
                <div className="flex flex-wrap justify-between gap-2">
                  <span className="font-semibold text-danger">
                    {e.provider} · {e.kind} → {e.recipientEmail}
                  </span>
                  <span className="text-muted">{new Date(e.createdAt).toLocaleString()}</span>
                </div>
                {e.errorMessage ? <p className="mt-0.5 text-muted">{e.errorMessage}</p> : null}
              </li>
            ))}
          </ul>
        </GlassCard>
      ) : null}
    </div>
  );
}
