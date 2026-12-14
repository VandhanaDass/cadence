import { useState } from 'react';
import { Bookmark, Check, Heart, ListPlus, Pause, Play, Plus } from 'lucide-react';
import { Tilt3DCard } from '@/components/motion/MotionPrimitives';
import { useLibrary } from '@/context/LibraryContext';
import { usePlayer } from '@/context/PlayerContext';
import type { PlayerTrack } from '@/types';
import { ArtworkCover } from './ArtworkCover';
import { Badge } from '../common/Badge';
import { EqualizerBars } from '../common/EqualizerBars';

interface TrackCardProps {
  track: PlayerTrack;
  variant?: 'grid' | 'row';
}

export function TrackCard({ track, variant = 'grid' }: TrackCardProps) {
  const { currentTrack, isPlaying, playTrack, addToQueue, catalog } = usePlayer();
  const {
    isFavorite,
    toggleFavorite,
    isSavedTrack,
    toggleSavedTrack,
    playlists,
    addTrackToPlaylist,
  } = useLibrary();

  const [queued, setQueued] = useState(false);
  const [heartPopped, setHeartPopped] = useState(false);
  const [playlistMenuOpen, setPlaylistMenuOpen] = useState(false);
  const [addedToPlaylistName, setAddedToPlaylistName] = useState<string | null>(null);

  const persistedMatch =
    track.youtubeVideoId
      ? catalog.find(
          (c) => c.youtubeVideoId === track.youtubeVideoId && !c.id.startsWith('yt:')
        )
      : undefined;
  const libraryTrackId = persistedMatch?.id ?? track.id;

  const isCurrent =
    currentTrack?.id === track.id ||
    (Boolean(track.youtubeVideoId) && currentTrack?.youtubeVideoId === track.youtubeVideoId);
  const isThisPlaying = isCurrent && isPlaying;
  const liked = isFavorite(libraryTrackId);
  const saved = isSavedTrack(libraryTrackId);
  const ownedPlaylists = playlists.filter((p) => p.isOwner);

  async function handleHeartClick() {
    const wasLiked = liked;
    await toggleFavorite(libraryTrackId, track);
    if (!wasLiked) {
      setHeartPopped(true);
      setTimeout(() => setHeartPopped(false), 420);
    }
  }

  function handleQueueClick() {
    addToQueue(track);
    setQueued(true);
    setTimeout(() => setQueued(false), 1500);
  }

  async function handleAddToPlaylist(playlistId: string, playlistName: string) {
    await addTrackToPlaylist(playlistId, libraryTrackId, track);
    setPlaylistMenuOpen(false);
    setAddedToPlaylistName(playlistName);
    setTimeout(() => setAddedToPlaylistName(null), 1800);
  }

  const playlistDropdown = playlistMenuOpen && (
    <div className="absolute right-0 top-full z-30 mt-1.5 w-52 rounded-2xl border border-[var(--cadence-border-strong)] bg-[var(--cadence-surface)] p-2 shadow-[var(--cadence-shadow-elevated)]">
      <p className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--cadence-text-muted)]">
        Add to Playlist
      </p>
      {ownedPlaylists.length === 0 ? (
        <p className="px-2 py-2 text-xs text-[var(--cadence-text-muted)]">Create a playlist first.</p>
      ) : (
        <div className="max-h-44 space-y-1 overflow-y-auto">
          {ownedPlaylists.map((pl) => {
            const alreadyIn = pl.trackIds.includes(libraryTrackId);
            return (
              <button
                key={pl.id}
                type="button"
                disabled={alreadyIn}
                onClick={() => void handleAddToPlaylist(pl.id, pl.name)}
                className="flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-left text-xs text-[var(--cadence-text-secondary)] transition hover:bg-[var(--cadence-surface-muted)] disabled:opacity-50 cursor-pointer"
              >
                <span className="truncate">{pl.name}</span>
                {alreadyIn && <Check className="h-3 w-3 shrink-0 text-[var(--cadence-success)]" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );

  if (variant === 'row') {
    return (
      <div
        className={`cadence-surface group relative flex min-w-0 items-center justify-between gap-3 rounded-2xl p-3 transition ${
          isCurrent
            ? 'border-[var(--cadence-accent-primary)] bg-[var(--cadence-accent-soft)]'
            : 'hover:border-[var(--cadence-accent-soft-border)]'
        }`}
      >
        <div className="flex min-w-0 items-center gap-3.5">
          <ArtworkCover
            from={track.gradientFrom}
            to={track.gradientTo}
            src={track.artworkUrl}
            label={track.title}
            size="sm"
          />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <p className="truncate font-display text-sm font-semibold text-[var(--cadence-text)]">
                {track.title}
              </p>
              {isThisPlaying && <EqualizerBars active className="shrink-0" />}
            </div>
            <p className="truncate text-xs text-[var(--cadence-text-muted)]">
              {track.artist} &middot; {track.album}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <span className="hidden rounded-full border border-[var(--cadence-border)] bg-[var(--cadence-surface-muted)] px-2.5 py-0.5 text-[11px] text-[var(--cadence-text-secondary)] sm:inline-flex">
            {track.genre}
          </span>
          <span className="hidden font-mono text-xs text-[var(--cadence-text-muted)] sm:inline">
            {track.duration}
          </span>

          <button
            type="button"
            onClick={() => void toggleSavedTrack(libraryTrackId, track)}
            aria-label={saved ? `Remove ${track.title} from library` : `Save ${track.title} to library`}
            aria-pressed={saved}
            title={saved ? 'Remove from library' : 'Save to library'}
            className={`flex h-8 w-8 items-center justify-center rounded-xl border transition cursor-pointer ${
              saved
                ? 'border-[var(--cadence-accent-soft-border)] bg-[var(--cadence-accent-soft)] text-[var(--cadence-accent-primary)]'
                : 'border-[var(--cadence-border)] bg-[var(--cadence-surface-muted)] text-[var(--cadence-text-muted)] hover:text-[var(--cadence-text)]'
            }`}
          >
            <Bookmark className={`h-3.5 w-3.5 ${saved ? 'fill-current' : ''}`} />
          </button>

          <button
            type="button"
            onClick={() => void handleHeartClick()}
            aria-label={liked ? `Remove ${track.title} from favourites` : `Add ${track.title} to favourites`}
            aria-pressed={liked}
            className={`flex h-8 w-8 items-center justify-center rounded-xl border transition active:scale-90 cursor-pointer ${
              liked
                ? 'border-pink-400/40 bg-pink-500/15 text-pink-500'
                : 'border-[var(--cadence-border)] bg-[var(--cadence-surface-muted)] text-[var(--cadence-text-muted)] hover:text-[var(--cadence-text)]'
            }`}
          >
            <Heart className={`h-3.5 w-3.5 ${liked ? 'fill-current' : ''} ${heartPopped ? 'animate-pop-heart' : ''}`} />
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={() => setPlaylistMenuOpen((prev) => !prev)}
              aria-label={`Add ${track.title} to playlist`}
              title={addedToPlaylistName ? `Added to ${addedToPlaylistName}` : 'Add to playlist'}
              className="flex h-8 w-8 items-center justify-center rounded-xl border border-[var(--cadence-border)] bg-[var(--cadence-surface-muted)] text-[var(--cadence-text-secondary)] transition hover:text-[var(--cadence-text)] cursor-pointer"
            >
              {addedToPlaylistName ? (
                <Check className="h-3.5 w-3.5 text-[var(--cadence-success)]" />
              ) : (
                <ListPlus className="h-3.5 w-3.5" />
              )}
            </button>
            {playlistDropdown}
          </div>

          <button
            type="button"
            onClick={handleQueueClick}
            aria-label={`Add ${track.title} to queue`}
            title="Add to queue"
            className="flex h-8 w-8 items-center justify-center rounded-xl border border-[var(--cadence-border)] bg-[var(--cadence-surface-muted)] text-[var(--cadence-text-secondary)] transition hover:text-[var(--cadence-text)] cursor-pointer"
          >
            {queued ? (
              <Check className="h-3.5 w-3.5 text-[var(--cadence-success)]" />
            ) : (
              <Plus className="h-3.5 w-3.5" />
            )}
          </button>

          <button
            type="button"
            onClick={() => playTrack(track)}
            aria-label={isThisPlaying ? `Pause ${track.title}` : `Play ${track.title}`}
            className={`flex h-9 w-9 items-center justify-center rounded-xl transition cursor-pointer ${
              isThisPlaying
                ? 'bg-[var(--cadence-accent-primary)] text-white'
                : 'bg-[var(--cadence-accent-soft)] text-[var(--cadence-accent-primary)] hover:bg-[var(--cadence-accent-primary)] hover:text-white'
            }`}
          >
            {isThisPlaying ? (
              <Pause className="h-3.5 w-3.5 fill-current" />
            ) : (
              <Play className="h-3.5 w-3.5 fill-current ml-0.5" />
            )}
          </button>
        </div>
      </div>
    );
  }

  return (
    <Tilt3DCard className="rounded-3xl">
      <article
        className={`cadence-surface group relative flex min-w-0 flex-col rounded-3xl p-4 shadow-[var(--cadence-shadow-sm)] transition-all duration-300 hover:border-[var(--cadence-accent-soft-border)] hover:shadow-[var(--cadence-shadow-card)] ${
          isCurrent
            ? 'border-[var(--cadence-accent-primary)] ring-1 ring-[var(--cadence-accent-soft-border)]'
            : ''
        }`}
      >
        <div className="relative">
          <ArtworkCover
            from={track.gradientFrom}
            to={track.gradientTo}
            src={track.artworkUrl}
            label={track.title}
            size="lg"
            zoomOnHover
          />
          <button
            type="button"
            onClick={() => playTrack(track)}
            aria-label={isThisPlaying ? `Pause ${track.title}` : `Play ${track.title}`}
            className="absolute bottom-3 right-3 flex h-11 w-11 items-center justify-center rounded-full bg-white text-pink-600 shadow-lg shadow-pink-500/20 transition duration-200 hover:scale-110 active:scale-95 cursor-pointer"
          >
            {isThisPlaying ? (
              <Pause className="h-4 w-4 fill-current" />
            ) : (
              <Play className="h-4 w-4 fill-current ml-0.5" />
            )}
          </button>
        </div>

        <div className="mt-4 flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h3 className="truncate font-display text-base font-bold text-[var(--cadence-text)]">
                {track.title}
              </h3>
              {isThisPlaying && <EqualizerBars active className="shrink-0" />}
            </div>
            <p className="truncate text-xs text-[var(--cadence-text-muted)]">{track.artist}</p>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={() => void toggleSavedTrack(libraryTrackId, track)}
              aria-label={saved ? `Remove ${track.title} from library` : `Save ${track.title} to library`}
              aria-pressed={saved}
              title={saved ? 'Remove from library' : 'Save to library'}
              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border transition active:scale-90 cursor-pointer ${
                saved
                  ? 'border-[var(--cadence-accent-soft-border)] bg-[var(--cadence-accent-soft)] text-[var(--cadence-accent-primary)]'
                  : 'border-[var(--cadence-border)] bg-[var(--cadence-surface-muted)] text-[var(--cadence-text-muted)] hover:text-[var(--cadence-text)]'
              }`}
            >
              <Bookmark className={`h-3.5 w-3.5 ${saved ? 'fill-current' : ''}`} />
            </button>
            <button
              type="button"
              onClick={() => void handleHeartClick()}
              aria-label={liked ? `Remove ${track.title} from favourites` : `Add ${track.title} to favourites`}
              aria-pressed={liked}
              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border transition active:scale-90 cursor-pointer ${
                liked
                  ? 'border-pink-400/40 bg-pink-500/15 text-pink-500'
                  : 'border-[var(--cadence-border)] bg-[var(--cadence-surface-muted)] text-[var(--cadence-text-muted)] hover:text-[var(--cadence-text)]'
              }`}
            >
              <Heart className={`h-3.5 w-3.5 ${liked ? 'fill-current' : ''} ${heartPopped ? 'animate-pop-heart' : ''}`} />
            </button>
          </div>
        </div>

        <div className="mt-4 flex items-center justify-between border-t border-[var(--cadence-divider)] pt-3">
          <Badge variant="slate">{track.genre}</Badge>
          <div className="flex items-center gap-1.5 text-xs text-[var(--cadence-text-muted)]">
            <span className="font-mono mr-1">{track.duration}</span>
            <div className="relative">
              <button
                type="button"
                onClick={() => setPlaylistMenuOpen((prev) => !prev)}
                aria-label={`Add ${track.title} to playlist`}
                title={addedToPlaylistName ? `Added to ${addedToPlaylistName}` : 'Add to playlist'}
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--cadence-border)] bg-[var(--cadence-surface-muted)] text-[var(--cadence-text-secondary)] transition hover:text-[var(--cadence-text)] active:scale-90 cursor-pointer"
              >
                {addedToPlaylistName ? (
                  <Check className="h-3.5 w-3.5 text-[var(--cadence-success)]" />
                ) : (
                  <ListPlus className="h-3.5 w-3.5" />
                )}
              </button>
              {playlistDropdown}
            </div>
            <button
              type="button"
              onClick={handleQueueClick}
              aria-label={`Add ${track.title} to queue`}
              title="Add to queue"
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--cadence-border)] bg-[var(--cadence-surface-muted)] text-[var(--cadence-text-secondary)] transition hover:text-[var(--cadence-text)] active:scale-90 cursor-pointer"
            >
              {queued ? (
                <Check className="h-3.5 w-3.5 text-[var(--cadence-success)] animate-pop-heart" />
              ) : (
                <Plus className="h-3.5 w-3.5" />
              )}
            </button>
          </div>
        </div>
      </article>
    </Tilt3DCard>
  );
}
