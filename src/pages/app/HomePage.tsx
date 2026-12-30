import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Compass,
  Disc3,
  Lock,
  PlusCircle,
  Radio,
  Users,
} from 'lucide-react';
import { AnimatedMusicBackdrop } from '@/components/common/AnimatedMusicBackdrop';
import { Badge } from '@/components/common/Badge';
import { LinkButton } from '@/components/common/Button';
import { HeroVinylStage } from '@/components/media/HeroVinylStage';
import { TAMIL_DISCOVERY_CATEGORIES } from '@/components/media/TamilMusicDiscoverySection';
import { PageTransition } from '@/components/motion/MotionPrimitives';
import { ArtistCard, GenrePillCard } from '@/components/ui/ArtistCard';
import { PlaylistCard } from '@/components/ui/PlaylistCard';
import { RoomCard } from '@/components/ui/RoomCard';
import { SectionHeader } from '@/components/ui/SectionHeader';
import {
  EmptyState,
  ErrorState,
  LoadingGrid,
} from '@/components/ui/StateViews';
import { TrackCard } from '@/components/ui/TrackCard';
import { useAuth } from '@/context/AuthContext';
import { useOptionalPlayer } from '@/context/PlayerContext';
import {
  fetchHomeDashboardData,
  type DashboardData,
} from '@/services/dashboardService';

function getGreetingPrefix(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

export function HomePage() {
  const navigate = useNavigate();
  const { authStatus, isDemoMode, profile: authProfile, settings } = useAuth();
  const player = useOptionalPlayer();

  const [data, setData] = useState<DashboardData | null>(null);
  const [fetchStatus, setFetchStatus] = useState<'loading' | 'ready' | 'error'>('loading');

  const loadDashboard = useCallback(async () => {
    setFetchStatus('loading');
    try {
      const result = await fetchHomeDashboardData();
      setData(result);
      setFetchStatus('ready');
    } catch {
      setFetchStatus('error');
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadDashboard();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadDashboard]);

  const effectiveState = fetchStatus;

  const greetingName =
    authStatus === 'authenticated'
      ? authProfile.displayName
      : data?.profile.displayName || authProfile.displayName || 'Listener';

  const greetingPrefix = useMemo(() => getGreetingPrefix(), []);
  const favoriteGenreSet = useMemo(
    () => new Set(authProfile.favoriteGenres.map((g) => g.toLowerCase())),
    [authProfile.favoriteGenres]
  );

  const activityVisible =
    authStatus === 'authenticated' && data
      ? data.showListeningActivity && settings.showListeningActivity
      : settings.showListeningActivity;

  return (
    <PageTransition className="mx-auto max-w-7xl space-y-12">
      {/* A. Personalized Hero & Primary Actions */}
      <section className="relative overflow-hidden rounded-3xl border border-[var(--cadence-border)] bg-[var(--cadence-surface)] shadow-[var(--cadence-shadow-elevated)]">
        <AnimatedMusicBackdrop enableCursorGlow className="relative p-7 sm:p-10">
          <div className="relative z-10 flex flex-col justify-between gap-8 lg:flex-row lg:items-center">
            <div className="min-w-0 flex-1 space-y-6">
              <div className="space-y-3">
                <h1 className="font-display text-3xl font-normal tracking-tight text-[var(--cadence-text)] sm:text-5xl">
                  {greetingPrefix} &mdash; Welcome back, {greetingName}
                </h1>
                <p className="max-w-2xl text-sm leading-relaxed text-[var(--cadence-text-secondary)] sm:text-base">
                  Cadence &mdash; Listen. Watch. Connect. Explore tracks, organize playlists,
                  launch a synchronized listening room, or watch YouTube videos together with
                  friends.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <LinkButton to="/rooms/create" variant="primary" size="lg">
                  <PlusCircle className="h-4 w-4" aria-hidden="true" />
                  Create Room
                </LinkButton>
                <LinkButton to="/rooms/join" variant="secondary" size="md">
                  <Radio className="h-4 w-4 text-[var(--cadence-accent-primary)]" aria-hidden="true" />
                  Join Room
                </LinkButton>
                <LinkButton to="/discover" variant="outline" size="md">
                  <Compass className="h-4 w-4 text-[var(--cadence-accent-primary)]" aria-hidden="true" />
                  Discover Music
                </LinkButton>
              </div>
            </div>

            <HeroVinylStage isPlaying={Boolean(player?.isPlaying)} />
          </div>
        </AnimatedMusicBackdrop>
      </section>

      {effectiveState === 'loading' && (
        <div className="space-y-8">
          <LoadingGrid count={3} />
          <LoadingGrid count={3} />
        </div>
      )}

      {effectiveState === 'error' && (
        <ErrorState
          title="Unable to load Home Dashboard"
          description="Something went wrong while fetching your dashboard feed. Please try again."
          onRetry={() => {
            void loadDashboard();
          }}
        />
      )}

      {effectiveState === 'ready' && data && (
        <>
          {/* B. Tamil Music Discovery */}
          <section className="space-y-5">
            <SectionHeader
              title="Tamil Music Discovery"
              subtitle="Jump straight into Tamil hits, melodies, romantic tracks, classics, indie, and latest releases"
              actionLabel="Open Tamil Discovery"
              actionTo="/discover?lang=ta"
            />
            <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
              {TAMIL_DISCOVERY_CATEGORIES.map((category) => (
                <Link
                  key={category.id}
                  to={`/discover?lang=ta&tamil=${encodeURIComponent(category.id)}`}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--cadence-border)] bg-[var(--cadence-surface)] px-4 py-4 shadow-[var(--cadence-shadow-sm)] transition-colors duration-200 hover:border-[var(--cadence-accent-soft-border)] hover:bg-[var(--cadence-surface-elevated)]"
                >
                  <div className="space-y-0.5">
                    <p className="text-sm font-semibold text-[var(--cadence-text)]">
                      {category.label}
                    </p>
                    <p className="text-xs text-[var(--cadence-text-muted)]">
                      {category.tamilLabel}
                    </p>
                  </div>
                  <Badge variant="violet">Explore</Badge>
                </Link>
              ))}
            </div>
          </section>

          {/* C. Popular Genres */}
          <section className="space-y-4">
            <SectionHeader
              title="Popular Genres"
              subtitle={
                favoriteGenreSet.size > 0
                  ? 'Highlighting your selected genres — click any genre to filter Discovery'
                  : 'Browse audio collections by genre in Discovery'
              }
              actionLabel="Browse All Genres"
              actionTo="/discover"
            />

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {data.popularGenres.items.map((genre) => (
                <GenrePillCard
                  key={genre.id}
                  name={genre.name}
                  trackCount={genre.trackCount}
                  gradientFrom={genre.gradientFrom}
                  gradientTo={genre.gradientTo}
                  active={favoriteGenreSet.has(genre.name.toLowerCase())}
                  onClick={() => navigate(`/discover?genre=${encodeURIComponent(genre.name)}`)}
                />
              ))}
            </div>
          </section>

          {/* D. Recommended Music */}
          <section className="space-y-4">
            <SectionHeader
              title="Recommended Music"
              subtitle="Curated tracks ready to play or queue"
              actionLabel="Open Discovery"
              actionTo="/discover"
            />

            {data.recommended.items.length === 0 ? (
              <EmptyState
                title="No tracks saved to your catalogue yet"
                description="Search Tamil and global tracks in Music Discovery."
                actionLabel="Discover Tamil & YouTube Music"
                onAction={() => navigate('/discover?lang=ta')}
              />
            ) : (
              <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {data.recommended.items.map((track) => (
                  <TrackCard key={track.id} track={track} variant="grid" />
                ))}
              </div>
            )}
          </section>

          {/* E. Popular Artists */}
          <section className="space-y-4">
            <SectionHeader
              title="Popular Artists"
              subtitle="Explore featured creators in the active catalogue"
              actionLabel="Explore Artists"
              actionTo="/discover"
            />

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {data.popularArtists.items.map((artist) => (
                <ArtistCard key={artist.id} artist={artist} />
              ))}
            </div>
          </section>

          {/* F. Recently Played */}
          <section className="space-y-4">
            <SectionHeader
              title="Recently Played"
              subtitle="Your recent playback history"
              actionLabel="Open Player"
              actionTo="/player"
            />

            {data.recentlyPlayed.items.length === 0 ? (
              <EmptyState
                icon={Disc3}
                title="No real listening history recorded yet"
                description={
                  authStatus === 'authenticated'
                    ? 'Play a track in Discover to start building your listening history.'
                    : 'Sign in to save your listening history across sessions.'
                }
                actionLabel={isDemoMode ? 'Explore Demo Tracks' : 'Discover Tamil & Music'}
                onAction={() => navigate(isDemoMode ? '/discover' : '/discover?lang=ta')}
              />
            ) : (
              <div className="grid gap-3 md:grid-cols-2">
                {data.recentlyPlayed.items.map((track) => (
                  <TrackCard key={track.id} track={track} variant="row" />
                ))}
              </div>
            )}
          </section>

          {/* G. Recommended Playlists */}
          <section className="space-y-4">
            <SectionHeader
              title="Popular Playlists"
              subtitle="Browse collections or create your own playlists"
              actionLabel="Explore Playlists"
              actionTo="/playlists"
            />

            <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
              {data.popularPlaylists.items.map((playlist) => (
                <PlaylistCard
                  key={playlist.id}
                  playlist={playlist}
                  to={data.popularPlaylists.source === 'supabase' ? `/playlists/${playlist.id}` : '/playlists'}
                />
              ))}
            </div>
          </section>

          {/* H. Active Listening Rooms & I. Friends Listening Activity */}
          <div className="grid gap-8 xl:grid-cols-12">
            <section className="min-w-0 space-y-4 xl:col-span-7">
              <SectionHeader
                title="Active Listening Rooms"
                subtitle="Join a live public listening room"
                actionLabel="Rooms Hub"
                actionTo="/rooms"
              />

              {data.activeRooms.items.length === 0 ? (
                <EmptyState
                  icon={Radio}
                  title="No active public rooms on backend"
                  description={
                    isDemoMode
                      ? 'No active rooms right now. Create a room or try the local multi-tab Demo Sandbox Room.'
                      : 'No public listening rooms are open right now. Start one and invite friends.'
                  }
                  actionLabel={isDemoMode ? 'Open Listening Rooms' : 'Create Listening Room'}
                  onAction={() => navigate(isDemoMode ? '/rooms' : '/rooms/create')}
                />
              ) : (
                <div className="grid gap-5 md:grid-cols-2">
                  {data.activeRooms.items.map((room) => (
                    <RoomCard key={room.id} room={room} />
                  ))}
                </div>
              )}
            </section>

            <section className="min-w-0 space-y-4 xl:col-span-5">
              <SectionHeader
                title="Friends Activity"
                subtitle="See what friends are listening to"
              />

              <div className="rounded-3xl border border-[var(--cadence-border)] bg-[var(--cadence-surface)] p-6 shadow-[var(--cadence-shadow-sm)] space-y-4">
                {!activityVisible ? (
                  <div className="flex items-start gap-3 text-xs text-[var(--cadence-text-secondary)]">
                    <Lock className="h-4 w-4 shrink-0 text-[var(--cadence-accent-primary)] mt-0.5" aria-hidden="true" />
                    <div className="space-y-2">
                      <p className="font-semibold text-[var(--cadence-text)]">
                        Listening activity is set to private
                      </p>
                      <p className="text-[var(--cadence-text-muted)]">
                        Your current Privacy setting hides friend activity sharing. Update it
                        anytime in Settings.
                      </p>
                      <LinkButton to="/settings" variant="secondary" size="sm">
                        Privacy Settings
                      </LinkButton>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col items-start gap-3">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[var(--cadence-text)]">
                      <Users className="h-4 w-4 text-[var(--cadence-accent-primary)]" aria-hidden="true" />
                      <span>No friend activity yet</span>
                    </div>
                    <p className="text-xs leading-relaxed text-[var(--cadence-text-muted)]">
                      Join a listening room or start a watch party to listen together with friends
                      in real time.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <LinkButton
                        to={isDemoMode ? '/rooms/demo-midnight-lofi' : '/rooms'}
                        variant="secondary"
                        size="sm"
                      >
                        {isDemoMode ? 'Try Multi-Tab Room' : 'Browse Listening Rooms'}
                      </LinkButton>
                      <LinkButton to="/settings" variant="ghost" size="sm">
                        Privacy Controls
                      </LinkButton>
                    </div>
                  </div>
                )}
              </div>
            </section>
          </div>

          {/* J. Discover Together */}
          <section className="space-y-5">
            <SectionHeader
              title="Discover Together"
              subtitle="Shared listening and watch-party sessions across Cadence"
            />
            <div className="grid gap-5 md:grid-cols-3">
              <div className="flex flex-col justify-between gap-4 rounded-3xl border border-[var(--cadence-border)] bg-[var(--cadence-surface)] p-6 shadow-[var(--cadence-shadow-sm)] transition-colors duration-200 hover:border-[var(--cadence-accent-soft-border)]">
                <div>
                  <h3 className="text-lg font-semibold text-[var(--cadence-text)]">
                    Shared Audio Rooms
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-[var(--cadence-text-secondary)]">
                    Create public or invite-only spaces with host playback controls and shared
                    track queues.
                  </p>
                </div>
                <LinkButton to="/rooms" variant="secondary" size="sm">
                  Open Rooms
                </LinkButton>
              </div>

              <div className="flex flex-col justify-between gap-4 rounded-3xl border border-[var(--cadence-border)] bg-[var(--cadence-surface)] p-6 shadow-[var(--cadence-shadow-sm)] transition-colors duration-200 hover:border-[var(--cadence-accent-soft-border)]">
                <div>
                  <h3 className="text-lg font-semibold text-[var(--cadence-text)]">
                    YouTube Watch Parties
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-[var(--cadence-text-secondary)]">
                    Paste YouTube links and watch in sync with live chat, reactions, and shared
                    playback controls.
                  </p>
                </div>
                <LinkButton
                  to={isDemoMode ? '/watch/demo-party' : '/watch'}
                  variant="secondary"
                  size="sm"
                >
                  {isDemoMode ? 'Launch Watch Party' : 'Open Watch Parties'}
                </LinkButton>
              </div>

              <div className="flex flex-col justify-between gap-4 rounded-3xl border border-[var(--cadence-border)] bg-[var(--cadence-surface)] p-6 shadow-[var(--cadence-shadow-sm)] transition-colors duration-200 hover:border-[var(--cadence-accent-soft-border)]">
                <div>
                  <h3 className="text-lg font-semibold text-[var(--cadence-text)]">
                    Custom Playlists
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-[var(--cadence-text-secondary)]">
                    Organize your favourite tracks, upload custom cover art, and build queues for
                    any mood.
                  </p>
                </div>
                <LinkButton to="/playlists" variant="outline" size="sm">
                  Manage Playlists
                </LinkButton>
              </div>
            </div>
          </section>
        </>
      )}
    </PageTransition>
  );
}
