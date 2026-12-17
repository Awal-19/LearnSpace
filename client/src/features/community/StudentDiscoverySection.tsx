import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Building2,
  Check,
  Clock,
  Search,
  Settings2,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAppPath } from '../../app/basePath';
import {
  FALLBACK_CATEGORY_CONFIGS,
  INSTITUTION_CATEGORIES,
  type InstitutionCategory,
} from '../../app/institutionCatalog';
import {
  Avatar,
  Badge,
  Button,
  Card,
  EmptyState,
  GlassCard,
  Skeleton,
  useToast,
} from '../../design';
import { ApiError } from '../../lib/apiClient';
import {
  acceptStudentConnection,
  declineStudentConnection,
  discoverStudents,
  fetchStudentConnections,
  removeStudentConnection,
  requestStudentConnection,
  type DiscoveryFilterMode,
  type DiscoverStudentCard,
} from './communityApi';
import { StudentProfileModal } from './StudentProfileModal';

const FILTER_OPTIONS: ReadonlyArray<{ id: DiscoveryFilterMode; label: string }> = [
  { id: 'all', label: 'All Discoverable Students' },
  { id: 'institution', label: 'My Institution' },
  { id: 'programme', label: 'My Programme' },
  { id: 'department', label: 'My Department' },
  { id: 'level', label: 'My Academic Level' },
];

export function StudentDiscoverySection() {
  const path = useAppPath();
  const toast = useToast();
  const qc = useQueryClient();

  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<DiscoveryFilterMode>('all');
  const [category, setCategory] = useState<string>('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);

  const discoverQuery = useQuery({
    queryKey: ['community', 'students', 'discover', search, filter, category],
    queryFn: () =>
      discoverStudents({
        q: search,
        filter,
        category: category || undefined,
      }),
    staleTime: 15_000,
  });

  const connectionsQuery = useQuery({
    queryKey: ['community', 'students', 'connections'],
    queryFn: fetchStudentConnections,
    staleTime: 15_000,
  });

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

  const renderStudentCard = (student: DiscoverStudentCard) => {
    const catLabel =
      FALLBACK_CATEGORY_CONFIGS[student.learnerType as InstitutionCategory]?.shortLabel ??
      student.learnerType;

    return (
      <Card
        key={student.id}
        className="flex flex-col justify-between gap-3 p-4 transition-colors hover:border-primary-400/60"
      >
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
              {[student.programme, student.level].filter(Boolean).join(' · ') ||
                'View public profile'}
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

          {student.connectionStatus === 'none' ? (
            <Button
              size="sm"
              variant="secondary"
              loading={busyId === student.id}
              onClick={() =>
                void runAction(
                  student.id,
                  () => requestStudentConnection(student.id),
                  'Connection request sent',
                )
              }
            >
              <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
              Connect
            </Button>
          ) : student.connectionStatus === 'pending_outgoing' && student.connectionId ? (
            <Button
              size="sm"
              variant="ghost"
              loading={busyId === student.id}
              onClick={() =>
                void runAction(
                  student.id,
                  () => removeStudentConnection(student.connectionId!),
                  'Request cancelled',
                )
              }
            >
              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
              Pending
            </Button>
          ) : student.connectionStatus === 'pending_incoming' && student.connectionId ? (
            <div className="flex items-center gap-1.5">
              <Button
                size="sm"
                loading={busyId === student.id}
                onClick={() =>
                  void runAction(
                    student.id,
                    () => acceptStudentConnection(student.connectionId!),
                    'Connection accepted',
                  )
                }
              >
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                Accept
              </Button>
              <Button
                size="sm"
                variant="ghost"
                disabled={busyId === student.id}
                onClick={() =>
                  void runAction(
                    student.id,
                    () => declineStudentConnection(student.connectionId!),
                    'Request declined',
                  )
                }
              >
                Decline
              </Button>
            </div>
          ) : (
            <Badge tone="success">
              <UserCheck className="mr-1 h-3 w-3" aria-hidden="true" />
              Connected
            </Badge>
          )}
        </div>
      </Card>
    );
  };

  const data = discoverQuery.data;
  const incoming = connectionsQuery.data?.incoming ?? [];
  const accepted = connectionsQuery.data?.accepted ?? [];
  const isMinorOrShs = data?.viewerProfile.isMinorOrShs ?? false;

  return (
    <div className="space-y-6">
      {/* Pending Connection Requests & Connections Summary */}
      {incoming.length > 0 || accepted.length > 0 ? (
        <GlassCard className="space-y-3 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <UserCheck className="h-4 w-4 text-primary-500" aria-hidden="true" />
              <h2 className="font-display text-base font-semibold text-fg">
                Your Connections ({accepted.length})
              </h2>
            </div>
            {incoming.length > 0 ? (
              <Badge tone="neutral">{incoming.length} pending request(s)</Badge>
            ) : null}
          </div>
          {incoming.length > 0 ? (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {incoming.map((reqStudent) => renderStudentCard(reqStudent))}
            </div>
          ) : null}
        </GlassCard>
      ) : null}

      {/* People from Your Institution */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Building2 className="h-4 w-4 text-primary-500" aria-hidden="true" />
            <h2 className="font-display text-lg font-semibold text-fg">
              People from Your Institution
            </h2>
            {data?.myInstitution?.name ? (
              <Badge tone="neutral">{data.myInstitution.name}</Badge>
            ) : null}
          </div>
          <Link
            to={path('/profile')}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-primary-600 hover:underline dark:text-primary-400"
          >
            <Settings2 className="h-3.5 w-3.5" aria-hidden="true" />
            Discovery privacy
          </Link>
        </div>

        {discoverQuery.isLoading ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Skeleton className="h-36 rounded-2xl" />
            <Skeleton className="h-36 rounded-2xl" />
          </div>
        ) : !data?.myInstitution ? (
          <Card className="p-5 text-sm text-muted">
            Select your verified institution on your{' '}
            <Link to={path('/profile')} className="font-medium text-primary-600 hover:underline">
              Profile page
            </Link>{' '}
            to discover students from your school or college.
          </Card>
        ) : data.sameInstitution.length === 0 ? (
          <Card className="p-5 text-sm text-muted">
            No other discoverable students from {data.myInstitution.name ?? 'your institution'} yet.
            Opt in on your Profile page to be discoverable!
          </Card>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {data.sameInstitution.map((student) => renderStudentCard(student))}
          </div>
        )}
      </section>

      {/* Discover Students with Search & Filters */}
      <section className="space-y-4">
        <GlassCard className="space-y-4 p-4 sm:p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2">
              <Users className="h-5 w-5 text-primary-500" aria-hidden="true" />
              <h2 className="font-display text-lg font-semibold text-fg">Discover Students</h2>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <div className="relative w-full sm:w-64">
                <Search
                  className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search by student name or school..."
                  aria-label="Search students by name or institution"
                  className="h-9 w-full rounded-full border border-line bg-surface pl-9 pr-3 text-xs text-fg placeholder:text-muted focus:border-primary-400 focus:outline-none"
                />
              </div>

              {!isMinorOrShs ? (
                <select
                  aria-label="Filter by institution category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="h-9 rounded-full border border-line bg-surface px-3 text-xs text-fg focus:border-primary-400 focus:outline-none"
                >
                  <option value="">All Categories</option>
                  {INSTITUTION_CATEGORIES.filter((c) => c !== 'shs').map((id) => (
                    <option key={id} value={id}>
                      {FALLBACK_CATEGORY_CONFIGS[id].label}
                    </option>
                  ))}
                </select>
              ) : null}
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {FILTER_OPTIONS.filter((opt) => !(isMinorOrShs && opt.id === 'department')).map(
              (opt) => {
                const active = filter === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setFilter(opt.id)}
                    className={`rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                      active
                        ? 'border-primary-600 bg-primary-600/15 text-primary-700 dark:text-primary-300'
                        : 'border-line bg-surface text-muted hover:text-fg'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              },
            )}
          </div>
        </GlassCard>

        {discoverQuery.isLoading ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Skeleton className="h-36 rounded-2xl" />
            <Skeleton className="h-36 rounded-2xl" />
            <Skeleton className="h-36 rounded-2xl" />
          </div>
        ) : !data || data.students.length === 0 ? (
          <Card className="p-6">
            <EmptyState
              icon={Users}
              title="No matching discoverable students"
              description="Try another filter or search term, or update your Profile academic details."
            />
          </Card>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {data.students.map((student) => renderStudentCard(student))}
          </div>
        )}
      </section>

      <StudentProfileModal userId={selectedUserId} onClose={() => setSelectedUserId(null)} />
    </div>
  );
}
