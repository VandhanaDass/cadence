import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Compass, Info, Play, Search, Sparkles, X } from 'lucide-react';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { MusicIllustration } from '@/components/common/MusicIllustration';
import { TamilMusicDiscoverySection } from '@/components/media/TamilMusicDiscoverySection';
import { YouTubeSearchPanel } from '@/components/media/YouTubeSearchPanel';
import { PageTransition } from '@/components/motion/MotionPrimitives';
import { ArtistCard, GenrePillCard } from '@/components/ui/ArtistCard';
import { PlaylistCard } from '@/components/ui/PlaylistCard';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { Select } from '@/components/ui/Select';
import {
  EmptyState,
  ErrorState,
  LoadingGrid,
  UiStatePreviewBar,
  type UiPreviewState,
} from '@/components/ui/StateViews';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/Tabs';
import { TrackCard } from '@/components/ui/TrackCard';
import { usePlayer } from '@/context/PlayerContext';
import { hasYouTubeSearchProxy } from '@/lib/env';
import type { DiscoveryCatalogueData } from '@/services/musicProvider';
import {
  fetchDiscoveryCatalogue,
  filterDiscoveryCatalogue,
} from '@/services/tracksService';
import type { YouTubeLanguageFilter } from '@/types';

type SortOption = 'newest' | 'title' | 'artist';
type ScopeTab = 'all' | 'tracks' | 'artists' | 'playlists' | 'genres';

const DEMO_SEARCH_SUGGESTIONS = [
  'Moonlit',
  'Synthwave',
  'Nora Halcyon',
  'Ambient',
  'Chillhop',
] as const;

const LIVE_SEARCH_SUGGESTIONS = [
  'Tamil Hits',
  'தமிழ் மெலடி',
  'Vaseegara',
  'Anirudh',
  'A. R. Rahman',
] as const;

export function DiscoverPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { playTrack } = usePlayer();

  const initialQuery = searchParams.get('q') ?? '';
  const initialGenre = searchParams.get('genre') ?? 'All';
  const initialTamilCategory = searchParams.get('tamil') ?? undefined;
  const initialLangParam = searchParams.get('lang');

  const [searchInput, setSearchInput] = useState(initialQuery);
  const [debouncedQuery, setDebouncedQuery] = useState(initialQuery);
  const [selectedGenre, setSelectedGenre] = useState<string>(initialGenre);
  const [sortBy, setSortBy] = useState<SortOption>('newest');
  const [scopeTab, setScopeTab] = useState<ScopeTab>('all');
  const [ytLanguage, setYtLanguage] = useState<YouTubeLanguageFilter>(
    initialLangParam === 'ta' || initialTamilCategory ? 'ta' : 'all'
  );

  const [catalogue, setCatalogue] = useState<DiscoveryCatalogueData | null>(null);
  const [fetchStatus, setFetchStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [uiOverride, setUiOverride] = useState<UiPreviewState>('ready');

  useEffect(() => {
    setSearchInput(initialQuery);
    setDebouncedQuery(initialQuery);
  }, [initialQuery]);

  useEffect(() => {
    setSelectedGenre(initialGenre);
  }, [initialGenre]);

  useEffect(() => {
    if (initialLangParam === 'ta' || initialTamilCategory) {
      setYtLanguage('ta');
    }
  }, [initialLangParam, initialTamilCategory]);

  const loadCatalogue = useCallback(async (force = false) => {
    setFetchStatus('loading');
    try {
      const result = await fetchDiscoveryCatalogue(force);
      setCatalogue(result);
      setFetchStatus('ready');
    } catch {
      setFetchStatus('error');
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadCatalogue(false);
    }, 0);
    return () => clearTimeout(timer);
  }, [loadCatalogue]);

  // Debounce search input by 250ms to prevent excessive re-filtering / queries
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(searchInput);
    }, 250);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const effectiveState: UiPreviewState =
    uiOverride !== 'ready'
      ? uiOverride
      : fetchStatus === 'loading'
        ? 'loading'
        : fetchStatus === 'error'
          ? 'error'
          : 'ready';

  const genreOptions = useMemo(() => {
    const list = catalogue?.genres.map((g) => g.name) ?? [];
    return ['All', ...list];
  }, [catalogue]);

  const results = useMemo(() => {
    if (!catalogue) {
      return { tracks: [], artists: [], playlists: [], genres: [], totalMatches: 0 };
    }
    return filterDiscoveryCatalogue(catalogue, {
      query: debouncedQuery,
      genre: selectedGenre,
      sortBy,
    });
  }, [catalogue, debouncedQuery, selectedGenre, sortBy]);

  const isFiltered = debouncedQuery.trim().length > 0 || selectedGenre !== 'All';
  const newReleaseIds = useMemo(
    () => new Set((catalogue?.newReleases ?? []).map((t) => t.id)),
    [catalogue]
  );
  const displayedTracks = useMemo(() => {
    if (!isFiltered && scopeTab === 'all' && newReleaseIds.size > 0) {
      const remaining = results.tracks.filter((t) => !newReleaseIds.has(t.id));
      return remaining.length > 0 ? remaining : results.tracks;
    }
    return results.tracks;
  }, [isFiltered, newReleaseIds, results.tracks, scopeTab]);

  function handleClearSearch() {
    setSearchInput('');
    setDebouncedQuery('');
    if (searchParams.has('q')) {
      const next = new URLSearchParams(searchParams);
      next.delete('q');
      setSearchParams(next, { replace: true });
    }
  }

  function handleResetAll() {
    setSearchInput('');
    setDebouncedQuery('');
    setSelectedGenre('All');
    setSortBy('newest');
    setScopeTab('all');
    setUiOverride('ready');
    setSearchParams({}, { replace: true });
  }

  function handleSelectGenre(genre: string) {
    setSelectedGenre(genre);
    const next = new URLSearchParams(searchParams);
    if (genre === 'All') next.delete('genre');
    else next.set('genre', genre);
    setSearchParams(next, { replace: true });
  }

  function handleSuggestionClick(suggestion: string) {
    setSearchInput(suggestion);
    setDebouncedQuery(suggestion);
    setScopeTab('all');
  }

  return (
    <PageTransition className="mx-auto max-w-7xl space-y-8">
      {/* Page Header */}
      <div className="cadence-surface flex flex-col justify-between gap-4 rounded-3xl p-6 shadow-[var(--cadence-shadow-sm)] lg:flex-row lg:items-center">
        <div className="flex items-center gap-5">
          <MusicIllustration variant="discover" className="hidden sm:block" />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="cyan">
                <Compass className="h-3.5 w-3.5" aria-hidden="true" />
                Music Discovery
              </Badge>
              <Badge variant={catalogue?.source === 'supabase' ? 'emerald' : 'amber'}>
                {catalogue?.providerLabel ?? 'Loading Catalogue'}
              </Badge>
            </div>
            <h1 className="mt-3 font-display text-2xl font-bold text-[var(--cadence-text)] sm:text-3xl">
              Explore Tamil music, artists &amp; live YouTube tracks
            </h1>
            <p className="mt-1 text-sm text-[var(--cadence-text-muted)]">
              {catalogue?.source === 'demo'
                ? 'Demo Mode: filter local self-created WAV audio or connect Supabase to search live Tamil & multilingual YouTube music.'
                : 'Discover real Tamil songs, melodies, classic hits, and multilingual music powered by official YouTube Data API v3.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <UiStatePreviewBar value={uiOverride} onChange={setUiOverride} />
          {results.tracks.length > 0 && (
            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={() => playTrack(results.tracks[0], results.tracks)}
            >
              <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
              Play All ({results.tracks.length})
            </Button>
          )}
        </div>
      </div>

      {/* Search, Suggestions, Sort & Genre Controls */}
      <div className="glass-panel rounded-3xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--cadence-text-muted)]"
            />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search tracks, artists, playlists, or genres..."
              aria-label="Filter discovery tracks"
              className="h-11 w-full rounded-2xl border border-[var(--cadence-border-strong)] bg-[var(--cadence-surface)] pl-10 pr-20 text-sm text-[var(--cadence-text)] placeholder:text-[var(--cadence-text-muted)] focus:border-[var(--cadence-accent-primary)] focus:outline-none"
            />
            {searchInput && (
              <button
                type="button"
                onClick={handleClearSearch}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 inline-flex items-center gap-1 rounded-lg border border-[var(--cadence-border)] bg-[var(--cadence-surface-muted)] px-2 py-1 text-[11px] font-semibold text-[var(--cadence-text-secondary)] hover:text-[var(--cadence-text)] cursor-pointer"
              >
                <X className="h-3 w-3" aria-hidden="true" />
                Clear
              </button>
            )}
          </div>

          <div className="w-full sm:w-52">
            <Select
              ariaLabel="Sort tracks"
              value={sortBy}
              onValueChange={(v) => setSortBy(v as SortOption)}
              options={[
                { value: 'newest', label: 'Sort: Newest' },
                { value: 'title', label: 'Sort: Title (A–Z)' },
                { value: 'artist', label: 'Sort: Artist (A–Z)' },
              ]}
            />
          </div>
        </div>

        {/* Search Suggestions */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1 font-semibold text-[var(--cadence-text-muted)]">
            <Sparkles className="h-3.5 w-3.5 text-[var(--cadence-accent-primary)]" aria-hidden="true" />
            Suggestions:
          </span>
          {(catalogue?.source === 'supabase' ? LIVE_SEARCH_SUGGESTIONS : DEMO_SEARCH_SUGGESTIONS).map(
            (item) => (
              <button
                key={item}
                type="button"
                onClick={() => handleSuggestionClick(item)}
                className="rounded-full border border-[var(--cadence-border)] bg-[var(--cadence-surface)] px-3 py-1 text-[11px] font-medium text-[var(--cadence-text-secondary)] transition hover:border-[var(--cadence-accent-soft-border)] hover:text-[var(--cadence-text)] cursor-pointer"
              >
                {item}
              </button>
            )
          )}
        </div>

        {/* Genre Chips */}
        <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by genre">
          {genreOptions.map((category) => {
            const active = selectedGenre === category;
            return (
              <button
                key={category}
                type="button"
                aria-pressed={active}
                onClick={() => handleSelectGenre(category)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition cursor-pointer ${
                  active
                    ? 'bg-[var(--cadence-accent-primary)] text-[var(--cadence-text-inverse)] shadow-[var(--cadence-shadow-sm)]'
                    : 'border border-[var(--cadence-border)] bg-[var(--cadence-surface)] text-[var(--cadence-text-secondary)] hover:bg-[var(--cadence-surface-hover)]'
                }`}
              >
                {category}
              </button>
            );
          })}
        </div>

        {/* Entity Scope Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--cadence-divider)] pt-3">
          <Tabs value={scopeTab} onValueChange={(v) => setScopeTab(v as ScopeTab)}>
            <TabsList>
              <TabsTrigger value="all">All ({results.totalMatches})</TabsTrigger>
              <TabsTrigger value="tracks">Tracks ({results.tracks.length})</TabsTrigger>
              <TabsTrigger value="artists">Artists ({results.artists.length})</TabsTrigger>
              <TabsTrigger value="playlists">Playlists ({results.playlists.length})</TabsTrigger>
              <TabsTrigger value="genres">Genres ({results.genres.length})</TabsTrigger>
            </TabsList>
          </Tabs>

          {isFiltered && (
            <button
              type="button"
              onClick={handleResetAll}
              className="text-xs font-semibold text-[var(--cadence-accent-primary)] hover:underline cursor-pointer"
            >
              Reset all filters
            </button>
          )}
        </div>
      </div>

      {/* Demo / Provider Transparency Note */}
      {catalogue?.source === 'demo' && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-[var(--cadence-border)] bg-[var(--cadence-surface-elevated)] px-4 py-3 text-xs text-[var(--cadence-text-secondary)]">
          <Info className="h-4 w-4 shrink-0 text-[var(--cadence-accent-cyan)] mt-0.5" aria-hidden="true" />
          <span>
            Displaying Cadence&apos;s self-created demo audio library while external licensed music
            metadata providers are unconfigured. Spotlight &amp; New Release groupings reflect
            sample tracks rather than live chart metrics.
          </span>
        </div>
      )}

      {/* States */}
      {effectiveState === 'loading' && <LoadingGrid count={6} />}

      {effectiveState === 'error' && (
        <ErrorState
          title="Catalogue unavailable"
          description="Could not load music discovery items. Retry fetching from the active catalogue provider."
          onRetry={() => {
            setUiOverride('ready');
            void loadCatalogue(true);
          }}
        />
      )}

      {(effectiveState === 'empty' ||
        (effectiveState === 'ready' &&
          results.totalMatches === 0 &&
          (isFiltered || catalogue?.source !== 'supabase'))) && (
        <EmptyState
          icon={Compass}
          title="No matching tracks, artists, or playlists"
          description="Try clearing your search keyword or resetting genre filters."
          actionLabel="Reset Filters"
          onAction={handleResetAll}
        />
      )}

      {/* Real Tamil Music Discovery Section (YouTube Data API v3) */}
      {effectiveState === 'ready' && (
        <TamilMusicDiscoverySection
          initialCategoryId={initialTamilCategory}
          initialQuery={initialLangParam === 'ta' ? initialQuery : ''}
        />
      )}

      {effectiveState === 'ready' && catalogue && results.totalMatches > 0 && (
        <div className="space-y-10">
          {/* Curated Highlight Row when browsing unfiltered on 'all' */}
          {!isFiltered && scopeTab === 'all' && catalogue.newReleases.length > 0 && (
            <section className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <SectionHeader
                  title="New Releases & Trending Selections"
                  subtitle={
                    catalogue.hasRealTrendingMetrics
                      ? 'Sorted by recent listener activity'
                      : 'Demo highlights — self-created audio ready to queue'
                  }
                />
                <Badge variant={catalogue.source === 'supabase' ? 'emerald' : 'amber'}>
                  {catalogue.source === 'supabase' ? 'Catalogue Releases' : 'Demo Selection'}
                </Badge>
              </div>
              <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {catalogue.newReleases.map((track) => (
                  <TrackCard key={`rel-${track.id}`} track={track} variant="grid" />
                ))}
              </div>
            </section>
          )}

          {/* Tracks Results */}
          {(scopeTab === 'all' || scopeTab === 'tracks') && displayedTracks.length > 0 && (
            <section className="space-y-4">
              <SectionHeader
                title={
                  isFiltered
                    ? `Matching Tracks (${results.tracks.length})`
                    : scopeTab === 'tracks'
                      ? `All Tracks (${results.tracks.length})`
                      : 'More in Track Catalogue'
                }
                subtitle="Play, favourite, queue, or add directly to your playlists"
              />
              <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {displayedTracks.map((track) => (
                  <TrackCard key={track.id} track={track} variant="grid" />
                ))}
              </div>
            </section>
          )}

          {/* Artists Results */}
          {(scopeTab === 'all' || scopeTab === 'artists') && results.artists.length > 0 && (
            <section className="space-y-4">
              <SectionHeader
                title={`Artists (${results.artists.length})`}
                subtitle="Select an artist to filter matching tracks"
              />
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {results.artists.map((artist) => (
                  <ArtistCard
                    key={artist.id}
                    artist={artist}
                    onSelect={(name) => {
                      setSearchInput(name);
                      setDebouncedQuery(name);
                      setScopeTab('tracks');
                    }}
                  />
                ))}
              </div>
            </section>
          )}

          {/* Genres Results */}
          {(scopeTab === 'all' || scopeTab === 'genres') && results.genres.length > 0 && (
            <section className="space-y-4">
              <SectionHeader
                title={`Popular Genres (${results.genres.length})`}
                subtitle="Filter tracks instantly by sound & mood"
              />
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {results.genres.map((genre) => (
                  <GenrePillCard
                    key={genre.id}
                    name={genre.name}
                    trackCount={genre.trackCount}
                    gradientFrom={genre.gradientFrom}
                    gradientTo={genre.gradientTo}
                    active={selectedGenre === genre.name}
                    onClick={() => handleSelectGenre(genre.name)}
                  />
                ))}
              </div>
            </section>
          )}

          {/* Playlists Results */}
          {(scopeTab === 'all' || scopeTab === 'playlists') && results.playlists.length > 0 && (
            <section className="space-y-4">
              <SectionHeader
                title={`Recommended Playlists (${results.playlists.length})`}
                subtitle="Curated collections ready to open or save"
                actionLabel="Open Playlists"
                actionTo="/playlists"
              />
              <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
                {results.playlists.map((playlist) => (
                  <PlaylistCard
                    key={playlist.id}
                    playlist={playlist}
                    to={catalogue.source === 'supabase' ? `/playlists/${playlist.id}` : '/playlists'}
                  />
                ))}
              </div>
            </section>
          )}
        </div>
      )}
      {/* Dynamic YouTube Data API v3 Search Panel */}
      {(hasYouTubeSearchProxy || !isFiltered || scopeTab === 'tracks') && (
        <YouTubeSearchPanel
          query={debouncedQuery}
          language={ytLanguage}
          onLanguageChange={setYtLanguage}
          onSelectSuggestion={handleSuggestionClick}
          alwaysShowPrompt={!isFiltered}
        />
      )}
    </PageTransition>
  );
}
