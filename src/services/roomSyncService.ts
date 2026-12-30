import { apiRequest } from '@/lib/apiClient';
import { isBackendConfigured } from '@/lib/env';
import { getSupabaseClient } from '@/lib/supabase';
import { getYouTubeWatchUrl } from '@/lib/youtubeIframeApi';
import { formatTime } from '@/services/tracksService';
import type {
  PlaybackStatus,
  PlayerTrack,
  RoomQueueItem,
  RoomState,
} from '@/types';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuidString(value: string | null | undefined): boolean {
  return Boolean(value && UUID_REGEX.test(value.trim()));
}

const TRACK_SELECT_EXTENDED =
  'id, title, artist_name, genre, duration_seconds, artwork_url, audio_url, source_info, provider, youtube_video_id, embeddable';
const TRACK_SELECT_BASE =
  'id, title, artist_name, genre, duration_seconds, artwork_url, audio_url, source_info';

export function mapSupabaseTrackRecord(
  t: Record<string, unknown>,
  fallbackId?: string,
  gradient: [string, string] = ['#ec4899', '#8b5cf6']
): PlayerTrack {
  const dur = Number(t.duration_seconds ?? 0);
  const ytId = t.youtube_video_id ? String(t.youtube_video_id) : undefined;
  const providerRaw = t.provider ? String(t.provider) : ytId ? 'youtube' : 'html5';
  const isYt = providerRaw === 'youtube' || Boolean(ytId);
  const watchUrl = ytId ? getYouTubeWatchUrl(ytId) : undefined;

  return {
    id: String(t.id ?? fallbackId ?? ''),
    title: String(t.title ?? 'Track'),
    artist: String(t.artist_name ?? 'Unknown Artist'),
    album: isYt ? 'YouTube Music' : 'Room Queue',
    genre: String(t.genre ?? (isYt ? 'YouTube Music' : 'Music')),
    durationSeconds: dur,
    duration: formatTime(dur),
    bpm: isYt ? 0 : 100,
    artworkUrl: t.artwork_url ? String(t.artwork_url) : null,
    audioUrl: String(t.audio_url ?? watchUrl ?? ''),
    gradientFrom: gradient[0],
    gradientTo: gradient[1],
    sourceNote: String(
      t.source_info ?? (isYt ? 'Official YouTube IFrame Player' : 'Supabase Catalogue')
    ),
    provider: isYt ? 'youtube' : 'html5',
    youtubeVideoId: ytId,
    youtubeUrl: watchUrl,
    embeddable: t.embeddable !== undefined ? Boolean(t.embeddable) : true,
  };
}

const ACCENT_PAIRS: Array<[string, string]> = [
  ['#ec4899', '#8b5cf6'],
  ['#f43f8e', '#a855f7'],
  ['#7c3aed', '#38bdf8'],
  ['#db2777', '#6366f1'],
];

export async function fetchServerClockOffsetMs(): Promise<number> {
  if (isBackendConfigured) {
    try {
      const t0 = Date.now();
      const res = await apiRequest<{ serverTime: string }>('/api/server-time', { auth: false });
      const t1 = Date.now();
      const serverMs = Date.parse(res.serverTime);
      if (!Number.isFinite(serverMs)) return 0;
      return serverMs - (t0 + t1) / 2;
    } catch {
      return 0;
    }
  }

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
  if (isBackendConfigured) {
    const res = await apiRequest<{
      state: {
        roomId: string;
        currentTrackId: string | null;
        playbackStatus: PlaybackStatus;
        playbackPosition: number;
        serverTimestamp: string;
        updatedBy: string | null;
        version: number;
      };
    }>(`/api/rooms/${encodeURIComponent(roomId)}/playback`, {
      method: 'POST',
      body: {
        trackId,
        playbackStatus: status,
        playbackPosition: Math.max(0, positionSeconds),
        expectedVersion,
      },
    });
    return {
      roomId: res.state.roomId,
      currentTrackId: res.state.currentTrackId,
      status: res.state.playbackStatus,
      positionSeconds: res.state.playbackPosition,
      serverTimestamp: res.state.serverTimestamp,
      hostId: '',
      updatedBy: res.state.updatedBy,
      version: res.state.version,
    };
  }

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
  if (isBackendConfigured) {
    const res = await apiRequest<{
      state: {
        roomId: string;
        currentTrackId: string | null;
        playbackStatus: PlaybackStatus;
        playbackPosition: number;
        serverTimestamp: string;
        updatedBy: string | null;
        version: number;
      };
    }>(`/api/rooms/${encodeURIComponent(roomId)}/queue/advance`, { method: 'POST' });
    return {
      roomId: res.state.roomId,
      currentTrackId: res.state.currentTrackId,
      status: res.state.playbackStatus,
      positionSeconds: res.state.playbackPosition,
      serverTimestamp: res.state.serverTimestamp,
      hostId: '',
      updatedBy: res.state.updatedBy,
      version: res.state.version,
    };
  }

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

export async function ensureTrackUuidInSupabase(track: PlayerTrack): Promise<string> {
  if (isUuidString(track.id)) {
    return track.id;
  }

  const videoId =
    track.youtubeVideoId || (track.id.startsWith('yt:') ? track.id.slice(3) : '');

  if (isBackendConfigured) {
    if (!videoId) {
      throw new Error('This track cannot be persisted to a listening room.');
    }
    const res = await apiRequest<{ track: PlayerTrack }>('/api/tracks/youtube-upsert', {
      method: 'POST',
      body: {
        youtubeVideoId: videoId,
        title: track.title,
        artistName: track.artist,
        durationSeconds: Math.max(1, Math.round(track.durationSeconds || 180)),
        artworkUrl: track.artworkUrl ?? null,
        genre: track.genre || 'YouTube Music',
        embeddable: track.embeddable !== false,
      },
    });
    return res.track.id;
  }

  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured.');
  }

  if (!videoId) {
    throw new Error('This track cannot be persisted to a Supabase listening room.');
  }

  const { data, error } = await supabase.rpc('upsert_youtube_track', {
    p_video_id: videoId,
    p_title: track.title,
    p_artist_name: track.artist,
    p_duration_seconds: Math.max(1, Math.round(track.durationSeconds || 180)),
    p_artwork_url: track.artworkUrl ?? null,
    p_genre: track.genre || 'YouTube Music',
    p_embeddable: track.embeddable !== false,
  });

  if (error || !data) {
    throw new Error(
      error?.message ||
        'Run Migration 010 in Supabase SQL Editor to enable YouTube track persistence in Listening Rooms.'
    );
  }

  return String((data as Record<string, unknown>).id);
}

export async function reorderRoomQueueRpc(
  roomId: string,
  orderedQueueIds: string[]
): Promise<void> {
  if (isBackendConfigured) {
    await apiRequest(`/api/rooms/${encodeURIComponent(roomId)}/queue`, {
      method: 'POST',
      body: { action: 'reorder', orderedIds: orderedQueueIds },
    });
    return;
  }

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

export async function playNextRoomQueueRpc(
  roomId: string,
  opts: { queueItemId?: string; trackId?: string }
): Promise<void> {
  if (isBackendConfigured) {
    await apiRequest(`/api/rooms/${encodeURIComponent(roomId)}/queue`, {
      method: 'POST',
      body: { action: 'play_next', queueItemId: opts.queueItemId, trackId: opts.trackId },
    });
    return;
  }

  const supabase = getSupabaseClient();
  if (!supabase) throw new Error('Supabase client not configured.');

  const { error } = await supabase.rpc('manage_room_queue', {
    p_room_id: roomId,
    p_action: 'play_next',
    p_track_id: opts.trackId ?? null,
    p_queue_item_id: opts.queueItemId ?? null,
    p_ordered_ids: null,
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
    let { data, error } = await supabase
      .from('tracks')
      .select(TRACK_SELECT_EXTENDED)
      .eq('id', trackId)
      .maybeSingle();

    if (error) {
      const retry = await supabase
        .from('tracks')
        .select(TRACK_SELECT_BASE)
        .eq('id', trackId)
        .maybeSingle();
      data = retry.data as typeof data;
      error = retry.error;
    }

    if (error || !data) return null;
    return mapSupabaseTrackRecord(data as Record<string, unknown>, trackId);
  } catch {
    return null;
  }
}

export async function fetchLatestRoomSyncSnapshot(
  roomId: string,
  fallbackCatalog: PlayerTrack[]
): Promise<{ state: RoomState | null; currentTrack: PlayerTrack | null; queue: RoomQueueItem[] }> {
  if (isBackendConfigured) {
    const res = await apiRequest<{
      room: { hostId: string };
      state: {
        roomId: string;
        currentTrackId: string | null;
        playbackStatus: PlaybackStatus;
        playbackPosition: number;
        serverTimestamp: string;
        updatedBy: string | null;
        version: number;
        track: PlayerTrack | null;
      };
      queue: RoomQueueItem[];
    }>(`/api/rooms/${encodeURIComponent(roomId)}`);
    return {
      state: {
        roomId: res.state.roomId,
        currentTrackId: res.state.currentTrackId,
        status: res.state.playbackStatus,
        positionSeconds: res.state.playbackPosition,
        serverTimestamp: res.state.serverTimestamp,
        hostId: res.room.hostId,
        updatedBy: res.state.updatedBy,
        version: res.state.version,
      },
      currentTrack: res.state.track,
      queue: res.queue,
    };
  }

  const supabase = getSupabaseClient();
  if (!supabase) {
    return { state: null, currentTrack: null, queue: [] };
  }

  const queueSelectExtended = `id, room_id, track_id, added_by, position, status, tracks(${TRACK_SELECT_EXTENDED})`;
  const queueSelectBase = `id, room_id, track_id, added_by, position, status, tracks(${TRACK_SELECT_BASE})`;

  const [stateRes, initialQueueRes] = await Promise.all([
    supabase
      .from('room_state')
      .select(
        'room_id, current_track_id, playback_status, playback_position, server_timestamp, host_id, updated_by, state_version'
      )
      .eq('room_id', roomId)
      .maybeSingle(),
    supabase
      .from('room_queue')
      .select(queueSelectExtended)
      .eq('room_id', roomId)
      .eq('status', 'queued')
      .order('position', { ascending: true }),
  ]);

  let queueRows = initialQueueRes.data as Array<Record<string, unknown>> | null;
  if (initialQueueRes.error) {
    const retry = await supabase
      .from('room_queue')
      .select(queueSelectBase)
      .eq('room_id', roomId)
      .eq('status', 'queued')
      .order('position', { ascending: true });
    queueRows = retry.data as Array<Record<string, unknown>> | null;
  }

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

  const safeQueueRows = (Array.isArray(queueRows) ? queueRows : []).filter(
    (r): r is Record<string, unknown> => Boolean(r) && typeof r === 'object'
  );
  const addedByIds = Array.from(
    new Set(
      safeQueueRows
        .map((r) => (r.added_by ? String(r.added_by) : null))
        .filter((v): v is string => Boolean(v))
    )
  );
  const adderMap = new Map<string, { displayName: string; username: string }>();
  if (addedByIds.length > 0) {
    const { data: profiles } = await supabase
      .from('profiles')
      .select('id, display_name, username')
      .in('id', addedByIds);
    for (const p of profiles ?? []) {
      const rec = p as Record<string, unknown>;
      adderMap.set(String(rec.id), {
        displayName: String(rec.display_name ?? rec.username ?? 'Member'),
        username: String(rec.username ?? 'member'),
      });
    }
  }

  const queue: RoomQueueItem[] = safeQueueRows.flatMap((rec, idx) => {
    if (!rec.track_id) return [];
    const t =
      rec.tracks && typeof rec.tracks === 'object'
        ? (rec.tracks as Record<string, unknown>)
        : {};
    const pair = ACCENT_PAIRS[idx % ACCENT_PAIRS.length];
    const mappedTrack = mapSupabaseTrackRecord(t, String(rec.track_id), pair);
    const addedById = rec.added_by ? String(rec.added_by) : null;
    const adder = addedById ? adderMap.get(addedById) : undefined;
    return [
      {
        id: String(rec.id ?? `queue-${idx}`),
        roomId: String(rec.room_id ?? roomId),
        trackId: String(rec.track_id),
        track: mappedTrack,
        position: Number(rec.position ?? idx),
        status: (rec.status as 'queued' | 'playing' | 'played') ?? 'queued',
        addedBy: addedById,
        addedByName: adder?.displayName,
        addedByUsername: adder?.username,
      },
    ];
  });

  const currentTrack = state?.currentTrackId
    ? await fetchTrackByIdFromSupabase(state.currentTrackId, fallbackCatalog)
    : null;

  return { state, currentTrack, queue };
}
