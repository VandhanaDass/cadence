import { getSupabaseClient } from '@/lib/supabase';
import { isSupabaseConfigured } from '@/lib/env';
import { isLivingRoomThemeId } from '@/lib/livingRoomThemes';
import { SAMPLE_PARTICIPANTS, SAMPLE_ROOMS, SAMPLE_TRACKS } from '@/data/mockUiData';
import { formatTime } from '@/services/tracksService';
import type {
  LivingRoomThemeId,
  PlaybackStatus,
  PlayerTrack,
  RoomDetailData,
  RoomMemberDetail,
  RoomQueueItem,
  RoomRole,
  RoomSummary,
} from '@/types';

const DEMO_CUSTOM_ROOMS_KEY = 'cadence_demo_custom_rooms_v1';

interface StoredDemoRoom {
  id: string;
  name: string;
  description: string;
  artworkUrl: string | null;
  isPublic: boolean;
  isActive: boolean;
  inviteCode: string;
  maxMembers: number;
  initialTrackId: string | null;
  themeId: LivingRoomThemeId;
  createdAt: string;
}

function readStoredDemoRooms(): StoredDemoRoom[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(DEMO_CUSTOM_ROOMS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed as StoredDemoRoom[];
    }
  } catch {
    // ignore storage errors
  }
  return [];
}

function writeStoredDemoRooms(rooms: StoredDemoRoom[]) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(DEMO_CUSTOM_ROOMS_KEY, JSON.stringify(rooms));
  } catch {
    // ignore storage errors
  }
}

function mapStoredDemoRoomToSummary(room: StoredDemoRoom): RoomSummary {
  const starterTrack =
    SAMPLE_TRACKS.find((t) => t.id === room.initialTrackId) ?? SAMPLE_TRACKS[0];
  return {
    id: room.id,
    name: room.name,
    description: room.description,
    artworkUrl: room.artworkUrl,
    hostId: 'sample-host',
    hostName: 'You (Demo Host)',
    hostUsername: 'demo_host',
    hostAvatarUrl: null,
    isPublic: room.isPublic,
    isActive: room.isActive,
    inviteCode: room.inviteCode,
    maxMembers: room.maxMembers,
    participantCount: 1,
    currentTrackTitle: starterTrack?.title ?? 'Moonlit Cassette',
    currentTrackArtist: starterTrack?.artist ?? 'Kaito & Solis',
    playbackStatus: 'paused',
    gradientFrom: '#7c3aed',
    gradientTo: '#38bdf8',
    themeId: isLivingRoomThemeId(room.themeId) ? room.themeId : 'late-night',
    createdAt: room.createdAt,
    isSamplePreview: true,
  };
}

const ACCENT_PAIRS: Array<[string, string]> = [
  ['#7c3aed', '#38bdf8'],
  ['#4f46e5', '#c084fc'],
  ['#0284c7', '#6366f1'],
  ['#9333ea', '#2563eb'],
];

export interface CreateRoomInput {
  name: string;
  description: string;
  isPublic: boolean;
  maxMembers: number;
  artworkUrl?: string | null;
  initialTrackId?: string | null;
  themeId?: LivingRoomThemeId;
}

export interface UpdateRoomSettingsInput {
  name: string;
  description: string;
  isPublic: boolean;
  maxMembers: number;
  artworkUrl?: string | null;
  themeId?: LivingRoomThemeId;
}

export interface RoomsListResult {
  rooms: RoomSummary[];
  source: 'supabase' | 'sample';
  authState: 'authenticated' | 'signed_out' | 'unconfigured';
}

export function isValidOptionalArtworkUrl(url: string | null | undefined): boolean {
  if (!url || !url.trim()) return true;
  const trimmed = url.trim();
  if (trimmed.startsWith('/')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function mapSampleRoomToSummary(room: (typeof SAMPLE_ROOMS)[number]): RoomSummary {
  return {
    id: room.id,
    name: room.name,
    description: room.description,
    artworkUrl: null,
    hostId: 'sample-host',
    hostName: room.hostName,
    hostUsername: room.hostName.toLowerCase(),
    hostAvatarUrl: null,
    isPublic: room.isPublic,
    isActive: true,
    inviteCode: room.inviteCode,
    maxMembers: room.capacity,
    participantCount: room.participantCount,
    currentTrackTitle: room.currentTrack,
    currentTrackArtist: room.currentArtist,
    playbackStatus: room.status === 'live' ? 'playing' : 'paused',
    gradientFrom: room.gradientFrom,
    gradientTo: room.gradientTo,
    themeId: 'late-night',
    createdAt: new Date().toISOString(),
    isSamplePreview: true,
  };
}

export async function getCurrentRoomAuthStatus(): Promise<{
  userId: string | null;
  authState: 'authenticated' | 'signed_out' | 'unconfigured';
}> {
  const supabase = getSupabaseClient();
  if (!supabase || !isSupabaseConfigured) {
    return { userId: null, authState: 'unconfigured' };
  }
  try {
    const { data } = await supabase.auth.getUser();
    if (data?.user) {
      return { userId: data.user.id, authState: 'authenticated' };
    }
    return { userId: null, authState: 'signed_out' };
  } catch {
    return { userId: null, authState: 'signed_out' };
  }
}

export async function fetchActivePublicRooms(): Promise<RoomsListResult> {
  const { userId, authState } = await getCurrentRoomAuthStatus();
  const supabase = getSupabaseClient();

  if (!supabase) {
    const customPublic = readStoredDemoRooms()
      .filter((r) => r.isActive && r.isPublic)
      .map(mapStoredDemoRoomToSummary);
    return {
      rooms: [...customPublic, ...SAMPLE_ROOMS.map(mapSampleRoomToSummary)],
      source: 'sample',
      authState,
    };
  }

  try {
    const { data: roomRows, error } = await supabase
      .from('rooms')
      .select(
        'id, name, description, artwork_url, host_id, room_type, is_public, is_active, invite_code, max_members, theme_id, created_at'
      )
      .eq('is_active', true)
      .eq('room_type', 'audio')
      .order('created_at', { ascending: false })
      .limit(30);

    if (error || !roomRows) {
      return {
        rooms: SAMPLE_ROOMS.map(mapSampleRoomToSummary),
        source: 'sample',
        authState,
      };
    }

    const roomIds = roomRows.map((r) => String(r.id));
    const hostIds = Array.from(new Set(roomRows.map((r) => String(r.host_id))));

    const [profilesRes, membersRes, stateRes] = await Promise.all([
      hostIds.length > 0 && userId
        ? supabase.from('profiles').select('id, username, display_name, avatar_url').in('id', hostIds)
        : Promise.resolve({ data: [] as Record<string, unknown>[] }),
      roomIds.length > 0 && userId
        ? supabase.from('room_members').select('room_id').in('room_id', roomIds)
        : Promise.resolve({ data: [] as Record<string, unknown>[] }),
      roomIds.length > 0
        ? supabase
            .from('room_state')
            .select('room_id, playback_status, current_track_id, tracks(title, artist_name)')
            .in('room_id', roomIds)
        : Promise.resolve({ data: [] as Record<string, unknown>[] }),
    ]);

    const profileMap = new Map<string, { displayName: string; username: string; avatarUrl: string | null }>();
    for (const p of profilesRes.data ?? []) {
      const rec = p as Record<string, unknown>;
      profileMap.set(String(rec.id), {
        displayName: String(rec.display_name ?? rec.username ?? 'Host'),
        username: String(rec.username ?? 'host'),
        avatarUrl: rec.avatar_url ? String(rec.avatar_url) : null,
      });
    }

    const countMap = new Map<string, number>();
    for (const m of membersRes.data ?? []) {
      const rid = String((m as Record<string, unknown>).room_id);
      countMap.set(rid, (countMap.get(rid) ?? 0) + 1);
    }

    const stateMap = new Map<
      string,
      { status: PlaybackStatus; trackTitle: string; trackArtist: string }
    >();
    for (const s of stateRes.data ?? []) {
      const rec = s as Record<string, unknown>;
      const trackRel = rec.tracks as { title?: string; artist_name?: string } | null;
      stateMap.set(String(rec.room_id), {
        status: (rec.playback_status as PlaybackStatus) ?? 'paused',
        trackTitle: trackRel?.title ?? 'No track queued',
        trackArtist: trackRel?.artist_name ?? 'Waiting for host',
      });
    }

    const mapped: RoomSummary[] = roomRows.map((row, idx) => {
      const [from, to] = ACCENT_PAIRS[idx % ACCENT_PAIRS.length];
      const rid = String(row.id);
      const hid = String(row.host_id);
      const hostProfile = profileMap.get(hid);
      const rState = stateMap.get(rid);

      return {
        id: rid,
        name: String(row.name),
        description: String(row.description ?? ''),
        artworkUrl: row.artwork_url ? String(row.artwork_url) : null,
        hostId: hid,
        hostName: hostProfile?.displayName ?? 'Room Host',
        hostUsername: hostProfile?.username ?? 'host',
        hostAvatarUrl: hostProfile?.avatarUrl ?? null,
        isPublic: Boolean(row.is_public),
        isActive: Boolean(row.is_active),
        inviteCode: String(row.invite_code),
        maxMembers: Number(row.max_members ?? 50),
        participantCount: countMap.get(rid) ?? 1,
        currentTrackTitle: rState?.trackTitle ?? 'Waiting for playback',
        currentTrackArtist: rState?.trackArtist ?? 'Host Queue',
        playbackStatus: rState?.status ?? 'paused',
        gradientFrom: from,
        gradientTo: to,
        themeId: isLivingRoomThemeId((row as Record<string, unknown>).theme_id as string)
          ? ((row as Record<string, unknown>).theme_id as LivingRoomThemeId)
          : 'late-night',
        createdAt: String(row.created_at),
      };
    });

    return { rooms: mapped, source: 'supabase', authState };
  } catch {
    return {
      rooms: SAMPLE_ROOMS.map(mapSampleRoomToSummary),
      source: 'sample',
      authState,
    };
  }
}

export async function createListeningRoom(input: CreateRoomInput): Promise<RoomSummary> {
  const name = input.name.trim();
  const description = input.description.trim();
  const artworkUrl = input.artworkUrl?.trim() || null;

  if (!name) throw new Error('Room name is required.');
  if (input.maxMembers < 2 || input.maxMembers > 500) {
    throw new Error('Maximum participant limit must be between 2 and 500.');
  }
  if (!isValidOptionalArtworkUrl(artworkUrl)) {
    throw new Error('Artwork URL must start with https://, http://, or /.');
  }

  const supabase = getSupabaseClient();
  if (!supabase) {
    const token = Math.random().toString(36).slice(2, 8).toUpperCase().padEnd(6, 'X');
    const createdRoom: StoredDemoRoom = {
      id: `demo-room-${crypto.randomUUID()}`,
      name,
      description,
      artworkUrl,
      isPublic: input.isPublic,
      isActive: true,
      inviteCode: `DEMO-${token}`,
      maxMembers: input.maxMembers,
      initialTrackId: input.initialTrackId || SAMPLE_TRACKS[0]?.id || null,
      themeId: isLivingRoomThemeId(input.themeId) ? input.themeId : 'late-night',
      createdAt: new Date().toISOString(),
    };
    const existing = readStoredDemoRooms();
    writeStoredDemoRooms([createdRoom, ...existing]);
    return mapStoredDemoRoomToSummary(createdRoom);
  }

  const { data: userRes } = await supabase.auth.getUser();
  if (!userRes?.user) {
    throw new Error('Please log in to create a listening room.');
  }

  const { data, error } = await supabase.rpc('create_listening_room', {
    p_name: name,
    p_description: description,
    p_is_public: input.isPublic,
    p_room_type: 'audio',
    p_initial_track_id: input.initialTrackId || null,
    p_max_members: input.maxMembers,
    p_artwork_url: artworkUrl,
  });

  if (error || !data) {
    throw new Error(error?.message || 'Unable to create listening room.');
  }

  const row = data as Record<string, unknown>;
  return {
    id: String(row.id),
    name: String(row.name),
    description: String(row.description ?? ''),
    artworkUrl: row.artwork_url ? String(row.artwork_url) : null,
    hostId: String(row.host_id),
    hostName: 'You',
    hostUsername: 'host',
    hostAvatarUrl: null,
    isPublic: Boolean(row.is_public),
    isActive: Boolean(row.is_active),
    inviteCode: String(row.invite_code),
    maxMembers: Number(row.max_members ?? 50),
    participantCount: 1,
    currentTrackTitle: 'Ready to play',
    currentTrackArtist: 'Room Queue',
    playbackStatus: 'paused',
    gradientFrom: '#7c3aed',
    gradientTo: '#38bdf8',
    createdAt: String(row.created_at),
  };
}

export async function joinRoomByInviteCode(inviteCode: string): Promise<string> {
  const code = inviteCode.trim().toUpperCase();
  if (!code) throw new Error('Please enter an invitation code.');

  const supabase = getSupabaseClient();
  if (!supabase) {
    const customMatch = readStoredDemoRooms().find(
      (r) => r.isActive && r.inviteCode.toUpperCase() === code
    );
    if (customMatch) return customMatch.id;

    const sampleMatch = SAMPLE_ROOMS.find((r) => r.inviteCode.toUpperCase() === code);
    if (sampleMatch) return sampleMatch.id;

    throw new Error('Invalid or expired invitation code.');
  }

  const { data: userRes } = await supabase.auth.getUser();
  if (!userRes?.user) {
    throw new Error('Please log in before joining a listening room.');
  }

  const { data, error } = await supabase.rpc('join_room_by_invite_code', {
    p_invite_code: code,
  });

  if (error || !data) {
    throw new Error(error?.message || 'Invalid or expired invitation code.');
  }

  return String((data as Record<string, unknown>).id);
}

export async function joinPublicRoom(roomId: string): Promise<string> {
  if (roomId.startsWith('demo-')) {
    return roomId;
  }

  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase backend is not configured yet.');
  }

  const { data: userRes } = await supabase.auth.getUser();
  if (!userRes?.user) {
    throw new Error('Please log in to join this room.');
  }

  const { data, error } = await supabase.rpc('join_public_room', { p_room_id: roomId });
  if (error || !data) {
    throw new Error(error?.message || 'Unable to join room.');
  }

  return String((data as Record<string, unknown>).id);
}

export async function leaveRoom(roomId: string): Promise<void> {
  if (roomId.startsWith('demo-')) return;
  const supabase = getSupabaseClient();
  if (!supabase) return;

  const { error } = await supabase.rpc('leave_room', { p_room_id: roomId });
  if (error) throw new Error(error.message);
}

export async function updateRoomSettings(
  roomId: string,
  input: UpdateRoomSettingsInput
): Promise<void> {
  if (!isValidOptionalArtworkUrl(input.artworkUrl)) {
    throw new Error('Artwork URL must start with https://, http://, or /.');
  }
  const supabase = getSupabaseClient();
  if (!supabase) {
    if (roomId.startsWith('demo-')) {
      const existing = readStoredDemoRooms();
      writeStoredDemoRooms(
        existing.map((r) =>
          r.id === roomId
            ? {
                ...r,
                name: input.name.trim(),
                description: input.description.trim(),
                isPublic: input.isPublic,
                maxMembers: input.maxMembers,
                artworkUrl: input.artworkUrl?.trim() || null,
                themeId: isLivingRoomThemeId(input.themeId) ? input.themeId : r.themeId,
              }
            : r
        )
      );
      return;
    }
    throw new Error('Supabase backend is not configured.');
  }

  const { error } = await supabase.rpc('update_room_settings', {
    p_room_id: roomId,
    p_name: input.name.trim(),
    p_description: input.description.trim(),
    p_is_public: input.isPublic,
    p_max_members: input.maxMembers,
    p_artwork_url: input.artworkUrl?.trim() || null,
  });
  if (error) throw new Error(error.message);
}

export async function removeRoomMember(roomId: string, targetUserId: string): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error('Supabase backend is not configured.');

  const { error } = await supabase.rpc('remove_room_member', {
    p_room_id: roomId,
    p_target_user_id: targetUserId,
  });
  if (error) throw new Error(error.message);
}

export async function transferRoomHost(roomId: string, newHostId: string): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error('Supabase backend is not configured.');

  const { error } = await supabase.rpc('promote_room_host', {
    p_room_id: roomId,
    p_new_host_id: newHostId,
  });
  if (error) throw new Error(error.message);
}

export async function updateRoomThemeRpc(
  roomId: string,
  themeId: LivingRoomThemeId
): Promise<LivingRoomThemeId> {
  if (!isLivingRoomThemeId(themeId)) {
    throw new Error('Unsupported Living Room theme.');
  }
  const supabase = getSupabaseClient();
  if (!supabase || roomId.startsWith('demo-')) {
    const existing = readStoredDemoRooms();
    writeStoredDemoRooms(
      existing.map((r) => (r.id === roomId ? { ...r, themeId } : r))
    );
    return themeId;
  }

  const { data, error } = await supabase.rpc('update_room_theme', {
    p_room_id: roomId,
    p_theme_id: themeId,
  });
  if (error) throw new Error(error.message);
  return isLivingRoomThemeId(String(data)) ? (String(data) as LivingRoomThemeId) : themeId;
}

export async function closeRoom(roomId: string): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase || roomId.startsWith('demo-')) {
    const existing = readStoredDemoRooms();
    writeStoredDemoRooms(
      existing.map((r) => (r.id === roomId ? { ...r, isActive: false } : r))
    );
    return;
  }

  const { error } = await supabase.rpc('close_room', { p_room_id: roomId });
  if (error) throw new Error(error.message);
}

export async function addTrackToRoomQueue(roomId: string, trackId: string): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error('Supabase backend is not configured.');

  const { error } = await supabase.rpc('manage_room_queue', {
    p_room_id: roomId,
    p_action: 'add',
    p_track_id: trackId,
    p_queue_item_id: null,
  });
  if (error) throw new Error(error.message);
}

export async function removeTrackFromRoomQueue(
  roomId: string,
  queueItemId: string
): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error('Supabase backend is not configured.');

  const { error } = await supabase.rpc('manage_room_queue', {
    p_room_id: roomId,
    p_action: 'remove',
    p_track_id: null,
    p_queue_item_id: queueItemId,
  });
  if (error) throw new Error(error.message);
}

export async function fetchRoomDetail(roomId: string): Promise<RoomDetailData> {
  // Sample or local Demo preview rooms
  if (roomId.startsWith('demo-')) {
    const customStored = readStoredDemoRooms().find((r) => r.id === roomId);
    if (customStored && !customStored.isActive) {
      throw new Error('This Demo Listening Room was closed by the host.');
    }

    const summary = customStored
      ? mapStoredDemoRoomToSummary(customStored)
      : mapSampleRoomToSummary(SAMPLE_ROOMS.find((r) => r.id === roomId) ?? SAMPLE_ROOMS[0]);

    const members: RoomMemberDetail[] = SAMPLE_PARTICIPANTS.map((p, idx) => ({
      id: `sample-m-${idx}`,
      roomId: summary.id,
      userId: p.id,
      displayName: idx === 0 && customStored ? 'You (Demo Host)' : p.name,
      username: idx === 0 && customStored ? 'demo_host' : p.username.replace('@', ''),
      avatarUrl: null,
      role: p.role,
      joinedAt: new Date().toISOString(),
      isOnline: p.status === 'synced',
    }));

    const starterTrackId = customStored?.initialTrackId || SAMPLE_TRACKS[0].id;
    const starterTrack = SAMPLE_TRACKS.find((t) => t.id === starterTrackId) ?? SAMPLE_TRACKS[0];
    const queuePool = [
      starterTrack,
      ...SAMPLE_TRACKS.filter((t) => t.id !== starterTrack.id).slice(0, 2),
    ];
    const queue: RoomQueueItem[] = queuePool.map((t, idx) => ({
      id: `sample-q-${idx}`,
      roomId: summary.id,
      trackId: t.id,
      track: t,
      position: idx,
      status: idx === 0 ? 'playing' : 'queued',
    }));

    return {
      room: summary,
      state: {
        roomId: summary.id,
        currentTrackId: starterTrack.id,
        status: summary.playbackStatus,
        positionSeconds: 0,
        serverTimestamp: new Date().toISOString(),
        hostId: summary.hostId,
        version: 1,
      },
      members,
      queue,
      currentUserId: null,
      currentUserRole: null,
      isMember: false,
      source: 'sample',
    };
  }

  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase backend is not configured. Cannot load private or live room.');
  }

  const { data: userRes } = await supabase.auth.getUser();
  const currentUserId = userRes?.user?.id ?? null;

  const { data: roomRow, error: roomErr } = await supabase
    .from('rooms')
    .select(
      'id, name, description, artwork_url, host_id, room_type, is_public, is_active, invite_code, max_members, theme_id, created_at'
    )
    .eq('id', roomId)
    .maybeSingle();

  if (roomErr || !roomRow) {
    throw new Error('Room not found or you do not have permission to access this private room.');
  }

  const [membersRes, stateRes, queueRes] = await Promise.all([
    supabase
      .from('room_members')
      .select('id, room_id, user_id, role, joined_at')
      .eq('room_id', roomId)
      .order('joined_at', { ascending: true }),
    supabase
      .from('room_state')
      .select('room_id, current_track_id, playback_status, playback_position, server_timestamp, host_id, state_version')
      .eq('room_id', roomId)
      .maybeSingle(),
    supabase
      .from('room_queue')
      .select('id, room_id, track_id, position, status, tracks(id, title, artist_name, genre, duration_seconds, artwork_url, audio_url, source_info)')
      .eq('room_id', roomId)
      .eq('status', 'queued')
      .order('position', { ascending: true }),
  ]);

  const memberRows = membersRes.data ?? [];
  const memberUserIds = Array.from(
    new Set([String(roomRow.host_id), ...memberRows.map((m) => String(m.user_id))])
  );

  const { data: profileRows } =
    memberUserIds.length > 0
      ? await supabase
          .from('profiles')
          .select('id, username, display_name, avatar_url')
          .in('id', memberUserIds)
      : { data: [] as Record<string, unknown>[] };

  const profileMap = new Map<
    string,
    { displayName: string; username: string; avatarUrl: string | null }
  >();
  for (const p of profileRows ?? []) {
    const rec = p as Record<string, unknown>;
    profileMap.set(String(rec.id), {
      displayName: String(rec.display_name ?? rec.username ?? 'Member'),
      username: String(rec.username ?? 'member'),
      avatarUrl: rec.avatar_url ? String(rec.avatar_url) : null,
    });
  }

  const members: RoomMemberDetail[] = memberRows.map((m) => {
    const rec = m as Record<string, unknown>;
    const uid = String(rec.user_id);
    const prof = profileMap.get(uid);
    return {
      id: String(rec.id),
      roomId: String(rec.room_id),
      userId: uid,
      displayName: prof?.displayName ?? 'Listener',
      username: prof?.username ?? 'listener',
      avatarUrl: prof?.avatarUrl ?? null,
      role: (rec.role as RoomRole) ?? 'listener',
      joinedAt: String(rec.joined_at),
      isOnline: false,
    };
  });

  const queue: RoomQueueItem[] = (queueRes.data ?? []).map((q, idx) => {
    const rec = q as Record<string, unknown>;
    const t = (rec.tracks as Record<string, unknown> | null) ?? {};
    const [from, to] = ACCENT_PAIRS[idx % ACCENT_PAIRS.length];
    const dur = Number(t.duration_seconds ?? 0);
    const mappedTrack: PlayerTrack = {
      id: String(t.id ?? rec.track_id),
      title: String(t.title ?? 'Track'),
      artist: String(t.artist_name ?? 'Artist'),
      album: 'Queue',
      genre: String(t.genre ?? 'Music'),
      durationSeconds: dur,
      duration: formatTime(dur),
      bpm: 100,
      artworkUrl: t.artwork_url ? String(t.artwork_url) : null,
      audioUrl: t.audio_url ? String(t.audio_url) : '',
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

  const myMember = members.find((m) => m.userId === currentUserId);
  const hostProfile = profileMap.get(String(roomRow.host_id));
  const stateRec = stateRes.data as Record<string, unknown> | null;

  const summary: RoomSummary = {
    id: String(roomRow.id),
    name: String(roomRow.name),
    description: String(roomRow.description ?? ''),
    artworkUrl: roomRow.artwork_url ? String(roomRow.artwork_url) : null,
    hostId: String(roomRow.host_id),
    hostName: hostProfile?.displayName ?? 'Host',
    hostUsername: hostProfile?.username ?? 'host',
    hostAvatarUrl: hostProfile?.avatarUrl ?? null,
    isPublic: Boolean(roomRow.is_public),
    isActive: Boolean(roomRow.is_active),
    inviteCode: String(roomRow.invite_code),
    maxMembers: Number(roomRow.max_members ?? 50),
    participantCount: members.length,
    currentTrackTitle: queue[0]?.track.title ?? 'Ready to play',
    currentTrackArtist: queue[0]?.track.artist ?? 'Room Player',
    playbackStatus: (stateRec?.playback_status as PlaybackStatus) ?? 'paused',
    gradientFrom: '#7c3aed',
    gradientTo: '#38bdf8',
    themeId: isLivingRoomThemeId((roomRow as Record<string, unknown>).theme_id as string)
      ? ((roomRow as Record<string, unknown>).theme_id as LivingRoomThemeId)
      : 'late-night',
    createdAt: String(roomRow.created_at),
  };

  return {
    room: summary,
    state: stateRec
      ? {
          roomId: String(stateRec.room_id),
          currentTrackId: stateRec.current_track_id ? String(stateRec.current_track_id) : null,
          status: (stateRec.playback_status as PlaybackStatus) ?? 'paused',
          positionSeconds: Number(stateRec.playback_position ?? 0),
          serverTimestamp: String(stateRec.server_timestamp),
          hostId: String(stateRec.host_id),
          version: Number(stateRec.state_version ?? 1),
        }
      : null,
    members,
    queue,
    currentUserId,
    currentUserRole:
      myMember?.role ?? (currentUserId && summary.hostId === currentUserId ? 'host' : null),
    isMember: Boolean(myMember),
    source: 'supabase',
  };
}
