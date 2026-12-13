import { useEffect, useRef, useState } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { getSupabaseClient } from '@/lib/supabase';

interface PresencePayload {
  user_id: string;
  joined_at: string;
  is_listening?: boolean;
  track_title?: string | null;
}

/**
 * Subscribes to Supabase Realtime Presence for an active room.
 * Persists membership in PostgreSQL (`room_members`) while tracking live
 * online/offline status and whether each participant is actively listening.
 */
export function useRoomPresence(
  roomId: string | undefined,
  currentUserId: string | null,
  enabled: boolean,
  isListening = false,
  trackTitle: string | null = null
) {
  const [onlineUserIds, setOnlineUserIds] = useState<Set<string>>(new Set());
  const [listeningUserIds, setListeningUserIds] = useState<Set<string>>(new Set());
  const [presenceConnected, setPresenceConnected] = useState(false);

  const channelRef = useRef<RealtimeChannel | null>(null);
  const joinedAtRef = useRef<string>(new Date().toISOString());
  const listeningRef = useRef<boolean>(isListening);
  const trackTitleRef = useRef<string | null>(trackTitle);

  useEffect(() => {
    listeningRef.current = isListening;
    trackTitleRef.current = trackTitle;
    const ch = channelRef.current;
    if (ch && presenceConnected && currentUserId) {
      void ch.track({
        user_id: currentUserId,
        joined_at: joinedAtRef.current,
        is_listening: isListening,
        track_title: trackTitle,
      });
    }
  }, [isListening, trackTitle, presenceConnected, currentUserId]);

  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!enabled || !supabase || !roomId || !currentUserId || roomId.startsWith('demo-')) {
      setPresenceConnected(false);
      setOnlineUserIds(new Set());
      setListeningUserIds(new Set());
      return;
    }

    joinedAtRef.current = new Date().toISOString();

    const channel = supabase.channel(`room:${roomId}`, {
      config: {
        presence: { key: currentUserId },
        private: true,
      },
    });
    channelRef.current = channel;

    const syncOnlineIds = () => {
      const state = channel.presenceState<PresencePayload>();
      const nextOnline = new Set<string>();
      const nextListening = new Set<string>();
      for (const key of Object.keys(state)) {
        nextOnline.add(key);
        for (const entry of state[key] ?? []) {
          const uid = entry.user_id || key;
          if (uid) {
            nextOnline.add(uid);
            if (entry.is_listening) {
              nextListening.add(uid);
            }
          }
        }
      }
      setOnlineUserIds(nextOnline);
      setListeningUserIds(nextListening);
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
            joined_at: joinedAtRef.current,
            is_listening: listeningRef.current,
            track_title: trackTitleRef.current,
          });
          syncOnlineIds();
        } else if (status === 'CLOSED' || status === 'CHANNEL_ERROR') {
          setPresenceConnected(false);
        }
      });

    return () => {
      setPresenceConnected(false);
      if (channelRef.current === channel) {
        channelRef.current = null;
      }
      void channel.untrack();
      void supabase.removeChannel(channel);
    };
  }, [roomId, currentUserId, enabled]);

  return { onlineUserIds, listeningUserIds, presenceConnected };
}
