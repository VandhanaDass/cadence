import { apiRequest, getAccessToken } from '@/lib/apiClient';
import { isBackendConfigured } from '@/lib/env';
import { getSupabaseClient } from '@/lib/supabase';
import { isUuidString } from '@/services/roomSyncService';
import type {
  AppNotification,
  ChatMessage,
  RoomDedication,
} from '@/types';

export const REACTION_PRESETS = [
  { emoji: '❤️', label: 'Love' },
  { emoji: '🎵', label: 'Music' },
  { emoji: '🔥', label: 'Fire' },
  { emoji: '✨', label: 'Sparkle' },
  { emoji: '😂', label: 'Laugh' },
  { emoji: '👏', label: 'Clap' },
  { emoji: '👍', label: 'Like' },
] as const;

export async function fetchRoomMessages(roomId: string): Promise<ChatMessage[]> {
  if (isBackendConfigured) {
    const res = await apiRequest<{ messages: ChatMessage[] }>(
      `/api/rooms/${encodeURIComponent(roomId)}/messages`
    );
    return res.messages;
  }

  const supabase = getSupabaseClient();
  if (!supabase) return [];

  const { data: rows, error } = await supabase
    .from('messages')
    .select('id, room_id, user_id, content, message_type, created_at')
    .eq('room_id', roomId)
    .order('created_at', { ascending: true })
    .limit(100);

  if (error) throw new Error(error.message);
  if (!rows || rows.length === 0) return [];

  const userIds = Array.from(new Set(rows.map((r) => String(r.user_id))));
  const { data: profiles } = await supabase
    .from('profiles')
    .select('id, username, display_name, avatar_url')
    .in('id', userIds);

  const profileMap = new Map<
    string,
    { displayName: string; username: string; avatarUrl: string | null }
  >();
  for (const p of profiles ?? []) {
    const rec = p as Record<string, unknown>;
    profileMap.set(String(rec.id), {
      displayName: String(rec.display_name ?? rec.username ?? 'Listener'),
      username: String(rec.username ?? 'listener'),
      avatarUrl: rec.avatar_url ? String(rec.avatar_url) : null,
    });
  }

  return rows.map((row) => {
    const rec = row as Record<string, unknown>;
    const uid = String(rec.user_id);
    const prof = profileMap.get(uid);
    return {
      id: String(rec.id),
      roomId: String(rec.room_id),
      userId: uid,
      senderName: prof?.displayName ?? 'Listener',
      senderUsername: prof?.username ?? 'listener',
      avatarUrl: prof?.avatarUrl ?? null,
      content: String(rec.content),
      type: (rec.message_type as 'message' | 'system') ?? 'message',
      createdAt: String(rec.created_at),
    };
  });
}

export async function sendRoomMessageRpc(roomId: string, content: string): Promise<ChatMessage> {
  const trimmed = content.trim();
  if (!trimmed) throw new Error('Message cannot be empty.');
  if (trimmed.length > 1000) throw new Error('Message cannot exceed 1000 characters.');

  if (isBackendConfigured) {
    const res = await apiRequest<{ message: ChatMessage }>(
      `/api/rooms/${encodeURIComponent(roomId)}/messages`,
      { method: 'POST', body: { content: trimmed } }
    );
    return res.message;
  }

  const supabase = getSupabaseClient();
  if (!supabase) throw new Error('Supabase is not configured.');

  const { data: userRes } = await supabase.auth.getUser();
  const user = userRes?.user;
  if (!user) throw new Error('Please log in to send messages.');

  const { data, error } = await supabase
    .from('messages')
    .insert({
      room_id: roomId,
      user_id: user.id,
      content: trimmed,
      message_type: 'message',
    })
    .select('id, room_id, user_id, content, message_type, created_at')
    .single();

  if (error || !data) {
    throw new Error(error?.message || 'Could not send message.');
  }

  const { data: profile } = await supabase
    .from('profiles')
    .select('display_name, username, avatar_url')
    .eq('id', user.id)
    .maybeSingle();

  const fallbackName =
    (user.user_metadata?.display_name as string | undefined) ||
    user.email?.split('@')[0] ||
    'You';
  const fallbackUsername =
    (user.user_metadata?.username as string | undefined) ||
    user.email?.split('@')[0] ||
    'you';

  return {
    id: String(data.id),
    roomId: String(data.room_id),
    userId: user.id,
    senderName: String(profile?.display_name ?? fallbackName),
    senderUsername: String(profile?.username ?? fallbackUsername),
    avatarUrl: profile?.avatar_url ? String(profile.avatar_url) : null,
    content: String(data.content),
    type: 'message',
    createdAt: String(data.created_at),
  };
}

export async function persistRoomReaction(
  roomId: string,
  emoji: string,
  trackId?: string | null
): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) return;

  const { data: userRes } = await supabase.auth.getUser();
  const user = userRes?.user;
  if (!user) throw new Error('Please log in to react.');

  const safeTrackId = isUuidString(trackId) ? trackId! : null;

  const { error } = await supabase.from('reactions').insert({
    room_id: roomId,
    user_id: user.id,
    track_id: safeTrackId,
    emoji,
  });

  if (error) throw new Error(error.message);
}

export async function fetchRoomDedications(roomId: string): Promise<RoomDedication[]> {
  if (isBackendConfigured) {
    const res = await apiRequest<{
      dedications: Array<{
        id: string;
        roomId: string;
        fromUserId: string;
        fromUserName: string;
        toUserId: string | null;
        toUserName: string | null;
        trackId: string;
        trackTitle: string;
        trackArtist: string;
        note: string;
        createdAt: string;
      }>;
    }>(`/api/rooms/${encodeURIComponent(roomId)}/dedications`);
    return res.dedications.map((d) => ({
      id: d.id,
      roomId: d.roomId,
      fromUserId: d.fromUserId,
      fromName: d.fromUserName,
      toUserId: d.toUserId,
      toName: d.toUserName ?? 'Everyone',
      trackId: d.trackId,
      trackTitle: d.trackTitle,
      trackArtist: d.trackArtist,
      note: d.note,
      createdAt: d.createdAt,
    }));
  }

  const supabase = getSupabaseClient();
  if (!supabase) return [];

  const { data: rows, error } = await supabase
    .from('dedications')
    .select('id, room_id, from_user_id, to_user_id, track_id, note, created_at, tracks(title, artist_name)')
    .eq('room_id', roomId)
    .order('created_at', { ascending: false })
    .limit(25);

  if (error || !rows || rows.length === 0) return [];

  const userIds = Array.from(
    new Set(
      rows
        .flatMap((r) => [r.from_user_id, r.to_user_id])
        .filter((v): v is string => Boolean(v))
    )
  );

  const { data: profiles } =
    userIds.length > 0
      ? await supabase.from('profiles').select('id, display_name, username').in('id', userIds)
      : { data: [] as Record<string, unknown>[] };

  const nameMap = new Map<string, string>();
  for (const p of profiles ?? []) {
    const rec = p as Record<string, unknown>;
    nameMap.set(String(rec.id), String(rec.display_name ?? rec.username ?? 'Listener'));
  }

  return rows.map((row) => {
    const rec = row as Record<string, unknown>;
    const tr = (rec.tracks as Record<string, unknown> | null) ?? {};
    const fromId = String(rec.from_user_id);
    const toId = rec.to_user_id ? String(rec.to_user_id) : null;
    return {
      id: String(rec.id),
      roomId: String(rec.room_id),
      fromUserId: fromId,
      fromName: nameMap.get(fromId) ?? 'Listener',
      toUserId: toId,
      toName: toId ? nameMap.get(toId) ?? 'Room Member' : 'Everyone',
      trackId: String(rec.track_id),
      trackTitle: String(tr.title ?? 'Track'),
      trackArtist: String(tr.artist_name ?? 'Artist'),
      note: String(rec.note ?? ''),
      createdAt: String(rec.created_at),
    };
  });
}

export async function sendRoomDedicationRpc(
  roomId: string,
  toUserId: string | null,
  trackId: string,
  note: string
): Promise<void> {
  const trimmedNote = note.trim();
  if (trimmedNote.length > 300) {
    throw new Error('Dedication message cannot exceed 300 characters.');
  }

  if (isBackendConfigured) {
    await apiRequest(`/api/rooms/${encodeURIComponent(roomId)}/dedications`, {
      method: 'POST',
      body: { toUserId, trackId, note: trimmedNote },
    });
    return;
  }

  const supabase = getSupabaseClient();
  if (!supabase) throw new Error('Supabase is not configured.');

  const { data: userRes } = await supabase.auth.getUser();
  const user = userRes?.user;
  if (!user) throw new Error('Please log in to send dedications.');

  const { error } = await supabase.from('dedications').insert({
    room_id: roomId,
    from_user_id: user.id,
    to_user_id: toUserId,
    track_id: trackId,
    note: trimmedNote,
  });

  if (error) throw new Error(error.message);
}

export async function fetchNotifications(): Promise<AppNotification[]> {
  if (isBackendConfigured) {
    if (!getAccessToken()) return [];
    const res = await apiRequest<{
      notifications: Array<{
        id: string;
        userId: string;
        type: string;
        title: string;
        body: string;
        metadata?: Record<string, unknown>;
        isRead: boolean;
        createdAt: string;
      }>;
    }>('/api/notifications');
    return res.notifications.map((n) => ({
      id: n.id,
      userId: n.userId,
      type: n.type,
      title: n.title,
      body: n.body,
      isRead: n.isRead,
      createdAt: n.createdAt,
      roomId: n.metadata?.room_id
        ? String(n.metadata.room_id)
        : n.metadata?.roomId
          ? String(n.metadata.roomId)
          : null,
    }));
  }

  const supabase = getSupabaseClient();
  if (!supabase) return [];

  const { data: userRes } = await supabase.auth.getUser();
  const user = userRes?.user;
  if (!user) return [];

  const { data, error } = await supabase
    .from('notifications')
    .select('id, user_id, type, title, body, metadata, is_read, created_at')
    .eq('user_id', user.id)
    .order('created_at', { ascending: false })
    .limit(20);

  if (error || !data) return [];

  return data.map((row) => {
    const rec = row as Record<string, unknown>;
    const meta = (rec.metadata as Record<string, unknown> | null) ?? {};
    return {
      id: String(rec.id),
      userId: String(rec.user_id),
      type: String(rec.type),
      title: String(rec.title),
      body: String(rec.body ?? ''),
      isRead: Boolean(rec.is_read),
      createdAt: String(rec.created_at),
      roomId: meta.room_id ? String(meta.room_id) : null,
    };
  });
}

export async function markNotificationReadRpc(id: string): Promise<void> {
  if (isBackendConfigured) {
    await apiRequest(`/api/notifications/${encodeURIComponent(id)}/read`, { method: 'PATCH' });
    return;
  }
  const supabase = getSupabaseClient();
  if (!supabase) return;
  const { error } = await supabase.from('notifications').update({ is_read: true }).eq('id', id);
  if (error) throw new Error(error.message);
}

export async function markAllNotificationsReadRpc(): Promise<void> {
  if (isBackendConfigured) {
    await apiRequest('/api/notifications/read-all', { method: 'PATCH' });
    return;
  }
  const supabase = getSupabaseClient();
  if (!supabase) return;
  const { data: userRes } = await supabase.auth.getUser();
  if (!userRes?.user) return;
  const { error } = await supabase
    .from('notifications')
    .update({ is_read: true })
    .eq('user_id', userRes.user.id)
    .eq('is_read', false);
  if (error) throw new Error(error.message);
}
