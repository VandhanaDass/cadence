import { Link } from 'react-router-dom';
import { motion } from 'motion/react';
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
  const progressPercent =
    effectiveDuration > 0 ? Math.min(100, Math.max(0, (currentTime / effectiveDuration) * 100)) : 0;

  return (
    <motion.div
      data-testid="mini-player"
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
      className="fixed inset-x-0 bottom-[56px] z-[var(--cadence-z-sticky)] border-t border-[var(--cadence-border)] bg-[var(--cadence-backdrop-bar)] px-3 py-2.5 text-[var(--cadence-text)] shadow-[var(--cadence-shadow-elevated)] backdrop-blur-2xl lg:static lg:inset-auto lg:bottom-auto lg:px-6 lg:py-3.5"
    >
      {/* Mobile subtle progress indicator along top edge */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-0.5 bg-[var(--cadence-surface-muted)] lg:hidden"
      >
        <div
          className="h-full bg-[var(--cadence-accent-primary)] transition-[width] duration-200"
          style={{ width: `${progressPercent}%` }}
        />
      </div>

      <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 lg:gap-6">
        {/* Track Info */}
        <div className="flex min-w-0 flex-1 items-center gap-3.5 lg:w-72 lg:flex-none">
          <div
            className={`relative shrink-0 rounded-xl transition-shadow duration-300 ${
              isPlaying && currentTrack
                ? 'ring-2 ring-[var(--cadence-accent-soft-border)] shadow-[var(--cadence-shadow-sm)]'
                : 'ring-1 ring-[var(--cadence-border)]'
            }`}
          >
            {currentTrack ? (
              <ArtworkCover
                from={currentTrack.gradientFrom}
                to={currentTrack.gradientTo}
                src={currentTrack.artworkUrl}
                label={currentTrack.title}
                size="xs"
              />
            ) : (
              <div className="h-10 w-10 rounded-xl bg-[var(--cadence-surface-muted)]" />
            )}
          </div>

          <div className="min-w-0 space-y-0.5">
            <Link
              to="/player"
              className="block truncate text-[13px] font-semibold text-[var(--cadence-text)] transition-colors hover:text-[var(--cadence-accent-primary)] focus-visible:rounded"
            >
              {currentTrack ? currentTrack.title : 'No track selected'}
            </Link>
            <p className="truncate text-xs text-[var(--cadence-text-secondary)]">
              {error ? (
                <span className="inline-flex items-center gap-1 text-[var(--cadence-error)]">
                  <AlertCircle className="h-3 w-3 shrink-0" aria-hidden="true" />
                  <span className="truncate">{error}</span>
                </span>
              ) : currentTrack ? (
                currentTrack.artist
              ) : (
                <span className="text-[var(--cadence-text-muted)]">Choose a track to listen</span>
              )}
            </p>
          </div>
        </div>

        {/* Playback Controls & Progress */}
        <div className="flex items-center gap-2 lg:flex-1 lg:max-w-lg lg:flex-col lg:gap-1.5">
          <div className="flex items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={previousTrack}
              aria-label="Previous track"
              className="flex h-9 w-9 items-center justify-center rounded-xl text-[var(--cadence-text-secondary)] transition hover:bg-[var(--cadence-surface-muted)] hover:text-[var(--cadence-text)] cursor-pointer"
            >
              <SkipBack className="h-4 w-4" />
            </button>

            <motion.button
              type="button"
              onClick={togglePlayPause}
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.95 }}
              aria-label={isPlaying ? 'Pause' : 'Play'}
              className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--cadence-accent-primary)] text-[var(--cadence-text-inverse)] shadow-[var(--cadence-shadow-glow)] transition-opacity hover:opacity-95 cursor-pointer"
            >
              {isLoading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : isPlaying ? (
                <Pause className="h-4 w-4 fill-current" />
              ) : (
                <Play className="h-4 w-4 fill-current ml-0.5" />
              )}
            </motion.button>

            <button
              type="button"
              onClick={nextTrack}
              aria-label="Next track"
              className="flex h-9 w-9 items-center justify-center rounded-xl text-[var(--cadence-text-secondary)] transition hover:bg-[var(--cadence-surface-muted)] hover:text-[var(--cadence-text)] cursor-pointer"
            >
              <SkipForward className="h-4 w-4" />
            </button>
          </div>

          <div className="hidden w-full items-center gap-2.5 text-[11px] font-medium tabular-nums text-[var(--cadence-text-muted)] lg:flex">
            <span className="w-10 text-right">{formatTime(currentTime)}</span>
            <input
              type="range"
              min={0}
              max={effectiveDuration || 1}
              step={0.1}
              value={Math.min(currentTime, effectiveDuration || 1)}
              onChange={(e) => seek(Number(e.target.value))}
              aria-label="Mini player progress"
              className="h-1.5 flex-1 cursor-pointer rounded-full bg-[var(--cadence-surface-muted)] accent-[var(--cadence-accent-primary)]"
            />
            <span className="w-10">{formatTime(effectiveDuration)}</span>
          </div>
        </div>

        {/* Right Controls: Volume + Expand */}
        <div className="flex items-center gap-2 lg:w-60 lg:justify-end">
          <div className="hidden items-center gap-2 lg:flex">
            <button
              type="button"
              onClick={toggleMute}
              aria-label={isMuted ? 'Unmute audio' : 'Mute audio'}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--cadence-text-secondary)] transition hover:bg-[var(--cadence-surface-muted)] hover:text-[var(--cadence-text)] cursor-pointer"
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
              className="h-1.5 w-20 cursor-pointer rounded-full bg-[var(--cadence-surface-muted)] accent-[var(--cadence-accent-primary)]"
            />
          </div>

          {currentTrack?.provider === 'youtube' && currentTrack.youtubeUrl && (
            <a
              href={currentTrack.youtubeUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Open current track on YouTube"
              className="hidden sm:inline-flex h-9 items-center rounded-xl border border-[var(--cadence-border)] bg-[var(--cadence-surface)] px-2.5 text-[11px] font-semibold text-[var(--cadence-accent-primary)] transition hover:border-[var(--cadence-accent-soft-border)] hover:bg-[var(--cadence-surface-elevated)]"
            >
              YouTube
            </a>
          )}

          <Link
            to="/player"
            aria-label="Open queue in player"
            className="hidden sm:inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--cadence-border)] bg-[var(--cadence-surface)] text-[var(--cadence-text-secondary)] transition hover:border-[var(--cadence-accent-soft-border)] hover:text-[var(--cadence-text)]"
          >
            <ListMusic className="h-4 w-4" />
          </Link>

          <Link
            to="/player"
            aria-label="Expand player"
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[var(--cadence-border)] bg-[var(--cadence-surface)] px-3 text-xs font-medium text-[var(--cadence-text)] transition hover:border-[var(--cadence-accent-soft-border)] hover:bg-[var(--cadence-surface-elevated)]"
          >
            <Maximize2 className="h-3.5 w-3.5 text-[var(--cadence-accent-primary)]" />
            <span className="hidden sm:inline">Player</span>
          </Link>
        </div>
      </div>
    </motion.div>
  );
}
