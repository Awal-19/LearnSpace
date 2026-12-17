import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useAuth } from '../../app/AuthContext';
import { useExperience } from '../../app/experience';
import { Card, motion, MOTION_FAST, MOTION_SPRING, VerifiedBadge } from '../../design';
import { request } from '../../lib/apiClient';
import { AvatarUploader } from './AvatarUploader';
import { DiscoveryPrivacyCard } from '../community/DiscoveryPrivacyCard';
import { ProfileDetailsForm } from './ProfileDetailsForm';
import { SecurityTab } from './SecurityTab';
import { StatsGrid, type UserStats } from './StatsGrid';

type Tab = 'details' | 'security';

export function ProfilePage() {
  const { user } = useAuth();
  const exp = useExperience();
  const [tab, setTab] = useState<Tab>('details');

  const statsQuery = useQuery({
    queryKey: ['users', 'me', 'stats'],
    queryFn: () => request<UserStats>('/users/me/stats'),
    enabled: Boolean(user),
  });

  if (!user) return null;

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <Card className="relative overflow-hidden border-primary-200/80 bg-gradient-to-br from-primary-50 via-surface to-primary-50/70 p-6 dark:border-primary-500/20 dark:from-primary-600/10 dark:via-surface dark:to-primary-500/10 sm:p-7">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1.5">
            <h1 className="flex flex-wrap items-center gap-1.5 font-display text-2xl font-bold tracking-tight text-fg">
              <span>{user.name}</span>
              {user.emailVerified ? <VerifiedBadge className="h-[18px] w-[18px]" /> : null}
            </h1>
            <p className="text-sm text-muted">{user.email}</p>
            {(user.programme ||
              (exp.isShs ? user.schoolYear || user.schoolName : user.university)) && (
              <p className="text-sm font-medium text-fg/80">
                {(exp.isShs
                  ? [user.programme, user.schoolYear, user.schoolName]
                  : [user.programme, user.level, user.university]
                )
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            )}
          </div>
          <AvatarUploader />
        </div>
      </Card>

      <StatsGrid
        stats={statsQuery.data}
        isLoading={statsQuery.isLoading}
        isError={statsQuery.isError}
        onRetry={() => void statsQuery.refetch()}
      />

      <div
        role="tablist"
        aria-label="Profile sections"
        className="inline-flex gap-1 rounded-xl border border-line bg-surface2/70 p-1"
      >
        {(
          [
            { id: 'details', label: 'Details' },
            { id: 'security', label: 'Security' },
          ] as const
        ).map((item) => {
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(item.id)}
              className={`relative rounded-lg px-4 py-2 text-sm font-medium transition-colors duration-fast ${
                active ? 'text-primary-600 dark:text-primary-400' : 'text-muted hover:text-fg'
              }`}
            >
              {active ? (
                <motion.span
                  layoutId="profile-section-tab"
                  transition={MOTION_SPRING}
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 rounded-lg bg-surface shadow-sm"
                />
              ) : null}
              <span className="relative z-10">{item.label}</span>
            </button>
          );
        })}
      </div>

      <motion.div
        key={tab}
        role="tabpanel"
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={MOTION_FAST}
      >
        {tab === 'details' ? (
          <div className="space-y-6">
            <ProfileDetailsForm />
            <DiscoveryPrivacyCard />
          </div>
        ) : (
          <SecurityTab />
        )}
      </motion.div>
    </div>
  );
}
