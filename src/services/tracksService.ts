import { apiRequest, getAccessToken } from '@/lib/apiClient';
import { allowDemoMode, isBackendConfigured, isSupabaseConfigured } from '@/lib/env';
import { getSupabaseClient } from '@/lib/supabase';
import { SAMPLE_TRACKS } from '@/data/mockUiData';
import { appendDemoListeningHistory } from '@/services/libraryService';
import { ensureTrackUuidInSupabase, isUuidString } from '@/services/roomSyncService';
import type { PlayerTrack } from '@/types';
import {
  getActiveMusicProvider,
  type ArtistSummary,
  type DiscoveryCatalogueData,
  type GenreSummary,
} from '@/services/musicProvider';
import type { PlaylistCardModel } from '@/components/ui/PlaylistCard';

export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export interface TracksFetchResult {
  tracks: PlayerTrack[];
  source: 'supabase' | 'sample';
}

const CACHE_TTL_MS = 30_000;
let cachedCatalogue: { data: DiscoveryCatalogueData; fetchedAt: number } | null = null;

export function invalidateTracksCache(): void {
  cachedCatalogue = null;
}

/**
 * Fetches full discovery catalogue (tracks, artists, genres, public playlists)
 * via the active MusicMetadataProvider with a lightweight in-memory cache.
 */
export async function fetchDiscoveryCatalogue(forceRefresh = false): Promise<DiscoveryCatalogueData> {
  if (!forceRefresh && cachedCatalogue && Date.now() - cachedCatalogue.fetchedAt < CACHE_TTL_MS) {
    return cachedCatalogue.data;
  }

  const provider = getActiveMusicProvider();
  const data = await provider.loadCatalogue();
  cachedCatalogue = { data, fetchedAt: Date.now() };
  return data;
}

export interface DiscoverySearchResults {
  tracks: PlayerTrack[];
  artists: ArtistSummary[];
  playlists: PlaylistCardModel[];
  genres: GenreSummary[];
  totalMatches: number;
}

/**
 * Filters tracks, artists, playlists, and genres consistently for Music Discovery & Search.
 */
export function filterDiscoveryCatalogue(
  catalogue: DiscoveryCatalogueData,
  options: {
    query?: string;
    genre?: string;
    sortBy?: 'newest' | 'title' | 'artist';
  }
): DiscoverySearchResults {
  const q = (options.query ?? '').trim().toLowerCase();
  const selectedGenre = options.genre ?? 'All';
  const sortBy = options.sortBy ?? 'newest';

  const matchingTracks = catalogue.tracks.filter((track) => {
    const matchesGenre = selectedGenre === 'All' || track.genre === selectedGenre;
    const matchesQuery =
      !q ||
      track.title.toLowerCase().includes(q) ||
      track.artist.toLowerCase().includes(q) ||
      track.album.toLowerCase().includes(q) ||
      track.genre.toLowerCase().includes(q);
    return matchesGenre && matchesQuery;
  });

  const sortedTracks =
    sortBy === 'title'
      ? [...matchingTracks].sort((a, b) => a.title.localeCompare(b.title))
      : sortBy === 'artist'
        ? [...matchingTracks].sort((a, b) => a.artist.localeCompare(b.artist))
        : matchingTracks;

  const matchingArtists = catalogue.artists.filter((artist) => {
    const matchesGenre = selectedGenre === 'All' || artist.primaryGenre === selectedGenre;
    const matchesQuery =
      !q ||
      artist.name.toLowerCase().includes(q) ||
      artist.primaryGenre.toLowerCase().includes(q) ||
      artist.bio.toLowerCase().includes(q);
    return matchesGenre && matchesQuery;
  });

  const matchingPlaylists = catalogue.playlists.filter((pl) => {
    const matchesQuery =
      !q ||
      pl.name.toLowerCase().includes(q) ||
      pl.description.toLowerCase().includes(q);
    return matchesQuery;
  });

  const matchingGenres = catalogue.genres.filter((g) => {
    const matchesGenre = selectedGenre === 'All' || g.name === selectedGenre;
    const matchesQuery = !q || g.name.toLowerCase().includes(q);
    return matchesGenre && matchesQuery;
  });

  return {
    tracks: sortedTracks,
    artists: matchingArtists,
    playlists: matchingPlaylists,
    genres: matchingGenres,
    totalMatches:
      sortedTracks.length +
      matchingArtists.length +
      matchingPlaylists.length +
      matchingGenres.length,
  };
}

/**
 * Fetches playable tracks from the active MusicMetadataProvider.
 * Falls back cleanly to self-created sample tracks when unconfigured or empty.
 */
export async function fetchAvailableTracks(): Promise<TracksFetchResult> {
  try {
    const catalogue = await fetchDiscoveryCatalogue();
    if (catalogue.source === 'supabase') {
      return { tracks: catalogue.tracks, source: 'supabase' };
    }
    if (catalogue.tracks.length === 0 && allowDemoMode) {
      return { tracks: SAMPLE_TRACKS, source: 'sample' };
    }
    return {
      tracks: catalogue.tracks,
      source: 'sample',
    };
  } catch (err) {
    if (!allowDemoMode || isSupabaseConfigured) {
      throw err instanceof Error ? err : new Error('Unable to load tracks from Supabase.');
    }
    return { tracks: SAMPLE_TRACKS, source: 'sample' };
  }
}

const HISTORY_COOLDOWN_MS = 15_000;
const lastRecordedByTrack = new Map<string, number>();

export function resetListeningHistoryCooldown(): void {
  lastRecordedByTrack.clear();
}

/**
 * Records a listening history entry ONLY when a user is authenticated
 * and the `listening_history` table exists. Deduplicates rapid repeat triggers.
 */
export async function recordListeningHistory(
  trackId: string,
  track?: PlayerTrack
): Promise<void> {
  if (!trackId) return;
  const now = Date.now();
  const prevMs = lastRecordedByTrack.get(trackId);
  if (prevMs !== undefined && now - prevMs < HISTORY_COOLDOWN_MS) {
    return;
  }
  lastRecordedByTrack.set(trackId, now);

  const emitHistoryEvent = (recordedId: string) => {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('cadence:history-updated', { detail: { trackId: recordedId } })
      );
    }
  };

  if (isBackendConfigured) {
    if (!getAccessToken()) return;
    try {
      let persistedTrackId = trackId;
      if (!isUuidString(persistedTrackId)) {
        if (track && (track.provider === 'youtube' || track.youtubeVideoId || trackId.startsWith('yt:'))) {
          persistedTrackId = await ensureTrackUuidInSupabase(track);
        } else {
          return;
        }
      }
      await apiRequest('/api/library/history', {
        method: 'POST',
        body: { trackId: persistedTrackId },
      });
      emitHistoryEvent(persistedTrackId);
    } catch {
      // Non-blocking
    }
    return;
  }

  const supabase = getSupabaseClient();
  if (!supabase) {
    if (!allowDemoMode || isSupabaseConfigured) {
      return;
    }
    appendDemoListeningHistory(trackId);
    emitHistoryEvent(trackId);
    return;
  }

  try {
    const { data: authData } = await supabase.auth.getUser();
    const user = authData?.user;
    if (!user) {
      if (isSupabaseConfigured || !allowDemoMode) {
        return;
      }
      appendDemoListeningHistory(trackId);
      emitHistoryEvent(trackId);
      return;
    }

    let persistedTrackId = trackId;
    if (!isUuidString(persistedTrackId)) {
      if (track && (track.provider === 'youtube' || track.youtubeVideoId || trackId.startsWith('yt:'))) {
        persistedTrackId = await ensureTrackUuidInSupabase(track);
      } else {
        return;
      }
    }

    const { error } = await supabase.from('listening_history').insert({
      user_id: user.id,
      track_id: persistedTrackId,
      played_at: new Date(now).toISOString(),
    });
    if (!error) {
      emitHistoryEvent(persistedTrackId);
    }
  } catch {
    // Non-blocking: listening_history or RPC may not be provisioned yet
  }
}
