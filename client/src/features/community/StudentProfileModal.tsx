import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Ban,
  BookOpen,
  Building2,
  Check,
  Clock,
  Flag,
  GraduationCap,
  Layers,
  ShieldAlert,
  UserMinus,
  UserPlus,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { FALLBACK_CATEGORY_CONFIGS, type InstitutionCategory } from '../../app/institutionCatalog';
import { Avatar, Badge, Button, Card, Skeleton, useToast } from '../../design';
import { ApiError } from '../../lib/apiClient';
import {
  acceptStudentConnection,
  blockCommunityUser,
  declineStudentConnection,
  fetchPublicStudentProfile,
  removeStudentConnection,
  reportCommunityContent,
  requestStudentConnection,
} from './communityApi';

interface StudentProfileModalProps {
  userId: string | null;
  onClose: () => void;
}

export function StudentProfileModal({ userId, onClose }: StudentProfileModalProps) {
  const toast = useToast();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState('');

  const query = useQuery({
    queryKey: ['community', 'student-profile', userId],
    queryFn: () => fetchPublicStudentProfile(userId!),
    enabled: Boolean(userId),
  });

  if (!userId) return null;

  const profile = query.data;
  const catLabel = profile?.learnerType
    ? (FALLBACK_CATEGORY_CONFIGS[profile.learnerType as InstitutionCategory]?.shortLabel ??
      profile.learnerType)
    : '';

  const runAction = async (fn: () => Promise<unknown>, successTitle: string) => {
    setBusy(true);
    try {
      await fn();
      await qc.invalidateQueries({ queryKey: ['community'] });
      toast.show({ kind: 'success', title: successTitle });
    } catch (err) {
      toast.show({
        kind: 'error',
        title: 'Action failed',
        description: err instanceof ApiError ? err.message : 'Please try again.',
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Student profile"
      className="fixed inset-0 z-50 flex items-end justify-center bg-primary-950/45 px-2 pt-12 backdrop-blur-[2px] sm:items-center sm:p-4"
    >
      <button
        type="button"
        aria-label="Close profile backdrop"
        onClick={onClose}
        className="fixed inset-0 cursor-default"
      />
      <Card
        className="relative z-10 max-h-[80dvh] w-full max-w-[480px] space-y-4 overflow-y-auto overscroll-contain rounded-t-[24px] rounded-b-none p-5 sm:rounded-2xl sm:p-6"
        style={{ paddingBottom: 'max(1.25rem, env(safe-area-inset-bottom, 0px))' }}
      >
        <div className="flex justify-center pb-1 sm:hidden" aria-hidden="true">
          <span className="h-1 w-10 rounded-full bg-line/90" />
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close profile"
          className="absolute right-4 top-4 flex h-8 w-8 items-center justify-center rounded-full text-muted hover:bg-surface2 hover:text-fg"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>

        {query.isLoading ? (
          <div className="space-y-3 py-2">
            <Skeleton className="h-14 w-14 rounded-full" />
            <Skeleton className="h-6 w-48" />
            <Skeleton className="h-20 w-full" />
          </div>
        ) : query.isError || !profile ? (
          <div className="py-6 text-center text-sm text-muted">
            This student profile is private or unavailable.
          </div>
        ) : (
          <>
            <div className="flex items-center gap-3.5 pr-8">
              <Avatar name={profile.name} src={profile.avatarUrl} size="lg" />
              <div className="min-w-0">
                <h2 className="truncate font-display text-lg font-bold text-fg">{profile.name}</h2>
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  <Badge tone="neutral">{catLabel}</Badge>
                  {profile.connectionStatus === 'connected' ? (
                    <Badge tone="success">Connected</Badge>
                  ) : null}
                </div>
              </div>
            </div>

            <div className="space-y-2 rounded-2xl border border-line bg-surface2/50 p-3.5 text-xs">
              {profile.institutionName ? (
                <div className="flex items-center gap-2 text-fg">
                  <Building2 className="h-3.5 w-3.5 shrink-0 text-primary-500" aria-hidden="true" />
                  <span className="font-medium">{profile.institutionName}</span>
                </div>
              ) : null}
              {profile.programme ? (
                <div className="flex items-center gap-2 text-fg">
                  <BookOpen className="h-3.5 w-3.5 shrink-0 text-primary-500" aria-hidden="true" />
                  <span>{profile.programme}</span>
                </div>
              ) : null}
              {profile.department ? (
                <div className="flex items-center gap-2 text-muted">
                  <Layers className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{profile.department}</span>
                </div>
              ) : null}
              {profile.level ? (
                <div className="flex items-center gap-2 text-muted">
                  <GraduationCap className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{profile.level}</span>
                </div>
              ) : null}
              {!profile.institutionName &&
              !profile.programme &&
              !profile.department &&
              !profile.level ? (
                <p className="text-muted">Academic details are kept private by this student.</p>
              ) : null}
            </div>

            {profile.bio ? (
              <p className="text-sm leading-relaxed text-fg/90">{profile.bio}</p>
            ) : null}

            {profile.isMinorOrShs ? (
              <div className="flex items-start gap-2 rounded-xl border border-line bg-surface2/40 px-3 py-2 text-[11px] text-muted">
                <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary-500" />
                <span>
                  SHS &amp; minor safety: private contact details and unrestricted direct messaging
                  are disabled.
                </span>
              </div>
            ) : null}

            {/* Connection actions */}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {profile.connectionStatus === 'none' ? (
                <Button
                  size="sm"
                  loading={busy}
                  onClick={() =>
                    void runAction(
                      () => requestStudentConnection(profile.id),
                      'Connection request sent',
                    )
                  }
                >
                  <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                  Connect
                </Button>
              ) : null}

              {profile.connectionStatus === 'pending_outgoing' && profile.connectionId ? (
                <Button
                  size="sm"
                  variant="secondary"
                  loading={busy}
                  onClick={() =>
                    void runAction(
                      () => removeStudentConnection(profile.connectionId!),
                      'Connection request cancelled',
                    )
                  }
                >
                  <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                  Cancel request
                </Button>
              ) : null}

              {profile.connectionStatus === 'pending_incoming' && profile.connectionId ? (
                <>
                  <Button
                    size="sm"
                    loading={busy}
                    onClick={() =>
                      void runAction(
                        () => acceptStudentConnection(profile.connectionId!),
                        'Connection accepted',
                      )
                    }
                  >
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    Accept
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    loading={busy}
                    onClick={() =>
                      void runAction(
                        () => declineStudentConnection(profile.connectionId!),
                        'Connection declined',
                      )
                    }
                  >
                    Decline
                  </Button>
                </>
              ) : null}

              {profile.connectionStatus === 'connected' && profile.connectionId ? (
                <Button
                  size="sm"
                  variant="secondary"
                  loading={busy}
                  onClick={() =>
                    void runAction(
                      () => removeStudentConnection(profile.connectionId!),
                      'Connection removed',
                    )
                  }
                >
                  <UserMinus className="h-3.5 w-3.5" aria-hidden="true" />
                  Remove connection
                </Button>
              ) : null}

              <div className="ml-auto flex items-center gap-1.5">
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={busy}
                  onClick={() => setReportOpen((v) => !v)}
                  title="Report account"
                >
                  <Flag className="h-3.5 w-3.5" aria-hidden="true" />
                  Report
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={busy}
                  onClick={() =>
                    void runAction(async () => {
                      await blockCommunityUser(profile.id);
                      onClose();
                    }, 'User blocked')
                  }
                  className="text-danger hover:text-danger"
                  title="Block user"
                >
                  <Ban className="h-3.5 w-3.5" aria-hidden="true" />
                  Block
                </Button>
              </div>
            </div>

            {reportOpen ? (
              <div className="space-y-2 rounded-xl border border-line bg-surface2/50 p-3 text-xs">
                <label htmlFor="student-report-reason" className="block font-medium text-fg">
                  Why are you reporting this account?
                </label>
                <input
                  id="student-report-reason"
                  type="text"
                  value={reportReason}
                  onChange={(e) => setReportReason(e.target.value)}
                  placeholder="Describe the issue..."
                  className="h-9 w-full rounded-lg border border-line bg-surface px-3 text-xs text-fg focus:outline-none"
                />
                <div className="flex justify-end gap-2">
                  <Button size="sm" variant="ghost" onClick={() => setReportOpen(false)}>
                    Cancel
                  </Button>
                  <Button
                    size="sm"
                    disabled={busy || reportReason.trim().length < 5}
                    onClick={() =>
                      void runAction(async () => {
                        await reportCommunityContent({
                          targetType: 'user',
                          targetId: profile.id,
                          reason: reportReason.trim(),
                        });
                        setReportOpen(false);
                        setReportReason('');
                      }, 'Account reported to moderators')
                    }
                  >
                    Submit report
                  </Button>
                </div>
              </div>
            ) : null}
          </>
        )}
      </Card>
    </div>
  );
}
