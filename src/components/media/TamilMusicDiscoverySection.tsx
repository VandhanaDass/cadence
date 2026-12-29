import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ExternalLink,
  Info,
  Loader2,
  Music2,
  Play,
  RefreshCw,
  Search,
  Sparkles,
  Tv,
  X,
} from 'lucide-react';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { MusicIllustration } from '@/components/common/MusicIllustration';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { LoadingGrid } from '@/components/ui/StateViews';
import { TrackCard } from '@/components/ui/TrackCard';
import { usePlayer } from '@/context/PlayerContext';
import { hasYouTubeSearchProxy } from '@/lib/env';
import {
  searchYouTubeMusic,
  YouTubeSearchError,
} from '@/services/youtubeSearchService';
import type { PlayerTrack } from '@/types';

export interface TamilDiscoveryCategory {
  id: string;
  label: string;
  tamilLabel: string;
  query: string;
}

export const TAMIL_DISCOVERY_CATEGORIES: TamilDiscoveryCategory[] = [
  {
    id: 'tamil-hits',
    label: 'Tamil Hits',
    tamilLabel: 'தமிழ் ஹிட்ஸ்',
    query: 'Tamil hit songs',
  },
  {
    id: 'melody',
    label: 'Melody',
    tamilLabel: 'மெலடி',
    query: 'Tamil melody songs',
  },
  {
    id: 'romantic',
    label: 'Romantic',
    tamilLabel: 'காதல் பாடல்கள்',
    query: 'Tamil romantic love songs',
  },
  {
    id: 'classic',
    label: 'Classic',
    tamilLabel: 'பழைய பாடல்கள்',
    query: 'Tamil classic evergreen songs',
  },
  {
    id: 'indie-tamil',
    label: 'Indie Tamil',
    tamilLabel: 'இண்டி தமிழ்',
    query: 'Indie Tamil music songs',
  },
  {
    id: 'latest-tamil',
    label: 'Latest Tamil Music',
    tamilLabel: 'புதிய தமிழ் பாடல்கள்',
    query: 'Latest Tamil songs',
  },
];

export const TAMIL_TRANSLITERATION_AND_SCRIPT_PROMPTS = [
  'Vaseegara',
  'Munbe Vaa',
  'Nenjukkul Peidhidum',
  'Anirudh Ravichander',
  'A. R. Rahman',
  'Ilaiyaraaja',
  'தமிழ் மெலடி பாடல்கள்',
  'தமிழ் ஹிட் பாடல்கள்',
] as const;

interface TamilMusicDiscoverySectionProps {
  initialCategoryId?: string;
  initialQuery?: string;
}

export function TamilMusicDiscoverySection({
  initialCategoryId,
  initialQuery = '',
}: TamilMusicDiscoverySectionProps) {
  const { playTrack } = usePlayer();

  const initialCat =
    TAMIL_DISCOVERY_CATEGORIES.find((c) => c.id === initialCategoryId) ??
    TAMIL_DISCOVERY_CATEGORIES[0];

  const [selectedCategoryId, setSelectedCategoryId] = useState<string>(initialCat.id);
  const [searchInput, setSearchInput] = useState<string>(initialQuery);
  const [activeQuery, setActiveQuery] = useState<string>(
    initialQuery.trim() ? initialQuery.trim() : initialCat.query
  );

  const [results, setResults] = useState<PlayerTrack[]>([]);
  const [nextPageToken, setNextPageToken] = useState<string | null>(null);
  const [totalResults, setTotalResults] = useState<number>(0);
  const [status, setStatus] = useState<'idle' | 'loading' | 'loading_more' | 'ready' | 'error'>('idle');
  const [errorInfo, setErrorInfo] = useState<{ code: string; message: string } | null>(null);

  const abortRef = useRef<AbortController | null>(null);

  const fetchTamilResults = useCallback(
    async (
      queryText: string,
      pageToken: string | null = null,
      append = false,
      forceRefresh = false
    ) => {
      const trimmed = queryText.trim();
      if (!trimmed) return;

      if (!hasYouTubeSearchProxy) {
        setResults([]);
        setNextPageToken(null);
        setTotalResults(0);
        setErrorInfo(null);
        setStatus('idle');
        return;
      }

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setStatus(append ? 'loading_more' : 'loading');
      setErrorInfo(null);

      try {
        const page = await searchYouTubeMusic({
          query: trimmed,
          language: 'ta',
          pageToken,
          maxResults: 12,
          signal: controller.signal,
          forceRefresh,
        });

        if (controller.signal.aborted) return;

        setResults((prev) => {
          if (!append) return page.items;
          const seen = new Set(prev.map((item) => item.id));
          const merged = [...prev];
          for (const item of page.items) {
            if (!seen.has(item.id)) {
              seen.add(item.id);
              merged.push(item);
            }
          }
          return merged;
        });
        setNextPageToken(page.nextPageToken);
        setTotalResults(page.totalResults);
        setStatus('ready');
      } catch (err) {
        if (controller.signal.aborted) return;
        if (err instanceof YouTubeSearchError) {
          if (err.code === 'aborted') return;
          setErrorInfo({ code: err.code, message: err.message });
        } else {
          setErrorInfo({
            code: 'api_error',
            message: err instanceof Error ? err.message : 'Unable to fetch Tamil songs from YouTube.',
          });
        }
        setStatus(append ? 'ready' : 'error');
      }
    },
    []
  );

  useEffect(() => {
    if (!hasYouTubeSearchProxy) {
      setStatus('idle');
      return;
    }
    void fetchTamilResults(activeQuery, null, false, false);
    return () => {
      abortRef.current?.abort();
    };
  }, [activeQuery, fetchTamilResults]);

  function handleSelectCategory(category: TamilDiscoveryCategory) {
    setSelectedCategoryId(category.id);
    setSearchInput('');
    setActiveQuery(category.query);
  }

  function handlePromptClick(prompt: string) {
    setSearchInput(prompt);
    setActiveQuery(prompt);
  }

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = searchInput.trim();
    if (trimmed) {
      setActiveQuery(trimmed);
    } else {
      const cat =
        TAMIL_DISCOVERY_CATEGORIES.find((c) => c.id === selectedCategoryId) ??
        TAMIL_DISCOVERY_CATEGORIES[0];
      setActiveQuery(cat.query);
    }
  }

  function handleClear() {
    setSearchInput('');
    const cat =
      TAMIL_DISCOVERY_CATEGORIES.find((c) => c.id === selectedCategoryId) ??
      TAMIL_DISCOVERY_CATEGORIES[0];
    setActiveQuery(cat.query);
  }

  const playableResults = results.filter((t) => t.embeddable !== false);
  const currentCat = TAMIL_DISCOVERY_CATEGORIES.find((c) => c.id === selectedCategoryId);

  return (
    <section
      data-testid="tamil-music-discovery"
      aria-label="Tamil Music Discovery"
      className="space-y-5 rounded-3xl border border-[var(--cadence-accent-soft-border)] bg-[var(--cadence-surface)] p-5 shadow-[var(--cadence-shadow-card)] sm:p-6"
    >
      <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="violet">
              <Music2 className="h-3.5 w-3.5" aria-hidden="true" />
              Tamil Music Discovery
            </Badge>
            <Badge variant={hasYouTubeSearchProxy ? 'emerald' : 'amber'}>
              {hasYouTubeSearchProxy ? 'Live YouTube Results' : 'YouTube Proxy Not Configured'}
            </Badge>
          </div>
          <div className="mt-2">
            <SectionHeader
              title="Discover Real Tamil Music & Movie Songs"
              subtitle="Browse hits, melodies, romantic tracks, classics, indie Tamil, and latest releases via the official YouTube Data API v3 proxy — supports Tamil script and English transliteration"
            />
          </div>
        </div>

        {playableResults.length > 0 && (
          <Button
            type="button"
            variant="primary"
            size="sm"
            onClick={() => playTrack(playableResults[0], playableResults)}
          >
            <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
            Play All ({playableResults.length})
          </Button>
        )}
      </div>

      {/* Category Pills */}
      <div className="flex flex-wrap gap-2" role="group" aria-label="Tamil music categories">
        {TAMIL_DISCOVERY_CATEGORIES.map((category) => {
          const active = !searchInput.trim() && selectedCategoryId === category.id;
          return (
            <button
              key={category.id}
              type="button"
              aria-pressed={active}
              onClick={() => handleSelectCategory(category)}
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
                active
                  ? 'bg-gradient-to-r from-pink-500 to-rose-500 text-white shadow-[var(--cadence-shadow-glow)]'
                  : 'border border-[var(--cadence-border)] bg-[var(--cadence-surface-elevated)] text-[var(--cadence-text-secondary)] hover:border-[var(--cadence-accent-soft-border)] hover:text-[var(--cadence-text)]'
              }`}
            >
              <span>{category.label}</span>
              <span className="text-[10px] opacity-80">{category.tamilLabel}</span>
            </button>
          );
        })}
      </div>

      {/* Tamil Script & Transliteration Search Input */}
      <form onSubmit={handleSearchSubmit} className="flex flex-col gap-2.5 sm:flex-row">
        <div className="relative flex-1">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--cadence-text-muted)]"
          />
          <input
            type="search"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search Tamil songs, movies, or artists (e.g. Vaseegara, Anirudh, தமிழ் மெலடி)..."
            aria-label="Search Tamil music"
            className="h-11 w-full rounded-2xl border border-[var(--cadence-border-strong)] bg-[var(--cadence-surface-elevated)] pl-10 pr-20 text-sm text-[var(--cadence-text)] placeholder:text-[var(--cadence-text-muted)] focus:border-[var(--cadence-accent-primary)] focus:outline-none"
          />
          {searchInput && (
            <button
              type="button"
              onClick={handleClear}
              aria-label="Clear Tamil search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 inline-flex items-center gap-1 rounded-lg border border-[var(--cadence-border)] bg-[var(--cadence-surface)] px-2 py-1 text-[11px] font-semibold text-[var(--cadence-text-secondary)] hover:text-[var(--cadence-text)] cursor-pointer"
            >
              <X className="h-3 w-3" aria-hidden="true" />
              Clear
            </button>
          )}
        </div>
        <Button type="submit" variant="secondary" size="md">
          Search Tamil Songs
        </Button>
      </form>

      {/* Quick Prompts (Tamil script + transliteration) */}
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="inline-flex items-center gap-1 font-semibold text-[var(--cadence-text-muted)]">
          <Sparkles className="h-3.5 w-3.5 text-[var(--cadence-accent-primary)]" aria-hidden="true" />
          Tamil &amp; transliteration picks:
        </span>
        {TAMIL_TRANSLITERATION_AND_SCRIPT_PROMPTS.map((prompt) => (
          <button
            key={prompt}
            type="button"
            onClick={() => handlePromptClick(prompt)}
            className="rounded-full border border-[var(--cadence-border)] bg-[var(--cadence-surface-elevated)] px-3 py-1 text-[11px] font-medium text-[var(--cadence-text-secondary)] transition hover:border-[var(--cadence-accent-soft-border)] hover:text-[var(--cadence-text)] cursor-pointer"
          >
            {prompt}
          </button>
        ))}
      </div>

      {/* When YouTube Edge Function proxy is not configured (e.g. Demo Mode without .env) */}
      {!hasYouTubeSearchProxy && (
        <div className="flex flex-col items-center gap-4 rounded-2xl border border-dashed border-[var(--cadence-border-strong)] bg-[var(--cadence-surface-elevated)] p-6 text-center sm:flex-row sm:text-left">
          <MusicIllustration variant="discover" />
          <div className="space-y-1.5">
            <h3 className="font-display text-base font-bold text-[var(--cadence-text)]">
              Connect Supabase to load live Tamil YouTube songs
            </h3>
            <p className="text-xs leading-relaxed text-[var(--cadence-text-muted)]">
              Cadence never fabricates Tamil song results or fake YouTube IDs. Configure{' '}
              <code>VITE_SUPABASE_URL</code> + <code>VITE_SUPABASE_ANON_KEY</code> and deploy the{' '}
              <code>youtube-search</code> Edge Function with server-side{' '}
              <code>YOUTUBE_API_KEY</code> to search and play real Tamil music videos.
            </p>
            <p className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[var(--cadence-warning)]">
              <Info className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              Selected category ready: {currentCat?.label ?? 'Tamil Hits'} ({activeQuery})
            </p>
          </div>
        </div>
      )}

      {/* Loading Skeletons */}
      {hasYouTubeSearchProxy && status === 'loading' && <LoadingGrid count={6} />}

      {/* Error / Quota State */}
      {hasYouTubeSearchProxy && errorInfo && (
        <div
          role="alert"
          className="flex flex-col items-center justify-between gap-4 rounded-2xl border border-[var(--cadence-error-border)] bg-[var(--cadence-error-bg)] p-5 sm:flex-row"
        >
          <div className="flex items-center gap-3">
            <AlertTriangle className="h-5 w-5 shrink-0 text-[var(--cadence-error)]" aria-hidden="true" />
            <div className="space-y-0.5">
              <p className="text-sm font-bold text-[var(--cadence-text)]">
                {errorInfo.code === 'quota_exceeded'
                  ? 'YouTube API Quota Reached'
                  : errorInfo.code === 'rate_limited'
                    ? 'Search Rate Limit Reached'
                    : 'Unable to Load Tamil Music Results'}
              </p>
              <p className="text-xs text-[var(--cadence-text-secondary)]">{errorInfo.message}</p>
            </div>
          </div>

          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => void fetchTamilResults(activeQuery, null, false, true)}
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Retry
          </Button>
        </div>
      )}

      {/* Empty Real Result */}
      {hasYouTubeSearchProxy && status === 'ready' && !errorInfo && results.length === 0 && (
        <div className="rounded-2xl border border-dashed border-[var(--cadence-border-strong)] bg-[var(--cadence-surface-elevated)] p-6 text-center">
          <p className="font-display text-sm font-bold text-[var(--cadence-text)]">
            No Tamil YouTube results matched &ldquo;{activeQuery}&rdquo;
          </p>
          <p className="mt-1 text-xs text-[var(--cadence-text-muted)]">
            Try another Tamil song, movie name, artist, or category pill above.
          </p>
        </div>
      )}

      {/* Real YouTube Tamil Music Results */}
      {hasYouTubeSearchProxy && results.length > 0 && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--cadence-text-muted)]">
            <span>
              Showing {results.length} real YouTube Tamil results for &ldquo;{activeQuery}&rdquo;
              {totalResults > results.length ? ` (of ~${totalResults.toLocaleString()} matches)` : ''}
            </span>
            <span className="inline-flex items-center gap-1">
              <Tv className="h-3.5 w-3.5 text-[var(--cadence-accent-primary)]" aria-hidden="true" />
              Plays in official YouTube IFrame Player
            </span>
          </div>

          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {results.map((track) => (
              <div key={`ta-${track.id}`} className="space-y-1.5">
                <TrackCard track={track} variant="grid" />
                <div className="flex items-center justify-between px-2 text-[11px] text-[var(--cadence-text-muted)]">
                  <span className="font-mono">ID: {track.youtubeVideoId}</span>
                  {track.youtubeUrl && (
                    <a
                      href={track.youtubeUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-medium text-[var(--cadence-accent-primary)] hover:underline"
                    >
                      {track.embeddable === false ? 'Embed disabled · Open on YouTube' : 'Open on YouTube'}
                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </a>
                  )}
                </div>
              </div>
            ))}
          </div>

          {nextPageToken && (
            <div className="flex justify-center pt-1">
              <Button
                type="button"
                variant="secondary"
                size="md"
                disabled={status === 'loading_more'}
                onClick={() => void fetchTamilResults(activeQuery, nextPageToken, true, false)}
              >
                {status === 'loading_more' ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    Loading More Tamil Songs...
                  </>
                ) : (
                  'Load More Tamil Songs'
                )}
              </Button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
