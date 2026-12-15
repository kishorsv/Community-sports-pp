import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Bell,
  BellRing,
  Building2,
  CheckCheck,
  Clock,
  RefreshCw,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useRealtime, RealtimeEvent } from '../context/RealtimeContext';

export interface NotificationItem {
  id: number;
  title: string;
  message: string;
  category: string;
  is_read: boolean;
  link_url?: string | null;
  created_at: string;
}

interface ToastItem {
  id: string;
  title: string;
  message: string;
  category: string;
  link_url?: string | null;
}

function CategoryIcon({ category }: { category: string }) {
  switch (category) {
    case 'reminder':
      return <Clock className="h-4 w-4 shrink-0 text-amber-600" />;
    case 'new_club':
      return <Building2 className="h-4 w-4 shrink-0 text-[#23833D]" />;
    case 'tournament':
      return <Trophy className="h-4 w-4 shrink-0 text-[#176B9B]" />;
    case 'match':
      return <Users className="h-4 w-4 shrink-0 text-violet-600" />;
    default:
      return <Bell className="h-4 w-4 shrink-0 text-slate-600" />;
  }
}

function fireBrowserNotification(title: string, body: string, onClickUrl?: string | null) {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (window.Notification.permission !== 'granted') return;
  try {
    const n = new window.Notification(`PLAYORA — ${title}`, { body });
    if (onClickUrl) {
      n.onclick = () => {
        window.focus();
        window.location.href = onClickUrl;
      };
    }
  } catch {}
}

export default function LiveNotificationBell() {
  const { user } = useAuth();
  const { addListener } = useRealtime();
  const navigate = useNavigate();

  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [checking, setChecking] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [permState, setPermState] = useState<string>(() =>
    typeof window !== 'undefined' && 'Notification' in window ? window.Notification.permission : 'unsupported'
  );
  const panelRef = useRef<HTMLDivElement | null>(null);

  const unread = items.filter((n) => !n.is_read).length;

  const pushToast = useCallback((toast: Omit<ToastItem, 'id'>) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [{ ...toast, id }, ...prev].slice(0, 4));
    fireBrowserNotification(toast.title, toast.message, toast.link_url);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 7500);
  }, []);

  const fetchNotifications = useCallback(async () => {
    if (!user) return;
    try {
      const data = await apiFetch<NotificationItem[]>('/notifications');
      setItems(data);
    } catch {}
  }, [user]);

  const checkRemindersNow = useCallback(async () => {
    if (!user) return;
    setChecking(true);
    try {
      const res = await apiFetch<{ created_count: number; reminders: any[] }>(
        '/notifications/check-reminders',
        { method: 'POST' }
      );
      if (res.created_count > 0) {
        res.reminders.forEach((r) =>
          pushToast({
            title: r.title || 'Slot Reminder',
            message: r.message || 'You have an upcoming game soon.',
            category: r.category || 'reminder',
            link_url: r.link_url || '/dashboard/player',
          })
        );
      }
      await fetchNotifications();
    } catch {}
    setChecking(false);
  }, [user, fetchNotifications, pushToast]);

  // Initial load + periodic booking/tournament reminder check every 5 minutes
  useEffect(() => {
    if (!user) {
      setItems([]);
      return;
    }
    fetchNotifications();
    const timer = window.setInterval(() => {
      checkRemindersNow();
    }, 5 * 60 * 1000);
    return () => window.clearInterval(timer);
  }, [user, fetchNotifications, checkRemindersNow]);

  // Real-time WebSocket event subscriptions
  useEffect(() => {
    if (!user) return;
    const handleEvent = (ev: RealtimeEvent) => {
      const d = ev.data || {};
      if (ev.type === 'notification.created') {
        fetchNotifications();
        pushToast({
          title: d.title || 'PLAYORA Alert',
          message: d.message || 'You have a new notification.',
          category: d.category || 'general',
          link_url: d.link_url,
        });
      } else if (ev.type === 'facility.opened') {
        fetchNotifications();
        pushToast({
          title: d.title || 'New Sports Club Opened!',
          message: d.message || `${d.name || 'A new club'} opened in ${d.city || 'India'}.`,
          category: 'new_club',
          link_url: d.link_url || (d.facility_id ? `/facilities/${d.facility_id}` : '/explore'),
        });
      } else if (ev.type === 'event.created' || ev.type === 'event.registered') {
        fetchNotifications();
        pushToast({
          title: d.title || 'Tournament Update',
          message: d.message || 'New tournament activity near you.',
          category: 'tournament',
          link_url: d.link_url || '/community',
        });
      } else if (ev.type === 'match.created' || ev.type === 'match.joined') {
        fetchNotifications();
        pushToast({
          title: d.title || 'Match Activity',
          message: d.message || `${d.user_name || 'A player'} updated a match call.`,
          category: 'match',
          link_url: d.link_url || '/community',
        });
      }
    };

    const unsubs = [
      addListener('notification.created', handleEvent),
      addListener('facility.opened', handleEvent),
      addListener('event.created', handleEvent),
      addListener('event.registered', handleEvent),
      addListener('match.created', handleEvent),
      addListener('match.joined', handleEvent),
    ];
    return () => unsubs.forEach((u) => u());
  }, [user, addListener, fetchNotifications, pushToast]);

  // Close dropdown on outside click
  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [open]);

  const markRead = async (item: NotificationItem) => {
    if (!item.is_read) {
      setItems((prev) => prev.map((x) => (x.id === item.id ? { ...x, is_read: true } : x)));
      apiFetch(`/notifications/${item.id}/read`, { method: 'POST' }).catch(() => {});
    }
    setOpen(false);
    if (item.link_url) navigate(item.link_url);
  };

  const markAllRead = async () => {
    setItems((prev) => prev.map((x) => ({ ...x, is_read: true })));
    apiFetch('/notifications/read-all', { method: 'POST' }).catch(() => {});
  };

  const enableBrowserAlerts = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    const res = await window.Notification.requestPermission();
    setPermState(res);
    if (res === 'granted') {
      fireBrowserNotification(
        'Alerts Enabled!',
        'You will receive live booking reminders, tournament updates, and new club openings.'
      );
    }
  };

  if (!user) return null;

  return (
    <>
      <div className="relative" ref={panelRef}>
        <button
          type="button"
          onClick={() => {
            setOpen((v) => !v);
            if (!open) fetchNotifications();
          }}
          aria-label="Live Notifications"
          title="Booking Reminders, Tournaments & New Club Alerts"
          className="relative flex items-center justify-center rounded-full border border-white/30 bg-white/15 p-2 text-white transition hover:bg-white/25"
        >
          {unread > 0 ? <BellRing className="h-3.5 w-3.5 text-[#DFFF00]" /> : <Bell className="h-3.5 w-3.5" />}
          {unread > 0 && (
            <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#DFFF00] px-1 text-[10px] font-extrabold text-[#172A36]">
              {unread > 99 ? '99+' : unread}
            </span>
          )}
        </button>

        <AnimatePresence>
          {open && (
            <motion.div
              data-lenis-prevent
              initial={{ opacity: 0, y: 10, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.96 }}
              transition={{ duration: 0.18 }}
              className="fixed right-3 top-16 z-[95] w-[calc(100vw-1.5rem)] max-w-sm overflow-hidden rounded-3xl border border-slate-200 bg-white text-[#172A36] shadow-2xl sm:absolute sm:right-0 sm:top-11 sm:w-96"
            >
              <div className="flex items-center justify-between bg-gradient-to-r from-[#071A12] to-[#176B9B] px-4 py-3 text-white">
                <div>
                  <p className="font-display text-sm font-bold uppercase tracking-wide">Live Alerts</p>
                  <p className="text-[11px] text-white/80">
                    Reminders · New Clubs · Tournaments
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={checkRemindersNow}
                    disabled={checking}
                    title="Check upcoming slot reminders now"
                    className="rounded-full bg-white/15 p-1.5 text-white hover:bg-white/25 disabled:opacity-50"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${checking ? 'animate-spin' : ''}`} />
                  </button>
                  {unread > 0 && (
                    <button
                      type="button"
                      onClick={markAllRead}
                      title="Mark all as read"
                      className="rounded-full bg-white/15 p-1.5 text-white hover:bg-white/25"
                    >
                      <CheckCheck className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {permState === 'default' && (
                <div className="flex items-center justify-between gap-2 border-b border-slate-100 bg-amber-50 px-4 py-2.5 text-xs text-amber-900">
                  <span>Enable pop-up reminders so you never miss a booked slot!</span>
                  <button
                    type="button"
                    onClick={enableBrowserAlerts}
                    className="shrink-0 rounded-full bg-[#176B9B] px-3 py-1 text-[10px] font-bold uppercase text-white"
                  >
                    Enable
                  </button>
                </div>
              )}

              <div
                data-lenis-prevent
                className="chatbot-scroll max-h-80 divide-y divide-slate-100 overflow-y-auto overscroll-contain"
              >
                {items.length === 0 ? (
                  <p className="px-4 py-8 text-center text-xs text-slate-500">
                    No alerts yet. You&apos;ll get notified here for upcoming slot reminders, tournaments, match calls, and new sports clubs opening!
                  </p>
                ) : (
                  items.map((n) => (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => markRead(n)}
                      className={`flex w-full items-start gap-3 px-4 py-3 text-left transition hover:bg-[#F3F9F5] ${
                        n.is_read ? 'bg-white opacity-80' : 'bg-[#F3F9F5]/80'
                      }`}
                    >
                      <div className="mt-0.5 rounded-full bg-white p-1.5 shadow-sm ring-1 ring-slate-200">
                        <CategoryIcon category={n.category} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <p className="truncate text-xs font-bold text-[#172A36]">{n.title}</p>
                          {!n.is_read && <span className="h-2 w-2 shrink-0 rounded-full bg-[#23833D]" />}
                        </div>
                        <p className="mt-0.5 text-[11px] leading-snug text-slate-600">{n.message}</p>
                      </div>
                    </button>
                  ))
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Real-time Floating Toast Popups */}
      <div className="pointer-events-none fixed right-3 top-20 z-[110] flex w-[calc(100vw-1.5rem)] max-w-sm flex-col gap-2 sm:right-5">
        <AnimatePresence>
          {toasts.map((t) => (
            <motion.div
              key={t.id}
              initial={{ opacity: 0, x: 40 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 40 }}
              className="pointer-events-auto flex items-start gap-3 rounded-2xl border border-[#23833D]/30 bg-white/95 p-3.5 text-[#172A36] shadow-2xl backdrop-blur-md"
            >
              <div className="mt-0.5 rounded-full bg-[#F3F9F5] p-1.5">
                <CategoryIcon category={t.category} />
              </div>
              <button
                type="button"
                onClick={() => {
                  setToasts((prev) => prev.filter((x) => x.id !== t.id));
                  if (t.link_url) navigate(t.link_url);
                }}
                className="min-w-0 flex-1 text-left"
              >
                <p className="text-xs font-extrabold text-[#172A36]">{t.title}</p>
                <p className="mt-0.5 text-[11px] leading-snug text-slate-600">{t.message}</p>
              </button>
              <button
                type="button"
                onClick={() => setToasts((prev) => prev.filter((x) => x.id !== t.id))}
                className="text-slate-400 hover:text-slate-700"
                aria-label="Dismiss notification"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </>
  );
}
