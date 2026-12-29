import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Compass,
  Disc3,
  Heart,
  Info,
  Library,
  ListMusic,
  Lock,
  PlusCircle,
  Radio,
  Settings,
  Sparkles,
  Tv,
  User,
  Users,
} from 'lucide-react';
import { AnimatedMusicBackdrop } from '@/components/common/AnimatedMusicBackdrop';
import { Badge } from '@/components/common/Badge';
import { LinkButton } from '@/components/common/Button';
import { MusicIllustration } from '@/components/common/MusicIllustration';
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
  UiStatePreviewBar,
  type UiPreviewState,
} from '@/components/ui/StateViews';
import { TrackCard } from '@/components/ui/TrackCard';
import { useAuth } from '@/context/AuthContext';
import {
  fetchHomeDashboardData,
  type DashboardData,
  type DataSourceKind,
} from '@/services/dashboardService';

function SourceBadge({ source, demoLabel = 'Demo Catalogue' }: { source: DataSourceKind; demoLabel?: string }) {
  return (
    <Badge variant={source === 'supabase' ? 'emerald' : 'amber'}>
      {source === 'supabase' ? 'Live Database' : demoLabel}
    </Badge>
  );
}

function getGreetingPrefix(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

function getQuickShortcuts(isDemoMode: boolean) {
  return [
    { label: 'Discover', to: '/discover', icon: Compass },
    { label: 'Library', to: '/library', icon: Library },
    { label: 'Player', to: '/player', icon: Disc3 },
    { label: 'Playlists', to: '/playlists', icon: ListMusic },
    { label: 'Favourites', to: '/favorites', icon: Heart },
    { label: 'Rooms Hub', to: '/rooms', icon: Users },
    { label: 'Watch Party', to: isDemoMode ? '/watch/demo-party' : '/watch', icon: Tv },
    { label: 'Profile', to: '/profile', icon: User },
    { label: 'Settings', to: '/settings', icon: Settings },
  ] as const;
}

export function HomePage() {
  const navigate = useNavigate();
  const { authStatus, isDemoMode, profile: authProfile, settings } = useAuth();
  const quickShortcuts = useMemo(() => getQuickShortcuts(isDemoMode), [isDemoMode]);

  const [data, setData] = useState<DashboardData | null>(null);
  const [fetchStatus, setFetchStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [previewOverride, setPreviewOverride] = useState<UiPreviewState>('ready');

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

  const effectiveState: UiPreviewState =
    previewOverride !== 'ready'
      ? previewOverride
      : fetchStatus === 'loading'
        ? 'loading'
        : fetchStatus === 'error'
          ? 'error'
          : 'ready';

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
    <PageTransition className="mx-auto max-w-7xl space-y-10">
      {/* A. Personalized Hero & Primary Actions */}
      <section className="glass-panel relative overflow-hidden rounded-3xl">
        <AnimatedMusicBackdrop enableCursorGlow className="p-6 sm:p-8">
          <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
            <div className="flex items-center gap-5">
              <MusicIllustration variant="discover" className="hidden md:block" />
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="violet">
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    Cadence &mdash; Listen. Watch. Connect.
                  </Badge>
                  {data && (
                    <SourceBadge
                      source={data.profile.source}
                      demoLabel={authStatus === 'unconfigured' ? 'Demo Mode' : 'Sample Preview'}
                    />
                  )}
                </div>

                <p className="mt-3 text-xs font-semibold uppercase tracking-wider text-[var(--cadence-accent-primary)]">
                  {greetingPrefix}
                </p>
                <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-[var(--cadence-text)] sm:text-4xl">
                  Welcome back, {greetingName}
                </h1>
                <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[var(--cadence-text-secondary)]">
                  Explore tracks, organize playlists, launch a synchronized listening room, or watch
                  YouTube videos together with friends.
                </p>
              </div>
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
                <Compass className="h-4 w-4" aria-hidden="true" />
                Discover Music
              </LinkButton>
            </div>
          </div>
        </AnimatedMusicBackdrop>
      </section>

      {/* B. Quick-Access Shortcuts */}
      <section aria-label="Quick shortcuts" className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-8">
        {quickShortcuts.map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.to}
              to={item.to}
              className="cadence-surface flex items-center gap-2.5 rounded-2xl px-3.5 py-2.5 text-xs font-semibold text-[var(--cadence-text-secondary)] transition hover:-translate-y-0.5 hover:border-[var(--cadence-accent-soft-border)] hover:text-[var(--cadence-text)]"
            >
              <Icon className="h-4 w-4 shrink-0 text-[var(--cadence-accent-primary)]" aria-hidden="true" />
              <span className="truncate">{item.label}</span>
            </Link>
          );
        })}
      </section>

      {/* Data Transparency Strip */}
      <div className="flex flex-col justify-between gap-3 rounded-2xl border border-[var(--cadence-border)] bg-[var(--cadence-surface-elevated)] px-4 py-3 lg:flex-row lg:items-center">
        <div className="flex items-start gap-2.5 text-xs text-[var(--cadence-text-secondary)] sm:items-center">
          <Info className="h-4 w-4 shrink-0 text-[var(--cadence-accent-cyan)] mt-0.5 sm:mt-0" aria-hidden="true" />
          <span>
            {authStatus === 'authenticated'
              ? 'Connected to Supabase. Real profile, history, tracks, and public rooms load from your database; unconfigured sections stay clearly labelled.'
              : 'Demo mode active: curated tracks come from self-created local audio files. Live trending metrics, rooms, and friends require Supabase configuration.'}
          </span>
        </div>

        <UiStatePreviewBar value={previewOverride} onChange={setPreviewOverride} />
      </div>

      {effectiveState === 'loading' && (
        <div className="space-y-8">
          <LoadingGrid count={3} />
          <LoadingGrid count={3} />
        </div>
      )}

      {effectiveState === 'error' && (
        <ErrorState
          title="Unable to load Home Dashboard"
          description="Something went wrong while fetching your dashboard feed. Retry or inspect your Supabase configuration."
          onRetry={() => {
            setPreviewOverride('ready');
            void loadDashboard();
          }}
        />
      )}

      {effectiveState === 'empty' && (
        <EmptyState
          icon={Compass}
          title="Your dashboard preview is empty"
          description="Discover tracks, create a listening room, or return to the sample feed."
          actionLabel="Restore Dashboard Feed"
          onAction={() => setPreviewOverride('ready')}
        />
      )}

      {effectiveState === 'ready' && data && (
        <>
          {/* B2. Real Tamil Music Discovery Spotlight */}
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <SectionHeader
                title="Tamil Music Discovery"
                subtitle="Jump straight into real Tamil hits, melodies, romantic tracks, classics, indie & latest releases via YouTube"
                actionLabel="Open Tamil Discovery"
                actionTo="/discover?lang=ta"
              />
              <Badge variant="violet">Real YouTube Search</Badge>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {TAMIL_DISCOVERY_CATEGORIES.map((category) => (
                <Link
                  key={category.id}
                  to={`/discover?lang=ta&tamil=${encodeURIComponent(category.id)}`}
                  className="cadence-surface flex items-center justify-between gap-3 rounded-2xl px-4 py-3.5 transition hover:-translate-y-0.5 hover:border-[var(--cadence-accent-soft-border)]"
                >
                  <div>
                    <p className="font-display text-sm font-bold text-[var(--cadence-text)]">
                      {category.label}
                    </p>
                    <p className="text-[11px] text-[var(--cadence-text-muted)]">
                      {category.tamilLabel}
                    </p>
                  </div>
                  <Badge variant="cyan">Explore</Badge>
                </Link>
              ))}
            </div>
          </section>

          {/* C. Popular Genres */}
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <SectionHeader
                title="Popular Genres"
                subtitle={
                  favoriteGenreSet.size > 0
                    ? 'Highlighting genres selected during onboarding — click any genre to filter Discovery'
                    : 'Browse audio collections by genre in Discovery'
                }
                actionLabel="Browse All Genres"
                actionTo="/discover"
              />
              <SourceBadge source={data.popularGenres.source} />
            </div>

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

          {/* D. Trending & Recommended Music */}
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <SectionHeader
                title="Recommended Music"
                subtitle={
                  data.recommended.source === 'supabase'
                    ? 'Tracks from your configured Supabase music catalogue'
                    : 'Demo catalogue selection (self-created audio — no fake chart metrics)'
                }
                actionLabel="Open Discovery"
                actionTo="/discover"
              />
              <SourceBadge source={data.recommended.source} demoLabel="Demo Audio" />
            </div>

            {data.recommended.items.length === 0 ? (
              <EmptyState
                title="No tracks saved to your catalogue yet"
                description="Search real Tamil & global tracks in Music Discovery using the YouTube player."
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
            <div className="flex flex-wrap items-center justify-between gap-2">
              <SectionHeader
                title="Popular Artists"
                subtitle="Explore featured creators in the active catalogue"
                actionLabel="Explore Artists"
                actionTo="/discover"
              />
              <SourceBadge source={data.popularArtists.source} />
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {data.popularArtists.items.map((artist) => (
                <ArtistCard key={artist.id} artist={artist} />
              ))}
            </div>
          </section>

          {/* F. Recently Played (real history only) */}
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <SectionHeader
                title="Recently Played"
                subtitle="Real playback history recorded for signed-in listeners"
                actionLabel="Open Player"
                actionTo="/player"
              />
              <Badge variant={data.recentlyPlayed.isRealHistory ? 'emerald' : 'slate'}>
                {data.recentlyPlayed.isRealHistory ? 'Account History' : 'No History Yet'}
              </Badge>
            </div>

            {data.recentlyPlayed.items.length === 0 ? (
              <EmptyState
                icon={Disc3}
                title="No real listening history recorded yet"
                description={
                  authStatus === 'authenticated'
                    ? 'Play a track in Discover to record real playback history to your account.'
                    : 'Real listening history is saved when connected to a signed-in Supabase account.'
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
            <div className="flex flex-wrap items-center justify-between gap-2">
              <SectionHeader
                title="Popular Playlists"
                subtitle="Browse community collections or create your own playlists"
                actionLabel="Explore Playlists"
                actionTo="/playlists"
              />
              <SourceBadge source={data.popularPlaylists.source} demoLabel="Demo Curations" />
            </div>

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
              <div className="flex flex-wrap items-center justify-between gap-2">
                <SectionHeader
                  title="Active Listening Rooms"
                  subtitle="Live public listening rooms from Supabase"
                  actionLabel="Rooms Hub"
                  actionTo="/rooms"
                />
                <Badge variant={data.activeRooms.isLiveBackend ? 'emerald' : 'slate'}>
                  {data.activeRooms.isLiveBackend ? 'Live Backend' : 'No Live Rooms'}
                </Badge>
              </div>

              {data.activeRooms.items.length === 0 ? (
                <EmptyState
                  icon={Radio}
                  title="No active public rooms on backend"
                  description={
                    isDemoMode
                      ? 'No active backend rooms right now. Create a room or try the local multi-tab Demo Sandbox Room.'
                      : 'No active public rooms are currently open in Supabase. Create a listening room and invite friends!'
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
              <div className="flex flex-wrap items-center justify-between gap-2">
                <SectionHeader
                  title="Friends Activity"
                  subtitle="Social listening updates honoring privacy preferences"
                />
                <Badge variant={activityVisible ? 'violet' : 'amber'}>
                  {activityVisible ? 'Social Ready' : 'Activity Hidden'}
                </Badge>
              </div>

              <div className="cadence-surface rounded-3xl p-5 space-y-4">
                {!activityVisible ? (
                  <div className="flex items-start gap-3 text-xs text-[var(--cadence-text-secondary)]">
                    <Lock className="h-4 w-4 shrink-0 text-[var(--cadence-warning)] mt-0.5" aria-hidden="true" />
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
                      <Users className="h-4 w-4 text-[var(--cadence-accent-cyan)]" aria-hidden="true" />
                      <span>Friends social graph arriving in upcoming prompt</span>
                    </div>
                    <p className="text-xs leading-relaxed text-[var(--cadence-text-muted)]">
                      No invented online friends are displayed here. Once friend connections are
                      enabled, friends who opt into activity visibility will appear live.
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

          {/* J. Discover Together Showcase */}
          <section className="space-y-4">
            <SectionHeader
              title="Discover Together"
              subtitle="Signature shared-session experiences across Cadence"
            />
            <div className="grid gap-4 md:grid-cols-3">
              <div className="cadence-surface-elevated rounded-3xl p-5 flex flex-col justify-between gap-4">
                <div>
                  <Badge variant="violet">Listening Rooms</Badge>
                  <h3 className="mt-3 font-display text-lg font-bold text-[var(--cadence-text)]">
                    Shared Audio Rooms
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-[var(--cadence-text-muted)]">
                    Create public or invite-only spaces with host playback controls and shared
                    track queues.
                  </p>
                </div>
                <LinkButton to="/rooms" variant="secondary" size="sm">
                  Open Rooms
                </LinkButton>
              </div>

              <div className="cadence-surface-elevated rounded-3xl p-5 flex flex-col justify-between gap-4">
                <div>
                  <Badge variant="cyan">Watch Together</Badge>
                  <h3 className="mt-3 font-display text-lg font-bold text-[var(--cadence-text)]">
                    YouTube Watch Parties
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-[var(--cadence-text-muted)]">
                    Paste supported YouTube links and watch in sync using the official YouTube
                    IFrame Player API.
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

              <div className="cadence-surface-elevated rounded-3xl p-5 flex flex-col justify-between gap-4">
                <div>
                  <Badge variant="amber">Upcoming Feature</Badge>
                  <h3 className="mt-3 font-display text-lg font-bold text-[var(--cadence-text)]">
                    Living Rooms &amp; Events
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-[var(--cadence-text-muted)]">
                    Music-reactive visual environments, scheduled listening events, and
                    collaborative playlists arrive in upcoming milestones.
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
