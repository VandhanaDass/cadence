import { env, isBackendConfigured, youtubeSearchEndpoint } from '@/lib/env';
import { getYouTubeWatchUrl } from '@/lib/youtubeIframeApi';
import type { PlayerTrack, YouTubeLanguageFilter, YouTubeSearchPageResult } from '@/types';

const TRACK_SESSION_CACHE_KEY = 'cadence_yt_tracks_session_v1';
const SEARCH_SESSION_CACHE_KEY = 'cadence_yt_search_cache_v1';
const SEARCH_CACHE_TTL_MS = 5 * 60 * 1000;
const MAX_CACHED_TRACKS = 100;

export type YouTubeSearchErrorCode =
  | 'proxy_not_configured'
  | 'quota_exceeded'
  | 'upstream_auth_error'
  | 'rate_limited'
  | 'aborted'
  | 'network'
  | 'api_error';

export class YouTubeSearchError extends Error {
  readonly code: YouTubeSearchErrorCode;

  constructor(code: YouTubeSearchErrorCode, message: string) {
    super(message);
    this.name = 'YouTubeSearchError';
    this.code = code;
  }
}

interface RawYouTubeThumbnailSet {
  default?: { url?: string };
  medium?: { url?: string };
  high?: { url?: string };
}

interface RawYouTubeSnippet {
  title?: string;
  channelTitle?: string;
  publishedAt?: string;
  defaultAudioLanguage?: string;
  defaultLanguage?: string;
  thumbnails?: RawYouTubeThumbnailSet;
}

interface RawYouTubeMergedItem {
  videoId: string;
  snippet?: RawYouTubeSnippet;
  contentDetails?: { duration?: string };
  status?: { embeddable?: boolean; privacyStatus?: string };
}

interface CachedSearchEntry {
  timestamp: number;
  result: YouTubeSearchPageResult;
}

const memorySearchCache = new Map<string, CachedSearchEntry>();

export function formatYouTubeDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return 'Live / N/A';
  const total = Math.floor(seconds);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function parseYouTubeIsoDuration(iso?: string | null): number {
  if (!iso || typeof iso !== 'string') return 0;
  const match = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/i.exec(iso.trim());
  if (!match) return 0;
  const days = Number(match[1] ?? 0);
  const hours = Number(match[2] ?? 0);
  const minutes = Number(match[3] ?? 0);
  const seconds = Number(match[4] ?? 0);
  const total = days * 86400 + hours * 3600 + minutes * 60 + seconds;
  return Number.isFinite(total) && total > 0 ? total : 0;
}

export function decodeHtmlEntities(input: string): string {
  if (!input) return '';
  return input
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_m, dec) => String.fromCharCode(Number(dec)))
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => String.fromCharCode(parseInt(hex, 16)));
}

function readSessionRecord<T>(key: string): Record<string, T> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.sessionStorage.getItem(key);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, T>)
      : {};
  } catch {
    return {};
  }
}

function writeSessionRecord<T>(key: string, record: Record<string, T>): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(key, JSON.stringify(record));
  } catch {
    // Ignore storage quota issues.
  }
}

function detectHonestLanguageTag(snippet?: RawYouTubeSnippet): string | undefined {
  const apiLang = snippet?.defaultAudioLanguage || snippet?.defaultLanguage;
  if (apiLang && apiLang.trim()) {
    return apiLang.trim().toLowerCase().slice(0, 12);
  }
  const title = snippet?.title ?? '';
  if (/[\u0B80-\u0BFF]/.test(title)) return 'ta';
  if (/[\u0900-\u097F]/.test(title)) return 'hi';
  if (/[\u0C00-\u0C7F]/.test(title)) return 'te';
  return undefined;
}

function mapRawItemToTrack(raw: RawYouTubeMergedItem): PlayerTrack {
  const snippet = raw.snippet ?? {};
  const videoId = raw.videoId;
  const title = decodeHtmlEntities(snippet.title?.trim() || 'Untitled YouTube Video');
  const artist = decodeHtmlEntities(snippet.channelTitle?.trim() || 'YouTube Channel');
  const durationSeconds = parseYouTubeIsoDuration(raw.contentDetails?.duration);
  const duration = formatYouTubeDuration(durationSeconds);
  const artworkUrl =
    snippet.thumbnails?.high?.url ||
    snippet.thumbnails?.medium?.url ||
    snippet.thumbnails?.default?.url ||
    `https://i.ytimg.com/vi/${encodeURIComponent(videoId)}/hqdefault.jpg`;
  const languageTag = detectHonestLanguageTag(snippet);
  const embeddable = raw.status?.embeddable !== false;
  const watchUrl = getYouTubeWatchUrl(videoId);

  return {
    id: `yt:${videoId}`,
    title,
    artist,
    album: 'YouTube Video',
    genre: languageTag ? `YouTube · ${languageTag.toUpperCase()}` : 'YouTube Music',
    durationSeconds,
    duration,
    bpm: 0,
    artworkUrl,
    audioUrl: watchUrl,
    gradientFrom: '#7c3aed',
    gradientTo: '#0284c7',
    sourceNote: embeddable
      ? 'Official YouTube IFrame Player'
      : 'Embedding disabled by owner · Open on YouTube',
    provider: 'youtube',
    youtubeVideoId: videoId,
    youtubeUrl: watchUrl,
    embeddable,
    publishedAt: snippet.publishedAt,
    languageTag,
  };
}

export function getSessionYouTubeTracks(): PlayerTrack[] {
  const map = readSessionRecord<PlayerTrack>(TRACK_SESSION_CACHE_KEY);
  return Object.values(map);
}

export function clearSessionYouTubeTracks(): void {
  memorySearchCache.clear();
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(TRACK_SESSION_CACHE_KEY);
    window.sessionStorage.removeItem(SEARCH_SESSION_CACHE_KEY);
    window.dispatchEvent(new CustomEvent('cadence:youtube-cache-updated'));
  } catch {
    // Ignore storage access errors.
  }
}

export function cacheSessionYouTubeTracks(tracks: PlayerTrack[]): void {
  if (typeof window === 'undefined' || tracks.length === 0) return;
  const existing = readSessionRecord<PlayerTrack>(TRACK_SESSION_CACHE_KEY);
  let changed = false;

  for (const track of tracks) {
    if (track.provider !== 'youtube' && !track.youtubeVideoId) continue;
    const prev = existing[track.id];
    if (
      !prev ||
      prev.title !== track.title ||
      prev.durationSeconds !== track.durationSeconds ||
      prev.embeddable !== track.embeddable
    ) {
      existing[track.id] = track;
      changed = true;
    }
  }

  if (!changed) return;

  const entries = Object.entries(existing);
  const bounded =
    entries.length > MAX_CACHED_TRACKS
      ? Object.fromEntries(entries.slice(entries.length - MAX_CACHED_TRACKS))
      : existing;

  writeSessionRecord(TRACK_SESSION_CACHE_KEY, bounded);
  window.dispatchEvent(new CustomEvent('cadence:youtube-cache-updated'));
}

function readSearchCache(cacheKey: string): YouTubeSearchPageResult | null {
  const now = Date.now();
  const mem = memorySearchCache.get(cacheKey);
  if (mem && now - mem.timestamp < SEARCH_CACHE_TTL_MS) {
    return { ...mem.result, fromCache: true };
  }
  const stored = readSessionRecord<CachedSearchEntry>(SEARCH_SESSION_CACHE_KEY);
  const entry = stored[cacheKey];
  if (entry && now - entry.timestamp < SEARCH_CACHE_TTL_MS) {
    memorySearchCache.set(cacheKey, entry);
    return { ...entry.result, fromCache: true };
  }
  return null;
}

function writeSearchCache(cacheKey: string, result: YouTubeSearchPageResult): void {
  const entry: CachedSearchEntry = { timestamp: Date.now(), result };
  memorySearchCache.set(cacheKey, entry);
  const stored = readSessionRecord<CachedSearchEntry>(SEARCH_SESSION_CACHE_KEY);
  const recent = Object.entries(stored)
    .filter(([, val]) => Date.now() - val.timestamp < SEARCH_CACHE_TTL_MS)
    .slice(-24);
  recent.push([cacheKey, entry]);
  writeSessionRecord(SEARCH_SESSION_CACHE_KEY, Object.fromEntries(recent));
}

export function clearYouTubeSearchCache(): void {
  memorySearchCache.clear();
  if (typeof window !== 'undefined') {
    try {
      window.sessionStorage.removeItem(SEARCH_SESSION_CACHE_KEY);
    } catch {
      // Ignore storage errors.
    }
  }
}

export interface SearchYouTubeMusicOptions {
  query: string;
  language?: YouTubeLanguageFilter;
  pageToken?: string | null;
  maxResults?: number;
  signal?: AbortSignal;
  forceRefresh?: boolean;
}

export async function searchYouTubeMusic(
  options: SearchYouTubeMusicOptions
): Promise<YouTubeSearchPageResult> {
  const query = options.query.trim();
  const language: YouTubeLanguageFilter = options.language ?? 'all';
  const pageToken = options.pageToken ?? null;
  const maxResults = Math.min(Math.max(options.maxResults ?? 12, 1), 20);

  if (!query) {
    return {
      items: [],
      nextPageToken: null,
      prevPageToken: null,
      totalResults: 0,
      query: '',
      language,
      fromCache: false,
    };
  }

  const cacheKey = `${query.toLowerCase()}|${language}|${pageToken || 'first'}|${maxResults}`;
  if (!options.forceRefresh) {
    const cached = readSearchCache(cacheKey);
    if (cached) {
      cacheSessionYouTubeTracks(cached.items);
      return cached;
    }
  }

  if (!youtubeSearchEndpoint) {
    throw new YouTubeSearchError(
      'proxy_not_configured',
      'Live YouTube search requires configuring VITE_API_URL (with server YOUTUBE_API_KEY) or a YouTube search proxy.'
    );
  }

  let response: Response;
  try {
    const useExpressGetProxy = isBackendConfigured && !env.youtubeSearchProxyUrl;
    if (useExpressGetProxy) {
      const searchParams = new URLSearchParams({
        q: query,
        maxResults: String(maxResults),
      });
      if (pageToken) searchParams.set('pageToken', pageToken);
      if (language !== 'all') searchParams.set('relevanceLanguage', language);

      response = await fetch(`${youtubeSearchEndpoint}?${searchParams.toString()}`, {
        method: 'GET',
        signal: options.signal,
      });
    } else {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (env.supabaseAnonKey) {
        headers.apikey = env.supabaseAnonKey;
        headers.Authorization = `Bearer ${env.supabaseAnonKey}`;
      }

      response = await fetch(youtubeSearchEndpoint, {
        method: 'POST',
        headers,
        signal: options.signal,
        body: JSON.stringify({
          q: query,
          pageToken,
          maxResults,
          relevanceLanguage: language === 'all' ? null : language,
        }),
      });
    }
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new YouTubeSearchError('aborted', 'Search superseded by a newer query.');
    }
    const msg = err instanceof Error ? err.message : 'Unable to reach YouTube search proxy.';
    throw new YouTubeSearchError('network', msg);
  }

  let body: {
    error?: string;
    message?: string;
    items?: RawYouTubeMergedItem[];
    nextPageToken?: string | null;
    prevPageToken?: string | null;
    totalResults?: number;
  };
  try {
    body = (await response.json()) as typeof body;
  } catch {
    throw new YouTubeSearchError(
      'api_error',
      `Unexpected response from YouTube search proxy (HTTP ${response.status}).`
    );
  }

  if (!response.ok) {
    const errCode = body.error;
    if (errCode === 'proxy_not_configured') {
      throw new YouTubeSearchError(
        'proxy_not_configured',
        body.message || 'Server YouTube API secret is not configured.'
      );
    }
    if (errCode === 'quota_exceeded' || response.status === 429) {
      if (errCode === 'rate_limited') {
        throw new YouTubeSearchError('rate_limited', body.message || 'Too many search requests.');
      }
      throw new YouTubeSearchError(
        'quota_exceeded',
        body.message || 'YouTube Data API daily quota reached.'
      );
    }
    if (errCode === 'upstream_auth_error') {
      throw new YouTubeSearchError(
        'upstream_auth_error',
        body.message || 'Server YouTube API key rejected.'
      );
    }
    throw new YouTubeSearchError(
      'api_error',
      body.message || `YouTube search failed (HTTP ${response.status}).`
    );
  }

  const seen = new Set<string>();
  const items: PlayerTrack[] = [];
  for (const raw of body.items ?? []) {
    if (!raw.videoId || seen.has(raw.videoId)) continue;
    seen.add(raw.videoId);
    items.push(mapRawItemToTrack(raw));
  }

  cacheSessionYouTubeTracks(items);

  const result: YouTubeSearchPageResult = {
    items,
    nextPageToken: body.nextPageToken ?? null,
    prevPageToken: body.prevPageToken ?? null,
    totalResults: typeof body.totalResults === 'number' ? body.totalResults : items.length,
    query,
    language,
    fromCache: false,
  };

  writeSearchCache(cacheKey, result);
  return result;
}
