import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check, Heart, ListPlus, Play, Search, Shuffle } from 'lucide-react';
import { Badge } from '@/components/common/Badge';
import { Button, LinkButton } from '@/components/common/Button';
import { useToast } from '@/components/feedback/ToastProvider';
import { PageTransition } from '@/components/motion/MotionPrimitives';
import { EmptyState, ErrorState, LoadingGrid } from '@/components/ui/StateViews';
import { TrackCard } from '@/components/ui/TrackCard';
import { useLibrary } from '@/context/LibraryContext';
import { usePlayer } from '@/context/PlayerContext';

export function FavoritesPage() {
  const navigate = useNavigate();
  const { catalog, playTrack } = usePlayer();
  const {
    favoriteIds,
    playlists,
    storageMode,
    isLoading,
    error,
    addTrackToPlaylist,
    refreshLibrary,
  } = useLibrary();
  const { pushToast } = useToast();

  const [searchQuery, setSearchQuery] = useState('');
  const [playlistMenuOpen, setPlaylistMenuOpen] = useState(false);
  const [addingAll, setAddingAll] = useState(false);

  const ownedPlaylists = useMemo(() => playlists.filter((p) => p.isOwner), [playlists]);

  const favoriteTracks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return catalog
      .filter((t) => favoriteIds.has(t.id))
      .filter(
        (t) =>
          !q ||
          t.title.toLowerCase().includes(q) ||
          t.artist.toLowerCase().includes(q) ||
          t.genre.toLowerCase().includes(q)
      );
  }, [catalog, favoriteIds, searchQuery]);

  function handleShufflePlay() {
    if (favoriteTracks.length === 0) return;
    const shuffled = [...favoriteTracks].sort(() => Math.random() - 0.5);
    playTrack(shuffled[0], shuffled);
  }

  async function handleAddFavouritesToPlaylist(playlistId: string, playlistName: string) {
    if (favoriteTracks.length === 0) return;
    setAddingAll(true);
    setPlaylistMenuOpen(false);
    try {
      const target = ownedPlaylists.find((p) => p.id === playlistId);
      const existing = new Set(target?.trackIds ?? []);
      let addedCount = 0;
      for (const track of favoriteTracks) {
        if (!existing.has(track.id)) {
          await addTrackToPlaylist(playlistId, track.id);
          addedCount += 1;
        }
      }
      pushToast({
        title:
          addedCount > 0
            ? `Added ${addedCount} ${addedCount === 1 ? 'track' : 'tracks'} to ${playlistName}`
            : `All favourites already in ${playlistName}`,
        tone: 'info',
      });
    } finally {
      setAddingAll(false);
    }
  }

  return (
    <PageTransition className="mx-auto max-w-6xl space-y-8">
      <div className="cadence-surface flex flex-col justify-between gap-4 rounded-3xl p-6 shadow-[var(--cadence-shadow-card)] sm:flex-row sm:items-center sm:p-8">
        <div className="flex items-center gap-4">
          <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-pink-500 via-rose-500 to-fuchsia-500 text-white shadow-lg shadow-pink-500/25">
            <Heart className="h-7 w-7 fill-current" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="violet">Saved Collection</Badge>
              <Badge variant={storageMode === 'supabase' ? 'emerald' : 'amber'}>
                {storageMode === 'supabase' ? 'Synced to Supabase' : 'Local Demo Persistence'}
              </Badge>
            </div>
            <h1 className="mt-2 font-display text-2xl font-bold text-[var(--cadence-text)] sm:text-3xl">
              Favourite Tracks
            </h1>
            <p className="text-xs text-[var(--cadence-text-muted)] sm:text-sm">
              {favoriteIds.size} {favoriteIds.size === 1 ? 'track' : 'tracks'} saved
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {favoriteTracks.length > 0 && (
            <>
              <Button
                type="button"
                variant="primary"
                size="md"
                onClick={() => playTrack(favoriteTracks[0], favoriteTracks)}
              >
                <Play className="h-4 w-4 fill-current" />
                Play All Favourites
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="md"
                onClick={handleShufflePlay}
                disabled={favoriteTracks.length < 2}
              >
                <Shuffle className="h-4 w-4" />
                Shuffle Favourites
              </Button>
              <div className="relative">
                <Button
                  type="button"
                  variant="outline"
                  size="md"
                  disabled={addingAll}
                  onClick={() => setPlaylistMenuOpen((prev) => !prev)}
                >
                  <ListPlus className="h-4 w-4" />
                  Add All to Playlist
                </Button>
                {playlistMenuOpen && (
                  <div className="absolute right-0 top-full z-30 mt-2 w-56 rounded-2xl border border-[var(--cadence-border-strong)] bg-[var(--cadence-surface)] p-2 shadow-[var(--cadence-shadow-elevated)]">
                    <p className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--cadence-text-muted)]">
                      Choose Playlist
                    </p>
                    {ownedPlaylists.length === 0 ? (
                      <button
                        type="button"
                        onClick={() => navigate('/playlists')}
                        className="w-full rounded-xl px-2.5 py-2 text-left text-xs text-[var(--cadence-accent-primary)] hover:bg-[var(--cadence-surface-muted)] cursor-pointer"
                      >
                        Create a playlist first &rarr;
                      </button>
                    ) : (
                      <div className="max-h-48 space-y-1 overflow-y-auto">
                        {ownedPlaylists.map((pl) => {
                          const allIncluded = favoriteTracks.every((t) =>
                            pl.trackIds.includes(t.id)
                          );
                          return (
                            <button
                              key={pl.id}
                              type="button"
                              onClick={() => void handleAddFavouritesToPlaylist(pl.id, pl.name)}
                              className="flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-left text-xs text-[var(--cadence-text-secondary)] hover:bg-[var(--cadence-surface-muted)] cursor-pointer"
                            >
                              <span className="truncate">{pl.name}</span>
                              {allIncluded && (
                                <Check className="h-3.5 w-3.5 shrink-0 text-[var(--cadence-success)]" />
                              )}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </>
          )}
          <LinkButton to="/library" variant="secondary" size="md">
            Music Library
          </LinkButton>
        </div>
      </div>

      {favoriteIds.size > 0 && (
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--cadence-text-muted)]" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter favourite tracks..."
            aria-label="Filter favourite tracks"
            className="h-11 w-full rounded-2xl border border-[var(--cadence-border)] bg-[var(--cadence-surface)] pl-10 pr-4 text-sm text-[var(--cadence-text)] placeholder:text-[var(--cadence-text-muted)] focus:border-[var(--cadence-accent-primary)] focus:outline-none"
          />
        </div>
      )}

      {isLoading && <LoadingGrid count={3} />}

      {error && (
        <ErrorState
          title="Could not load favourites"
          description={error}
          onRetry={() => void refreshLibrary()}
        />
      )}

      {!isLoading && !error && favoriteTracks.length === 0 && (
        <EmptyState
          icon={Heart}
          title={favoriteIds.size === 0 ? 'No favourite tracks yet' : 'No matching favourites'}
          description={
            favoriteIds.size === 0
              ? 'Tap the heart icon on any track in Discovery or Home to save it here.'
              : 'Clear your search filter to see all saved favourites.'
          }
          actionLabel={favoriteIds.size === 0 ? 'Explore Music Library' : 'Clear Filter'}
          onAction={() => {
            if (favoriteIds.size === 0) {
              navigate('/discover');
              return;
            }
            setSearchQuery('');
          }}
        />
      )}

      {!isLoading && !error && favoriteTracks.length > 0 && (
        <div className="space-y-3">
          {favoriteTracks.map((track) => (
            <TrackCard key={track.id} track={track} variant="row" />
          ))}
        </div>
      )}
    </PageTransition>
  );
}
