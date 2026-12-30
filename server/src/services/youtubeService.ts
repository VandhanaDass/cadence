import { env } from '../config/env.js';
import { AppError, BadRequestError, ServiceUnavailableError } from '../utils/errors.js';

const VALID_LANGUAGES = new Set(['ta', 'en', 'hi', 'te']);
const PAGE_TOKEN_REGEX = /^[A-Za-z0-9_-]{1,64}$/;

export interface YouTubeSearchItem {
  videoId: string;
  snippet: Record<string, unknown>;
  contentDetails: Record<string, unknown>;
  status: Record<string, unknown>;
}

export interface YouTubeSearchResponse {
  items: YouTubeSearchItem[];
  nextPageToken: string | null;
  prevPageToken: string | null;
  totalResults: number;
  fromCache?: boolean;
}

interface CacheEntry {
  expiresAt: number;
  data: YouTubeSearchResponse;
}

const searchCache = new Map<string, CacheEntry>();

export function clearYouTubeSearchCache(): void {
  searchCache.clear();
}

function classifyGoogleApiError(
  status: number,
  body: Record<string, unknown>
): { code: string; message: string; httpStatus: number } {
  const errObj = (body.error ?? {}) as {
    message?: string;
    errors?: Array<{ reason?: string }>;
  };
  const reasons = (errObj.errors ?? []).map((entry) => entry.reason ?? '');

  if (
    reasons.some((r) =>
      ['quotaExceeded', 'dailyLimitExceeded', 'rateLimitExceeded', 'userRateLimitExceeded'].includes(r)
    )
  ) {
    return {
      code: 'quota_exceeded',
      message: 'YouTube Data API daily search quota reached. Please retry later.',
      httpStatus: 429,
    };
  }

  if (reasons.some((r) => ['keyInvalid', 'ipRefererBlocked', 'accessNotConfigured'].includes(r))) {
    return {
      code: 'upstream_auth_error',
      message: 'Server YouTube API credentials are invalid or lack YouTube Data API v3 access.',
      httpStatus: 502,
    };
  }

  return {
    code: 'youtube_api_error',
    message: errObj.message || 'YouTube Data API request failed.',
    httpStatus: status >= 400 && status < 600 ? status : 502,
  };
}

export async function searchYouTubeCatalog(params: {
  q?: string;
  pageToken?: string | null;
  maxResults?: number;
  relevanceLanguage?: string | null;
}): Promise<YouTubeSearchResponse> {
  const query = typeof params.q === 'string' ? params.q.trim() : '';
  if (!query || query.length > 120) {
    throw new BadRequestError(
      'Search query must be between 1 and 120 characters.',
      'invalid_query'
    );
  }

  const pageToken =
    typeof params.pageToken === 'string' && params.pageToken.trim().length > 0
      ? params.pageToken.trim()
      : null;

  if (pageToken && !PAGE_TOKEN_REGEX.test(pageToken)) {
    throw new BadRequestError('Malformed pageToken.', 'invalid_page_token');
  }

  const normalizedLang =
    typeof params.relevanceLanguage === 'string'
      ? params.relevanceLanguage.trim().toLowerCase()
      : '';
  const relevanceLanguage = VALID_LANGUAGES.has(normalizedLang) ? normalizedLang : null;
  const maxResults = Math.min(Math.max(Number(params.maxResults) || 12, 1), 20);

  const apiKey = env.YOUTUBE_API_KEY?.trim();
  if (!apiKey) {
    throw new ServiceUnavailableError(
      'Server YOUTUBE_API_KEY is missing.',
      'proxy_not_configured'
    );
  }

  const cacheKey = `${query.toLowerCase()}::${relevanceLanguage ?? 'all'}::${pageToken ?? ''}::${maxResults}`;
  const cached = searchCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return { ...cached.data, fromCache: true };
  }

  const searchParams = new URLSearchParams({
    part: 'snippet',
    type: 'video',
    videoCategoryId: '10',
    q: query,
    maxResults: String(maxResults),
    key: apiKey,
  });
  if (pageToken) searchParams.set('pageToken', pageToken);
  if (relevanceLanguage) searchParams.set('relevanceLanguage', relevanceLanguage);

  const searchRes = await fetch(
    `https://www.googleapis.com/youtube/v3/search?${searchParams.toString()}`
  );
  const searchJson = (await searchRes.json()) as Record<string, unknown>;

  if (!searchRes.ok) {
    const classified = classifyGoogleApiError(searchRes.status, searchJson);
    throw new AppError(classified.httpStatus, classified.code, classified.message);
  }

  const searchItems =
    (searchJson.items as Array<{ id?: { videoId?: string }; snippet?: Record<string, unknown> }>) ??
    [];
  const videoIds = searchItems
    .map((item) => item.id?.videoId)
    .filter((id): id is string => typeof id === 'string' && id.length > 0);

  const detailsById = new Map<string, Record<string, unknown>>();
  if (videoIds.length > 0) {
    const videosParams = new URLSearchParams({
      part: 'contentDetails,status,snippet',
      id: videoIds.join(','),
      key: apiKey,
    });
    const videosRes = await fetch(
      `https://www.googleapis.com/youtube/v3/videos?${videosParams.toString()}`
    );
    if (videosRes.ok) {
      const videosJson = (await videosRes.json()) as {
        items?: Array<{ id?: string } & Record<string, unknown>>;
      };
      for (const entry of videosJson.items ?? []) {
        if (entry.id) detailsById.set(entry.id, entry);
      }
    }
  }

  const items: YouTubeSearchItem[] = searchItems
    .filter((item) => Boolean(item.id?.videoId))
    .map((item) => {
      const videoId = item.id!.videoId!;
      const detail = detailsById.get(videoId) as
        | {
            snippet?: Record<string, unknown>;
            contentDetails?: { duration?: string };
            status?: { embeddable?: boolean; privacyStatus?: string };
          }
        | undefined;
      return {
        videoId,
        snippet: detail?.snippet ?? item.snippet ?? {},
        contentDetails: detail?.contentDetails ?? {},
        status: detail?.status ?? {},
      };
    });

  const pageInfo = (searchJson.pageInfo as { totalResults?: number }) ?? {};

  const result: YouTubeSearchResponse = {
    items,
    nextPageToken: (searchJson.nextPageToken as string | undefined) ?? null,
    prevPageToken: (searchJson.prevPageToken as string | undefined) ?? null,
    totalResults: Number(pageInfo.totalResults ?? items.length),
    fromCache: false,
  };

  if (searchCache.size > 200) {
    const oldestKey = searchCache.keys().next().value;
    if (oldestKey) searchCache.delete(oldestKey);
  }
  searchCache.set(cacheKey, {
    expiresAt: Date.now() + env.YOUTUBE_CACHE_TTL_MS,
    data: result,
  });

  return result;
}
