import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Eye, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../app/AuthContext';
import { Card, Checkbox, Skeleton, useToast } from '../../design';
import { ApiError } from '../../lib/apiClient';
import {
  fetchDiscoveryPrivacy,
  updateDiscoveryPrivacy,
  type DiscoveryPrivacySettings,
} from '../community/communityApi';

export function DiscoveryPrivacyCard() {
  const { user } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();

  const query = useQuery({
    queryKey: ['community', 'students', 'privacy'],
    queryFn: fetchDiscoveryPrivacy,
    enabled: Boolean(user),
  });

  const toggleField = async (key: keyof DiscoveryPrivacySettings, next: boolean) => {
    try {
      const updated = await updateDiscoveryPrivacy({ [key]: next });
      qc.setQueryData(['community', 'students', 'privacy'], updated);
      await qc.invalidateQueries({ queryKey: ['community', 'students'] });
      toast.show({ kind: 'success', title: 'Discovery privacy updated' });
    } catch (err) {
      toast.show({
        kind: 'error',
        title: 'Could not save privacy setting',
        description: err instanceof ApiError ? err.message : 'Please try again.',
      });
    }
  };

  if (query.isLoading) {
    return <Skeleton className="h-52 rounded-2xl" />;
  }

  const prefs = query.data ?? {
    discoverable: false,
    showInstitution: true,
    showProgramme: true,
    showDepartment: true,
    showLevel: true,
    showAvatar: true,
    showBio: true,
  };

  const isShsOrMinor = user?.learnerType === 'shs' || user?.ageGroup === 'under_18';

  return (
    <Card className="p-6">
      <div className="flex items-start gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary-600/10 text-primary-600 dark:text-primary-400">
          <Eye className="h-4 w-4" aria-hidden="true" />
        </span>
        <div>
          <h2 className="text-lg font-semibold text-fg">Student Discovery &amp; Privacy</h2>
          <p className="mt-1 text-sm text-muted">
            Control whether other students in Community can discover you and which academic details
            appear on your public profile. Your email, index number, notes, documents, and grades
            are never shared.
          </p>
        </div>
      </div>

      {isShsOrMinor ? (
        <div className="mt-4 flex items-start gap-2 rounded-xl border border-line bg-surface2/50 px-3.5 py-2.5 text-xs text-muted">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary-500" aria-hidden="true" />
          <span>
            SHS &amp; minor protection: discovery is strictly limited to verified SHS peers, and
            private contact info or unrestricted direct messaging is never enabled.
          </span>
        </div>
      ) : null}

      <div className="mt-5 space-y-3">
        <Checkbox
          label="Allow students to discover me in Community (opt-in)"
          checked={prefs.discoverable}
          onChange={(e) => void toggleField('discoverable', e.target.checked)}
        />

        <div className="grid gap-2.5 border-t border-line/70 pt-3 sm:grid-cols-2">
          <Checkbox
            label="Show my institution / school"
            checked={prefs.showInstitution}
            onChange={(e) => void toggleField('showInstitution', e.target.checked)}
          />
          <Checkbox
            label="Show my programme of study"
            checked={prefs.showProgramme}
            onChange={(e) => void toggleField('showProgramme', e.target.checked)}
          />
          {user?.learnerType !== 'shs' ? (
            <Checkbox
              label="Show my faculty / department"
              checked={prefs.showDepartment}
              onChange={(e) => void toggleField('showDepartment', e.target.checked)}
            />
          ) : null}
          <Checkbox
            label="Show my academic level / year"
            checked={prefs.showLevel}
            onChange={(e) => void toggleField('showLevel', e.target.checked)}
          />
          <Checkbox
            label="Show my profile picture"
            checked={prefs.showAvatar}
            onChange={(e) => void toggleField('showAvatar', e.target.checked)}
          />
          <Checkbox
            label="Show my short biography"
            checked={prefs.showBio}
            onChange={(e) => void toggleField('showBio', e.target.checked)}
          />
        </div>
      </div>
    </Card>
  );
}
