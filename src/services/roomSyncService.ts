import { getSupabaseClient } from '@/lib/supabase';
import { formatTime } from '@/services/tracksService';
import type {
  PlaybackStatus,
  PlayerTrack,
  RoomQueueItem,
  RoomState,
} from '@/types';

const ACCENT_PAIRS: Array<[string, string]> = [
  ['#7c3aed', '#38bdf8'],
  ['#4f46e5', '#c084fc'],
  ['#0284c7', '#6366f1'],
  ['#9333ea', '#2563eb'],
];

export async function fetchServerClockOffsetMs(): Promise<number> {
  const supabase = getSupabaseClient();
  if (!supabase) return 0;

  try {
    const t0 = Date.now();
    const { data, error } = await supabase.rpc('get_server_time');
    const t1 = Date.now();
    if (error || !data) return 0;
    const serverMs = Date.parse(String(data));
    if (!Number.isFinite(serverMs)) return 0;
    const midpoint = (t0 + t1) / 2;
    return serverMs - midpoint;
  } catch {
    return 0;
  }
}

export async function pushRoomPlaybackState(
  roomId: string,
  trackId: string | null,
  status: PlaybackStatus,
  positionSeconds: number,
  expectedVersion?: number
): Promise<RoomState> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured.');
  }

  const { data, error } = await supabase.rpc('update_room_playback_state', {
    p_room_id: roomId,
    p_track_id: trackId,
    p_status: status,
    p_position: Math.max(0, positionSeconds),
    p_expected_version: expectedVersion ?? null,
  });

  if (error || !data) {
    throw new Error(error?.message || 'Unable to update room playback state.');
  }

  const rec = data as Record<string, unknown>;
  return {
    roomId: String(rec.room_id),
    currentTrackId: rec.current_track_id ? String(rec.current_track_id) : null,
    status: (rec.playback_status as PlaybackStatus) ?? 'paused',
    positionSeconds: Number(rec.playback_position ?? 0),
    serverTimestamp: String(rec.server_timestamp),
    hostId: String(rec.host_id),
    updatedBy: rec.updated_by ? String(rec.updated_by) : null,
    version: Number(rec.state_version ?? 1),
  };
}

export async function advanceRoomQueueRpc(roomId: string): Promise<RoomState> {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error('Supabase client not configured.');

  const { data, error } = await supabase.rpc('advance_room_queue', {
    p_room_id: roomId,
  });

  if (error || !data) {
    throw new Error(error?.message || 'Unable to advance room queue.');
  }

  const rec = data as Record<string, unknown>;
  return {
    roomId: String(rec.room_id),
    currentTrackId: rec.current_track_id ? String(rec.current_track_id) : null,
    status: (rec.playback_status as PlaybackStatus) ?? 'playing',
    positionSeconds: Number(rec.playback_position ?? 0),
    serverTimestamp: String(rec.server_timestamp),
    hostId: String(rec.host_id),
    updatedBy: rec.updated_by ? String(rec.updated_by) : null,
    version: Number(rec.state_version ?? 1),
  };
}

export async function reorderRoomQueueRpc(
  roomId: string,
  orderedQueueIds: string[]
): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error('Supabase client not configured.');

  const { error } = await supabase.rpc('manage_room_queue', {
    p_room_id: roomId,
    p_action: 'reorder',
    p_track_id: null,
    p_queue_item_id: null,
    p_ordered_ids: orderedQueueIds,
  });

  if (error) throw new Error(error.message);
}

export async function fetchTrackByIdFromSupabase(
  trackId: string,
  fallbackCatalog: PlayerTrack[]
): Promise<PlayerTrack | null> {
  const localMatch = fallbackCatalog.find((t) => t.id === trackId);
  if (localMatch) return localMatch;

  const supabase = getSupabaseClient();
  if (!supabase) return null;

  try {
    const { data, error } = await supabase
      .from('tracks')
      .select('id, title, artist_name, genre, duration_seconds, artwork_url, audio_url, source_info')
      .eq('id', trackId)
      .maybeSingle();

    if (error || !data) return null;
    const dur = Number(data.duration_seconds ?? 0);
    return {
      id: String(data.id),
      title: String(data.title),
      artist: String(data.artist_name ?? 'Unknown Artist'),
      album: 'Catalogue',
      genre: String(data.genre ?? 'Music'),
      durationSeconds: dur,
      duration: formatTime(dur),
      bpm: 100,
      artworkUrl: data.artwork_url ? String(data.artwork_url) : null,
      audioUrl: String(data.audio_url ?? ''),
      gradientFrom: '#7c3aed',
      gradientTo: '#38bdf8',
      sourceNote: String(data.source_info ?? 'Supabase Catalogue'),
    };
  } catch {
    return null;
  }
}

export async function fetchLatestRoomSyncSnapshot(
  roomId: string,
  fallbackCatalog: PlayerTrack[]
): Promise<{ state: RoomState | null; currentTrack: PlayerTrack | null; queue: RoomQueueItem[] }> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    return { state: null, currentTrack: null, queue: [] };
  }

  const [stateRes, queueRes] = await Promise.all([
    supabase
      .from('room_state')
      .select(
        'room_id, current_track_id, playback_status, playback_position, server_timestamp, host_id, updated_by, state_version'
      )
      .eq('room_id', roomId)
      .maybeSingle(),
    supabase
      .from('room_queue')
      .select(
        'id, room_id, track_id, position, status, tracks(id, title, artist_name, genre, duration_seconds, artwork_url, audio_url, source_info)'
      )
      .eq('room_id', roomId)
      .eq('status', 'queued')
      .order('position', { ascending: true }),
  ]);

  const stateRec = stateRes.data as Record<string, unknown> | null;
  const state: RoomState | null = stateRec
    ? {
        roomId: String(stateRec.room_id),
        currentTrackId: stateRec.current_track_id ? String(stateRec.current_track_id) : null,
        status: (stateRec.playback_status as PlaybackStatus) ?? 'paused',
        positionSeconds: Number(stateRec.playback_position ?? 0),
        serverTimestamp: String(stateRec.server_timestamp),
        hostId: String(stateRec.host_id),
        updatedBy: stateRec.updated_by ? String(stateRec.updated_by) : null,
        version: Number(stateRec.state_version ?? 1),
      }
    : null;

  const queue: RoomQueueItem[] = (queueRes.data ?? []).map((q, idx) => {
    const rec = q as Record<string, unknown>;
    const t = (rec.tracks as Record<string, unknown> | null) ?? {};
    const [from, to] = ACCENT_PAIRS[idx % ACCENT_PAIRS.length];
    const dur = Number(t.duration_seconds ?? 0);
    const mappedTrack: PlayerTrack = {
      id: String(t.id ?? rec.track_id),
      title: String(t.title ?? 'Track'),
      artist: String(t.artist_name ?? 'Artist'),
      album: 'Room Queue',
      genre: String(t.genre ?? 'Music'),
      durationSeconds: dur,
      duration: formatTime(dur),
      bpm: 100,
      artworkUrl: t.artwork_url ? String(t.artwork_url) : null,
      audioUrl: String(t.audio_url ?? ''),
      gradientFrom: from,
      gradientTo: to,
      sourceNote: String(t.source_info ?? 'Supabase Catalogue'),
    };
    return {
      id: String(rec.id),
      roomId: String(rec.room_id),
      trackId: String(rec.track_id),
      track: mappedTrack,
      position: Number(rec.position ?? idx),
      status: (rec.status as 'queued' | 'playing' | 'played') ?? 'queued',
    };
  });

  const currentTrack = state?.currentTrackId
    ? await fetchTrackByIdFromSupabase(state.currentTrackId, fallbackCatalog)
    : null;

  return { state, currentTrack, queue };
}
