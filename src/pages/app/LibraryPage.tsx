import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bookmark,
  Clock3,
  Disc3,
  Heart,
  Library,
  ListMusic,
  Mic2,
  Play,
  Plus,
  Search,
  Shuffle,
  Trash2,
  X,
} from 'lucide-react';
import { Badge } from '@/components/common/Badge';
import { Button, LinkButton } from '@/components/common/Button';
import { PageTransition } from '@/components/motion/MotionPrimitives';
import { ArtistCard } from '@/components/ui/ArtistCard';
import { ArtworkCover } from '@/components/ui/ArtworkCover';
import { PlaylistCard } from '@/components/ui/PlaylistCard';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { Select } from '@/components/ui/Select';
import { EmptyState, ErrorState, LoadingGrid } from '@/components/ui/StateViews';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/Tabs';
import { TrackCard } from '@/components/ui/TrackCard';
import { useLibrary } from '@/context/LibraryContext';
import { usePlayer } from '@/context/PlayerContext';
import { deriveArtistsFromTracks } from '@/services/musicProvider';
import { formatTime } from '@/services/tracksService';
import type { PlayerTrack } from '@/types';

type LibraryTab = 'all' | 'saved' | 'favorites' | 'recent' | 'playlists' | 'artists-albums';
type LibrarySort = 'recently_added' | 'title' | 'artist' | 'recently_played';

interface AlbumSummary {
  key: string;
  album: string;
  artist: string;
  trackCount: number;
  totalSeconds: number;
  gradientFrom: string;
  gradientTo: string;
  artworkUrl: string | null;
  tracks: PlayerTrack[];
}

export function LibraryPage() {
  const navigate = useNavigate();
  const { catalog, playTrack } = usePlayer();
  const {
    favoriteIds,
    savedTrackIds,
    recentHistoryIds,
    playlists,
    storageMode,
    isLoading,
    error,
    clearError,
    toggleSavedTrack,
    refreshLibrary,
  } = useLibrary();

  const [activeTab, setActiveTab] = useState<LibraryTab>('all');
  const [sortBy, setSortBy] = useState<LibrarySort>('recently_added');
  const [searchQuery, setSearchQuery] = useState('');

  const trackById = useMemo(() => new Map(catalog.map((t) => [t.id, t])), [catalog]);

  const savedTracks = useMemo(
    () =>
      Array.from(savedTrackIds)
        .map((id) => trackById.get(id))
        .filter((t): t is PlayerTrack => Boolean(t)),
    [savedTrackIds, trackById]
  );

  const favoriteTracks = useMemo(
    () =>
      Array.from(favoriteIds)
        .map((id) => trackById.get(id))
        .filter((t): t is PlayerTrack => Boolean(t)),
    [favoriteIds, trackById]
  );

  const recentTracks = useMemo(
    () =>
      recentHistoryIds
        .map((id) => trackById.get(id))
        .filter((t): t is PlayerTrack => Boolean(t)),
    [recentHistoryIds, trackById]
  );

  const ownedPlaylists = useMemo(() => playlists.filter((p) => p.isOwner), [playlists]);

  const historyOrderIndex = useMemo(
    () => new Map(recentHistoryIds.map((id, idx) => [id, idx])),
    [recentHistoryIds]
  );

  const sortTracks = useMemo(() => {
    return (list: PlayerTrack[]) => {
      const copy = [...list];
      if (sortBy === 'title') {
        copy.sort((a, b) => a.title.localeCompare(b.title));
      } else if (sortBy === 'artist') {
        copy.sort((a, b) => a.artist.localeCompare(b.artist));
      } else if (sortBy === 'recently_played') {
        copy.sort((a, b) => {
          const ia = historyOrderIndex.get(a.id) ?? Number.MAX_SAFE_INTEGER;
          const ib = historyOrderIndex.get(b.id) ?? Number.MAX_SAFE_INTEGER;
          return ia - ib;
        });
      }
      return copy;
    };
  }, [historyOrderIndex, sortBy]);

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const matchesTrack = useMemo(() => {
    return (t: PlayerTrack) => {
      if (!normalizedQuery) return true;
      return (
        t.title.toLowerCase().includes(normalizedQuery) ||
        t.artist.toLowerCase().includes(normalizedQuery) ||
        t.album.toLowerCase().includes(normalizedQuery) ||
        t.genre.toLowerCase().includes(normalizedQuery)
      );
    };
  }, [normalizedQuery]);

  const filteredSaved = useMemo(
    () => sortTracks(savedTracks.filter(matchesTrack)),
    [matchesTrack, savedTracks, sortTracks]
  );

  const filteredFavorites = useMemo(
    () => sortTracks(favoriteTracks.filter(matchesTrack)),
    [favoriteTracks, matchesTrack, sortTracks]
  );

  const filteredRecent = useMemo(
    () => sortTracks(recentTracks.filter(matchesTrack)),
    [matchesTrack, recentTracks, sortTracks]
  );

  const filteredPlaylists = useMemo(() => {
    const base = !normalizedQuery
      ? ownedPlaylists
      : ownedPlaylists.filter(
          (pl) =>
            pl.name.toLowerCase().includes(normalizedQuery) ||
            pl.description.toLowerCase().includes(normalizedQuery)
        );
    const copy = [...base];
    if (sortBy === 'title') {
      copy.sort((a, b) => a.name.localeCompare(b.name));
    } else if (sortBy === 'artist') {
      copy.sort((a, b) => a.creatorName.localeCompare(b.creatorName));
    }
    return copy;
  }, [normalizedQuery, ownedPlaylists, sortBy]);

  // Saved artists & albums derived cleanly from the user's saved + favourite tracks
  const collectionPool = useMemo(() => {
    const map = new Map<string, PlayerTrack>();
    for (const t of [...savedTracks, ...favoriteTracks]) {
      map.set(t.id, t);
    }
    return Array.from(map.values()).filter(matchesTrack);
  }, [favoriteTracks, matchesTrack, savedTracks]);

  const savedArtists = useMemo(
    () => deriveArtistsFromTracks(collectionPool, storageMode === 'local'),
    [collectionPool, storageMode]
  );

  const savedAlbums = useMemo<AlbumSummary[]>(() => {
    const map = new Map<string, AlbumSummary>();
    for (const track of collectionPool) {
      const albumName = track.album || 'Single';
      const key = `${track.artist.toLowerCase()}::${albumName.toLowerCase()}`;
      const existing = map.get(key);
      if (existing) {
        existing.trackCount += 1;
        existing.totalSeconds += track.durationSeconds;
        existing.tracks.push(track);
      } else {
        map.set(key, {
          key,
          album: albumName,
          artist: track.artist,
          trackCount: 1,
          totalSeconds: track.durationSeconds,
          gradientFrom: track.gradientFrom,
          gradientTo: track.gradientTo,
          artworkUrl: track.artworkUrl ?? null,
          tracks: [track],
        });
      }
    }
    return Array.from(map.values());
  }, [collectionPool]);

  const playCollection = (tracks: PlayerTrack[], shuffleMode = false) => {
    if (tracks.length === 0) return;
    const queue = shuffleMode
      ? [...tracks].sort(() => Math.random() - 0.5)
      : tracks;
    playTrack(queue[0], queue);
  };

  const hasAnyMatches =
    filteredSaved.length > 0 ||
    filteredFavorites.length > 0 ||
    filteredRecent.length > 0 ||
    filteredPlaylists.length > 0 ||
    savedArtists.length > 0;

  return (
    <PageTransition className="mx-auto max-w-6xl space-y-8">
      <section className="cadence-surface relative overflow-hidden rounded-[2rem] p-6 shadow-[var(--cadence-shadow-card)] sm:p-8">
        <div
          className="pointer-events-none absolute -right-12 -top-12 h-56 w-56 rounded-full bg-violet-500/20 blur-3xl"
          aria-hidden="true"
        />
        <div className="relative z-10 flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="violet">
                <Library className="h-3.5 w-3.5" aria-hidden="true" />
                Personal Library
              </Badge>
              <Badge variant={storageMode === 'supabase' ? 'emerald' : 'amber'}>
                {storageMode === 'supabase' ? 'Synced with Supabase' : 'Demo Mode (Local Storage)'}
              </Badge>
            </div>
            <h1 className="mt-3 font-display text-3xl font-bold text-[var(--cadence-text)] sm:text-4xl">
              Your Music Library
            </h1>
            <p className="mt-2 max-w-2xl text-sm text-[var(--cadence-text-muted)]">
              Saved tracks, favourite songs, playlists, artists, albums, and your real playback
              history in one organized space.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {savedTracks.length > 0 && (
              <Button variant="secondary" size="sm" onClick={() => playCollection(savedTracks, false)}>
                <Play className="h-4 w-4 fill-current" />
                Play Saved
              </Button>
            )}
            {savedTracks.length > 1 && (
              <Button variant="outline" size="sm" onClick={() => playCollection(savedTracks, true)}>
                <Shuffle className="h-4 w-4" />
                Shuffle Saved
              </Button>
            )}
            <LinkButton to="/playlists" size="sm">
              <Plus className="h-4 w-4" />
              New Playlist
            </LinkButton>
          </div>
        </div>

        <div className="relative z-10 mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-[var(--cadence-border)] bg-[var(--cadence-surface-muted)] p-3.5">
            <p className="text-[11px] font-medium text-[var(--cadence-text-muted)]">Saved Tracks</p>
            <p className="mt-1 font-display text-2xl font-bold text-[var(--cadence-text)]">
              {savedTracks.length}
            </p>
          </div>
          <div className="rounded-2xl border border-[var(--cadence-border)] bg-[var(--cadence-surface-muted)] p-3.5">
            <p className="text-[11px] font-medium text-[var(--cadence-text-muted)]">Favourites</p>
            <p className="mt-1 font-display text-2xl font-bold text-[var(--cadence-text)]">
              {favoriteTracks.length}
            </p>
          </div>
          <div className="rounded-2xl border border-[var(--cadence-border)] bg-[var(--cadence-surface-muted)] p-3.5">
            <p className="text-[11px] font-medium text-[var(--cadence-text-muted)]">Playlists</p>
            <p className="mt-1 font-display text-2xl font-bold text-[var(--cadence-text)]">
              {ownedPlaylists.length}
            </p>
          </div>
          <div className="rounded-2xl border border-[var(--cadence-border)] bg-[var(--cadence-surface-muted)] p-3.5">
            <p className="text-[11px] font-medium text-[var(--cadence-text-muted)]">Recently Played</p>
            <p className="mt-1 font-display text-2xl font-bold text-[var(--cadence-text)]">
              {recentTracks.length}
            </p>
          </div>
        </div>
      </section>

      {/* Search, Filter Tabs & Sort */}
      <section className="space-y-4">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--cadence-text-muted)]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search saved tracks, playlists, artists, or albums..."
              aria-label="Search within your music library"
              className="w-full rounded-2xl border border-[var(--cadence-border)] bg-[var(--cadence-surface)] py-3 pl-11 pr-10 text-sm text-[var(--cadence-text)] placeholder:text-[var(--cadence-text-muted)] focus:border-[var(--cadence-accent-primary)] focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear library search"
                className="absolute right-3 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-[var(--cadence-text-muted)] hover:bg-[var(--cadence-surface-muted)] hover:text-[var(--cadence-text)] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <div className="w-full md:w-56">
            <Select
              ariaLabel="Sort library items"
              value={sortBy}
              onValueChange={(value) => setSortBy(value as LibrarySort)}
              options={[
                { value: 'recently_added', label: 'Sort: Recently Added' },
                { value: 'title', label: 'Sort: Title (A-Z)' },
                { value: 'artist', label: 'Sort: Artist (A-Z)' },
                { value: 'recently_played', label: 'Sort: Recently Played' },
              ]}
            />
          </div>
        </div>

        <div className="overflow-x-auto pb-1">
          <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as LibraryTab)}>
            <TabsList>
              <TabsTrigger value="all">All</TabsTrigger>
              <TabsTrigger value="saved">Saved Tracks ({filteredSaved.length})</TabsTrigger>
              <TabsTrigger value="favorites">Favourites ({filteredFavorites.length})</TabsTrigger>
              <TabsTrigger value="playlists">Playlists ({filteredPlaylists.length})</TabsTrigger>
              <TabsTrigger value="recent">Recently Played ({filteredRecent.length})</TabsTrigger>
              <TabsTrigger value="artists-albums">
                Artists &amp; Albums ({savedArtists.length})
              </TabsTrigger>
            </TabsList>
          </Tabs>
        </div>
      </section>

      {isLoading && <LoadingGrid count={3} />}

      {!isLoading && error && (
        <ErrorState
          title="Library action failed"
          description={error}
          onRetry={() => {
            clearError();
            void refreshLibrary();
          }}
        />
      )}

      {!isLoading && !error && normalizedQuery && !hasAnyMatches && (
        <EmptyState
          icon={Search}
          title="No matches in your library"
          description={`Nothing in your library matched "${searchQuery}".`}
          actionLabel="Clear Search"
          onAction={() => setSearchQuery('')}
        />
      )}

      {!isLoading &&
        (!error ||
          savedTracks.length > 0 ||
          favoriteTracks.length > 0 ||
          ownedPlaylists.length > 0) &&
        (!normalizedQuery || hasAnyMatches) && (
        <div className="space-y-10">
          {(activeTab === 'all' || activeTab === 'saved') && (
            <section className="space-y-4">
              <SectionHeader
                title={`Saved Tracks (${filteredSaved.length})`}
                subtitle="Tracks bookmarked to your personal library."
                actionLabel="Discover More"
                actionTo="/discover"
              />
              {filteredSaved.length === 0 ? (
                <EmptyState
                  icon={Bookmark}
                  title="No saved tracks yet"
                  description="Use the bookmark icon on any track in Discover or Home to save it here."
                  actionLabel="Browse Discover"
                  onAction={() => navigate('/discover')}
                />
              ) : (
                <div className="space-y-2.5">
                  {filteredSaved.map((track) => (
                    <div key={track.id} className="flex items-center gap-2">
                      <div className="min-w-0 flex-1">
                        <TrackCard track={track} variant="row" />
                      </div>
                      <button
                        type="button"
                        onClick={() => void toggleSavedTrack(track.id)}
                        aria-label={`Remove ${track.title} from saved tracks`}
                        title="Remove from saved tracks"
                        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-[var(--cadence-border)] bg-[var(--cadence-surface)] text-[var(--cadence-text-muted)] transition hover:border-rose-400/35 hover:text-rose-400 cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {(activeTab === 'all' || activeTab === 'favorites') && (
            <section className="space-y-4">
              <SectionHeader
                title={`Favourite Tracks (${filteredFavorites.length})`}
                subtitle="Tracks you have liked across Cadence."
                actionLabel="Open Favourites Page"
                actionTo="/favorites"
              />
              {filteredFavorites.length === 0 ? (
                <EmptyState
                  icon={Heart}
                  title="No favourites yet"
                  description="Tap the heart button on any track to build your personal favourites list."
                  actionLabel="Discover Tracks"
                  onAction={() => navigate('/discover')}
                />
              ) : (
                <div className="space-y-2.5">
                  {filteredFavorites.map((track) => (
                    <TrackCard key={track.id} track={track} variant="row" />
                  ))}
                </div>
              )}
            </section>
          )}

          {(activeTab === 'all' || activeTab === 'playlists') && (
            <section className="space-y-4">
              <SectionHeader
                title={`Your Playlists (${filteredPlaylists.length})`}
                subtitle="Curated collections ready to play or share."
                actionLabel="Manage Playlists"
                actionTo="/playlists"
              />
              {filteredPlaylists.length === 0 ? (
                <EmptyState
                  icon={ListMusic}
                  title="No playlists created yet"
                  description="Create your first playlist to organize tracks for solo focus or listening rooms."
                  actionLabel="Create Playlist"
                  onAction={() => navigate('/playlists')}
                />
              ) : (
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {filteredPlaylists.map((playlist) => {
                    const playlistQueue = playlist.trackIds
                      .map((id) => trackById.get(id))
                      .filter((t): t is PlayerTrack => Boolean(t));
                    return (
                      <PlaylistCard
                        key={playlist.id}
                        to={`/playlists/${playlist.id}`}
                        onPlay={
                          playlistQueue.length > 0
                            ? () => playTrack(playlistQueue[0], playlistQueue)
                            : undefined
                        }
                        playlist={{
                          id: playlist.id,
                          name: playlist.name,
                          description: playlist.description,
                          trackCount: playlist.trackIds.length,
                          isPublic: playlist.isPublic,
                          gradientFrom: playlist.gradientFrom,
                          gradientTo: playlist.gradientTo,
                          coverUrl: playlist.coverUrl,
                          creatorName: playlist.creatorName,
                        }}
                      />
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {(activeTab === 'all' || activeTab === 'recent') && (
            <section className="space-y-4">
              <SectionHeader
                title={`Recently Played (${filteredRecent.length})`}
                subtitle="Recorded only from tracks you have genuinely played."
              />
              {filteredRecent.length === 0 ? (
                <EmptyState
                  icon={Clock3}
                  title="No listening history yet"
                  description="Play any track in Discover or the Player and your recent plays will appear here."
                  actionLabel="Open Music Player"
                  onAction={() => navigate('/player')}
                />
              ) : (
                <div className="space-y-2.5">
                  {filteredRecent.map((track) => (
                    <TrackCard key={track.id} track={track} variant="row" />
                  ))}
                </div>
              )}
            </section>
          )}

          {(activeTab === 'all' || activeTab === 'artists-albums') && (
            <section className="space-y-6">
              <div className="space-y-4">
                <SectionHeader
                  title={`Saved Artists (${savedArtists.length})`}
                  subtitle="Artists featured across your saved tracks and favourites."
                />
                {savedArtists.length === 0 ? (
                  <EmptyState
                    icon={Mic2}
                    title="No saved artists yet"
                    description="Save or favourite tracks to see their artists organized here."
                  />
                ) : (
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {savedArtists.map((artist) => (
                      <ArtistCard key={artist.id} artist={artist} />
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-4">
                <SectionHeader
                  title={`Saved Albums & Collections (${savedAlbums.length})`}
                  subtitle="Albums represented in your personal collection."
                />
                {savedAlbums.length === 0 ? (
                  <EmptyState
                    icon={Disc3}
                    title="No saved albums yet"
                    description="Save or favourite tracks to group their albums here."
                  />
                ) : (
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {savedAlbums.map((album) => (
                      <article
                        key={album.key}
                        className="cadence-surface flex items-center justify-between gap-3 rounded-3xl p-4 shadow-[var(--cadence-shadow-sm)]"
                      >
                        <div className="flex min-w-0 items-center gap-3.5">
                          <ArtworkCover
                            from={album.gradientFrom}
                            to={album.gradientTo}
                            src={album.artworkUrl}
                            label={album.album}
                            size="sm"
                          />
                          <div className="min-w-0">
                            <h3 className="truncate font-display text-sm font-bold text-[var(--cadence-text)]">
                              {album.album}
                            </h3>
                            <p className="truncate text-xs text-[var(--cadence-text-muted)]">
                              {album.artist}
                            </p>
                            <p className="mt-0.5 text-[11px] text-[var(--cadence-text-secondary)]">
                              {album.trackCount} {album.trackCount === 1 ? 'track' : 'tracks'} &middot;{' '}
                              {formatTime(album.totalSeconds)}
                            </p>
                          </div>
                        </div>
                        <Button
                          variant="secondary"
                          size="sm"
                          aria-label={`Play album ${album.album}`}
                          onClick={() => playCollection(album.tracks)}
                        >
                          <Play className="h-3.5 w-3.5 fill-current" />
                          Play
                        </Button>
                      </article>
                    ))}
                  </div>
                )}
              </div>
            </section>
          )}
        </div>
      )}
    </PageTransition>
  );
}
