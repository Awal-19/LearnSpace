import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Clock, Inbox, Send, UserPlus, X } from 'lucide-react';
import { useState } from 'react';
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
import {
  acceptStudentConnection,
  declineStudentConnection,
  fetchStudentConnections,
  removeStudentConnection,
  type DiscoverStudentCard,
} from './communityApi';
import { CommunityLayout } from './CommunityLayout';
import { StudentProfileModal } from './StudentProfileModal';

export function CommunityRequestsPage() {
  const path = useAppPath();
  const toast = useToast();
  const qc = useQueryClient();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);

  const query = useQuery({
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
        title: 'Action failed',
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
          ) : student.connectionId ? (
            <Button
              size="sm"
              variant="secondary"
              loading={busyId === student.connectionId}
              onClick={() =>
                void runAction(
                  student.connectionId!,
                  () => removeStudentConnection(student.connectionId!),
                  'Outgoing request cancelled',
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

  const incoming = query.data?.incoming ?? [];
  const outgoing = query.data?.outgoing ?? [];

  return (
    <CommunityLayout>
      <GlassCard className="p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <UserPlus className="h-5 w-5 text-primary-500" aria-hidden="true" />
              <h1 className="font-display text-2xl font-bold tracking-tight text-fg">
                Connection Requests
              </h1>
            </div>
            <p className="mt-1 text-sm text-muted">
              Review incoming student requests and manage requests you have sent.
            </p>
          </div>
          <Link to={path('/community/discover')}>
            <Button size="sm" variant="secondary">
              Discover Students
            </Button>
          </Link>
        </div>
      </GlassCard>

      {query.isLoading ? (
        <div className="space-y-4">
          <Skeleton className="h-36 rounded-2xl" />
          <Skeleton className="h-36 rounded-2xl" />
        </div>
      ) : query.isError ? (
        <ErrorState
          title="Could not load requests"
          message={query.error instanceof ApiError ? query.error.message : 'Please try again.'}
          onRetry={() => void query.refetch()}
        />
      ) : (
        <div className="space-y-6">
          <section className="space-y-3">
            <div className="flex items-center gap-2">
              <Inbox className="h-4 w-4 text-primary-500" aria-hidden="true" />
              <h2 className="font-display text-lg font-semibold text-fg">
                Incoming Requests ({incoming.length})
              </h2>
            </div>
            {incoming.length === 0 ? (
              <Card className="p-5">
                <EmptyState
                  icon={Inbox}
                  title="No incoming requests"
                  description="When other students send you a connection request, it will appear here."
                />
              </Card>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {incoming.map((s) => renderRequestCard(s, 'incoming'))}
              </div>
            )}
          </section>

          <section className="space-y-3">
            <div className="flex items-center gap-2">
              <Send className="h-4 w-4 text-primary-500" aria-hidden="true" />
              <h2 className="font-display text-lg font-semibold text-fg">
                Outgoing Requests ({outgoing.length})
              </h2>
            </div>
            {outgoing.length === 0 ? (
              <Card className="p-5">
                <EmptyState
                  icon={Send}
                  title="No outgoing requests"
                  description="Requests you send to other students will appear here until they respond."
                />
              </Card>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {outgoing.map((s) => renderRequestCard(s, 'outgoing'))}
              </div>
            )}
          </section>
        </div>
      )}

      <StudentProfileModal userId={selectedUserId} onClose={() => setSelectedUserId(null)} />
    </CommunityLayout>
  );
}
