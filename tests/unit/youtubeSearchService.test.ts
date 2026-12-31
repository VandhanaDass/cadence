import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as envModule from '@/lib/env';
import {
  clearYouTubeSearchCache,
  decodeHtmlEntities,
  formatYouTubeDuration,
  parseYouTubeIsoDuration,
  searchYouTubeMusic,
  YouTubeSearchError,
} from '@/services/youtubeSearchService';

describe('youtubeSearchService', () => {
  beforeEach(() => {
    clearYouTubeSearchCache();
    window.sessionStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('parses ISO-8601 YouTube durations and decodes HTML entities cleanly', () => {
    expect(parseYouTubeIsoDuration('PT4M15S')).toBe(255);
    expect(parseYouTubeIsoDuration('PT1H2M3S')).toBe(3723);
    expect(parseYouTubeIsoDuration('P1DT10S')).toBe(86410);
    expect(parseYouTubeIsoDuration(null)).toBe(0);

    expect(formatYouTubeDuration(255)).toBe('4:15');
    expect(formatYouTubeDuration(3723)).toBe('1:02:03');
    expect(formatYouTubeDuration(0)).toBe('Live / N/A');

    expect(decodeHtmlEntities('A. R. Rahman &amp; Bombay Jayashri &#39;Vaseegara&#39;')).toBe(
      "A. R. Rahman & Bombay Jayashri 'Vaseegara'"
    );
  });

  it('throws proxy_not_configured instead of fabricating results when no server proxy is set', async () => {
    vi.spyOn(envModule, 'youtubeSearchEndpoint', 'get').mockReturnValue('');
    await expect(searchYouTubeMusic({ query: 'Vaseegara' })).rejects.toMatchObject({
      code: 'proxy_not_configured',
    });
  });

  it('fetches dynamic multilingual results via server proxy, caches repeats, and paginates with nextPageToken', async () => {
    vi.spyOn(envModule, 'youtubeSearchEndpoint', 'get').mockReturnValue(
      'https://example.supabase.co/functions/v1/youtube-search'
    );

    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            items: [
              {
                videoId: 'abc123def45',
                snippet: {
                  title: 'Vaseegara &amp; Minnale (Tamil)',
                  channelTitle: 'Think Music India',
                  thumbnails: { high: { url: 'https://i.ytimg.com/vi/abc123def45/hqdefault.jpg' } },
                },
                contentDetails: { duration: 'PT4M55S' },
                status: { embeddable: true },
              },
              {
                videoId: 'abc123def45', // duplicate across item list should be deduplicated
                snippet: { title: 'Duplicate' },
              },
            ],
            nextPageToken: 'PAGE_2_TOKEN',
            totalResults: 240,
          }),
          { status: 200 }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            items: [
              {
                videoId: 'xyz987uvw12',
                snippet: {
                  title: 'இளையராஜா மெலடி',
                  channelTitle: 'Sony Music South',
                },
                contentDetails: { duration: 'PT5M10S' },
                status: { embeddable: false },
              },
            ],
            nextPageToken: null,
            totalResults: 240,
          }),
          { status: 200 }
        )
      );

    const page1 = await searchYouTubeMusic({ query: 'Vaseegara', language: 'ta' });
    expect(page1.items).toHaveLength(1);
    expect(page1.items[0].title).toBe('Vaseegara & Minnale (Tamil)');
    expect(page1.items[0].duration).toBe('4:55');
    expect(page1.items[0].provider).toBe('youtube');
    expect(page1.nextPageToken).toBe('PAGE_2_TOKEN');
    expect(page1.fromCache).toBe(false);

    // Repeat identical query uses quota-saving cache
    const cached = await searchYouTubeMusic({ query: 'Vaseegara', language: 'ta' });
    expect(cached.fromCache).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Load page 2 using nextPageToken (supports Tamil script & embeddable=false flag)
    const page2 = await searchYouTubeMusic({
      query: 'Vaseegara',
      language: 'ta',
      pageToken: page1.nextPageToken,
    });
    expect(page2.items).toHaveLength(1);
    expect(page2.items[0].languageTag).toBe('ta');
    expect(page2.items[0].embeddable).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('propagates quota_exceeded and AbortError cleanly without exposing secrets', async () => {
    vi.spyOn(envModule, 'youtubeSearchEndpoint', 'get').mockReturnValue(
      'https://example.supabase.co/functions/v1/youtube-search'
    );

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({ error: 'quota_exceeded', message: 'Daily limit reached.' }),
        { status: 429 }
      )
    );

    await expect(searchYouTubeMusic({ query: 'Tum Hi Ho', language: 'hi' })).rejects.toThrowError(
      YouTubeSearchError
    );

    const controller = new AbortController();
    vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new DOMException('Aborted', 'AbortError'));
    await expect(
      searchYouTubeMusic({ query: 'Shape of You', signal: controller.signal })
    ).rejects.toMatchObject({ code: 'aborted' });
  });

  it('uses GET with query parameters when isBackendConfigured targets /api/youtube/search', async () => {
    vi.spyOn(envModule, 'isBackendConfigured', 'get').mockReturnValue(true);
    vi.spyOn(envModule, 'youtubeSearchEndpoint', 'get').mockReturnValue(
      'https://cadence-api.onrender.com/api/youtube/search'
    );

    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          items: [
            {
              videoId: 'yt123456789',
              snippet: { title: 'Rowdy Baby', channelTitle: 'Wunderbar Studios' },
              contentDetails: { duration: 'PT4M42S' },
              status: { embeddable: true },
            },
          ],
          nextPageToken: null,
          totalResults: 1,
        }),
        { status: 200 }
      )
    );

    const res = await searchYouTubeMusic({ query: 'Rowdy Baby', language: 'ta', maxResults: 8 });
    expect(res.items).toHaveLength(1);
    expect(res.items[0].title).toBe('Rowdy Baby');

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [calledUrl, calledInit] = fetchMock.mock.calls[0];
    expect(String(calledUrl)).toBe(
      'https://cadence-api.onrender.com/api/youtube/search?q=Rowdy+Baby&maxResults=8&relevanceLanguage=ta'
    );
    expect(calledInit?.method).toBe('GET');
    expect(calledInit?.body).toBeUndefined();
  });
});
