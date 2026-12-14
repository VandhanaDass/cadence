// Supabase Edge Function: Secure Official YouTube Data API v3 Search Proxy
// Deploy: supabase functions deploy youtube-search --no-verify-jwt
// Secret: supabase secrets set YOUTUBE_API_KEY=your_server_youtube_api_key
// Security: YOUTUBE_API_KEY lives ONLY on the server and is never returned to browsers.

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};

const VALID_LANGUAGES = new Set(['ta', 'en', 'hi', 'te']);
const PAGE_TOKEN_REGEX = /^[A-Za-z0-9_-]{1,64}$/;
const RATE_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX = 40;
const ipRequests = new Map<string, number[]>();

interface SearchBody {
  q?: string;
  pageToken?: string | null;
  maxResults?: number;
  relevanceLanguage?: string | null;
}

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      ...CORS_HEADERS,
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

function checkRateLimit(clientKey: string): boolean {
  const now = Date.now();
  if (ipRequests.size > 500) {
    for (const [key, timestamps] of ipRequests.entries()) {
      const active = timestamps.filter((ts) => now - ts < RATE_WINDOW_MS);
      if (active.length === 0) {
        ipRequests.delete(key);
      } else {
        ipRequests.set(key, active);
      }
    }
  }
  const recent = (ipRequests.get(clientKey) ?? []).filter((ts) => now - ts < RATE_WINDOW_MS);
  if (recent.length >= RATE_LIMIT_MAX) {
    ipRequests.set(clientKey, recent);
    return false;
  }
  recent.push(now);
  ipRequests.set(clientKey, recent);
  return true;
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

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  if (req.method !== 'GET' && req.method !== 'POST') {
    return jsonResponse({ error: 'method_not_allowed', message: 'Use GET or POST.' }, 405);
  }

  const clientIp = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'anonymous';
  if (!checkRateLimit(clientIp)) {
    return jsonResponse(
      { error: 'rate_limited', message: 'Too many search requests. Please wait a moment and retry.' },
      429
    );
  }

  const apiKey = Deno.env.get('YOUTUBE_API_KEY')?.trim();
  if (!apiKey) {
    return jsonResponse(
      {
        error: 'proxy_not_configured',
        message: 'Server YOUTUBE_API_KEY secret is missing on the youtube-search Edge Function.',
      },
      503
    );
  }

  try {
    let params: SearchBody = {};
    if (req.method === 'POST') {
      try {
        const parsed = (await req.json()) as unknown;
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          return jsonResponse(
            { error: 'invalid_request', message: 'Request body must be a JSON object.' },
            400
          );
        }
        params = parsed as SearchBody;
      } catch {
        return jsonResponse(
          { error: 'invalid_json', message: 'Malformed JSON request body.' },
          400
        );
      }
    } else {
      const url = new URL(req.url);
      params = {
        q: url.searchParams.get('q') ?? '',
        pageToken: url.searchParams.get('pageToken'),
        maxResults: Number(url.searchParams.get('maxResults') || 12),
        relevanceLanguage: url.searchParams.get('relevanceLanguage'),
      };
    }

    const query = typeof params.q === 'string' ? params.q.trim() : '';
    if (!query || query.length > 120) {
      return jsonResponse(
        { error: 'invalid_query', message: 'Search query must be between 1 and 120 characters.' },
        400
      );
    }

    const pageToken =
      typeof params.pageToken === 'string' && params.pageToken.trim().length > 0
        ? params.pageToken.trim()
        : null;
    if (pageToken && !PAGE_TOKEN_REGEX.test(pageToken)) {
      return jsonResponse({ error: 'invalid_page_token', message: 'Malformed pageToken.' }, 400);
    }

    const normalizedLang =
      typeof params.relevanceLanguage === 'string'
        ? params.relevanceLanguage.trim().toLowerCase()
        : '';
    const relevanceLanguage = VALID_LANGUAGES.has(normalizedLang) ? normalizedLang : null;

    const maxResults = Math.min(Math.max(Number(params.maxResults) || 12, 1), 20);

    const searchParams = new URLSearchParams({
      part: 'snippet',
      type: 'video',
      videoCategoryId: '10',
      q: query,
      maxResults: String(maxResults),
      key: apiKey,
    });
    if (pageToken) {
      searchParams.set('pageToken', pageToken);
    }
    if (relevanceLanguage) {
      searchParams.set('relevanceLanguage', relevanceLanguage);
    }

    const searchRes = await fetch(
      `https://www.googleapis.com/youtube/v3/search?${searchParams.toString()}`
    );
    const searchJson = (await searchRes.json()) as Record<string, unknown>;

    if (!searchRes.ok) {
      const classified = classifyGoogleApiError(searchRes.status, searchJson);
      return jsonResponse({ error: classified.code, message: classified.message }, classified.httpStatus);
    }

    const searchItems =
      (searchJson.items as Array<{ id?: { videoId?: string }; snippet?: Record<string, unknown> }>) ?? [];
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
          if (entry.id) {
            detailsById.set(entry.id, entry);
          }
        }
      }
    }

    const items = searchItems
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

    return jsonResponse({
      items,
      nextPageToken: (searchJson.nextPageToken as string | undefined) ?? null,
      prevPageToken: (searchJson.prevPageToken as string | undefined) ?? null,
      totalResults: typeof pageInfo.totalResults === 'number' ? pageInfo.totalResults : items.length,
    });
  } catch {
    return jsonResponse(
      { error: 'internal_error', message: 'Failed to process YouTube search request.' },
      500
    );
  }
});
