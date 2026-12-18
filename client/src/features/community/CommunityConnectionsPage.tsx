import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Check,
  Clock,
  Inbox,
  Search,
  Send,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAppPath } from '../../app/basePath';
import { FALLBACK_CATEGORY_CONFIGS, type InstitutionCategory } from '../../app/institutionCatalog';
import {
  Avatar,
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  GlassCard,
  Skeleton,
  useToast,
} from '../../design';
import { ApiError } from '../../lib/apiClient';
import {
  acceptStudentConnection,
  declineStudentConnection,
  fetchStudentConnections,
  removeStudentConnection,
  type DiscoverStudentCard,
} from './communityApi';
import { CommunityLayout } from './CommunityLayout';
import { StudentProfileModal } from './StudentProfileModal';

export function CommunityConnectionsPage({
  initialTab = 'connections',
}: {
  initialTab?: 'connections' | 'requests';
}) {
  const path = useAppPath();
  const toast = useToast();
  const qc = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();

  const paramTab = searchParams.get('tab');
  const [activeTab, setActiveTab] = useState<'connections' | 'requests'>(
    paramTab === 'requests' || initialTab === 'requests' ? 'requests' : 'connections',
  );
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);

  useEffect(() => {
    if (paramTab === 'requests') setActiveTab('requests');
    else if (paramTab === 'connections') setActiveTab('connections');
    else setActiveTab(initialTab);
  }, [initialTab, paramTab]);

  const selectTab = (tab: 'connections' | 'requests') => {
    setActiveTab(tab);
    setSearchParams(tab === 'requests' ? { tab: 'requests' } : {}, { replace: true });
  };

  const query = useQuery({
    queryKey: ['community', 'students', 'connections'],
    queryFn: fetchStudentConnections,
    staleTime: 15_000,
  });

  const accepted = useMemo(() => query.data?.accepted ?? [], [query.data?.accepted]);
  const incoming = useMemo(() => query.data?.incoming ?? [], [query.data?.incoming]);
  const outgoing = useMemo(() => query.data?.outgoing ?? [], [query.data?.outgoing]);

  const filteredConnections = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return accepted;
    return accepted.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        (s.institutionName ?? '').toLowerCase().includes(q) ||
        (s.programme ?? '').toLowerCase().includes(q),
    );
  }, [accepted, search]);

  const runAction = async (id: string, fn: () => Promise<unknown>, successTitle: string) => {
    setBusyId(id);
    try {
      await fn();
      await qc.invalidateQueries({ queryKey: ['community', 'students'] });
      toast.show({ kind: 'success', title: successTitle });
    } catch (err) {
      toast.show({
        kind: 'error',
        title: 'Could not update connection',
        description: err instanceof ApiError ? err.message : 'Please try again.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const renderRequestCard = (student: DiscoverStudentCard, kind: 'incoming' | 'outgoing') => {
    const catLabel =
      FALLBACK_CATEGORY_CONFIGS[student.learnerType as InstitutionCategory]?.shortLabel ??
      student.learnerType;

    return (
      <Card key={student.id} className="flex flex-col justify-between gap-3 p-4">
        <button
          type="button"
          onClick={() => setSelectedUserId(student.id)}
          className="flex items-start gap-3 text-left"
        >
          <Avatar name={student.name} src={student.avatarUrl} size="md" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="truncate font-display text-sm font-semibold text-fg">
                {student.name}
              </span>
              <Badge tone="neutral">{catLabel}</Badge>
            </div>
            {student.institutionName ? (
              <p className="mt-0.5 truncate text-xs font-medium text-fg/80">
                {student.institutionName}
              </p>
            ) : null}
            <p className="mt-0.5 truncate text-xs text-muted">
              {[student.programme, student.level].filter(Boolean).join(' · ') || 'View profile'}
            </p>
          </div>
        </button>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line/60 pt-2.5">
          <button
            type="button"
            onClick={() => setSelectedUserId(student.id)}
            className="text-xs font-medium text-primary-600 hover:underline dark:text-primary-400"
          >
            View profile
          </button>

          {kind === 'incoming' && student.connectionId ? (
            <div className="flex items-center gap-1.5">
              <Button
                size="sm"
                loading={busyId === student.connectionId}
                onClick={() =>
                  void runAction(
                    student.connectionId!,
                    () => acceptStudentConnection(student.connectionId!),
                    `Connected with ${student.name}`,
                  )
                }
              >
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                Accept Request
              </Button>
              <Button
                size="sm"
                variant="ghost"
                disabled={busyId === student.connectionId}
                onClick={() =>
                  void runAction(
                    student.connectionId!,
                    () => declineStudentConnection(student.connectionId!),
                    'Request declined',
                  )
                }
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                Decline
              </Button>
            </div>
          ) : kind === 'outgoing' && student.connectionId ? (
            <Button
              size="sm"
              variant="ghost"
              loading={busyId === student.connectionId}
              onClick={() =>
                void runAction(
                  student.connectionId!,
                  () => removeStudentConnection(student.connectionId!),
                  'Request cancelled',
                )
              }
            >
              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
              Cancel Request
            </Button>
          ) : null}
        </div>
      </Card>
    );
  };

  return (
    <CommunityLayout>
      <GlassCard className="space-y-4 p-5 sm:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <UserCheck className="h-5 w-5 text-primary-500" aria-hidden="true" />
              <h1 className="font-display text-2xl font-bold tracking-tight text-fg">
                My Connections
              </h1>
            </div>
            <p className="mt-1 text-sm text-muted">
              Manage your student connections and pending connection requests.
            </p>
          </div>

          {activeTab === 'connections' ? (
            <div className="relative w-full sm:w-64">
              <Search
                className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted"
                aria-hidden="true"
              />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search connections..."
                aria-label="Search connections"
                className="h-9 w-full rounded-full border border-line bg-surface pl-9 pr-3 text-xs text-fg placeholder:text-muted focus:border-primary-400 focus:outline-none"
              />
            </div>
          ) : null}
        </div>

        {/* Connections / Requests Sub-Tabs */}
        <div role="tablist" aria-label="Connections tabs" className="flex flex-wrap gap-2">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'connections'}
            onClick={() => selectTab('connections')}
            className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              activeTab === 'connections'
                ? 'bg-primary-900 text-onPrimary shadow-sm dark:bg-highlightYellow dark:text-onYellow'
                : 'border border-line bg-surface text-muted hover:bg-surface2 hover:text-fg'
            }`}
          >
            <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Connections</span>
            <Badge tone="neutral">{accepted.length}</Badge>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'requests'}
            onClick={() => selectTab('requests')}
            className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              activeTab === 'requests'
                ? 'bg-primary-900 text-onPrimary shadow-sm dark:bg-highlightYellow dark:text-onYellow'
                : 'border border-line bg-surface text-muted hover:bg-surface2 hover:text-fg'
            }`}
          >
            <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Connection Requests</span>
            {incoming.length + outgoing.length > 0 ? (
              <Badge tone={incoming.length > 0 ? 'primary' : 'neutral'}>
                {incoming.length + outgoing.length}
              </Badge>
            ) : null}
          </button>
        </div>
      </GlassCard>

      {query.isLoading ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Skeleton className="h-36 rounded-2xl" />
          <Skeleton className="h-36 rounded-2xl" />
        </div>
      ) : query.isError ? (
        <ErrorState
          title="Could not load connections"
          message={query.error instanceof ApiError ? query.error.message : 'Please try again.'}
          onRetry={() => void query.refetch()}
        />
      ) : activeTab === 'connections' ? (
        filteredConnections.length === 0 ? (
          <Card className="p-6">
            <EmptyState
              icon={Users}
              title={search.trim() ? 'No matching connections' : 'No connections yet'}
              description="Discover students from your institution or programme and send a connection request."
              action={
                <Link to={path('/community/discover')}>
                  <Button size="sm">Discover Students</Button>
                </Link>
              }
            />
          </Card>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {filteredConnections.map((student) => {
              const catLabel =
                FALLBACK_CATEGORY_CONFIGS[student.learnerType as InstitutionCategory]?.shortLabel ??
                student.learnerType;

              return (
                <Card key={student.id} className="flex flex-col justify-between gap-3 p-4">
                  <button
                    type="button"
                    onClick={() => setSelectedUserId(student.id)}
                    className="flex items-start gap-3 text-left"
                  >
                    <Avatar name={student.name} src={student.avatarUrl} size="md" />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="truncate font-display text-sm font-semibold text-fg">
                          {student.name}
                        </span>
                        <Badge tone="neutral">{catLabel}</Badge>
                      </div>
                      {student.institutionName ? (
                        <p className="mt-0.5 truncate text-xs font-medium text-fg/80">
                          {student.institutionName}
                        </p>
                      ) : null}
                      <p className="mt-0.5 truncate text-xs text-muted">
                        {[student.programme, student.department, student.level]
                          .filter(Boolean)
                          .join(' · ') || 'View public profile'}
                      </p>
                    </div>
                  </button>

                  <div className="flex items-center justify-between gap-2 border-t border-line/60 pt-2.5">
                    <button
                      type="button"
                      onClick={() => setSelectedUserId(student.id)}
                      className="text-xs font-medium text-primary-600 hover:underline dark:text-primary-400"
                    >
                      View profile
                    </button>

                    {student.connectionId ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        loading={busyId === student.connectionId}
                        onClick={() =>
                          void runAction(
                            student.connectionId!,
                            () => removeStudentConnection(student.connectionId!),
                            `Removed ${student.name} from connections`,
                          )
                        }
                      >
                        <UserMinus className="h-3.5 w-3.5" aria-hidden="true" />
                        Remove Connection
                      </Button>
                    ) : null}
                  </div>
                </Card>
              );
            })}
          </div>
        )
      ) : (
        <div className="space-y-6">
          {/* Incoming Requests */}
          <section className="space-y-3">
            <div className="flex items-center gap-2">
              <Inbox className="h-4 w-4 text-primary-500" aria-hidden="true" />
              <h2 className="font-display text-base font-semibold text-fg">
                Incoming Requests ({incoming.length})
              </h2>
            </div>
            {incoming.length === 0 ? (
              <Card className="p-5 text-sm text-muted">No incoming connection requests.</Card>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {incoming.map((student) => renderRequestCard(student, 'incoming'))}
              </div>
            )}
          </section>

          {/* Outgoing Requests */}
          <section className="space-y-3">
            <div className="flex items-center gap-2">
              <Send className="h-4 w-4 text-primary-500" aria-hidden="true" />
              <h2 className="font-display text-base font-semibold text-fg">
                Outgoing Requests ({outgoing.length})
              </h2>
            </div>
            {outgoing.length === 0 ? (
              <Card className="p-5">
                <EmptyState
                  icon={UserPlus}
                  title="No outgoing requests"
                  description="Visit Discover Students to connect with classmates from your institution."
                  action={
                    <Link to={path('/community/discover')}>
                      <Button size="sm">Discover Students</Button>
                    </Link>
                  }
                />
              </Card>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {outgoing.map((student) => renderRequestCard(student, 'outgoing'))}
              </div>
            )}
          </section>
        </div>
      )}

      <StudentProfileModal userId={selectedUserId} onClose={() => setSelectedUserId(null)} />
    </CommunityLayout>
  );
}
