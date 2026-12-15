import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, CheckCheck } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, dropdownVariants, motion } from '../../design';
import { request } from '../../lib/apiClient';

interface NotificationItem {
  id: string;
  type?: string;
  title: string;
  body: string;
  actionUrl?: string | null;
  readAt: string | null;
  createdAt: string;
}

export function NotificationBell() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);

  const notifQuery = useQuery({
    queryKey: ['notifications'],
    queryFn: () =>
      request<{ items: NotificationItem[]; unreadCount: number }>('/notifications?limit=10'),
    refetchInterval: 60_000,
  });

  const unread = notifQuery.data?.unreadCount ?? 0;
  const items = notifQuery.data?.items ?? [];

  const markRead = async (id: string) => {
    await request<void>(`/notifications/${id}/read`, { method: 'POST' });
    await qc.invalidateQueries({ queryKey: ['notifications'] });
  };

  const markAll = async () => {
    await request<void>('/notifications/read-all', { method: 'POST' });
    await qc.invalidateQueries({ queryKey: ['notifications'] });
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={`Notifications (${unread} unread)`}
        className="glass-white relative flex h-9 w-9 items-center justify-center rounded-full text-muted transition hover:border-highlightYellow hover:text-fg"
      >
        <Bell className="h-[18px] w-[18px]" aria-hidden="true" />
        {unread > 0 ? (
          <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-accentRedFill px-1 text-[10px] font-bold text-onPrimary shadow-sm">
            {unread > 9 ? '9+' : unread}
          </span>
        ) : null}
      </button>

      <AnimatePresence>
        {open ? (
          <motion.div
            role="dialog"
            aria-label="Notifications"
            variants={dropdownVariants}
            initial="initial"
            animate="animate"
            exit="exit"
            className="absolute right-0 z-30 mt-2 w-80 origin-top-right rounded-xl border border-line bg-surface shadow-lg"
          >
            <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
              <span className="text-sm font-semibold">Notifications</span>
              {unread > 0 ? (
                <button
                  type="button"
                  onClick={() => void markAll()}
                  className="inline-flex items-center gap-1 text-xs text-primary-600 hover:underline"
                >
                  <CheckCheck className="h-3.5 w-3.5" />
                  Mark all read
                </button>
              ) : null}
            </div>
            <div className="max-h-72 divide-y divide-line overflow-y-auto">
              {items.length === 0 ? (
                <p className="p-4 text-center text-xs text-muted">You are all caught up.</p>
              ) : (
                items.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={async () => {
                      await markRead(item.id);
                      if (item.actionUrl && item.actionUrl.startsWith('/')) {
                        setOpen(false);
                        navigate(item.actionUrl);
                      }
                    }}
                    className={`w-full px-4 py-3 text-left text-xs transition-colors hover:bg-surface2 ${
                      item.readAt ? 'opacity-70' : 'bg-primary-50/40 dark:bg-primary-950/20'
                    }`}
                  >
                    <p className="font-medium text-fg">{item.title}</p>
                    <p className="mt-0.5 text-muted">{item.body}</p>
                  </button>
                ))
              )}
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
