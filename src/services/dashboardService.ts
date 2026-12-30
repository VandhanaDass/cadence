import { apiRequest, getAccessToken } from '@/lib/apiClient';
import { getSupabaseClient } from '@/lib/supabase';
import { isBackendConfigured, isSupabaseConfigured } from '@/lib/env';
import type { FriendActivityItem, SamplePlaylist, SampleRoom } from '@/data/mockUiData';
import {
  fetchDiscoveryCatalogue,
} from '@/services/tracksService';
import type { ArtistSummary, GenreSummary } from '@/services/musicProvider';
import type { PlayerTrack } from '@/types';

export type DataSourceKind = 'supabase' | 'sample';

export interface DashboardProfile {
  id: string | null;
  displayName: string;
  username: string;
  avatarUrl: string | null;
  favoriteGenres: string[];
  source: DataSourceKind;
}

export interface DashboardData {
  profile: DashboardProfile;
  authState: 'authenticated' | 'signed_out' | 'unconfigured';
  showListeningActivity: boolean;
  recentlyPlayed: { items: PlayerTrack[]; source: DataSourceKind; isRealHistory: boolean };
  recommended: { items: PlayerTrack[]; source: DataSourceKind; label: string };
  popularArtists: { items: ArtistSummary[]; source: DataSourceKind };
  popularGenres: { items: GenreSummary[]; source: DataSourceKind };
  popularPlaylists: { items: SamplePlaylist[]; source: DataSourceKind };
  activeRooms: { items: SampleRoom[]; source: DataSourceKind; isLiveBackend: boolean };
  friendsActivity: { items: FriendActivityItem[]; source: DataSourceKind; isLiveBackend: boolean };
}

function formatDuration(seconds: number): string {
  const safe = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0;
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

const ACCENT_PAIRS: Array<[string, string]> = [
  ['#7c3aed', '#38bdf8'],
  ['#4f46e5', '#c084fc'],
  ['#0284c7', '#6366f1'],
  ['#9333ea', '#2563eb'],
];

function mapDbTrack(row: Record<string, unknown>, index: number): PlayerTrack {
  const [from, to] = ACCENT_PAIRS[index % ACCENT_PAIRS.length];
  const durationSeconds = Number(row.duration_seconds ?? 180);
  const ytId = row.youtube_video_id ? String(row.youtube_video_id) : undefined;
  const isYt = row.provider === 'youtube' || Boolean(ytId);
  const watchUrl = ytId ? `https://www.youtube.com/watch?v=${encodeURIComponent(ytId)}` : undefined;
  return {
    id: String(row.id ?? `db-trk-${index}`),
    title: String(row.title ?? 'Untitled Track'),
    artist: String(row.artist_name ?? row.artist ?? 'Unknown Artist'),
    album: String(row.album ?? (isYt ? 'YouTube Music' : 'Single')),
    genre: String(row.genre ?? (isYt ? 'YouTube Music' : 'Music')),
    duration: formatDuration(durationSeconds),
    durationSeconds,
    bpm: isYt ? 0 : Number(row.bpm ?? 100),
    artworkUrl: row.artwork_url ? String(row.artwork_url) : null,
    audioUrl: row.audio_url ? String(row.audio_url) : watchUrl ?? '',
    gradientFrom: from,
    gradientTo: to,
    isFavorite: false,
    sourceNote: String(row.source_info ?? (isYt ? 'Official YouTube IFrame Player' : 'Supabase Catalogue')),
    provider: isYt ? 'youtube' : 'html5',
    youtubeVideoId: ytId,
    youtubeUrl: watchUrl,
    embeddable: row.embeddable !== undefined ? Boolean(row.embeddable) : true,
  };
}

/**
 * Loads Home Dashboard data transparently.
 * - Uses real Supabase records for profile, privacy settings, listening_history, tracks, playlists, and rooms when configured.
 * - Never fabricates live listener counts, fake online friends, or fake playback history when no real data exists.
 */
export async function fetchHomeDashboardData(): Promise<DashboardData> {
  const catalogue = await fetchDiscoveryCatalogue();
  const catalogueSource: DataSourceKind = catalogue.source === 'supabase' ? 'supabase' : 'sample';

  const basePlaylists: SamplePlaylist[] = catalogue.playlists.map((p) => ({
    id: p.id,
    name: p.name,
    description: p.description,
    trackCount: p.trackCount,
    totalDuration: p.subtitleRight ?? 'Curation',
    isPublic: p.isPublic,
    gradientFrom: p.gradientFrom,
    gradientTo: p.gradientTo,
    updatedAt: p.subtitleRight ?? 'Demo Curation',
  }));

  const fallback: DashboardData = {
    profile: {
      id: null,
      displayName: 'Listener',
      username: 'guest',
      avatarUrl: null,
      favoriteGenres: [],
      source: 'sample',
    },
    authState: isSupabaseConfigured ? 'signed_out' : 'unconfigured',
    showListeningActivity: true,
    recentlyPlayed: { items: [], source: 'sample', isRealHistory: false },
    recommended: {
      items: catalogue.tracks.slice(0, 6).map((t) => ({ ...t, album: t.album ?? 'Catalogue' })),
      source: catalogueSource,
      label: catalogue.source === 'supabase' ? 'Catalogue Picks' : 'Demo Audio Selection',
    },
    popularArtists: { items: catalogue.artists.slice(0, 6), source: catalogueSource },
    popularGenres: { items: catalogue.genres, source: catalogueSource },
    popularPlaylists: { items: basePlaylists.slice(0, 6), source: catalogueSource },
    activeRooms: { items: [], source: 'sample', isLiveBackend: false },
    friendsActivity: { items: [], source: 'sample', isLiveBackend: false },
  };

  if (isBackendConfigured) {
    let profile = fallback.profile;
    let authState: DashboardData['authState'] = 'signed_out';
    let showListeningActivity = true;
    let recentlyPlayed = fallback.recentlyPlayed;
    let activeRooms = fallback.activeRooms;

    if (getAccessToken()) {
      try {
        const [meRes, snapRes] = await Promise.all([
          apiRequest<{
            user: {
              id: string;
              email: string;
              profile: {
                id: string;
                displayName: string;
                username: string;
                avatarUrl: string | null;
                favoriteGenres: string[];
              };
              settings: { showListeningActivity: boolean };
            };
          }>('/api/auth/me'),
          apiRequest<{ recentHistoryIds: string[] }>('/api/library/snapshot').catch(() => ({
            recentHistoryIds: [],
          })),
        ]);
        authState = 'authenticated';
        profile = {
          id: meRes.user.profile.id,
          displayName: meRes.user.profile.displayName,
          username: meRes.user.profile.username,
          avatarUrl: meRes.user.profile.avatarUrl,
          favoriteGenres: meRes.user.profile.favoriteGenres ?? [],
          source: 'supabase',
        };
        showListeningActivity = meRes.user.settings.showListeningActivity;
        if (snapRes.recentHistoryIds.length > 0) {
          const trackMap = new Map(catalogue.tracks.map((t) => [t.id, t]));
          const items = snapRes.recentHistoryIds
            .map((id) => trackMap.get(id))
            .filter((t): t is PlayerTrack => Boolean(t))
            .slice(0, 6);
          if (items.length > 0) {
            recentlyPlayed = { items, source: 'supabase', isRealHistory: true };
          }
        }
      } catch {
        // Keep signed_out fallback
      }
    }

    try {
      const roomsRes = await apiRequest<{
        rooms: Array<{
          id: string;
          name: string;
          description: string;
          currentTrackTitle: string;
          currentTrackArtist: string;
          participantCount: number | null;
          maxMembers: number;
          playbackStatus: string;
          isPublic: boolean;
          inviteCode: string;
          gradientFrom: string;
          gradientTo: string;
        }>;
      }>('/api/rooms/public', { auth: false });
      if (roomsRes.rooms.length > 0) {
        activeRooms = {
          items: roomsRes.rooms.slice(0, 4).map((r) => ({
            id: r.id,
            name: r.name,
            description: r.description,
            hostName: 'Host',
            hostInitials: 'HS',
            currentTrack: r.currentTrackTitle,
            currentArtist: r.currentTrackArtist,
            genre: 'Public Room',
            participantCount: r.participantCount,
            capacity: r.maxMembers,
            status: r.playbackStatus === 'playing' ? 'live' : 'paused',
            isPublic: r.isPublic,
            inviteCode: r.inviteCode,
            gradientFrom: r.gradientFrom,
            gradientTo: r.gradientTo,
          })),
          source: 'supabase',
          isLiveBackend: true,
        };
      }
    } catch {
      // Ignore rooms fetch failure
    }

    return {
      ...fallback,
      profile,
      authState,
      showListeningActivity,
      recentlyPlayed,
      activeRooms,
    };
  }

  const supabase = getSupabaseClient();
  if (!supabase) {
    return fallback;
  }

  let profile = fallback.profile;
  let authState: DashboardData['authState'] = 'signed_out';
  let showListeningActivity = true;
  let recentlyPlayed = fallback.recentlyPlayed;

  try {
    const { data: userData } = await supabase.auth.getUser();
    const user = userData?.user;
    if (user) {
      authState = 'authenticated';
      const [profileRes, settingsRes, historyRes] = await Promise.all([
        supabase
          .from('profiles')
          .select('id, display_name, username, avatar_url, favorite_genres')
          .eq('id', user.id)
          .maybeSingle(),
        supabase
          .from('user_settings')
          .select('show_listening_activity')
          .eq('user_id', user.id)
          .maybeSingle(),
        supabase
          .from('listening_history')
          .select(
            'track_id, played_at, tracks(id, title, artist_name, artwork_url, audio_url, duration_seconds, genre, source_info, provider, youtube_video_id, embeddable)'
          )
          .eq('user_id', user.id)
          .order('played_at', { ascending: false })
          .limit(6),
      ]);

      if (!profileRes.error && profileRes.data) {
        const rec = profileRes.data as Record<string, unknown>;
        profile = {
          id: String(rec.id),
          displayName: String(
            rec.display_name || rec.username || user.email?.split('@')[0] || 'Listener'
          ),
          username: String(rec.username || user.email?.split('@')[0] || 'member'),
          avatarUrl: rec.avatar_url ? String(rec.avatar_url) : null,
          favoriteGenres: Array.isArray(rec.favorite_genres)
            ? rec.favorite_genres.map((g) => String(g))
            : [],
          source: 'supabase',
        };
      } else {
        profile = {
          id: user.id,
          displayName: String(
            user.user_metadata?.display_name ||
              user.user_metadata?.full_name ||
              user.email?.split('@')[0] ||
              'Listener'
          ),
          username: String(user.user_metadata?.username || user.email?.split('@')[0] || 'member'),
          avatarUrl: null,
          favoriteGenres: [],
          source: 'supabase',
        };
      }

      if (!settingsRes.error && settingsRes.data) {
        showListeningActivity = Boolean(
          (settingsRes.data as Record<string, unknown>).show_listening_activity ?? true
        );
      }

      if (!historyRes.error && historyRes.data && historyRes.data.length > 0) {
        const seenIds = new Set<string>();
        const mappedHistory: PlayerTrack[] = [];
        historyRes.data.forEach((entry, idx) => {
          const trackObj = (entry as Record<string, unknown>).tracks as
            | Record<string, unknown>
            | null
            | undefined;
          if (!trackObj?.id) return;
          const id = String(trackObj.id);
          if (seenIds.has(id)) return;
          seenIds.add(id);
          mappedHistory.push(mapDbTrack(trackObj, idx));
        });
        if (mappedHistory.length > 0) {
          recentlyPlayed = {
            items: mappedHistory,
            source: 'supabase',
            isRealHistory: true,
          };
        }
      }
    }
  } catch {
    // Keep signed_out fallback cleanly
  }

  // Only populate Active Listening Rooms from real Supabase rows & real room_state — never fabricate status or listener counts.
  let activeRooms = fallback.activeRooms;
  try {
    const { data: roomRows, error: roomErr } = await supabase
      .from('rooms')
      .select('id, name, description, is_public, invite_code, max_members')
      .eq('is_public', true)
      .eq('is_active', true)
      .eq('room_type', 'audio')
      .order('created_at', { ascending: false })
      .limit(4);

    if (!roomErr && roomRows && roomRows.length > 0) {
      const roomIds = roomRows.map((r) => String(r.id));
      const { data: userData } = await supabase.auth.getUser();
      const authedId = userData?.user?.id ?? null;

      const [stateRes, membersRes] = await Promise.all([
        supabase
          .from('room_state')
          .select('room_id, playback_status, current_track_id, tracks(title, artist_name)')
          .in('room_id', roomIds),
        authedId
          ? supabase.from('room_members').select('room_id').in('room_id', roomIds)
          : Promise.resolve({ data: [] as Record<string, unknown>[] }),
      ]);

      const stateMap = new Map<
        string,
        { isPlaying: boolean; trackTitle: string; trackArtist: string }
      >();
      for (const s of stateRes.data ?? []) {
        const rec = s as Record<string, unknown>;
        const trackRel = rec.tracks as { title?: string; artist_name?: string } | null;
        const hasTrack = Boolean(trackRel?.title);
        stateMap.set(String(rec.room_id), {
          isPlaying: hasTrack && rec.playback_status === 'playing',
          trackTitle: trackRel?.title ?? 'No track currently playing',
          trackArtist: trackRel?.artist_name ?? 'Open room to add music',
        });
      }

      const countMap = new Map<string, number>();
      for (const m of membersRes.data ?? []) {
        const rid = String((m as Record<string, unknown>).room_id);
        countMap.set(rid, (countMap.get(rid) ?? 0) + 1);
      }

      activeRooms = {
        items: roomRows.map((row, idx) => {
          const rec = row as Record<string, unknown>;
          const rid = String(rec.id);
          const [from, to] = ACCENT_PAIRS[idx % ACCENT_PAIRS.length];
          const rState = stateMap.get(rid);
          return {
            id: rid,
            name: String(rec.name ?? 'Listening Room'),
            description: String(rec.description ?? 'Public listening session'),
            hostName: 'Host',
            hostInitials: 'HS',
            currentTrack: rState?.trackTitle ?? 'No track currently playing',
            currentArtist: rState?.trackArtist ?? 'Open room to add music',
            genre: 'Public Room',
            participantCount: countMap.has(rid) ? countMap.get(rid)! : null,
            capacity: Number(rec.max_members ?? 50),
            status: rState?.isPlaying ? 'live' : 'paused',
            isPublic: Boolean(rec.is_public),
            inviteCode: String(rec.invite_code ?? 'ROOM'),
            gradientFrom: from,
            gradientTo: to,
          };
        }),
        source: 'supabase',
        isLiveBackend: true,
      };
    }
  } catch {
    // Table not available yet
  }

  return {
    ...fallback,
    profile,
    authState,
    showListeningActivity,
    recentlyPlayed,
    activeRooms,
  };
}
