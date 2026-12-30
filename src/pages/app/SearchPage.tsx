import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Search as SearchIcon } from 'lucide-react';
import { Badge } from '@/components/common/Badge';
import { YouTubeSearchPanel } from '@/components/media/YouTubeSearchPanel';
import { PlaylistCard } from '@/components/ui/PlaylistCard';
import { RoomCard } from '@/components/ui/RoomCard';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { EmptyState } from '@/components/ui/StateViews';
import { TrackCard } from '@/components/ui/TrackCard';
import { useLibrary } from '@/context/LibraryContext';
import { usePlayer } from '@/context/PlayerContext';
import { fetchActivePublicRooms } from '@/services/roomsService';
import type { RoomSummary, YouTubeLanguageFilter } from '@/types';

export function SearchPage() {
  const [searchParams] = useSearchParams();
  const { catalog, playTrack } = usePlayer();
  const { playlists } = useLibrary();

  const urlQuery = searchParams.get('q') ?? '';
  const [query, setQuery] = useState(urlQuery);
  const [debouncedQuery, setDebouncedQuery] = useState(urlQuery);
  const [ytLanguage, setYtLanguage] = useState<YouTubeLanguageFilter>('all');
  const [publicRooms, setPublicRooms] = useState<RoomSummary[]>([]);

  useEffect(() => {
    setQuery(urlQuery);
    setDebouncedQuery(urlQuery);
  }, [urlQuery]);

  useEffect(() => {
    let active = true;
    void fetchActivePublicRooms()
      .then((res) => {
        if (active) setPublicRooms(res.rooms);
      })
      .catch(() => {
        if (active) setPublicRooms([]);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(query);
    }, 300);
    return () => clearTimeout(timer);
  }, [query]);

  const q = debouncedQuery.trim().toLowerCase();

  const matchingTracks = useMemo(
    () =>
      catalog.filter(
        (t) =>
          !q ||
          t.title.toLowerCase().includes(q) ||
          t.artist.toLowerCase().includes(q) ||
          t.genre.toLowerCase().includes(q)
      ),
    [catalog, q]
  );

  const matchingRooms = useMemo(
    () =>
      publicRooms.filter(
        (r) =>
          !q ||
          r.name.toLowerCase().includes(q) ||
          r.inviteCode.toLowerCase().includes(q) ||
          r.description.toLowerCase().includes(q) ||
          r.hostName.toLowerCase().includes(q)
      ),
    [publicRooms, q]
  );

  const matchingPlaylists = useMemo(
    () =>
      playlists.filter(
        (p) => !q || p.name.toLowerCase().includes(q) || p.description.toLowerCase().includes(q)
      ),
    [playlists, q]
  );

  const hasResults =
    matchingTracks.length > 0 || matchingRooms.length > 0 || matchingPlaylists.length > 0;

  return (
    <div className="mx-auto max-w-7xl space-y-8">
      <div>
        <Badge variant="violet">Unified Search</Badge>
        <h1 className="mt-3 font-display text-2xl font-bold text-[var(--cadence-text)] sm:text-3xl">
          Search YouTube music, local tracks, playlists &amp; rooms
        </h1>
      </div>

      <div className="relative">
        <SearchIcon className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--cadence-text-muted)]" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search any song, Tamil/Hindi/English artist, playlist, or room invite code..."
          aria-label="Unified search"
          className="h-12 w-full rounded-2xl border border-[var(--cadence-border-strong)] bg-[var(--cadence-surface)] pl-11 pr-4 text-sm text-[var(--cadence-text)] placeholder:text-[var(--cadence-text-muted)] shadow-[var(--cadence-shadow-sm)] focus:border-[var(--cadence-accent-primary)] focus:outline-none"
        />
      </div>

      <YouTubeSearchPanel
        query={debouncedQuery}
        language={ytLanguage}
        onLanguageChange={setYtLanguage}
        onSelectSuggestion={(kw) => {
          setQuery(kw);
          setDebouncedQuery(kw);
        }}
      />

      {!hasResults ? (
        <EmptyState
          icon={SearchIcon}
          title={`No local library or room matches for "${query}"`}
          description="Check live YouTube search results above or search Tamil songs, artists, playlists, or a Room invite code."
          actionLabel="Clear Search"
          onAction={() => {
            setQuery('');
            setDebouncedQuery('');
          }}
        />
      ) : (
        <div className="space-y-10">
          {matchingTracks.length > 0 && (
            <section className="space-y-4">
              <SectionHeader title={`Tracks (${matchingTracks.length})`} />
              <div className="grid gap-3 md:grid-cols-2">
                {matchingTracks.map((track) => (
                  <TrackCard key={track.id} track={track} variant="row" />
                ))}
              </div>
            </section>
          )}

          {matchingRooms.length > 0 && (
            <section className="space-y-4">
              <SectionHeader title={`Listening Rooms (${matchingRooms.length})`} />
              <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
                {matchingRooms.map((room) => (
                  <RoomCard key={room.id} room={room} />
                ))}
              </div>
            </section>
          )}

          {matchingPlaylists.length > 0 && (
            <section className="space-y-4">
              <SectionHeader title={`Playlists (${matchingPlaylists.length})`} />
              <div className="grid gap-5 md:grid-cols-3">
                {matchingPlaylists.map((pl) => {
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
            </section>
          )}
        </div>
      )}
    </div>
  );
}
