import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, CheckCheck } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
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

function formatNotificationTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function NotificationBell() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 640 : false,
  );
  const [mobileTop, setMobileTop] = useState<number>(64);
  const containerRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  const notifQuery = useQuery({
    queryKey: ['notifications'],
    queryFn: () =>
      request<{ items: NotificationItem[]; unreadCount: number }>('/notifications?limit=10'),
    refetchInterval: 60_000,
  });

  const unread = notifQuery.data?.unreadCount ?? 0;
  const items = notifQuery.data?.items ?? [];

  const updateViewportMetrics = useCallback(() => {
    if (typeof window === 'undefined') return;
    const mobile = window.innerWidth < 640;
    setIsMobile(mobile);
    if (mobile && buttonRef.current) {
      const rect = buttonRef.current.getBoundingClientRect();
      setMobileTop(Math.max(56, Math.round(rect.bottom + 8)));
    }
  }, []);

  useEffect(() => {
    updateViewportMetrics();
    window.addEventListener('resize', updateViewportMetrics);
    window.addEventListener('orientationchange', updateViewportMetrics);
    return () => {
      window.removeEventListener('resize', updateViewportMetrics);
      window.removeEventListener('orientationchange', updateViewportMetrics);
    };
  }, [updateViewportMetrics]);

  useEffect(() => {
    if (!open) return;
    updateViewportMetrics();

    const handlePointerDown = (e: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, updateViewportMetrics]);

  const markRead = async (id: string) => {
    await request<void>(`/notifications/${id}/read`, { method: 'POST' });
    await qc.invalidateQueries({ queryKey: ['notifications'] });
  };

  const markAll = async () => {
    await request<void>('/notifications/read-all', { method: 'POST' });
    await qc.invalidateQueries({ queryKey: ['notifications'] });
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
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
            style={
              isMobile
                ? {
                    top: `${mobileTop}px`,
                    maxHeight: `calc(100dvh - ${mobileTop + 16}px - env(safe-area-inset-bottom, 0px))`,
                  }
                : undefined
            }
            className="fixed inset-x-3 z-50 mx-auto flex w-[calc(100vw-24px)] max-w-[420px] origin-top flex-col overflow-hidden rounded-xl border border-line bg-surface shadow-lg sm:absolute sm:inset-x-auto sm:left-auto sm:right-0 sm:mx-0 sm:mt-2 sm:max-h-[26rem] sm:w-80 sm:max-w-[calc(100vw-2rem)] sm:origin-top-right"
          >
            <div className="flex shrink-0 items-center justify-between gap-2 border-b border-line px-4 py-2.5">
              <span className="text-sm font-semibold text-fg">Notifications</span>
              {unread > 0 ? (
                <button
                  type="button"
                  onClick={() => void markAll()}
                  className="inline-flex shrink-0 items-center gap-1 text-xs text-primary-600 hover:underline"
                >
                  <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  Mark all read
                </button>
              ) : null}
            </div>
            <div className="min-h-0 flex-1 divide-y divide-line overflow-y-auto overscroll-contain sm:max-h-72">
              {items.length === 0 ? (
                <p className="p-4 text-center text-xs text-muted">You are all caught up.</p>
              ) : (
                items.map((item) => {
                  const timeLabel = formatNotificationTime(item.createdAt);
                  return (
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
                      <div className="flex items-start justify-between gap-2">
                        <p className="min-w-0 flex-1 break-words font-medium text-fg">
                          {item.title}
                        </p>
                        {timeLabel ? (
                          <span className="shrink-0 whitespace-nowrap text-[11px] text-muted">
                            {timeLabel}
                          </span>
                        ) : null}
                      </div>
                      <p className="mt-0.5 break-words text-muted">{item.body}</p>
                    </button>
                  );
                })
              )}
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
