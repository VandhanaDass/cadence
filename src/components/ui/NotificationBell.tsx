import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, CheckCheck } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { DEMO_NOTIF_KEY } from '@/hooks/useRoomSocial';
import { getSupabaseClient } from '@/lib/supabase';
import {
  fetchNotifications,
  markAllNotificationsReadRpc,
  markNotificationReadRpc,
} from '@/services/socialService';
import type { AppNotification } from '@/types';

function readDemoNotifs(): AppNotification[] {
  try {
    const raw = window.localStorage.getItem(DEMO_NOTIF_KEY);
    if (raw) return JSON.parse(raw) as AppNotification[];
  } catch {
    // ignore
  }
  return [];
}

function writeDemoNotifs(items: AppNotification[]) {
  try {
    window.localStorage.setItem(DEMO_NOTIF_KEY, JSON.stringify(items));
  } catch {
    // ignore
  }
}

export function NotificationBell() {
  const { user, authStatus } = useAuth();
  const authUserId = user?.id ?? null;
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<AppNotification[]>([]);

  const loadItems = useCallback(async () => {
    const supabase = getSupabaseClient();
    if (supabase) {
      if (authUserId) {
        const rows = await fetchNotifications();
        setItems(rows);
      } else {
        setItems([]);
      }
      return;
    }
    setItems(readDemoNotifs());
  }, [authUserId]);

  useEffect(() => {
    void loadItems();

    const onLocalEvent = () => {
      void loadItems();
    };
    window.addEventListener('cadence:notifications-updated', onLocalEvent);
    window.addEventListener('storage', onLocalEvent);

    const supabase = getSupabaseClient();
    if (!supabase || !authUserId || authStatus !== 'authenticated') {
      return () => {
        window.removeEventListener('cadence:notifications-updated', onLocalEvent);
        window.removeEventListener('storage', onLocalEvent);
      };
    }

    const channel = supabase
      .channel(`user-notifications:${authUserId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'notifications',
          filter: `user_id=eq.${authUserId}`,
        },
        () => {
          void loadItems();
        }
      )
      .subscribe();

    return () => {
      window.removeEventListener('cadence:notifications-updated', onLocalEvent);
      window.removeEventListener('storage', onLocalEvent);
      void supabase.removeChannel(channel);
    };
  }, [authStatus, authUserId, loadItems]);

  const unreadCount = items.filter((n) => !n.isRead).length;

  async function handleMarkAllRead() {
    const next = items.map((n) => ({ ...n, isRead: true }));
    setItems(next);
    const supabase = getSupabaseClient();
    if (supabase) {
      await markAllNotificationsReadRpc();
    } else {
      writeDemoNotifs(next);
    }
  }

  async function handleMarkOne(id: string) {
    const next = items.map((n) => (n.id === id ? { ...n, isRead: true } : n));
    setItems(next);
    const supabase = getSupabaseClient();
    if (supabase) {
      await markNotificationReadRpc(id);
    } else {
      writeDemoNotifs(next);
    }
  }

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label="Notifications"
        aria-expanded={open}
        className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-slate-200 transition hover:bg-white/10 cursor-pointer"
      >
        <Bell className="h-4 w-4" />
        {unreadCount > 0 && (
          <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-fuchsia-500 px-1 text-[10px] font-bold text-white">
            {unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 top-full z-50 mt-2 w-80 max-w-[90vw] rounded-2xl border border-white/15 bg-[#0b1022] p-3 shadow-2xl">
          <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
            <span className="font-display text-xs font-bold text-white">
              Notifications ({unreadCount} unread)
            </span>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={() => void handleMarkAllRead()}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-sky-300 hover:text-white cursor-pointer"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                Mark all read
              </button>
            )}
          </div>

          <div className="mt-2 max-h-72 space-y-2 overflow-y-auto">
            {items.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-400">
                No notifications yet. Dedications and room invites appear here.
              </p>
            ) : (
              items.map((n) => (
                <div
                  key={n.id}
                  onClick={() => void handleMarkOne(n.id)}
                  className={`rounded-xl border p-2.5 text-xs transition cursor-pointer ${
                    n.isRead
                      ? 'border-white/[0.06] bg-white/[0.02] text-slate-400'
                      : 'border-violet-400/35 bg-violet-600/15 text-slate-100'
                  }`}
                >
                  <p className="font-semibold text-white">{n.title}</p>
                  {n.body && <p className="mt-0.5 text-[11px] opacity-85">{n.body}</p>}
                  {n.roomId && (
                    <Link
                      to={`/rooms/${n.roomId}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setOpen(false);
                      }}
                      className="mt-1.5 inline-block text-[11px] font-semibold text-sky-300 hover:text-white"
                    >
                      Open Room &rarr;
                    </Link>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
