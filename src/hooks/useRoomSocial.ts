import { useCallback, useEffect, useRef, useState } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { isBackendConfigured } from '@/lib/env';
import { getSocketClient } from '@/lib/socketClient';
import { getSupabaseClient } from '@/lib/supabase';
import { ensureTrackUuidInSupabase, isUuidString } from '@/services/roomSyncService';
import {
  fetchRoomDedications,
  fetchRoomMessages,
  persistRoomReaction,
  REACTION_PRESETS,
  sendRoomDedicationRpc,
  sendRoomMessageRpc,
} from '@/services/socialService';
import type {
  AppNotification,
  ChatMessage,
  LiveReaction,
  PlayerTrack,
  RoomDedication,
  RoomMemberDetail,
} from '@/types';

const DEMO_MSG_KEY_PREFIX = 'cadence_demo_messages_v1_';
const DEMO_DED_KEY_PREFIX = 'cadence_demo_dedications_v1_';
export const DEMO_NOTIF_KEY = 'cadence_demo_notifications_v1';
const REACTION_TTL_MS = 4500;

interface UseRoomSocialOptions {
  roomId: string;
  source: 'supabase' | 'sample';
  currentUserId: string | null;
  currentUserName: string;
  members: RoomMemberDetail[];
  catalog: PlayerTrack[];
}

function readLocalJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw) return JSON.parse(raw) as T;
  } catch {
    // ignore
  }
  return fallback;
}

function writeLocalJson<T>(key: string, value: T) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore
  }
}

export function useRoomSocial({
  roomId,
  source,
  currentUserId,
  currentUserName,
  members,
  catalog,
}: UseRoomSocialOptions) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [reactions, setReactions] = useState<LiveReaction[]>([]);
  const [dedications, setDedications] = useState<RoomDedication[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(true);
  const [socialError, setSocialError] = useState<string | null>(null);

  const channelRef = useRef<RealtimeChannel | null>(null);
  const demoChannelRef = useRef<BroadcastChannel | null>(null);
  const msgTimestampsRef = useRef<number[]>([]);
  const reactionTimestampsRef = useRef<number[]>([]);
  const membersRef = useRef<RoomMemberDetail[]>(members);

  useEffect(() => {
    membersRef.current = members;
  }, [members]);

  const loadInitialSocial = useCallback(async () => {
    setLoadingMessages(true);
    setSocialError(null);

    if (source === 'sample') {
      const storedMsgs = readLocalJson<ChatMessage[]>(`${DEMO_MSG_KEY_PREFIX}${roomId}`, [
        {
          id: 'seed-sys-1',
          roomId,
          userId: 'system',
          senderName: 'System',
          senderUsername: 'system',
          avatarUrl: null,
          content: 'Welcome to the room chat. Send a message, reaction, or song dedication!',
          type: 'system',
          createdAt: new Date(Date.now() - 120_000).toISOString(),
        },
      ]);
      const storedDeds = readLocalJson<RoomDedication[]>(`${DEMO_DED_KEY_PREFIX}${roomId}`, []);
      setMessages(storedMsgs);
      setDedications(storedDeds);
      setLoadingMessages(false);
      return;
    }

    try {
      const [msgs, deds] = await Promise.all([
        fetchRoomMessages(roomId),
        fetchRoomDedications(roomId),
      ]);
      setMessages(msgs);
      setDedications(deds);
    } catch (err) {
      setSocialError(err instanceof Error ? err.message : 'Unable to load room chat.');
    } finally {
      setLoadingMessages(false);
    }
  }, [roomId, source]);

  // Periodically expire temporary live reactions
  useEffect(() => {
    const timer = window.setInterval(() => {
      const now = Date.now();
      setReactions((prev) => {
        const active = prev.filter((r) => r.expiresAt > now);
        return active.length === prev.length ? prev : active;
      });
    }, 500);
    return () => window.clearInterval(timer);
  }, []);

  // Subscribe to Realtime (Supabase private channel OR Demo BroadcastChannel)
  useEffect(() => {
    void loadInitialSocial();

    if (source === 'sample') {
      const bc =
        typeof BroadcastChannel !== 'undefined'
          ? new BroadcastChannel(`cadence_demo_social_${roomId}`)
          : null;
      demoChannelRef.current = bc;

      const onMsg = (event: MessageEvent) => {
        const data = event.data as
          | { type: 'chat_message'; payload: ChatMessage }
          | { type: 'live_reaction'; payload: LiveReaction }
          | { type: 'dedication'; payload: RoomDedication };

        if (data.type === 'chat_message') {
          setMessages((prev) =>
            prev.some((m) => m.id === data.payload.id) ? prev : [...prev, data.payload]
          );
        } else if (data.type === 'live_reaction') {
          setReactions((prev) => [...prev.slice(-11), data.payload]);
        } else if (data.type === 'dedication') {
          setDedications((prev) =>
            prev.some((d) => d.id === data.payload.id) ? prev : [data.payload, ...prev]
          );
        }
      };

      bc?.addEventListener('message', onMsg);
      return () => {
        bc?.removeEventListener('message', onMsg);
        bc?.close();
        demoChannelRef.current = null;
      };
    }

    if (isBackendConfigured) {
      const socket = getSocketClient();
      if (!socket || !currentUserId) return;

      let unmounted = false;

      const onRoomMessage = (msg: ChatMessage) => {
        if (unmounted || (msg.roomId && msg.roomId !== roomId)) return;
        setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
      };

      const onRoomReaction = (payload: {
        id: string;
        roomId?: string;
        userId: string;
        senderName: string;
        emoji: string;
        createdAt: string;
      }) => {
        if (unmounted || (payload.roomId && payload.roomId !== roomId)) return;
        if (payload.userId === currentUserId) return;
        const preset = REACTION_PRESETS.find((r) => r.emoji === payload.emoji);
        const rx: LiveReaction = {
          id: payload.id,
          roomId,
          userId: payload.userId,
          senderName: payload.senderName,
          emoji: payload.emoji,
          label: preset?.label ?? 'Reaction',
          trackId: null,
          createdAt: payload.createdAt,
          expiresAt: Date.now() + REACTION_TTL_MS,
        };
        setReactions((prev) => [...prev.slice(-11), rx]);
      };

      const onRoomDedication = (payload: {
        id: string;
        roomId?: string;
        fromUserId: string;
        fromUserName: string;
        toUserId: string | null;
        toUserName: string | null;
        trackId: string;
        trackTitle: string;
        trackArtist: string;
        note: string;
        createdAt: string;
      }) => {
        if (unmounted || (payload.roomId && payload.roomId !== roomId)) return;
        const ded: RoomDedication = {
          id: payload.id,
          roomId,
          fromUserId: payload.fromUserId,
          fromName: payload.fromUserName,
          toUserId: payload.toUserId,
          toName: payload.toUserName ?? 'Everyone',
          trackId: payload.trackId,
          trackTitle: payload.trackTitle,
          trackArtist: payload.trackArtist,
          note: payload.note,
          createdAt: payload.createdAt,
        };
        setDedications((prev) => (prev.some((d) => d.id === ded.id) ? prev : [ded, ...prev]));
      };

      socket.on('room:message', onRoomMessage);
      socket.on('room:reaction', onRoomReaction);
      socket.on('room:dedication', onRoomDedication);
      socket.emit('room:join', { roomId });

      return () => {
        unmounted = true;
        socket.off('room:message', onRoomMessage);
        socket.off('room:reaction', onRoomReaction);
        socket.off('room:dedication', onRoomDedication);
      };
    }

    const supabase = getSupabaseClient();
    if (!supabase || !currentUserId) return;

    let unmounted = false;

    if (channelRef.current) {
      void supabase.removeChannel(channelRef.current);
      channelRef.current = null;
    }

    const channel = supabase.channel(`room-social:${roomId}`, {
      config: {
        broadcast: { self: false },
        private: true,
      },
    });
    channelRef.current = channel;

    channel
      .on('broadcast', { event: 'live_reaction' }, ({ payload }) => {
        if (unmounted || !payload) return;
        const rx = payload as LiveReaction;
        setReactions((prev) => [
          ...prev.slice(-11),
          { ...rx, expiresAt: Date.now() + REACTION_TTL_MS },
        ]);
      })
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'messages',
          filter: `room_id=eq.${roomId}`,
        },
        (payload) => {
          if (unmounted || !payload.new) return;
          const rec = payload.new as Record<string, unknown>;
          const uid = String(rec.user_id);
          const sender = membersRef.current.find((m) => m.userId === uid);
          const nextMsg: ChatMessage = {
            id: String(rec.id),
            roomId: String(rec.room_id),
            userId: uid,
            senderName: sender?.displayName ?? 'Listener',
            senderUsername: sender?.username ?? 'listener',
            avatarUrl: sender?.avatarUrl ?? null,
            content: String(rec.content),
            type: (rec.message_type as 'message' | 'system') ?? 'message',
            createdAt: String(rec.created_at),
          };
          setMessages((prev) =>
            prev.some((m) => m.id === nextMsg.id) ? prev : [...prev, nextMsg]
          );
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'dedications',
          filter: `room_id=eq.${roomId}`,
        },
        () => {
          if (unmounted) return;
          void fetchRoomDedications(roomId).then((deds) => {
            if (!unmounted) setDedications(deds);
          });
        }
      )
      .subscribe();

    return () => {
      unmounted = true;
      void supabase.removeChannel(channel);
      if (channelRef.current === channel) {
        channelRef.current = null;
      }
    };
  }, [roomId, source, currentUserId, loadInitialSocial]);

  const sendMessage = useCallback(
    async (text: string) => {
      setSocialError(null);
      const trimmed = text.trim();
      if (!trimmed) return;
      if (trimmed.length > 1000) {
        setSocialError('Messages must be 1000 characters or fewer.');
        return;
      }

      // Client-side rate guard (5 messages per 5s; also enforced in DB trigger)
      const now = Date.now();
      msgTimestampsRef.current = msgTimestampsRef.current.filter((t) => now - t < 5000);
      if (msgTimestampsRef.current.length >= 5) {
        setSocialError('Slow down — please wait a few seconds before sending more messages.');
        return;
      }
      msgTimestampsRef.current.push(now);

      if (source === 'sample') {
        const msg: ChatMessage = {
          id: crypto.randomUUID(),
          roomId,
          userId: currentUserId ?? `demo-${currentUserName}`,
          senderName: currentUserName,
          senderUsername: currentUserName.toLowerCase().replace(/\s+/g, ''),
          avatarUrl: null,
          content: trimmed,
          type: 'message',
          createdAt: new Date().toISOString(),
        };
        setMessages((prev) => {
          const next = [...prev, msg];
          writeLocalJson(`${DEMO_MSG_KEY_PREFIX}${roomId}`, next);
          return next;
        });
        demoChannelRef.current?.postMessage({ type: 'chat_message', payload: msg });
        return;
      }

      try {
        const created = await sendRoomMessageRpc(roomId, trimmed);
        setMessages((prev) =>
          prev.some((m) => m.id === created.id) ? prev : [...prev, created]
        );
      } catch (err) {
        setSocialError(err instanceof Error ? err.message : 'Failed to send message.');
      }
    },
    [currentUserId, currentUserName, roomId, source]
  );

  const sendReaction = useCallback(
    async (emoji: string, trackId?: string | null) => {
      setSocialError(null);
      const now = Date.now();
      reactionTimestampsRef.current = reactionTimestampsRef.current.filter((t) => now - t < 5000);
      if (reactionTimestampsRef.current.length >= 6) {
        setSocialError('Reaction rate limit reached — wait a couple of seconds.');
        return;
      }
      reactionTimestampsRef.current.push(now);

      const preset = REACTION_PRESETS.find((r) => r.emoji === emoji);
      const rx: LiveReaction = {
        id: crypto.randomUUID(),
        roomId,
        userId: currentUserId ?? `demo-${currentUserName}`,
        senderName: currentUserName,
        emoji,
        label: preset?.label ?? 'Reaction',
        trackId: trackId ?? null,
        createdAt: new Date().toISOString(),
        expiresAt: now + REACTION_TTL_MS,
      };

      setReactions((prev) => [...prev.slice(-11), rx]);

      if (source === 'sample') {
        demoChannelRef.current?.postMessage({ type: 'live_reaction', payload: rx });
        return;
      }

      if (isBackendConfigured) {
        getSocketClient()?.emit('room:reaction', {
          roomId,
          emoji,
          senderName: currentUserName,
        });
        return;
      }

      try {
        await channelRef.current?.send({
          type: 'broadcast',
          event: 'live_reaction',
          payload: rx,
        });
        if (isUuidString(trackId)) {
          await persistRoomReaction(roomId, emoji, trackId);
        }
      } catch (err) {
        setSocialError(err instanceof Error ? err.message : 'Failed to send reaction.');
      }
    },
    [currentUserId, currentUserName, roomId, source]
  );

  const sendDedication = useCallback(
    async (toUserId: string | null, trackId: string, note: string) => {
      setSocialError(null);

      if (source === 'sample') {
        const track = catalog.find((t) => t.id === trackId);
        const recipient = members.find((m) => m.userId === toUserId);
        const ded: RoomDedication = {
          id: crypto.randomUUID(),
          roomId,
          fromUserId: currentUserId ?? `demo-${currentUserName}`,
          fromName: currentUserName,
          toUserId,
          toName: recipient?.displayName ?? 'Everyone',
          trackId,
          trackTitle: track?.title ?? 'Track',
          trackArtist: track?.artist ?? 'Artist',
          note: note.trim(),
          createdAt: new Date().toISOString(),
        };
        setDedications((prev) => {
          const next = [ded, ...prev];
          writeLocalJson(`${DEMO_DED_KEY_PREFIX}${roomId}`, next);
          return next;
        });
        demoChannelRef.current?.postMessage({ type: 'dedication', payload: ded });

        // Push demo notification for multi-tab notification testing
        const notif: AppNotification = {
          id: crypto.randomUUID(),
          userId: toUserId ?? 'all',
          type: 'dedication',
          title: `${currentUserName} dedicated "${ded.trackTitle}" to ${ded.toName}`,
          body: ded.note || 'Listen together in the room!',
          isRead: false,
          createdAt: ded.createdAt,
          roomId,
        };
        const existingNotifs = readLocalJson<AppNotification[]>(DEMO_NOTIF_KEY, []);
        writeLocalJson(DEMO_NOTIF_KEY, [notif, ...existingNotifs].slice(0, 20));
        window.dispatchEvent(new CustomEvent('cadence:notifications-updated'));
        return;
      }

      try {
        const matchedTrack = catalog.find((t) => t.id === trackId);
        const resolvedTrackId = matchedTrack
          ? await ensureTrackUuidInSupabase(matchedTrack)
          : trackId;
        await sendRoomDedicationRpc(roomId, toUserId, resolvedTrackId, note);
        const updated = await fetchRoomDedications(roomId);
        setDedications(updated);
      } catch (err) {
        setSocialError(err instanceof Error ? err.message : 'Failed to send dedication.');
        throw err;
      }
    },
    [catalog, currentUserId, currentUserName, members, roomId, source]
  );

  return {
    messages,
    reactions,
    dedications,
    loadingMessages,
    socialError,
    sendMessage,
    sendReaction,
    sendDedication,
    clearSocialError: () => setSocialError(null),
  };
}
