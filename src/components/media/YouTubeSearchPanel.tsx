import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ExternalLink,
  Info,
  Loader2,
  RefreshCw,
  Search,
  Sparkles,
  Tv,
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
import type { PlayerTrack, YouTubeLanguageFilter } from '@/types';

const LANGUAGE_FILTERS: Array<{ value: YouTubeLanguageFilter; label: string }> = [
  { value: 'all', label: 'All Languages' },
  { value: 'ta', label: 'Tamil' },
  { value: 'en', label: 'English' },
  { value: 'hi', label: 'Hindi' },
  { value: 'te', label: 'Telugu' },
];

const QUICK_YOUTUBE_KEYWORDS = [
  'Vaseegara',
  'Anirudh Ravichander',
  'A. R. Rahman',
  'Tum Hi Ho',
  'Shape of You',
  'The Weeknd',
] as const;

interface YouTubeSearchPanelProps {
  query: string;
  language: YouTubeLanguageFilter;
  onLanguageChange: (language: YouTubeLanguageFilter) => void;
  onSelectSuggestion?: (keyword: string) => void;
  alwaysShowPrompt?: boolean;
  onRoomPlayTrack?: (track: PlayerTrack) => void;
  onRoomAddToQueue?: (track: PlayerTrack) => void;
  onRoomPlayNext?: (track: PlayerTrack) => void;
}

export function YouTubeSearchPanel({
  query,
  language,
  onLanguageChange,
  onSelectSuggestion,
  alwaysShowPrompt = true,
  onRoomPlayTrack,
  onRoomAddToQueue,
  onRoomPlayNext,
}: YouTubeSearchPanelProps) {
  const { playTrack } = usePlayer();

  const [results, setResults] = useState<PlayerTrack[]>([]);
  const [nextPageToken, setNextPageToken] = useState<string | null>(null);
  const [totalResults, setTotalResults] = useState(0);
  const [status, setStatus] = useState<'idle' | 'loading' | 'loading_more' | 'ready' | 'error'>('idle');
  const [errorInfo, setErrorInfo] = useState<{ code: string; message: string } | null>(null);
  const [lastSearchedKey, setLastSearchedKey] = useState('');

  const abortRef = useRef<AbortController | null>(null);

  const runSearch = useCallback(
    async (
      targetQuery: string,
      targetLang: YouTubeLanguageFilter,
      pageToken: string | null = null,
      append = false,
      forceRefresh = false
    ) => {
      const trimmed = targetQuery.trim();
      if (!trimmed) {
        abortRef.current?.abort();
        setResults([]);
        setNextPageToken(null);
        setTotalResults(0);
        setErrorInfo(null);
        setStatus('idle');
        setLastSearchedKey('');
        return;
      }

      const requestKey = `${trimmed.toLowerCase()}|${targetLang}|${pageToken || 'first'}`;
      if (!append && !forceRefresh && requestKey === lastSearchedKey && status === 'ready') {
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
          language: targetLang,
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
        setLastSearchedKey(requestKey);
        setStatus('ready');
      } catch (err) {
        if (controller.signal.aborted) return;
        if (err instanceof YouTubeSearchError) {
          if (err.code === 'aborted') return;
          setErrorInfo({ code: err.code, message: err.message });
        } else {
          setErrorInfo({
            code: 'api_error',
            message: err instanceof Error ? err.message : 'Unable to search YouTube Music.',
          });
        }
        setStatus(append ? 'ready' : 'error');
      }
    },
    [lastSearchedKey, status]
  );

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      abortRef.current?.abort();
      setResults([]);
      setNextPageToken(null);
      setErrorInfo(null);
      setStatus('idle');
      return;
    }

    if (!hasYouTubeSearchProxy) {
      setStatus('error');
      setErrorInfo({
        code: 'proxy_not_configured',
        message:
          'YouTube search proxy is not connected yet. Deploy the Supabase youtube-search Edge Function and configure VITE_SUPABASE_URL + VITE_SUPABASE_ANON_KEY.',
      });
      return;
    }

    void runSearch(trimmed, language, null, false, false);
    return () => {
      abortRef.current?.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, language]);

  const trimmedQuery = query.trim();
  const playableResults = results.filter((t) => t.embeddable !== false);

  return (
    <section
      data-testid="youtube-search-panel"
      className="space-y-4 rounded-3xl border border-[var(--cadence-border)] bg-[var(--cadence-surface)] p-5 shadow-[var(--cadence-shadow-sm)] sm:p-6"
    >
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="violet">
              <Tv className="h-3.5 w-3.5" aria-hidden="true" />
              Official YouTube Data API v3
            </Badge>
            <Badge variant={hasYouTubeSearchProxy ? 'emerald' : 'amber'}>
              {hasYouTubeSearchProxy ? 'Edge Proxy Configured' : 'Setup Required for Live Search'}
            </Badge>
          </div>
          <div className="mt-2">
            <SectionHeader
              title="YouTube Music Video Search"
              subtitle="Search Tamil, English, Hindi, Telugu, international songs, artists, albums & remixes via secure server proxy"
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
            Queue &amp; Play ({playableResults.length})
          </Button>
        )}
      </div>

      {/* Language relevance filter pills */}
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filter YouTube search by language">
        {LANGUAGE_FILTERS.map((opt) => {
          const active = language === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              aria-pressed={active}
              onClick={() => onLanguageChange(opt.value)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition cursor-pointer ${
                active
                  ? 'bg-gradient-to-r from-violet-600 to-sky-500 text-white shadow-sm'
                  : 'border border-[var(--cadence-border)] bg-[var(--cadence-surface-muted)] text-[var(--cadence-text-secondary)] hover:text-[var(--cadence-text)]'
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>

      {/* Quick Keyword Prompts */}
      {onSelectSuggestion && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1 font-semibold text-[var(--cadence-text-muted)]">
            <Sparkles className="h-3.5 w-3.5 text-[var(--cadence-accent-pink)]" aria-hidden="true" />
            Try searching:
          </span>
          {QUICK_YOUTUBE_KEYWORDS.map((keyword) => (
            <button
              key={keyword}
              type="button"
              onClick={() => onSelectSuggestion(keyword)}
              className="rounded-full border border-[var(--cadence-border)] bg-[var(--cadence-surface-elevated)] px-3 py-1 text-[11px] font-medium text-[var(--cadence-text-secondary)] transition hover:border-[var(--cadence-accent-soft-border)] hover:text-[var(--cadence-text)] cursor-pointer"
            >
              {keyword}
            </button>
          ))}
        </div>
      )}

      {/* Initial blank prompt */}
      {!trimmedQuery && alwaysShowPrompt && (
        <div className="flex flex-col items-center gap-4 rounded-2xl border border-dashed border-[var(--cadence-border-strong)] bg-[var(--cadence-surface-elevated)] p-6 text-center sm:flex-row sm:text-left">
          <MusicIllustration variant="discover" />
          <div className="space-y-1.5">
            <h3 className="font-display text-base font-bold text-[var(--cadence-text)]">
              Search real music videos across languages
            </h3>
            <p className="text-xs leading-relaxed text-[var(--cadence-text-muted)]">
              Enter any song title, artist name, Tamil or Hindi movie track, or remix above to
              fetch real results dynamically and play them inside Cadence&apos;s official YouTube player.
            </p>
            {!hasYouTubeSearchProxy && (
              <p className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[var(--cadence-warning)]">
                <Info className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                Deploy <code>supabase/functions/youtube-search</code> with server secret{' '}
                <code>YOUTUBE_API_KEY</code> to activate live requests.
              </p>
            )}
          </div>
        </div>
      )}

      {/* Loading skeletons */}
      {status === 'loading' && <LoadingGrid count={6} />}

      {/* Error / Quota / Setup banner */}
      {trimmedQuery && errorInfo && (
        <div
          role="alert"
          className="flex flex-col items-center justify-between gap-4 rounded-2xl border border-[var(--cadence-error-border)] bg-[var(--cadence-error-bg)] p-5 sm:flex-row"
        >
          <div className="flex items-center gap-4">
            <MusicIllustration variant="error" className="hidden sm:block" />
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-sm font-bold text-[var(--cadence-text)]">
                <AlertTriangle className="h-4 w-4 text-[var(--cadence-error)]" aria-hidden="true" />
                <span>
                  {errorInfo.code === 'proxy_not_configured'
                    ? 'YouTube Search Proxy Setup Needed'
                    : errorInfo.code === 'quota_exceeded'
                      ? 'YouTube Daily API Quota Reached'
                      : 'Unable to Load YouTube Results'}
                </span>
              </div>
              <p className="text-xs leading-relaxed text-[var(--cadence-text-secondary)]">
                {errorInfo.message}
              </p>
            </div>
          </div>

          {errorInfo.code !== 'proxy_not_configured' && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => void runSearch(trimmedQuery, language, null, false, true)}
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Retry Search
            </Button>
          )}
        </div>
      )}

      {/* Empty YouTube response */}
      {trimmedQuery && status === 'ready' && !errorInfo && results.length === 0 && (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--cadence-border-strong)] bg-[var(--cadence-surface-elevated)] p-6 text-center">
          <MusicIllustration variant="empty" />
          <h3 className="mt-2 font-display text-base font-bold text-[var(--cadence-text)]">
            No YouTube music videos found for &ldquo;{trimmedQuery}&rdquo;
          </h3>
          <p className="mt-1 max-w-md text-xs text-[var(--cadence-text-muted)]">
            Try switching the language filter back to All Languages or refining your keywords.
          </p>
        </div>
      )}

      {/* Real YouTube Search Result Cards */}
      {trimmedQuery && results.length > 0 && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--cadence-text-muted)]">
            <span>
              Showing {results.length} real YouTube{' '}
              {results.length === 1 ? 'result' : 'results'}
              {totalResults > results.length ? ` (of ~${totalResults.toLocaleString()} matches)` : ''}
            </span>
            <span className="inline-flex items-center gap-1">
              <Search className="h-3 w-3" aria-hidden="true" />
              Click Play to load in visible YouTube dock
            </span>
          </div>

          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {results.map((track) => (
              <div key={track.id} className="space-y-1.5">
                <TrackCard track={track} variant="grid" />
                {(onRoomPlayTrack || onRoomAddToQueue || onRoomPlayNext) && (
                  <div className="flex flex-wrap items-center gap-1.5 px-1">
                    {onRoomPlayTrack && (
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        disabled={track.embeddable === false}
                        onClick={() => onRoomPlayTrack(track)}
                      >
                        Play in Room
                      </Button>
                    )}
                    {onRoomPlayNext && (
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={track.embeddable === false}
                        onClick={() => onRoomPlayNext(track)}
                      >
                        Play Next
                      </Button>
                    )}
                    {onRoomAddToQueue && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={track.embeddable === false}
                        onClick={() => onRoomAddToQueue(track)}
                      >
                        + Room Queue
                      </Button>
                    )}
                  </div>
                )}
                <div className="flex items-center justify-between px-2 text-[11px] text-[var(--cadence-text-muted)]">
                  <span className="font-mono">ID: {track.youtubeVideoId}</span>
                  {track.youtubeUrl && (
                    <a
                      href={track.youtubeUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-medium text-[var(--cadence-accent-cyan)] hover:underline"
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
            <div className="flex justify-center pt-2">
              <Button
                type="button"
                variant="secondary"
                size="md"
                disabled={status === 'loading_more'}
                onClick={() => void runSearch(trimmedQuery, language, nextPageToken, true, false)}
              >
                {status === 'loading_more' ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    Loading More...
                  </>
                ) : (
                  'Load More Results'
                )}
              </Button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
