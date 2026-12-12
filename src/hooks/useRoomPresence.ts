import { useEffect, useState } from 'react';
import { getSupabaseClient } from '@/lib/supabase';

interface PresencePayload {
  user_id: string;
  joined_at: string;
}

/**
 * Subscribes to Supabase Realtime Presence for an active room.
 * Persists membership in PostgreSQL (`room_members`) while tracking live
 * online/offline status and unexpected disconnects via Presence.
 */
export function useRoomPresence(
  roomId: string | undefined,
  currentUserId: string | null,
  enabled: boolean
) {
  const [onlineUserIds, setOnlineUserIds] = useState<Set<string>>(new Set());
  const [presenceConnected, setPresenceConnected] = useState(false);

  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!enabled || !supabase || !roomId || !currentUserId || roomId.startsWith('demo-')) {
      setPresenceConnected(false);
      return;
    }

    const channel = supabase.channel(`room:${roomId}`, {
      config: {
        presence: { key: currentUserId },
        private: true,
      },
    });

    const syncOnlineIds = () => {
      const state = channel.presenceState<PresencePayload>();
      const next = new Set<string>();
      for (const key of Object.keys(state)) {
        next.add(key);
        for (const entry of state[key] ?? []) {
          if (entry.user_id) next.add(entry.user_id);
        }
      }
      setOnlineUserIds(next);
    };

    channel
      .on('presence', { event: 'sync' }, syncOnlineIds)
      .on('presence', { event: 'join' }, syncOnlineIds)
      .on('presence', { event: 'leave' }, syncOnlineIds)
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          setPresenceConnected(true);
          await channel.track({
            user_id: currentUserId,
            joined_at: new Date().toISOString(),
          });
        } else if (status === 'CLOSED' || status === 'CHANNEL_ERROR') {
          setPresenceConnected(false);
        }
      });

    return () => {
      setPresenceConnected(false);
      void channel.untrack();
      void supabase.removeChannel(channel);
    };
  }, [roomId, currentUserId, enabled]);

  return { onlineUserIds, presenceConnected };
}
