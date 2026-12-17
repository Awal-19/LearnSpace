import { useQuery } from '@tanstack/react-query';
import { Download, Search, Users, UserX } from 'lucide-react';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { FALLBACK_CATEGORY_CONFIGS, INSTITUTION_CATEGORIES } from '../../app/institutionCatalog';
import {
  Avatar,
  Badge,
  Button,
  EmptyState,
  GlassCard,
  Select,
  Skeleton,
  useToast,
  VerifiedBadge,
} from '../../design';
import { ApiError } from '../../lib/apiClient';
import { bulkAdminUsers, fetchAdminUsers } from './adminApi';

export function AdminUsersPage() {
  const [searchParams] = useSearchParams();
  const toast = useToast();

  const [q, setQ] = useState(searchParams.get('q') ?? '');
  const [role, setRole] = useState('');
  const [status, setStatus] = useState('');
  const [verified, setVerified] = useState('');
  const [authMethod, setAuthMethod] = useState('');
  const [learnerType, setLearnerType] = useState('');
  const [sortBy, setSortBy] = useState<'createdAt' | 'name' | 'email' | 'lastActiveAt'>(
    'createdAt',
  );
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [busyBulk, setBusyBulk] = useState(false);

  const query = useQuery({
    queryKey: [
      'admin',
      'users',
      q,
      role,
      status,
      verified,
      authMethod,
      learnerType,
      sortBy,
      sortDir,
      page,
    ],
    queryFn: () =>
      fetchAdminUsers({
        q: q.trim() || undefined,
        role: role || undefined,
        status: status || undefined,
        verified: verified || undefined,
        authMethod: authMethod || undefined,
        learnerType: learnerType || undefined,
        sortBy,
        sortDir,
        page,
        pageSize: 20,
      }),
  });

  const items = query.data?.items ?? [];
  const total = query.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / 20));

  const toggleAll = () => {
    if (selectedIds.length === items.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(items.map((u) => u.id));
    }
  };

  const toggleOne = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const handleBulk = async (action: 'export_csv' | 'suspend') => {
    if (selectedIds.length === 0) return;
    if (
      action === 'suspend' &&
      !window.confirm(`Suspend ${selectedIds.length} selected user(s)?`)
    ) {
      return;
    }
    setBusyBulk(true);
    try {
      await bulkAdminUsers({ action, userIds: selectedIds });
      toast.show({
        kind: 'success',
        title:
          action === 'export_csv' ? 'Exported selected users to CSV' : 'Selected users suspended',
      });
      if (action === 'suspend') {
        setSelectedIds([]);
        await query.refetch();
      }
    } catch (err) {
      toast.show({
        kind: 'error',
        title: 'Bulk action failed',
        description: err instanceof ApiError ? err.message : 'Try again.',
      });
    } finally {
      setBusyBulk(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="admin-hero-band flex flex-wrap items-center justify-between gap-4 rounded-2xl p-5 shadow-sm sm:p-6">
        <div className="flex items-start gap-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-highlightYellow text-onYellow shadow-sm">
            <Users className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-fg">Users</h1>
            <p className="mt-0.5 text-sm text-muted">{total} total accounts</p>
          </div>
        </div>

        {selectedIds.length > 0 ? (
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="primary">{selectedIds.length} selected</Badge>
            <Button
              size="sm"
              variant="secondary"
              disabled={busyBulk}
              onClick={() => void handleBulk('export_csv')}
            >
              <Download className="mr-1.5 h-3.5 w-3.5" />
              Export CSV
            </Button>
            <Button
              size="sm"
              variant="danger"
              disabled={busyBulk}
              onClick={() => void handleBulk('suspend')}
            >
              <UserX className="mr-1.5 h-3.5 w-3.5" />
              Suspend selected
            </Button>
          </div>
        ) : null}
      </div>

      <GlassCard className="p-4 sm:p-5">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <div className="relative lg:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted" />
            <input
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(1);
              }}
              placeholder="Search name, email, programme…"
              className="w-full rounded-xl border border-line bg-surface2/50 py-2 pl-9 pr-3 text-sm text-fg transition-colors focus:border-primary-500 focus:bg-surface focus:outline-none"
            />
          </div>

          <Select
            aria-label="Filter by role"
            value={role}
            onChange={(e) => {
              setRole(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All roles</option>
            <option value="student">Student</option>
            <option value="admin">Admin</option>
            <option value="super_admin">Super Admin</option>
          </Select>

          <Select
            aria-label="Filter by learner type"
            value={learnerType}
            onChange={(e) => {
              setLearnerType(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All learners</option>
            {INSTITUTION_CATEGORIES.map((id) => (
              <option key={id} value={id}>
                {FALLBACK_CATEGORY_CONFIGS[id].label}
              </option>
            ))}
          </Select>

          <Select
            aria-label="Filter by status"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All statuses</option>
            <option value="active">Active</option>
            <option value="suspended">Suspended</option>
          </Select>

          <Select
            aria-label="Filter by verification"
            value={verified}
            onChange={(e) => {
              setVerified(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All verification</option>
            <option value="true">Verified</option>
            <option value="false">Unverified</option>
          </Select>

          <Select
            aria-label="Filter by sign-in method"
            value={authMethod}
            onChange={(e) => {
              setAuthMethod(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All sign-in methods</option>
            <option value="email">Email</option>
            <option value="google">Google</option>
          </Select>
        </div>
      </GlassCard>

      {query.isLoading ? (
        <Skeleton className="h-64 rounded-2xl" />
      ) : items.length === 0 ? (
        <EmptyState
          title="No matching users"
          description="Try clearing or adjusting your search filters."
        />
      ) : (
        <GlassCard className="overflow-hidden !p-0">
          {/* Mobile Card List */}
          <div className="divide-y divide-line/80 md:hidden dark:divide-onPrimary/10">
            {items.map((u) => (
              <div key={u.id} className="space-y-3 p-4">
                <div className="flex items-start justify-between gap-2.5">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <input
                      type="checkbox"
                      checked={selectedIds.includes(u.id)}
                      onChange={() => toggleOne(u.id)}
                      aria-label={`Select ${u.email}`}
                      className="h-4 w-4 shrink-0"
                    />
                    <Avatar
                      name={u.name}
                      size="sm"
                      className={
                        u.role === 'super_admin' ? 'ring-2 ring-highlightYellow' : undefined
                      }
                    />
                    <div className="min-w-0">
                      <Link
                        to={`/admin/users/${u.id}`}
                        className="inline-flex max-w-full items-center gap-1 font-semibold text-fg hover:text-primary-600"
                      >
                        <span className="truncate">{u.name}</span>
                        {u.emailVerified ? <VerifiedBadge /> : null}
                      </Link>
                      <p className="truncate text-xs text-muted">{u.email}</p>
                    </div>
                  </div>
                  <Link
                    to={`/admin/users/${u.id}`}
                    className="inline-flex min-h-[38px] shrink-0 items-center rounded-xl border border-line bg-surface px-3 text-xs font-semibold text-primary-600 hover:bg-primary-50 dark:text-primary-400"
                  >
                    Manage
                  </Link>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <Badge
                    tone={
                      u.role === 'super_admin'
                        ? 'gold'
                        : u.role === 'admin'
                          ? 'primary'
                          : 'whiteGlass'
                    }
                  >
                    {u.role}
                  </Badge>
                  <Badge tone={u.status === 'active' ? 'primary' : 'danger'}>{u.status}</Badge>
                  <Badge tone={u.emailVerified ? 'yellow' : 'coral'}>
                    {u.emailVerified ? 'Verified' : 'Unverified'}
                  </Badge>
                  <span className="ml-auto text-[11px] text-muted capitalize tabular-nums">
                    {u.authMethod} · {new Date(u.createdAt).toLocaleDateString()}
                  </span>
                </div>
              </div>
            ))}
          </div>

          {/* Desktop Table */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-left text-sm">
              <thead className="sticky top-0 border-b border-line bg-surface2/80 text-xs uppercase tracking-wider text-muted dark:border-onPrimary/14 dark:bg-onPrimary/[0.08]">
                <tr>
                  <th className="px-4 py-3">
                    <input
                      type="checkbox"
                      checked={items.length > 0 && selectedIds.length === items.length}
                      onChange={toggleAll}
                      aria-label="Select all users"
                    />
                  </th>
                  <th className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => {
                        setSortBy('name');
                        setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
                      }}
                      className="font-semibold hover:text-fg"
                    >
                      User
                    </button>
                  </th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Verified</th>
                  <th className="px-4 py-3">Method</th>
                  <th className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => {
                        setSortBy('createdAt');
                        setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
                      }}
                      className="font-semibold hover:text-fg"
                    >
                      Joined
                    </button>
                  </th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line/80 dark:divide-onPrimary/10">
                {items.map((u) => (
                  <tr
                    key={u.id}
                    className="bg-surface/65 transition-colors even:bg-primary-50/35 hover:bg-primary-50/80 dark:bg-onPrimary/[0.02] dark:even:bg-onPrimary/[0.06] dark:hover:bg-onPrimary/[0.12]"
                  >
                    <td className="px-4 py-3">
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(u.id)}
                        onChange={() => toggleOne(u.id)}
                        aria-label={`Select ${u.email}`}
                      />
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2.5">
                        <Avatar
                          name={u.name}
                          size="sm"
                          className={
                            u.role === 'super_admin' ? 'ring-2 ring-highlightYellow' : undefined
                          }
                        />
                        <div className="min-w-0">
                          <Link
                            to={`/admin/users/${u.id}`}
                            className="inline-flex items-center gap-1 font-medium text-fg hover:text-primary-600 hover:underline dark:hover:text-highlightYellow"
                          >
                            <span>{u.name}</span>
                            {u.emailVerified ? <VerifiedBadge /> : null}
                          </Link>
                          <p className="text-xs text-muted">{u.email}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <Badge
                        tone={
                          u.role === 'super_admin'
                            ? 'gold'
                            : u.role === 'admin'
                              ? 'primary'
                              : 'whiteGlass'
                        }
                      >
                        {u.role}
                      </Badge>
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={u.status === 'active' ? 'primary' : 'danger'}>{u.status}</Badge>
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={u.emailVerified ? 'yellow' : 'coral'}>
                        {u.emailVerified ? 'Yes' : 'No'}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 capitalize text-muted">{u.authMethod}</td>
                    <td className="px-4 py-3 text-xs text-muted tabular-nums">
                      {new Date(u.createdAt).toLocaleDateString()}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Link
                        to={`/admin/users/${u.id}`}
                        className="inline-flex rounded-lg px-2.5 py-1 text-xs font-semibold text-primary-600 transition-colors hover:bg-primary-50 dark:text-primary-400 dark:hover:bg-primary-950/40"
                      >
                        Manage
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between border-t border-line px-4 py-3 text-xs text-muted">
            <span>
              Page {page} of {totalPages}
            </span>
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="secondary"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
              >
                Previous
              </Button>
              <Button
                size="sm"
                variant="secondary"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </Button>
            </div>
          </div>
        </GlassCard>
      )}
    </div>
  );
}
