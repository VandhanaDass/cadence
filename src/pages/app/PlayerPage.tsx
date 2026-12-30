import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Heart,
  ListMusic,
  Loader2,
  Minimize2,
  Pause,
  Play,
  Repeat,
  Repeat1,
  RotateCcw,
  Shuffle,
  SkipBack,
  SkipForward,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { Badge } from '@/components/common/Badge';
import { Button, IconButton } from '@/components/common/Button';
import { EqualizerBars } from '@/components/common/EqualizerBars';
import { AudioVisualizer } from '@/components/media/AudioVisualizer';
import { HeroVinylStage } from '@/components/media/HeroVinylStage';
import { MusicReactiveBackdrop } from '@/components/media/MusicReactiveBackdrop';
import { PageTransition } from '@/components/motion/MotionPrimitives';
import { ArtworkCover } from '@/components/ui/ArtworkCover';
import { EmptyState } from '@/components/ui/StateViews';
import { useLibrary } from '@/context/LibraryContext';
import { usePlayer } from '@/context/PlayerContext';
import { formatTime } from '@/services/tracksService';

export function PlayerPage() {
  const navigate = useNavigate();
  const {
    catalog,
    catalogSource,
    queue,
    currentIndex,
    currentTrack,
    isPlaying,
    isLoading,
    currentTime,
    duration,
    volume,
    isMuted,
    shuffle,
    repeat,
    error,
    playTrack,
    playIndex,
    togglePlayPause,
    nextTrack,
    previousTrack,
    seek,
    setVolume,
    toggleMute,
    toggleShuffle,
    cycleRepeat,
    removeFromQueue,
    reorderQueue,
    clearQueue,
    clearError,
  } = usePlayer();

  const { isFavorite, toggleFavorite } = useLibrary();
  const [showQueuePanel, setShowQueuePanel] = useState(true);
  const [show3DStage, setShow3DStage] = useState(false);

  const effectiveDuration = duration > 0 ? duration : currentTrack?.durationSeconds ?? 0;
  const repeatLabel =
    repeat === 'one' ? 'Repeat One' : repeat === 'all' ? 'Repeat All' : 'Repeat Off';
  const liked = currentTrack ? isFavorite(currentTrack.id) : false;

  return (
    <PageTransition className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="violet">HTML5 Audio Engine</Badge>
            <Badge variant={catalogSource === 'supabase' ? 'emerald' : 'amber'}>
              {catalogSource === 'supabase' ? 'Supabase Catalogue' : 'Self-Created Sample Audio'}
            </Badge>
          </div>
          <h1 className="mt-2 font-display text-2xl font-bold text-[var(--cadence-text)] sm:text-3xl">
            Music Player
          </h1>
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant={show3DStage ? 'primary' : 'secondary'}
            size="sm"
            onClick={() => setShow3DStage((prev) => !prev)}
            aria-pressed={show3DStage}
          >
            3D Stage
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => setShowQueuePanel((prev) => !prev)}
            aria-expanded={showQueuePanel}
          >
            <ListMusic className="h-4 w-4 text-[var(--cadence-accent-primary)]" aria-hidden="true" />
            Queue ({queue.length})
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-label="Minimize player"
            onClick={() => navigate('/discover')}
          >
            <Minimize2 className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">Minimize</span>
          </Button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--cadence-error-border)] bg-[var(--cadence-error-bg)] px-4 py-3 text-xs text-[var(--cadence-text)]"
        >
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="h-4 w-4 shrink-0 text-[var(--cadence-error)]" aria-hidden="true" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={clearError}
            aria-label="Dismiss audio error"
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--cadence-surface-muted)] text-[var(--cadence-text-secondary)] hover:text-[var(--cadence-text)] cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Expanded Player Card with Music-Reactive Atmospheric Backdrop */}
        <section
          className={`glass-panel rounded-3xl ${
            showQueuePanel ? 'lg:col-span-7' : 'lg:col-span-12'
          }`}
        >
          <MusicReactiveBackdrop
            gradientFrom={currentTrack?.gradientFrom ?? '#7c3aed'}
            gradientTo={currentTrack?.gradientTo ?? '#38bdf8'}
            isPlaying={isPlaying}
            className="rounded-3xl p-6 sm:p-8"
          >
            {!currentTrack ? (
              <EmptyState
                icon={ListMusic}
                title="No track loaded in player"
                description="Your playback queue is empty. Restore the sample catalogue tracks below to start listening."
                actionLabel="Load Sample Tracks"
                onAction={() => {
                  if (catalog[0]) {
                    playTrack(catalog[0], catalog);
                  }
                }}
              />
            ) : (
              <div className="flex flex-col items-center text-center">
                {show3DStage ? (
                  <HeroVinylStage
                    isPlaying={isPlaying}
                    accentColor={currentTrack.gradientFrom || '#F59E0B'}
                    size="lg"
                  />
                ) : (
                  <ArtworkCover
                    from={currentTrack.gradientFrom}
                    to={currentTrack.gradientTo}
                    src={currentTrack.artworkUrl}
                    label={currentTrack.title}
                    size="xl"
                    spinning={isPlaying && currentTrack.provider !== 'youtube'}
                    className="shadow-2xl"
                  />
                )}

                <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
                  <Badge variant="slate">{currentTrack.genre}</Badge>
                  <Badge variant="cyan">{currentTrack.sourceNote}</Badge>
                  {currentTrack.provider === 'youtube' && currentTrack.youtubeUrl && (
                    <a
                      href={currentTrack.youtubeUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-full border border-[var(--cadence-border-strong)] bg-[var(--cadence-surface)] px-3 py-1 text-xs font-semibold text-[var(--cadence-accent-cyan)] hover:bg-[var(--cadence-surface-hover)]"
                    >
                      Open on YouTube
                    </a>
                  )}
                </div>

                <div className="mt-4 flex items-center justify-center gap-3">
                  <h2 className="font-display text-2xl font-bold text-[var(--cadence-text)] sm:text-3xl">
                    {currentTrack.title}
                  </h2>
                  <IconButton
                    icon={
                      <Heart
                        className={`h-4 w-4 transition-transform ${
                          liked ? 'animate-pop-heart fill-current text-pink-500' : ''
                        }`}
                      />
                    }
                    label={liked ? `Remove ${currentTrack.title} from favourites` : `Add ${currentTrack.title} to favourites`}
                    aria-pressed={liked}
                    variant="secondary"
                    size="sm"
                    onClick={() => void toggleFavorite(currentTrack.id)}
                  />
                </div>
                <p className="mt-1 text-sm text-[var(--cadence-text-muted)]">
                  {currentTrack.artist} &middot; {currentTrack.album}
                </p>

                <div className="mt-3 flex items-center gap-2">
                  {isLoading ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin text-[var(--cadence-accent-cyan)]" aria-hidden="true" />
                      <span className="text-[11px] text-[var(--cadence-accent-cyan)]">
                        Buffering audio...
                      </span>
                    </>
                  ) : (
                    <>
                      <EqualizerBars active={isPlaying} />
                      <span className="text-[11px] text-[var(--cadence-text-muted)]">
                        {isPlaying ? 'Playing' : 'Paused'}
                      </span>
                    </>
                  )}
                </div>

                {/* Web Audio Visualizer for HTML5 Audio; honest note for YouTube IFrame */}
                {currentTrack.provider === 'youtube' ? (
                  <div className="mt-5 w-full rounded-2xl border border-[var(--cadence-border)] bg-[var(--cadence-surface-elevated)] px-4 py-3 text-xs text-[var(--cadence-text-secondary)]">
                    Video is streaming visibly in the floating YouTube player dock with official YouTube branding and controls.
                  </div>
                ) : (
                  <AudioVisualizer
                    isPlaying={isPlaying}
                    gradientFrom={currentTrack.gradientFrom}
                    gradientTo={currentTrack.gradientTo}
                    error={error}
                    className="mt-5"
                  />
                )}

                {/* Seekable Progress Bar */}
                <div className="mt-6 w-full space-y-2">
                  <input
                    type="range"
                    min={0}
                    max={effectiveDuration || 1}
                    step={0.1}
                    value={Math.min(currentTime, effectiveDuration || 1)}
                    onChange={(e) => seek(Number(e.target.value))}
                    aria-label="Track progress"
                    className="h-2.5 w-full cursor-pointer accent-violet-500"
                  />
                  <div className="flex justify-between font-mono text-xs text-[var(--cadence-text-muted)]">
                    <span>{formatTime(currentTime)}</span>
                    <span>{formatTime(effectiveDuration)}</span>
                  </div>
                </div>

                {/* Transport Controls */}
                <div className="mt-6 flex items-center justify-center gap-3 sm:gap-5">
                  <button
                    type="button"
                    onClick={toggleShuffle}
                    aria-label={shuffle ? 'Disable shuffle' : 'Enable shuffle'}
                    aria-pressed={shuffle}
                    title="Shuffle"
                    className={`flex h-11 w-11 items-center justify-center rounded-xl transition cursor-pointer ${
                      shuffle
                        ? 'border border-[var(--cadence-accent-soft-border)] bg-[var(--cadence-accent-soft)] text-[var(--cadence-accent-primary)] dark:text-violet-200'
                        : 'text-[var(--cadence-text-muted)] hover:bg-[var(--cadence-surface-muted)] hover:text-[var(--cadence-text)]'
                    }`}
                  >
                    <Shuffle className="h-4 w-4" />
                  </button>

                  <button
                    type="button"
                    onClick={previousTrack}
                    aria-label="Previous track"
                    className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[var(--cadence-border-strong)] bg-[var(--cadence-surface-elevated)] text-[var(--cadence-text)] transition hover:bg-[var(--cadence-surface-hover)] cursor-pointer"
                  >
                    <SkipBack className="h-5 w-5" />
                  </button>

                  <button
                    type="button"
                    onClick={togglePlayPause}
                    aria-label={isPlaying ? 'Pause' : 'Play'}
                    className="flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-r from-violet-600 to-sky-500 text-white shadow-[var(--cadence-shadow-glow)] transition hover:scale-105 cursor-pointer"
                  >
                    {isLoading ? (
                      <Loader2 className="h-6 w-6 animate-spin" />
                    ) : isPlaying ? (
                      <Pause className="h-6 w-6 fill-current" />
                    ) : (
                      <Play className="h-6 w-6 fill-current ml-0.5" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={nextTrack}
                    aria-label="Next track"
                    className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[var(--cadence-border-strong)] bg-[var(--cadence-surface-elevated)] text-[var(--cadence-text)] transition hover:bg-[var(--cadence-surface-hover)] cursor-pointer"
                  >
                    <SkipForward className="h-5 w-5" />
                  </button>

                  <button
                    type="button"
                    onClick={cycleRepeat}
                    aria-label={repeatLabel}
                    title={repeatLabel}
                    className={`flex h-11 w-11 items-center justify-center rounded-xl transition cursor-pointer ${
                      repeat !== 'off'
                        ? 'border border-[var(--cadence-info-border)] bg-[var(--cadence-info-bg)] text-[var(--cadence-info)] dark:text-sky-200'
                        : 'text-[var(--cadence-text-muted)] hover:bg-[var(--cadence-surface-muted)] hover:text-[var(--cadence-text)]'
                    }`}
                  >
                    {repeat === 'one' ? (
                      <Repeat1 className="h-4 w-4" />
                    ) : (
                      <Repeat className="h-4 w-4" />
                    )}
                  </button>
                </div>

                {/* Volume & Status Row */}
                <div className="mt-7 flex w-full flex-wrap items-center justify-between gap-4 border-t border-[var(--cadence-divider)] pt-5">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--cadence-text-muted)]">
                    <span className="rounded-lg border border-[var(--cadence-border)] bg-[var(--cadence-surface-muted)] px-2.5 py-1">
                      {repeatLabel}
                    </span>
                    {shuffle && (
                      <span className="rounded-lg border border-[var(--cadence-accent-soft-border)] bg-[var(--cadence-accent-soft)] px-2.5 py-1 text-[var(--cadence-accent-primary)] dark:text-violet-200">
                        Shuffle On
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={toggleMute}
                      aria-label={isMuted ? 'Unmute' : 'Mute'}
                      className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--cadence-border-strong)] bg-[var(--cadence-surface-elevated)] text-[var(--cadence-text)] hover:bg-[var(--cadence-surface-hover)] cursor-pointer"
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
                      aria-label="Volume"
                      className="w-28 cursor-pointer accent-sky-400"
                    />
                    <span className="w-9 text-right font-mono text-xs text-[var(--cadence-text-muted)]">
                      {Math.round((isMuted ? 0 : volume) * 100)}%
                    </span>
                  </div>
                </div>
              </div>
            )}
          </MusicReactiveBackdrop>
        </section>

        {/* Up Next Queue Panel */}
        {showQueuePanel && (
          <aside className="glass-panel flex flex-col rounded-3xl p-5 lg:col-span-5" id="queue">
            <div className="flex items-center justify-between border-b border-[var(--cadence-divider)] pb-3.5">
              <div className="flex items-center gap-2">
                <ListMusic className="h-4 w-4 text-[var(--cadence-accent-primary)]" aria-hidden="true" />
                <h2 className="font-display text-sm font-bold text-[var(--cadence-text)]">
                  Up Next ({queue.length})
                </h2>
              </div>

              <div className="flex items-center gap-2">
                {queue.length > 0 ? (
                  <button
                    type="button"
                    onClick={clearQueue}
                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--cadence-border)] bg-[var(--cadence-surface-muted)] px-2.5 py-1 text-[11px] text-[var(--cadence-text-secondary)] hover:text-[var(--cadence-text)] cursor-pointer"
                  >
                    <Trash2 className="h-3 w-3" aria-hidden="true" />
                    Clear
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      if (catalog[0]) playTrack(catalog[0], catalog);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--cadence-accent-soft-border)] bg-[var(--cadence-accent-soft)] px-2.5 py-1 text-[11px] font-semibold text-[var(--cadence-accent-primary)] dark:text-violet-200 cursor-pointer"
                  >
                    <RotateCcw className="h-3 w-3" aria-hidden="true" />
                    Restore
                  </button>
                )}
              </div>
            </div>

            {queue.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center py-10 text-center">
                <p className="text-sm font-semibold text-[var(--cadence-text)]">Queue is empty</p>
                <p className="mt-1 text-xs text-[var(--cadence-text-muted)]">
                  Add tracks from Home or Discovery, or click Restore above.
                </p>
              </div>
            ) : (
              <div className="mt-4 flex-1 space-y-2.5 overflow-y-auto">
                {queue.map((item, idx) => {
                  const active = idx === currentIndex;
                  return (
                    <div
                      key={`${item.id}-${idx}`}
                      className={`flex items-center justify-between gap-2 rounded-2xl border p-2.5 transition ${
                        active
                          ? 'border-[var(--cadence-accent-soft-border)] bg-[var(--cadence-accent-soft)]'
                          : 'border-[var(--cadence-border)] bg-[var(--cadence-surface)] hover:bg-[var(--cadence-surface-hover)]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => playIndex(idx)}
                        className="flex min-w-0 flex-1 items-center gap-3 text-left cursor-pointer"
                      >
                        <ArtworkCover
                          from={item.gradientFrom}
                          to={item.gradientTo}
                          src={item.artworkUrl}
                          label={item.title}
                          size="xs"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <p className="truncate text-xs font-semibold text-[var(--cadence-text)]">
                              {item.title}
                            </p>
                            {active && isPlaying && <EqualizerBars active className="shrink-0" />}
                          </div>
                          <p className="truncate text-[11px] text-[var(--cadence-text-muted)]">
                            {item.artist}
                          </p>
                        </div>
                      </button>

                      <div className="flex shrink-0 items-center gap-1">
                        <span className="mr-1 hidden font-mono text-[11px] text-[var(--cadence-text-muted)] sm:inline">
                          {item.duration}
                        </span>
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => reorderQueue(idx, idx - 1)}
                          aria-label={`Move ${item.title} up`}
                          className="flex h-7 w-7 items-center justify-center rounded-lg text-[var(--cadence-text-muted)] hover:bg-[var(--cadence-surface-muted)] hover:text-[var(--cadence-text)] disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === queue.length - 1}
                          onClick={() => reorderQueue(idx, idx + 1)}
                          aria-label={`Move ${item.title} down`}
                          className="flex h-7 w-7 items-center justify-center rounded-lg text-[var(--cadence-text-muted)] hover:bg-[var(--cadence-surface-muted)] hover:text-[var(--cadence-text)] disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => removeFromQueue(idx)}
                          aria-label={`Remove ${item.title} from queue`}
                          className="flex h-7 w-7 items-center justify-center rounded-lg text-[var(--cadence-text-muted)] hover:bg-[var(--cadence-error-bg)] hover:text-[var(--cadence-error)] cursor-pointer"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </aside>
        )}
      </div>
    </PageTransition>
  );
}
