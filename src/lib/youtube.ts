export interface ParsedYouTubeUrl {
  videoId: string;
  isShorts: boolean;
  canonicalUrl: string;
  thumbnailUrl: string;
}

const YOUTUBE_ID_REGEX = /^[A-Za-z0-9_-]{11}$/;

const SUPPORTED_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtube-nocookie.com',
  'www.youtube-nocookie.com',
  'youtu.be',
]);

/**
 * Validates and extracts a YouTube video ID from supported YouTube URL formats:
 * - https://www.youtube.com/watch?v=VIDEO_ID
 * - https://youtu.be/VIDEO_ID
 * - https://www.youtube.com/embed/VIDEO_ID
 * - https://www.youtube.com/live/VIDEO_ID
 * - https://www.youtube.com/shorts/VIDEO_ID (flagged as isShorts; some Shorts restrict embed)
 * - Raw 11-character YouTube video ID
 */
export function parseYouTubeUrl(rawInput: string): ParsedYouTubeUrl | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  if (YOUTUBE_ID_REGEX.test(trimmed)) {
    return {
      videoId: trimmed,
      isShorts: false,
      canonicalUrl: `https://www.youtube.com/watch?v=${trimmed}`,
      thumbnailUrl: `https://i.ytimg.com/vi/${trimmed}/hqdefault.jpg`,
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  if (!SUPPORTED_HOSTS.has(host)) {
    return null;
  }

  let videoId: string | null = null;
  let isShorts = false;
  const segments = parsed.pathname.split('/').filter(Boolean);

  if (host === 'youtu.be') {
    videoId = segments[0] ?? null;
  } else if (segments[0] === 'watch' || parsed.searchParams.has('v')) {
    videoId = parsed.searchParams.get('v');
  } else if (segments[0] === 'embed' || segments[0] === 'live' || segments[0] === 'v') {
    videoId = segments[1] ?? null;
  } else if (segments[0] === 'shorts') {
    videoId = segments[1] ?? null;
    isShorts = true;
  }

  if (!videoId || !YOUTUBE_ID_REGEX.test(videoId)) {
    return null;
  }

  return {
    videoId,
    isShorts,
    canonicalUrl: isShorts
      ? `https://www.youtube.com/shorts/${videoId}`
      : `https://www.youtube.com/watch?v=${videoId}`,
    thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
  };
}

export function getYouTubeErrorMessage(errorCode: number): string {
  switch (errorCode) {
    case 2:
      return 'Invalid YouTube video ID. Check the URL and try another video.';
    case 5:
      return 'YouTube HTML5 player encountered a playback error.';
    case 100:
      return 'This video is unavailable, private, or has been removed on YouTube.';
    case 101:
    case 150:
      return 'Embedding is disabled by the video owner or restricted on external sites. Choose an embeddable YouTube video.';
    default:
      return 'Unable to play this YouTube video in the embedded player.';
  }
}
