import { ShieldAlert } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../app/AuthContext';
import { Button, Card, Input, Modal, PasswordInput, useToast } from '../../design';
import { ApiError, request } from '../../lib/apiClient';

/**
 * Shared permanent Account Deletion section used in both
 * Settings → Account Management and Profile → Security.
 */
export function DeleteAccountCard({ heading = 'Account Management' }: { heading?: string }) {
  const { user, logout, clearSession } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteInput, setDeleteInput] = useState('');
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [needsReauth, setNeedsReauth] = useState(false);
  const [deleting, setDeleting] = useState(false);

  if (!user) return null;
  const hasPassword = user.hasPassword !== false;

  const handleDeleteAccount = async () => {
    setDeleteError(null);
    setNeedsReauth(false);

    if (hasPassword && !deleteInput) {
      setDeleteError('Enter your password to confirm.');
      return;
    }
    if (!hasPassword && deleteInput.trim() !== 'DELETE') {
      setDeleteError('Type DELETE to confirm.');
      return;
    }

    setDeleting(true);
    try {
      await request<void>('/users/me', {
        method: 'DELETE',
        cookie: true,
        body: hasPassword ? { password: deleteInput } : { confirm: 'DELETE' },
      });
      setDeleteOpen(false);
      clearSession();
      toast.show({
        kind: 'info',
        title: 'Account permanently deleted',
        description: 'Your personal profile, study data, and active sessions have been removed.',
      });
      navigate('/welcome', { replace: true });
    } catch (err) {
      if (err instanceof ApiError && err.code === 'UNAUTHENTICATED') {
        setNeedsReauth(true);
        setDeleteError(
          err.message ||
            'For your security, please sign in again before permanently deleting your account.',
        );
      } else {
        setDeleteError(err instanceof ApiError ? err.message : 'Could not delete account.');
      }
    } finally {
      setDeleting(false);
    }
  };

  return (
    <>
      <Card className="border-dangerScale-200 p-6 dark:border-dangerScale-900/50">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <h2 className="flex items-center gap-2 text-base font-semibold text-dangerScale-700 dark:text-dangerScale-400 sm:text-lg">
              <ShieldAlert className="h-5 w-5 shrink-0" aria-hidden="true" />
              {heading}
            </h2>
            <p className="text-sm text-muted">
              Permanently delete your LearnSpace account, courses, notes, uploaded documents, AI
              chats, flashcards, grades, and linked sign-in providers. This cannot be undone.
            </p>
          </div>
          <Button
            type="button"
            variant="danger"
            className="shrink-0"
            onClick={() => {
              setDeleteInput('');
              setDeleteError(null);
              setNeedsReauth(false);
              setDeleteOpen(true);
            }}
          >
            Delete account
          </Button>
        </div>
      </Card>

      <Modal
        open={deleteOpen}
        onClose={() => !deleting && setDeleteOpen(false)}
        title="Permanently delete account?"
      >
        <div className="space-y-4">
          <div className="space-y-2 rounded-xl border border-danger/25 bg-danger/5 p-3.5 text-xs leading-relaxed text-fg">
            <p className="font-semibold text-danger">What will be permanently deleted:</p>
            <ul className="list-disc space-y-1 pl-4 text-muted">
              <li>
                Your profile, email, academic details, courses, notes, timetable, tasks, exams, and
                grades.
              </li>
              <li>
                All uploaded documents, chat attachments, avatars, AI conversations, and decks.
              </li>
              <li>Active sessions, tokens, and linked Google or Apple sign-in identities.</li>
            </ul>
            <p className="pt-1 text-[11px] text-muted">
              <strong className="text-fg">Retention notice:</strong> Anonymized security and audit
              logs (with your email, IP, and personal identifiers scrubbed) may be retained for
              platform integrity and legal compliance.
            </p>
          </div>

          {deleteError ? (
            <div
              role="alert"
              className="space-y-2 rounded-lg border border-dangerScale-200 bg-dangerScale-50 px-3 py-2.5 text-sm text-dangerScale-700 dark:border-dangerScale-900/50 dark:bg-dangerScale-900/40 dark:text-dangerScale-300"
            >
              <p>{deleteError}</p>
              {needsReauth ? (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={async () => {
                    setDeleteOpen(false);
                    await logout();
                    navigate('/login', { replace: true });
                  }}
                >
                  Sign out &amp; re-authenticate
                </Button>
              ) : null}
            </div>
          ) : null}

          {hasPassword ? (
            <PasswordInput
              label="Enter your password to confirm"
              autoComplete="current-password"
              value={deleteInput}
              onChange={(e) => setDeleteInput(e.target.value)}
            />
          ) : (
            <div className="space-y-1.5">
              <Input
                label='Type "DELETE" to confirm'
                placeholder="DELETE"
                value={deleteInput}
                onChange={(e) => setDeleteInput(e.target.value)}
              />
              <p className="text-xs text-muted">
                Signed in with Google or Apple? Account deletion requires a recent sign-in (within
                the last 15 minutes).
              </p>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <Button
              type="button"
              variant="secondary"
              disabled={deleting}
              onClick={() => setDeleteOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="danger"
              loading={deleting}
              onClick={() => void handleDeleteAccount()}
            >
              Delete my account
            </Button>
          </div>
        </div>
      </Modal>
    </>
  );
}
