import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ListMusic,
  Loader2,
  Maximize2,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { usePlayer } from '@/context/PlayerContext';
import { formatTime } from '@/services/tracksService';
import { ArtworkCover } from '../ui/ArtworkCover';

export function MiniPlayerSlot() {
  const {
    currentTrack,
    isPlaying,
    isLoading,
    currentTime,
    duration,
    volume,
    isMuted,
    error,
    togglePlayPause,
    nextTrack,
    previousTrack,
    seek,
    setVolume,
    toggleMute,
  } = usePlayer();

  const effectiveDuration = duration > 0 ? duration : currentTrack?.durationSeconds ?? 0;

  return (
    <div
      data-testid="mini-player"
      className="fixed inset-x-0 bottom-[56px] z-[var(--cadence-z-sticky)] border-t border-[var(--cadence-border)] bg-[var(--cadence-backdrop-bar)] px-3 py-2 backdrop-blur-xl lg:static lg:inset-auto lg:bottom-auto lg:px-6 lg:py-3"
    >
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 lg:gap-6">
        {/* Track Info */}
        <div className="flex min-w-0 flex-1 items-center gap-3 lg:w-64 lg:flex-none">
          {currentTrack ? (
            <ArtworkCover
              from={currentTrack.gradientFrom}
              to={currentTrack.gradientTo}
              src={currentTrack.artworkUrl}
              label={currentTrack.title}
              size="xs"
            />
          ) : (
            <div className="h-10 w-10 shrink-0 rounded-xl border border-[var(--cadence-border)] bg-[var(--cadence-surface-muted)]" />
          )}

          <div className="min-w-0">
            <Link
              to="/player"
              className="block truncate text-xs font-semibold text-[var(--cadence-text)] hover:text-[var(--cadence-accent-primary)]"
            >
              {currentTrack ? currentTrack.title : 'No track selected'}
            </Link>
            <p className="truncate text-[11px] text-[var(--cadence-text-muted)]">
              {error ? (
                <span className="inline-flex items-center gap-1 text-[var(--cadence-error)]">
                  <AlertCircle className="h-3 w-3 shrink-0" aria-hidden="true" />
                  <span className="truncate">{error}</span>
                </span>
              ) : currentTrack ? (
                currentTrack.artist
              ) : (
                'Choose a track to listen'
              )}
            </p>
          </div>
        </div>

        {/* Playback Controls & Progress */}
        <div className="flex items-center gap-2 lg:flex-1 lg:max-w-md lg:flex-col lg:gap-1.5">
          <div className="flex items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={previousTrack}
              aria-label="Previous track"
              className="flex h-9 w-9 items-center justify-center rounded-xl text-[var(--cadence-text-secondary)] transition hover:bg-[var(--cadence-surface-muted)] hover:text-[var(--cadence-text)] cursor-pointer"
            >
              <SkipBack className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={togglePlayPause}
              aria-label={isPlaying ? 'Pause' : 'Play'}
              className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--cadence-text)] text-[var(--cadence-text-inverse)] shadow transition hover:scale-105 cursor-pointer"
            >
              {isLoading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : isPlaying ? (
                <Pause className="h-4 w-4 fill-current" />
              ) : (
                <Play className="h-4 w-4 fill-current ml-0.5" />
              )}
            </button>

            <button
              type="button"
              onClick={nextTrack}
              aria-label="Next track"
              className="flex h-9 w-9 items-center justify-center rounded-xl text-[var(--cadence-text-secondary)] transition hover:bg-[var(--cadence-surface-muted)] hover:text-[var(--cadence-text)] cursor-pointer"
            >
              <SkipForward className="h-4 w-4" />
            </button>
          </div>

          <div className="hidden w-full items-center gap-2 text-[10px] font-mono text-[var(--cadence-text-muted)] lg:flex">
            <span className="w-9 text-right">{formatTime(currentTime)}</span>
            <input
              type="range"
              min={0}
              max={effectiveDuration || 1}
              step={0.1}
              value={Math.min(currentTime, effectiveDuration || 1)}
              onChange={(e) => seek(Number(e.target.value))}
              aria-label="Mini player progress"
              className="h-1 flex-1 cursor-pointer accent-violet-500"
            />
            <span className="w-9">{formatTime(effectiveDuration)}</span>
          </div>
        </div>

        {/* Right Controls: Volume + Expand */}
        <div className="flex items-center gap-2 lg:w-56 lg:justify-end">
          <div className="hidden items-center gap-2 lg:flex">
            <button
              type="button"
              onClick={toggleMute}
              aria-label={isMuted ? 'Unmute audio' : 'Mute audio'}
              className="text-[var(--cadence-text-secondary)] hover:text-[var(--cadence-text)] cursor-pointer"
            >
              {isMuted || volume === 0 ? (
                <VolumeX className="h-4 w-4 text-[var(--cadence-error)]" />
              ) : (
                <Volume2 className="h-4 w-4" />
              )}
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={isMuted ? 0 : volume}
              onChange={(e) => setVolume(Number(e.target.value))}
              aria-label="Mini player volume"
              className="w-20 cursor-pointer accent-sky-400"
            />
          </div>

          {currentTrack?.provider === 'youtube' && currentTrack.youtubeUrl && (
            <a
              href={currentTrack.youtubeUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Open current track on YouTube"
              className="hidden sm:inline-flex h-9 items-center rounded-xl border border-[var(--cadence-border-strong)] bg-[var(--cadence-surface-elevated)] px-2.5 text-[11px] font-semibold text-[var(--cadence-accent-cyan)] hover:bg-[var(--cadence-surface-hover)]"
            >
              YouTube
            </a>
          )}

          <Link
            to="/player"
            aria-label="Open queue in player"
            className="hidden sm:inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--cadence-border-strong)] bg-[var(--cadence-surface-elevated)] text-[var(--cadence-text-secondary)] hover:bg-[var(--cadence-surface-hover)]"
          >
            <ListMusic className="h-4 w-4" />
          </Link>

          <Link
            to="/player"
            aria-label="Expand player"
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[var(--cadence-border-strong)] bg-[var(--cadence-surface-elevated)] px-2.5 text-xs font-medium text-[var(--cadence-text)] hover:bg-[var(--cadence-surface-hover)]"
          >
            <Maximize2 className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Player</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
