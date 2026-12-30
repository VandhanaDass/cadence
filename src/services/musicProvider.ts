import { apiRequest } from '@/lib/apiClient';
import { SAMPLE_PLAYLISTS, SAMPLE_TRACKS } from '@/data/mockUiData';
import { allowDemoMode, isBackendConfigured, isSupabaseConfigured } from '@/lib/env';
import { getSupabaseClient } from '@/lib/supabase';
import type { PlayerTrack } from '@/types';
import type { PlaylistCardModel } from '@/components/ui/PlaylistCard';

export interface ArtistSummary {
  id: string;
  name: string;
  bio: string;
  primaryGenre: string;
  imageUrl: string | null;
  gradientFrom: string;
  gradientTo: string;
  trackCount: number;
  isDemo: boolean;
}

export interface GenreSummary {
  id: string;
  name: string;
  slug: string;
  trackCount: number;
  gradientFrom: string;
  gradientTo: string;
  isDemo: boolean;
}

export interface DiscoveryCatalogueData {
  tracks: PlayerTrack[];
  trendingTracks: PlayerTrack[];
  newReleases: PlayerTrack[];
  artists: ArtistSummary[];
  playlists: PlaylistCardModel[];
  genres: GenreSummary[];
  source: 'supabase' | 'demo';
  providerLabel: string;
  hasRealTrendingMetrics: boolean;
}

export interface MusicMetadataProvider {
  readonly id: string;
  readonly label: string;
  readonly isDemo: boolean;
  loadCatalogue: () => Promise<DiscoveryCatalogueData>;
}

const ACCENT_PAIRS: Array<[string, string]> = [
  ['#7c3aed', '#38bdf8'],
  ['#4f46e5', '#c084fc'],
  ['#0284c7', '#6366f1'],
  ['#9333ea', '#2563eb'],
  ['#db2777', '#7c3aed'],
  ['#0ea5e9', '#8b5cf6'],
];

function slugifyGenre(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

function formatSeconds(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
  const total = Math.floor(seconds);
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

export function deriveArtistsFromTracks(
  tracks: PlayerTrack[],
  isDemo: boolean
): ArtistSummary[] {
  const byArtist = new Map<string, ArtistSummary>();
  tracks.forEach((track, idx) => {
    const existing = byArtist.get(track.artist);
    if (existing) {
      existing.trackCount += 1;
      return;
    }
    const [from, to] = ACCENT_PAIRS[idx % ACCENT_PAIRS.length];
    byArtist.set(track.artist, {
      id: `artist-${idx + 1}-${slugifyGenre(track.artist)}`,
      name: track.artist,
      bio: `${track.genre} artist featured in ${track.album}.`,
      primaryGenre: track.genre,
      imageUrl: track.artworkUrl ?? null,
      gradientFrom: track.gradientFrom || from,
      gradientTo: track.gradientTo || to,
      trackCount: 1,
      isDemo,
    });
  });
  return Array.from(byArtist.values());
}

export function deriveGenresFromTracks(
  tracks: PlayerTrack[],
  isDemo: boolean
): GenreSummary[] {
  const counts = new Map<string, number>();
  for (const track of tracks) {
    counts.set(track.genre, (counts.get(track.genre) ?? 0) + 1);
  }
  return Array.from(counts.entries()).map(([name, trackCount], idx) => {
    const [gradientFrom, gradientTo] = ACCENT_PAIRS[idx % ACCENT_PAIRS.length];
    return {
      id: `genre-${slugifyGenre(name)}`,
      name,
      slug: slugifyGenre(name),
      trackCount,
      gradientFrom,
      gradientTo,
      isDemo,
    };
  });
}

export const demoMusicProvider: MusicMetadataProvider = {
  id: 'demo-synth-catalogue',
  label: 'Demo Catalogue (Self-Created Sample Audio)',
  isDemo: true,
  async loadCatalogue(): Promise<DiscoveryCatalogueData> {
    const tracks: PlayerTrack[] = SAMPLE_TRACKS.map((t) => ({ ...t }));
    const artists = deriveArtistsFromTracks(tracks, true);
    const genres = deriveGenresFromTracks(tracks, true);
    const playlists: PlaylistCardModel[] = SAMPLE_PLAYLISTS.map((p) => ({
      id: p.id,
      name: p.name,
      description: p.description,
      trackCount: 0,
      isPublic: p.isPublic,
      gradientFrom: p.gradientFrom,
      gradientTo: p.gradientTo,
      creatorName: 'Cadence Demo Curation',
      subtitleRight: p.updatedAt,
    }));

    return {
      tracks,
      trendingTracks: tracks.slice(0, 3),
      newReleases: [...tracks].reverse().slice(0, 3),
      artists,
      playlists,
      genres,
      source: 'demo',
      providerLabel: 'Demo Catalogue (No external music API configured)',
      hasRealTrendingMetrics: false,
    };
  },
};

export const supabaseMusicProvider: MusicMetadataProvider = {
  id: 'supabase-catalogue',
  label: 'Supabase Music Catalogue',
  isDemo: false,
  async loadCatalogue(): Promise<DiscoveryCatalogueData> {
    const supabase = getSupabaseClient();
    if (!supabase || !isSupabaseConfigured) {
      return demoMusicProvider.loadCatalogue();
    }

    try {
      const tracksSelectExtended =
        'id, title, artist_name, artwork_url, audio_url, duration_seconds, genre, source_info, provider, youtube_video_id, embeddable, created_at';
      const tracksSelectBase =
        'id, title, artist_name, artwork_url, audio_url, duration_seconds, genre, source_info, created_at';

      const [initialTracksRes, artistsRes, genresRes, playlistsRes] = await Promise.all([
        supabase
          .from('tracks')
          .select(tracksSelectExtended)
          .eq('provider', 'html5')
          .order('created_at', { ascending: false })
          .limit(50),
        supabase.from('artists').select('id, name, bio, image_url').limit(24),
        supabase.from('genres').select('id, name, slug').limit(24),
        supabase
          .from('playlists')
          .select('id, name, description, cover_url, is_public, created_at')
          .eq('is_public', true)
          .order('updated_at', { ascending: false })
          .limit(12),
      ]);

      let tracksRes = initialTracksRes;
      if (tracksRes.error) {
        const retry = await supabase
          .from('tracks')
          .select(tracksSelectBase)
          .order('created_at', { ascending: false })
          .limit(50);
        if (!retry.error) {
          tracksRes = retry as typeof initialTracksRes;
        }
      }

      if (tracksRes.error) {
        throw new Error(tracksRes.error.message);
      }

      const rawTracks = (tracksRes.data ?? []).filter((row) => {
        const rec = row as Record<string, unknown>;
        return rec.provider !== 'youtube' && !rec.youtube_video_id;
      });
      if (rawTracks.length === 0) {
        return {
          tracks: [],
          trendingTracks: [],
          newReleases: [],
          artists: [],
          playlists: [],
          genres: [],
          source: 'supabase',
          providerLabel: 'Supabase Music Catalogue',
          hasRealTrendingMetrics: false,
        };
      }

      const tracks: PlayerTrack[] = rawTracks.map((row, idx) => {
        const rec = row as Record<string, unknown>;
        const [from, to] = ACCENT_PAIRS[idx % ACCENT_PAIRS.length];
        const durationSeconds = Number(rec.duration_seconds ?? 0);
        const ytId = rec.youtube_video_id ? String(rec.youtube_video_id) : undefined;
        const isYt = rec.provider === 'youtube' || Boolean(ytId);
        const watchUrl = ytId ? `https://www.youtube.com/watch?v=${encodeURIComponent(ytId)}` : undefined;
        return {
          id: String(rec.id),
          title: String(rec.title ?? 'Untitled Track'),
          artist: String(rec.artist_name ?? 'Unknown Artist'),
          album: isYt ? 'YouTube Music' : 'Catalogue',
          genre: String(rec.genre ?? (isYt ? 'YouTube Music' : 'Music')),
          durationSeconds,
          duration: formatSeconds(durationSeconds),
          bpm: isYt ? 0 : 100,
          artworkUrl: rec.artwork_url ? String(rec.artwork_url) : null,
          audioUrl: rec.audio_url ? String(rec.audio_url) : watchUrl ?? '',
          gradientFrom: from,
          gradientTo: to,
          sourceNote: String(
            rec.source_info ?? (isYt ? 'Official YouTube IFrame Player' : 'Supabase Catalogue')
          ),
          isFavorite: false,
          provider: isYt ? 'youtube' : 'html5',
          youtubeVideoId: ytId,
          youtubeUrl: watchUrl,
          embeddable: rec.embeddable !== undefined ? Boolean(rec.embeddable) : true,
        };
      });

      const derivedArtists = deriveArtistsFromTracks(tracks, false);
      const artists: ArtistSummary[] =
        !artistsRes.error && artistsRes.data && artistsRes.data.length > 0
          ? artistsRes.data.map((row, idx) => {
              const rec = row as Record<string, unknown>;
              const name = String(rec.name ?? 'Artist');
              const matchingTracks = tracks.filter((t) => t.artist === name);
              const [from, to] = ACCENT_PAIRS[idx % ACCENT_PAIRS.length];
              return {
                id: String(rec.id),
                name,
                bio: String(rec.bio ?? 'Cadence catalogue artist'),
                primaryGenre: matchingTracks[0]?.genre ?? 'Music',
                imageUrl: rec.image_url ? String(rec.image_url) : null,
                gradientFrom: from,
                gradientTo: to,
                trackCount: matchingTracks.length,
                isDemo: false,
              };
            })
          : derivedArtists;

      const derivedGenres = deriveGenresFromTracks(tracks, false);
      const genres: GenreSummary[] =
        !genresRes.error && genresRes.data && genresRes.data.length > 0
          ? genresRes.data.map((row, idx) => {
              const rec = row as Record<string, unknown>;
              const name = String(rec.name ?? 'Music');
              const [gradientFrom, gradientTo] = ACCENT_PAIRS[idx % ACCENT_PAIRS.length];
              return {
                id: String(rec.id),
                name,
                slug: String(rec.slug ?? slugifyGenre(name)),
                trackCount: tracks.filter((t) => t.genre.toLowerCase() === name.toLowerCase()).length,
                gradientFrom,
                gradientTo,
                isDemo: false,
              };
            })
          : derivedGenres;

      const playlists: PlaylistCardModel[] =
        !playlistsRes.error && playlistsRes.data
          ? playlistsRes.data.map((row, idx) => {
              const rec = row as Record<string, unknown>;
              const [gradientFrom, gradientTo] = ACCENT_PAIRS[idx % ACCENT_PAIRS.length];
              return {
                id: String(rec.id),
                name: String(rec.name ?? 'Public Playlist'),
                description: String(rec.description ?? 'Community playlist'),
                trackCount: 0,
                isPublic: Boolean(rec.is_public),
                coverUrl: rec.cover_url ? String(rec.cover_url) : null,
                gradientFrom,
                gradientTo,
                creatorName: 'Community',
                subtitleRight: 'Supabase',
              };
            })
          : [];

      return {
        tracks,
        trendingTracks: tracks.slice(0, 3),
        newReleases: tracks.slice(0, 6),
        artists,
        playlists,
        genres,
        source: 'supabase',
        providerLabel: 'Supabase Music Catalogue',
        hasRealTrendingMetrics: false,
      };
    } catch (err) {
      if (!allowDemoMode || isSupabaseConfigured) {
        throw err instanceof Error ? err : new Error('Failed to load Supabase music catalogue.');
      }
      return demoMusicProvider.loadCatalogue();
    }
  },
};

export const backendMusicProvider: MusicMetadataProvider = {
  id: 'mongodb-catalogue',
  label: 'MongoDB Music Catalogue',
  isDemo: false,
  async loadCatalogue(): Promise<DiscoveryCatalogueData> {
    try {
      const [tracksRes, playlistsRes] = await Promise.all([
        apiRequest<{ tracks: Array<PlayerTrack & { provider?: string }> }>('/api/tracks', {
          auth: false,
        }),
        apiRequest<{
          playlists: Array<{
            id: string;
            name: string;
            description: string;
            coverUrl: string | null;
            isPublic: boolean;
            trackIds: string[];
            gradientFrom: string;
            gradientTo: string;
            creatorName: string;
          }>;
        }>('/api/playlists').catch(() => ({ playlists: [] })),
      ]);

      const tracks = (tracksRes.tracks ?? [])
        .filter((t) => t.provider !== 'youtube' && !t.youtubeVideoId)
        .map((t) => ({
          ...t,
          duration: t.duration || formatSeconds(t.durationSeconds ?? 0),
          sourceNote: t.sourceNote || 'MongoDB Catalogue',
        }));

      const artists = deriveArtistsFromTracks(tracks, false);
      const genres = deriveGenresFromTracks(tracks, false);
      const playlists: PlaylistCardModel[] = (playlistsRes.playlists ?? []).map((p) => ({
        id: p.id,
        name: p.name,
        description: p.description,
        trackCount: p.trackIds.length,
        isPublic: p.isPublic,
        coverUrl: p.coverUrl,
        gradientFrom: p.gradientFrom,
        gradientTo: p.gradientTo,
        creatorName: p.creatorName,
        subtitleRight: 'MongoDB',
      }));

      return {
        tracks,
        trendingTracks: tracks.slice(0, 3),
        newReleases: tracks.slice(0, 6),
        artists,
        playlists,
        genres,
        source: 'supabase',
        providerLabel: 'MongoDB Music Catalogue',
        hasRealTrendingMetrics: false,
      };
    } catch (err) {
      if (!allowDemoMode || isSupabaseConfigured) {
        throw err instanceof Error ? err : new Error('Failed to load MongoDB music catalogue.');
      }
      return demoMusicProvider.loadCatalogue();
    }
  },
};

export function getActiveMusicProvider(): MusicMetadataProvider {
  if (isBackendConfigured) return backendMusicProvider;
  return isSupabaseConfigured ? supabaseMusicProvider : demoMusicProvider;
}

const registeredCatalogTracks = new Map<string, PlayerTrack>();

export function registerCatalogTracks(tracks: PlayerTrack[]): void {
  if (tracks.length === 0) return;
  let changed = false;
  for (const track of tracks) {
    if (!track?.id) continue;
    const prev = registeredCatalogTracks.get(track.id);
    if (
      !prev ||
      prev.title !== track.title ||
      prev.artworkUrl !== track.artworkUrl ||
      prev.durationSeconds !== track.durationSeconds
    ) {
      registeredCatalogTracks.set(track.id, track);
      changed = true;
    }
  }
  if (changed && typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('cadence:catalog-tracks-updated'));
  }
}

export function getRegisteredCatalogTracks(): PlayerTrack[] {
  return Array.from(registeredCatalogTracks.values());
}

export function clearRegisteredCatalogTracks(): void {
  if (registeredCatalogTracks.size === 0) return;
  registeredCatalogTracks.clear();
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('cadence:catalog-tracks-updated'));
  }
}

export function mapSupabaseTrackRow(
  rec: Record<string, unknown>,
  index = 0
): PlayerTrack {
  const [from, to] = ACCENT_PAIRS[index % ACCENT_PAIRS.length];
  const durationSeconds = Number(rec.duration_seconds ?? 0);
  const ytId = rec.youtube_video_id ? String(rec.youtube_video_id) : undefined;
  const isYt = rec.provider === 'youtube' || Boolean(ytId);
  const watchUrl = ytId ? `https://www.youtube.com/watch?v=${encodeURIComponent(ytId)}` : undefined;
  return {
    id: String(rec.id),
    title: String(rec.title ?? 'Untitled Track'),
    artist: String(rec.artist_name ?? 'Unknown Artist'),
    album: isYt ? 'YouTube Music' : 'Catalogue',
    genre: String(rec.genre ?? (isYt ? 'YouTube Music' : 'Music')),
    durationSeconds,
    duration: formatSeconds(durationSeconds),
    bpm: isYt ? 0 : 100,
    artworkUrl: rec.artwork_url ? String(rec.artwork_url) : null,
    audioUrl: rec.audio_url ? String(rec.audio_url) : watchUrl ?? '',
    gradientFrom: from,
    gradientTo: to,
    sourceNote: String(
      rec.source_info ?? (isYt ? 'Official YouTube IFrame Player' : 'Supabase Catalogue')
    ),
    isFavorite: false,
    provider: isYt ? 'youtube' : 'html5',
    youtubeVideoId: ytId,
    youtubeUrl: watchUrl,
    embeddable: rec.embeddable !== undefined ? Boolean(rec.embeddable) : true,
  };
}
