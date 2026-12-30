import { apiRequest, getAccessToken } from '@/lib/apiClient';
import { getSupabaseClient } from '@/lib/supabase';
import { allowDemoMode, isBackendConfigured, isSupabaseConfigured } from '@/lib/env';
import { isLivingRoomThemeId } from '@/lib/livingRoomThemes';
import { SAMPLE_PARTICIPANTS, SAMPLE_ROOMS, SAMPLE_TRACKS } from '@/data/mockUiData';
import { isUuidString, mapSupabaseTrackRecord } from '@/services/roomSyncService';
import type {
  LivingRoomThemeId,
  PlaybackStatus,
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
  const starterTrack = room.initialTrackId
    ? SAMPLE_TRACKS.find((t) => t.id === room.initialTrackId) ?? null
    : null;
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
    currentTrackTitle: starterTrack?.title ?? 'No track currently playing',
    currentTrackArtist: starterTrack?.artist ?? 'Demo Mode Sandbox',
    playbackStatus: 'paused',
    gradientFrom: '#ec4899',
    gradientTo: '#a855f7',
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
  if (isBackendConfigured) {
    if (!getAccessToken()) return { userId: null, authState: 'signed_out' };
    try {
      const res = await apiRequest<{ user: { id: string } }>('/api/auth/me');
      return { userId: res.user.id, authState: 'authenticated' };
    } catch {
      return { userId: null, authState: 'signed_out' };
    }
  }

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
  if (isBackendConfigured) {
    const { authState } = await getCurrentRoomAuthStatus();
    const res = await apiRequest<{ rooms: RoomSummary[] }>('/api/rooms/public', { auth: false });
    return { rooms: res.rooms, source: 'supabase', authState };
  }

  const { userId, authState } = await getCurrentRoomAuthStatus();
  const supabase = getSupabaseClient();

  if (!supabase) {
    if (!allowDemoMode) {
      return { rooms: [], source: 'supabase', authState };
    }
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
      .eq('is_public', true)
      .eq('is_active', true)
      .eq('room_type', 'audio')
      .order('created_at', { ascending: false })
      .limit(30);

    if (error || !roomRows) {
      if (isSupabaseConfigured || !allowDemoMode) {
        throw new Error(error?.message || 'Unable to load listening rooms from Supabase.');
      }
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
      const hasTrack = Boolean(trackRel?.title);
      const rawStatus = (rec.playback_status as PlaybackStatus) ?? 'paused';
      stateMap.set(String(rec.room_id), {
        status: hasTrack && rawStatus === 'playing' ? 'playing' : 'paused',
        trackTitle: trackRel?.title ?? 'No track currently playing',
        trackArtist: trackRel?.artist_name ?? 'Open room to queue YouTube or audio',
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
        participantCount: countMap.has(rid) ? countMap.get(rid)! : null,
        currentTrackTitle: rState?.trackTitle ?? 'No track currently playing',
        currentTrackArtist: rState?.trackArtist ?? 'Open room to queue YouTube or audio',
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
  } catch (err) {
    if (isSupabaseConfigured || !allowDemoMode) {
      throw err instanceof Error ? err : new Error('Unable to load listening rooms from Supabase.');
    }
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

  const validTheme = isLivingRoomThemeId(input.themeId) ? input.themeId : 'late-night';

  if (isBackendConfigured) {
    const created = await apiRequest<{ room: RoomSummary }>('/api/rooms', {
      method: 'POST',
      body: {
        name,
        description,
        artworkUrl,
        isPublic: input.isPublic,
        maxMembers: input.maxMembers,
        themeId: validTheme,
      },
    });
    if (input.initialTrackId) {
      await apiRequest(`/api/rooms/${encodeURIComponent(created.room.id)}/playback`, {
        method: 'POST',
        body: { trackId: input.initialTrackId, playbackStatus: 'paused', playbackPosition: 0 },
      }).catch(() => {});
    }
    return created.room;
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
      themeId: validTheme,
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

  const basePayload = {
    p_name: name,
    p_description: description,
    p_is_public: input.isPublic,
    p_room_type: 'audio',
    p_initial_track_id: input.initialTrackId || null,
    p_max_members: input.maxMembers,
    p_artwork_url: artworkUrl,
  };

  let { data, error } = await supabase.rpc('create_listening_room', {
    ...basePayload,
    p_theme_id: validTheme,
  });

  if (error && error.message.includes('p_theme_id')) {
    const fallbackRes = await supabase.rpc('create_listening_room', basePayload);
    data = fallbackRes.data;
    error = fallbackRes.error;
    if (!error && data && validTheme !== 'late-night') {
      void updateRoomThemeRpc(String((data as Record<string, unknown>).id), validTheme).catch(() => {});
    }
  }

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
    gradientFrom: '#ec4899',
    gradientTo: '#8b5cf6',
    themeId: isLivingRoomThemeId(row.theme_id as string)
      ? (row.theme_id as LivingRoomThemeId)
      : validTheme,
    createdAt: String(row.created_at),
  };
}

export function parseRoomJoinInput(rawInput: string): {
  kind: 'code' | 'room_id';
  value: string;
} | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  if (trimmed.includes('://') || trimmed.startsWith('/')) {
    try {
      const parsed = new URL(
        trimmed.startsWith('/') ? `https://cadence.local${trimmed}` : trimmed
      );
      const codeParam =
        parsed.searchParams.get('code') ?? parsed.searchParams.get('invite');
      if (codeParam?.trim()) {
        return { kind: 'code', value: codeParam.trim().toUpperCase() };
      }
      const roomMatch = /\/rooms\/([^/?#]+)/i.exec(parsed.pathname);
      if (roomMatch?.[1] && !['create', 'join'].includes(roomMatch[1].toLowerCase())) {
        return { kind: 'room_id', value: decodeURIComponent(roomMatch[1]) };
      }
    } catch {
      // fall through to direct code/ID parsing
    }
  }

  if (isUuidString(trimmed) || trimmed.startsWith('demo-')) {
    return { kind: 'room_id', value: trimmed };
  }

  return { kind: 'code', value: trimmed.toUpperCase() };
}

export async function joinRoomByIdOrLink(rawInput: string): Promise<string> {
  const parsed = parseRoomJoinInput(rawInput);
  if (!parsed) {
    throw new Error('Please enter a Room ID, invitation code, or invitation link.');
  }

  if (isBackendConfigured) {
    const res = await apiRequest<{ room: RoomSummary }>('/api/rooms/join', {
      method: 'POST',
      body: { identifier: parsed.value },
    });
    return res.room.id;
  }

  const supabase = getSupabaseClient();
  if (!supabase) {
    if (parsed.kind === 'room_id') {
      const customMatch = readStoredDemoRooms().find(
        (r) => r.isActive && r.id === parsed.value
      );
      if (customMatch) return customMatch.id;
      const sampleMatch = SAMPLE_ROOMS.find((r) => r.id === parsed.value);
      if (sampleMatch) return sampleMatch.id;
      throw new Error('Room not found or inactive.');
    }
    return joinRoomByInviteCode(parsed.value);
  }

  const { data: userRes } = await supabase.auth.getUser();
  if (!userRes?.user) {
    throw new Error('Please log in before joining a listening room.');
  }

  const { data, error } = await supabase.rpc('join_room_by_identifier', {
    p_identifier: parsed.value,
  });

  if (!error && data) {
    return String((data as Record<string, unknown>).id);
  }

  if (error && !error.message.includes('join_room_by_identifier')) {
    throw new Error(error.message);
  }

  if (parsed.kind === 'room_id') {
    return joinPublicRoom(parsed.value);
  }
  return joinRoomByInviteCode(parsed.value);
}

export async function joinRoomByInviteCode(inviteCode: string): Promise<string> {
  const code = inviteCode.trim().toUpperCase();
  if (!code) throw new Error('Please enter an invitation code.');

  if (isBackendConfigured) {
    const res = await apiRequest<{ room: RoomSummary }>('/api/rooms/join', {
      method: 'POST',
      body: { identifier: code },
    });
    return res.room.id;
  }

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

  if (isBackendConfigured) {
    const res = await apiRequest<{ room: RoomSummary }>('/api/rooms/join', {
      method: 'POST',
      body: { identifier: roomId },
    });
    return res.room.id;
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
  if (isBackendConfigured) {
    await apiRequest(`/api/rooms/${encodeURIComponent(roomId)}/leave`, { method: 'POST' });
    return;
  }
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
  if (isBackendConfigured) {
    await apiRequest(`/api/rooms/${encodeURIComponent(roomId)}/settings`, {
      method: 'PATCH',
      body: {
        name: input.name.trim(),
        description: input.description.trim(),
        isPublic: input.isPublic,
        maxMembers: input.maxMembers,
        artworkUrl: input.artworkUrl?.trim() || null,
      },
    });
    return;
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
  if (isBackendConfigured) {
    await apiRequest(
      `/api/rooms/${encodeURIComponent(roomId)}/members/${encodeURIComponent(targetUserId)}`,
      { method: 'DELETE' }
    );
    return;
  }
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error('Supabase backend is not configured.');

  const { error } = await supabase.rpc('remove_room_member', {
    p_room_id: roomId,
    p_target_user_id: targetUserId,
  });
  if (error) throw new Error(error.message);
}

export async function transferRoomHost(roomId: string, newHostId: string): Promise<void> {
  if (isBackendConfigured) {
    await apiRequest(`/api/rooms/${encodeURIComponent(roomId)}/promote`, {
      method: 'POST',
      body: { newHostId },
    });
    return;
  }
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
  if (isBackendConfigured && !roomId.startsWith('demo-')) {
    const res = await apiRequest<{ themeId: LivingRoomThemeId }>(
      `/api/rooms/${encodeURIComponent(roomId)}/theme`,
      { method: 'PATCH', body: { themeId } }
    );
    return res.themeId;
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
  if (isBackendConfigured && !roomId.startsWith('demo-')) {
    await apiRequest(`/api/rooms/${encodeURIComponent(roomId)}/close`, { method: 'POST' });
    return;
  }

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
  if (isBackendConfigured) {
    await apiRequest(`/api/rooms/${encodeURIComponent(roomId)}/queue`, {
      method: 'POST',
      body: { action: 'add', trackId },
    });
    return;
  }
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
  if (isBackendConfigured) {
    await apiRequest(`/api/rooms/${encodeURIComponent(roomId)}/queue`, {
      method: 'POST',
      body: { action: 'remove', queueItemId },
    });
    return;
  }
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
  // Sample or local Demo preview rooms (only permitted in Demo Mode origins)
  if (roomId.startsWith('demo-')) {
    if (!allowDemoMode) {
      throw new Error('Demo Listening Rooms are only available in local Demo Mode.');
    }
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

  if (isBackendConfigured) {
    const [meRes, detail] = await Promise.all([
      apiRequest<{ user: { id: string } }>('/api/auth/me').catch(() => null),
      apiRequest<{
        room: RoomSummary;
        state: {
          roomId: string;
          currentTrackId: string | null;
          playbackStatus: PlaybackStatus;
          playbackPosition: number;
          serverTimestamp: string;
          updatedBy: string | null;
          version: number;
          track: import('@/types').PlayerTrack | null;
        };
        members: RoomMemberDetail[];
        queue: RoomQueueItem[];
        currentUserRole: RoomRole | null;
        isMember: boolean;
      }>(`/api/rooms/${encodeURIComponent(roomId)}`),
    ]);
    return {
      room: detail.room,
      state: {
        roomId: detail.state.roomId,
        currentTrackId: detail.state.currentTrackId,
        status: detail.state.playbackStatus,
        positionSeconds: detail.state.playbackPosition,
        serverTimestamp: detail.state.serverTimestamp,
        hostId: detail.room.hostId,
        updatedBy: detail.state.updatedBy,
        version: detail.state.version,
      },
      members: detail.members,
      queue: detail.queue,
      currentUserId: meRes?.user.id ?? null,
      currentUserRole: detail.currentUserRole,
      isMember: detail.isMember,
      source: 'supabase',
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

  const queueSelectExtended =
    'id, room_id, track_id, added_by, position, status, tracks(id, title, artist_name, genre, duration_seconds, artwork_url, audio_url, source_info, provider, youtube_video_id, embeddable)';
  const queueSelectBase =
    'id, room_id, track_id, added_by, position, status, tracks(id, title, artist_name, genre, duration_seconds, artwork_url, audio_url, source_info)';

  const [membersRes, stateRes, initialQueueRes] = await Promise.all([
    supabase
      .from('room_members')
      .select('id, room_id, user_id, role, joined_at')
      .eq('room_id', roomId)
      .order('joined_at', { ascending: true }),
    supabase
      .from('room_state')
      .select('room_id, current_track_id, playback_status, playback_position, server_timestamp, host_id, updated_by, state_version')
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

  const memberRows = membersRes.data ?? [];
  const safeQueueRows = (Array.isArray(queueRows) ? queueRows : []).filter(
    (r): r is Record<string, unknown> => Boolean(r) && typeof r === 'object'
  );
  const queueAdderIds = safeQueueRows
    .map((r) => (r.added_by ? String(r.added_by) : null))
    .filter((v): v is string => Boolean(v));
  const memberUserIds = Array.from(
    new Set([String(roomRow.host_id), ...memberRows.map((m) => String(m.user_id)), ...queueAdderIds])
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

  const queue: RoomQueueItem[] = safeQueueRows.flatMap((rec, idx) => {
    if (!rec.track_id) return [];
    const t =
      rec.tracks && typeof rec.tracks === 'object'
        ? (rec.tracks as Record<string, unknown>)
        : {};
    const pair = ACCENT_PAIRS[idx % ACCENT_PAIRS.length];
    const mappedTrack = mapSupabaseTrackRecord(t, String(rec.track_id), pair);
    const addedById = rec.added_by ? String(rec.added_by) : null;
    const adderProf = addedById ? profileMap.get(addedById) : undefined;
    return [
      {
        id: String(rec.id ?? `queue-${idx}`),
        roomId: String(rec.room_id ?? roomId),
        trackId: String(rec.track_id),
        track: mappedTrack,
        position: Number(rec.position ?? idx),
        status: (rec.status as 'queued' | 'playing' | 'played') ?? 'queued',
        addedBy: addedById,
        addedByName: adderProf?.displayName,
        addedByUsername: adderProf?.username,
      },
    ];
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
