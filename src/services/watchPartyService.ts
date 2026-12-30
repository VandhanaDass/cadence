import { apiRequest } from '@/lib/apiClient';
import { allowDemoMode, isBackendConfigured, isSupabaseConfigured } from '@/lib/env';
import { getSupabaseClient } from '@/lib/supabase';
import { SAMPLE_PARTICIPANTS, SAMPLE_WATCH_PARTIES } from '@/data/mockUiData';
import type {
  PlaybackStatus,
  RoomMemberDetail,
  RoomRole,
  WatchParty,
  WatchPartyDetailData,
} from '@/types';

const DEFAULT_DEMO_VIDEO_ID = 'jfKfPfyJRdk'; // Embeddable public livestream/video fallback or standard YT video ID

function mapSampleWatchParty(partyId?: string): WatchPartyDetailData {
  const sample = SAMPLE_WATCH_PARTIES[0];
  const party: WatchParty = {
    id: partyId || sample.id,
    roomId: partyId || sample.id,
    title: sample.title,
    hostId: 'sample-host',
    hostName: sample.hostName,
    inviteCode: sample.inviteCode,
    youtubeVideoId: DEFAULT_DEMO_VIDEO_ID,
    isPublic: true,
    isActive: true,
    playbackStatus: 'paused',
    playbackPosition: 0,
    serverTimestamp: new Date().toISOString(),
    updatedBy: 'sample-host',
    version: 1,
    viewerCount: sample.participantCount,
    createdAt: new Date().toISOString(),
  };

  const members: RoomMemberDetail[] = SAMPLE_PARTICIPANTS.map((p, idx) => ({
    id: `wp-sample-m-${idx}`,
    roomId: party.roomId,
    userId: p.id,
    displayName: p.name,
    username: p.username.replace('@', ''),
    avatarUrl: null,
    role: p.role,
    joinedAt: new Date().toISOString(),
    isOnline: p.status === 'synced',
  }));

  return {
    party,
    members,
    currentUserId: null,
    currentUserRole: null,
    isMember: false,
    source: 'sample',
  };
}

export async function fetchPublicWatchParties(): Promise<{
  parties: WatchParty[];
  source: 'supabase' | 'sample';
}> {
  if (isBackendConfigured) {
    const res = await apiRequest<{ parties: WatchParty[] }>('/api/watch-parties/public', {
      auth: false,
    });
    return { parties: res.parties, source: 'supabase' };
  }

  const supabase = getSupabaseClient();
  if (!supabase) {
    if (!allowDemoMode) {
      return { parties: [], source: 'supabase' };
    }
    return { parties: [mapSampleWatchParty().party], source: 'sample' };
  }

  try {
    const { data, error } = await supabase
      .from('watch_parties')
      .select(
        'id, room_id, host_id, title, youtube_video_id, invite_code, is_public, is_active, playback_status, playback_position, server_timestamp, updated_by, state_version, created_at'
      )
      .eq('is_public', true)
      .eq('is_active', true)
      .order('created_at', { ascending: false })
      .limit(20);

    if (error || !data) {
      if (isSupabaseConfigured || !allowDemoMode) {
        throw new Error(error?.message || 'Unable to load watch parties from Supabase.');
      }
      return { parties: [mapSampleWatchParty().party], source: 'sample' };
    }

    const mapped: WatchParty[] = data.map((row) => ({
      id: String(row.id),
      roomId: String(row.room_id),
      title: String(row.title),
      hostId: String(row.host_id),
      hostName: 'Host',
      inviteCode: String(row.invite_code),
      youtubeVideoId: String(row.youtube_video_id),
      isPublic: Boolean(row.is_public),
      isActive: Boolean(row.is_active),
      playbackStatus: (row.playback_status as PlaybackStatus) ?? 'paused',
      playbackPosition: Number(row.playback_position ?? 0),
      serverTimestamp: String(row.server_timestamp),
      updatedBy: row.updated_by ? String(row.updated_by) : null,
      version: Number(row.state_version ?? 1),
      viewerCount: 1,
      createdAt: String(row.created_at),
    }));

    return { parties: mapped, source: 'supabase' };
  } catch (err) {
    if (isSupabaseConfigured || !allowDemoMode) {
      throw err instanceof Error ? err : new Error('Unable to load watch parties from Supabase.');
    }
    return { parties: [mapSampleWatchParty().party], source: 'sample' };
  }
}

export async function createWatchPartyRpc(input: {
  title: string;
  youtubeVideoId: string;
  isPublic: boolean;
  maxMembers?: number;
}): Promise<WatchParty> {
  if (isBackendConfigured) {
    const res = await apiRequest<{ party: WatchParty }>('/api/watch-parties', {
      method: 'POST',
      body: {
        title: input.title.trim(),
        youtubeVideoId: input.youtubeVideoId,
        isPublic: input.isPublic,
      },
    });
    return res.party;
  }

  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase is not configured (.env). Connect Supabase to host live watch parties.');
  }

  const { data: userRes } = await supabase.auth.getUser();
  if (!userRes?.user) {
    throw new Error('Please log in to start a Watch Party.');
  }

  const { data, error } = await supabase.rpc('create_watch_party', {
    p_title: input.title.trim(),
    p_youtube_video_id: input.youtubeVideoId,
    p_is_public: input.isPublic,
    p_max_members: input.maxMembers ?? 50,
  });

  if (error || !data) {
    throw new Error(error?.message || 'Could not create watch party.');
  }

  const row = data as Record<string, unknown>;
  return {
    id: String(row.id),
    roomId: String(row.room_id),
    title: String(row.title),
    hostId: String(row.host_id),
    inviteCode: String(row.invite_code),
    youtubeVideoId: String(row.youtube_video_id),
    isPublic: Boolean(row.is_public),
    isActive: Boolean(row.is_active),
    playbackStatus: (row.playback_status as PlaybackStatus) ?? 'paused',
    playbackPosition: Number(row.playback_position ?? 0),
    serverTimestamp: String(row.server_timestamp),
    updatedBy: row.updated_by ? String(row.updated_by) : null,
    version: Number(row.state_version ?? 1),
    viewerCount: 1,
    createdAt: String(row.created_at),
  };
}

export async function joinWatchPartyByCodeRpc(inviteCode: string): Promise<string> {
  const code = inviteCode.trim().toUpperCase();
  if (!code) throw new Error('Please enter a Watch Party invite code.');

  if (isBackendConfigured) {
    const res = await apiRequest<{ party: WatchParty }>('/api/watch-parties/join', {
      method: 'POST',
      body: { inviteCode: code },
    });
    return res.party.id;
  }

  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase backend is not configured.');
  }

  const { data: userRes } = await supabase.auth.getUser();
  if (!userRes?.user) {
    throw new Error('Please log in to join a Watch Party.');
  }

  const { data, error } = await supabase.rpc('join_watch_party_by_code', {
    p_invite_code: code,
  });

  if (error || !data) {
    throw new Error(error?.message || 'Invalid or ended Watch Party invite code.');
  }

  return String((data as Record<string, unknown>).id);
}

export interface WatchPartyPlaybackUpdate {
  partyId: string;
  roomId: string;
  youtubeVideoId: string;
  playbackStatus: PlaybackStatus;
  playbackPosition: number;
  serverTimestamp: string;
  updatedBy: string | null;
  version: number;
}

export function mergeWatchPartyPlaybackUpdate(
  current: WatchParty,
  update: WatchPartyPlaybackUpdate,
  fallbackUpdatedBy?: string | null
): WatchParty {
  return {
    ...current,
    roomId: update.roomId || current.roomId,
    youtubeVideoId: update.youtubeVideoId,
    playbackStatus: update.playbackStatus,
    playbackPosition: update.playbackPosition,
    serverTimestamp: update.serverTimestamp,
    updatedBy: update.updatedBy ?? fallbackUpdatedBy ?? current.updatedBy,
    version: update.version,
  };
}

export type WatchPartyRuntimeMode = 'sample' | 'backend' | 'supabase';

export interface WatchPartyControlPermissions {
  canControlPlayback: boolean;
  canEndParty: boolean;
}

/**
 * Resolves Watch Party control permissions for the current viewer.
 *
 * - `backend` mode (Phase 1): every active member of the party can play, pause,
 *   seek and change the video — mirrored by `updateWatchPartyPlayback` in the
 *   Express backend, which only rejects non-members. Ending the party remains
 *   host-only.
 * - `supabase` mode (legacy): the `update_watch_party_playback` PostgreSQL RPC
 *   still enforces host/moderator-only control, so the UI mirrors that limit.
 * - `sample` (demo) mode: any non-guest viewer acts as the host.
 */
export function resolveWatchPartyControlPermissions(
  detail: WatchPartyDetailData,
  mode: WatchPartyRuntimeMode,
  isDemoGuestViewer = false
): WatchPartyControlPermissions {
  if (mode === 'sample') {
    return {
      canControlPlayback: !isDemoGuestViewer,
      canEndParty: !isDemoGuestViewer,
    };
  }

  if (mode === 'supabase') {
    const hostOrModerator =
      detail.currentUserRole === 'host' || detail.currentUserRole === 'moderator';
    return { canControlPlayback: hostOrModerator, canEndParty: hostOrModerator };
  }

  const isHost =
    detail.party.hostId === detail.currentUserId || detail.currentUserRole === 'host';
  const isMember = Boolean(detail.isMember) || isHost;
  return { canControlPlayback: isMember, canEndParty: isHost };
}

export async function updateWatchPartyPlaybackRpc(
  partyId: string,
  videoId: string,
  status: PlaybackStatus,
  positionSeconds: number,
  expectedVersion?: number
): Promise<WatchPartyPlaybackUpdate> {
  if (isBackendConfigured) {
    const res = await apiRequest<{ state: WatchPartyPlaybackUpdate }>(
      `/api/watch-parties/${encodeURIComponent(partyId)}/playback`,
      {
        method: 'POST',
        body: {
          youtubeVideoId: videoId,
          playbackStatus: status,
          playbackPosition: Math.max(0, positionSeconds),
          expectedVersion,
        },
      }
    );
    return res.state;
  }

  const supabase = getSupabaseClient();
  if (!supabase) throw new Error('Supabase not configured.');

  const { data, error } = await supabase.rpc('update_watch_party_playback', {
    p_party_id: partyId,
    p_youtube_video_id: videoId,
    p_status: status,
    p_position: Math.max(0, positionSeconds),
    p_expected_version: expectedVersion ?? null,
  });

  if (error || !data) {
    throw new Error(error?.message || 'Could not update watch party playback.');
  }

  const row = data as Record<string, unknown>;
  return {
    partyId: String(row.id),
    roomId: String(row.room_id),
    youtubeVideoId: String(row.youtube_video_id),
    playbackStatus: (row.playback_status as PlaybackStatus) ?? 'paused',
    playbackPosition: Number(row.playback_position ?? 0),
    serverTimestamp: String(row.server_timestamp),
    updatedBy: row.updated_by ? String(row.updated_by) : null,
    version: Number(row.state_version ?? 1),
  };
}

export async function endWatchPartyRpc(partyId: string): Promise<void> {
  if (isBackendConfigured) {
    await apiRequest(`/api/watch-parties/${encodeURIComponent(partyId)}/end`, {
      method: 'POST',
    });
    return;
  }

  const supabase = getSupabaseClient();
  if (!supabase) return;
  const { error } = await supabase.rpc('end_watch_party', { p_party_id: partyId });
  if (error) throw new Error(error.message);
}

export async function leaveWatchPartyRpc(partyId: string, roomId: string): Promise<void> {
  if (isBackendConfigured) {
    await apiRequest(`/api/watch-parties/${encodeURIComponent(partyId)}/leave`, {
      method: 'POST',
    });
    return;
  }

  const supabase = getSupabaseClient();
  if (!supabase) return;
  const { data: userRes } = await supabase.auth.getUser();
  if (!userRes?.user) return;
  const { error } = await supabase
    .from('room_members')
    .delete()
    .eq('room_id', roomId)
    .eq('user_id', userRes.user.id);
  if (error) throw new Error(error.message);
}

export async function fetchWatchPartyDetail(partyId: string): Promise<WatchPartyDetailData> {
  if (!partyId || partyId.startsWith('demo-')) {
    if (!allowDemoMode) {
      throw new Error('Demo Watch Parties are only available in local Demo Mode.');
    }
    return mapSampleWatchParty(partyId);
  }

  if (isBackendConfigured) {
    const [meRes, detail] = await Promise.all([
      apiRequest<{ user: { id: string } }>('/api/auth/me').catch(() => null),
      apiRequest<{
        party: WatchParty;
        members: RoomMemberDetail[];
        currentUserRole: RoomRole | null;
        isMember: boolean;
      }>(`/api/watch-parties/${encodeURIComponent(partyId)}`),
    ]);
    return {
      party: detail.party,
      members: detail.members,
      currentUserId: meRes?.user.id ?? null,
      currentUserRole: detail.currentUserRole,
      isMember: detail.isMember,
      source: 'supabase',
    };
  }

  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase backend is not configured.');
  }

  const { data: userRes } = await supabase.auth.getUser();
  const currentUserId = userRes?.user?.id ?? null;

  const { data: row, error } = await supabase
    .from('watch_parties')
    .select(
      'id, room_id, host_id, title, youtube_video_id, invite_code, is_public, is_active, playback_status, playback_position, server_timestamp, updated_by, state_version, created_at'
    )
    .eq('id', partyId)
    .maybeSingle();

  if (error || !row) {
    throw new Error('Watch Party not found or you do not have access.');
  }

  const roomId = String(row.room_id);
  const { data: memberRows } = await supabase
    .from('room_members')
    .select('id, room_id, user_id, role, joined_at')
    .eq('room_id', roomId)
    .order('joined_at', { ascending: true });

  const userIds = Array.from(
    new Set([String(row.host_id), ...(memberRows ?? []).map((m) => String(m.user_id))])
  );

  const { data: profileRows } =
    userIds.length > 0
      ? await supabase.from('profiles').select('id, username, display_name, avatar_url').in('id', userIds)
      : { data: [] as Record<string, unknown>[] };

  const profileMap = new Map<string, { displayName: string; username: string; avatarUrl: string | null }>();
  for (const p of profileRows ?? []) {
    const rec = p as Record<string, unknown>;
    profileMap.set(String(rec.id), {
      displayName: String(rec.display_name ?? rec.username ?? 'Viewer'),
      username: String(rec.username ?? 'viewer'),
      avatarUrl: rec.avatar_url ? String(rec.avatar_url) : null,
    });
  }

  const members: RoomMemberDetail[] = (memberRows ?? []).map((m) => {
    const uid = String(m.user_id);
    const prof = profileMap.get(uid);
    return {
      id: String(m.id),
      roomId: String(m.room_id),
      userId: uid,
      displayName: prof?.displayName ?? 'Viewer',
      username: prof?.username ?? 'viewer',
      avatarUrl: prof?.avatarUrl ?? null,
      role: (m.role as RoomRole) ?? 'listener',
      joinedAt: String(m.joined_at),
      isOnline: false,
    };
  });

  const myMember = members.find((m) => m.userId === currentUserId);
  const hostProf = profileMap.get(String(row.host_id));

  const party: WatchParty = {
    id: String(row.id),
    roomId,
    title: String(row.title),
    hostId: String(row.host_id),
    hostName: hostProf?.displayName ?? 'Host',
    inviteCode: String(row.invite_code),
    youtubeVideoId: String(row.youtube_video_id),
    isPublic: Boolean(row.is_public),
    isActive: Boolean(row.is_active),
    playbackStatus: (row.playback_status as PlaybackStatus) ?? 'paused',
    playbackPosition: Number(row.playback_position ?? 0),
    serverTimestamp: String(row.server_timestamp),
    updatedBy: row.updated_by ? String(row.updated_by) : null,
    version: Number(row.state_version ?? 1),
    viewerCount: members.length,
    createdAt: String(row.created_at),
  };

  return {
    party,
    members,
    currentUserId,
    currentUserRole:
      myMember?.role ?? (currentUserId && party.hostId === currentUserId ? 'host' : null),
    isMember: Boolean(myMember),
    source: 'supabase',
  };
}
