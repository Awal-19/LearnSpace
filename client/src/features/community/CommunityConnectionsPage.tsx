import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Search, UserCheck, UserMinus, Users } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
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
import { fetchStudentConnections, removeStudentConnection } from './communityApi';
import { CommunityLayout } from './CommunityLayout';
import { StudentProfileModal } from './StudentProfileModal';

export function CommunityConnectionsPage() {
  const path = useAppPath();
  const toast = useToast();
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);

  const query = useQuery({
    queryKey: ['community', 'students', 'connections'],
    queryFn: fetchStudentConnections,
    staleTime: 15_000,
  });

  const filtered = useMemo(() => {
    const list = query.data?.accepted ?? [];
    const q = search.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        (s.institutionName ?? '').toLowerCase().includes(q) ||
        (s.programme ?? '').toLowerCase().includes(q),
    );
  }, [query.data?.accepted, search]);

  const handleRemove = async (connectionId: string, name: string) => {
    setBusyId(connectionId);
    try {
      await removeStudentConnection(connectionId);
      await qc.invalidateQueries({ queryKey: ['community', 'students'] });
      toast.show({ kind: 'success', title: `Removed ${name} from connections` });
    } catch (err) {
      toast.show({
        kind: 'error',
        title: 'Could not remove connection',
        description: err instanceof ApiError ? err.message : 'Please try again.',
      });
    } finally {
      setBusyId(null);
    }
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
              Students you are connected with across LearnSpace.
            </p>
          </div>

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
      ) : filtered.length === 0 ? (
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
          {filtered.map((student) => {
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
                        .join(' · ') || 'Connected peer'}
                    </p>
                    {student.bio ? (
                      <p className="mt-1 line-clamp-2 text-xs text-muted">{student.bio}</p>
                    ) : null}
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
                      onClick={() => void handleRemove(student.connectionId!, student.name)}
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
      )}

      <StudentProfileModal userId={selectedUserId} onClose={() => setSelectedUserId(null)} />
    </CommunityLayout>
  );
}
