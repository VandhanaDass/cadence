import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Heart, ListMusic, LogOut, Settings } from 'lucide-react';
import { Badge } from '@/components/common/Badge';
import { Button, LinkButton } from '@/components/common/Button';
import { Avatar } from '@/components/ui/Avatar';
import { PlaylistCard } from '@/components/ui/PlaylistCard';
import { EmptyState } from '@/components/ui/StateViews';
import { TrackCard } from '@/components/ui/TrackCard';
import { useAuth } from '@/context/AuthContext';
import { useLibrary } from '@/context/LibraryContext';
import { usePlayer } from '@/context/PlayerContext';

export function ProfilePage() {
  const navigate = useNavigate();
  const { authStatus, profile, signOut } = useAuth();
  const { catalog, playTrack } = usePlayer();
  const { favoriteIds, playlists } = useLibrary();

  const [activeTab, setActiveTab] = useState<'favorites' | 'playlists'>('favorites');
  const favoriteTracks = catalog.filter((t) => favoriteIds.has(t.id));

  async function handleSignOut() {
    try {
      await signOut();
    } finally {
      navigate('/login', { replace: true });
    }
  }

  const initials = profile.displayName
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="mx-auto max-w-6xl space-y-8">
      {/* Profile Hero Card */}
      <section className="glass-panel relative overflow-hidden rounded-3xl p-6 sm:p-8">
        <div className="pointer-events-none absolute -right-20 -top-20 h-60 w-60 rounded-full bg-pink-500/20 blur-3xl" />

        <div className="relative z-10 flex flex-col justify-between gap-6 sm:flex-row sm:items-center">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
            <Avatar initials={initials || 'AM'} src={profile.avatarUrl} size="lg" online />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-display text-2xl font-bold text-[var(--cadence-text)] sm:text-3xl">
                  {profile.displayName}
                </h1>
                <Badge variant={authStatus === 'authenticated' ? 'emerald' : 'violet'}>
                  {authStatus === 'authenticated' ? 'Authenticated' : 'Demo Profile'}
                </Badge>
              </div>
              <p className="text-sm font-mono text-pink-500">@{profile.username}</p>
              <p className="mt-2 max-w-xl text-xs leading-relaxed text-[var(--cadence-text-secondary)] sm:text-sm">
                {profile.bio || 'Social music listener and watch party host.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <LinkButton to="/settings" variant="secondary" size="md">
              <Settings className="h-4 w-4" />
              Edit Profile &amp; Settings
            </LinkButton>
            {authStatus === 'authenticated' ? (
              <Button type="button" variant="ghost" size="md" onClick={() => void handleSignOut()}>
                <LogOut className="h-4 w-4" />
                Sign Out
              </Button>
            ) : (
              <LinkButton to="/login" variant="primary" size="md">
                Sign In
              </LinkButton>
            )}
          </div>
        </div>

        <div className="relative z-10 mt-6 grid grid-cols-3 gap-4 border-t border-[var(--cadence-divider)] pt-5 sm:max-w-md">
          <div>
            <p className="font-display text-xl font-bold text-[var(--cadence-text)]">{playlists.length}</p>
            <p className="text-xs text-[var(--cadence-text-muted)]">Playlists</p>
          </div>
          <div>
            <p className="font-display text-xl font-bold text-[var(--cadence-text)]">{favoriteTracks.length}</p>
            <p className="text-xs text-[var(--cadence-text-muted)]">Favourites</p>
          </div>
          <div>
            <p className="font-display text-xl font-bold text-[var(--cadence-text)]">{catalog.length}</p>
            <p className="text-xs text-[var(--cadence-text-muted)]">Catalogue</p>
          </div>
        </div>
      </section>

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-[var(--cadence-divider)] pb-3">
        <button
          type="button"
          onClick={() => setActiveTab('favorites')}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition cursor-pointer ${
            activeTab === 'favorites'
              ? 'bg-[var(--cadence-accent-soft)] text-[var(--cadence-text)] border border-[var(--cadence-accent-soft-border)]'
              : 'text-[var(--cadence-text-muted)] hover:text-[var(--cadence-text)]'
          }`}
        >
          <Heart className="h-3.5 w-3.5" />
          Favourite Tracks ({favoriteTracks.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('playlists')}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition cursor-pointer ${
            activeTab === 'playlists'
              ? 'bg-[var(--cadence-accent-soft)] text-[var(--cadence-text)] border border-[var(--cadence-accent-soft-border)]'
              : 'text-[var(--cadence-text-muted)] hover:text-[var(--cadence-text)]'
          }`}
        >
          <ListMusic className="h-3.5 w-3.5" />
          Playlists ({playlists.length})
        </button>
      </div>

      {activeTab === 'favorites' ? (
        favoriteTracks.length === 0 ? (
          <EmptyState
            icon={Heart}
            title="No favourite tracks saved"
            description="Heart tracks in Discovery to display them on your profile."
          />
        ) : (
          <div className="space-y-3">
            {favoriteTracks.map((track) => (
              <TrackCard key={track.id} track={track} variant="row" />
            ))}
          </div>
        )
      ) : playlists.length === 0 ? (
        <EmptyState
          icon={ListMusic}
          title="No playlists created"
          description="Create a playlist in My Playlists to see it here."
        />
      ) : (
        <div className="grid gap-5 md:grid-cols-3">
          {playlists.map((pl) => {
            const tracks = pl.trackIds
              .map((id) => catalog.find((t) => t.id === id))
              .filter((t): t is NonNullable<typeof t> => Boolean(t));
            return (
              <PlaylistCard
                key={pl.id}
                playlist={{
                  id: pl.id,
                  name: pl.name,
                  description: pl.description,
                  trackCount: pl.trackIds.length,
                  isPublic: pl.isPublic,
                  gradientFrom: pl.gradientFrom,
                  gradientTo: pl.gradientTo,
                  coverUrl: pl.coverUrl,
                  creatorName: pl.creatorName,
                }}
                to={`/playlists/${pl.id}`}
                onPlay={tracks.length > 0 ? () => playTrack(tracks[0], tracks) : undefined}
              />
            );
          })}
        </div>
      )}
    </div>
  );
}
