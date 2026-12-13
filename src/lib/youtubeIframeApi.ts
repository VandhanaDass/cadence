export interface YTPlayerInstance {
  destroy: () => void;
  loadVideoById: (
    videoIdOrOptions: string | { videoId: string; startSeconds?: number },
    startSeconds?: number
  ) => void;
  cueVideoById: (
    videoIdOrOptions: string | { videoId: string; startSeconds?: number },
    startSeconds?: number
  ) => void;
  playVideo: () => void;
  pauseVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead: boolean) => void;
  setVolume: (volume: number) => void;
  getVolume: () => number;
  mute: () => void;
  unMute: () => void;
  isMuted: () => boolean;
  getCurrentTime: () => number;
  getDuration: () => number;
  getPlayerState: () => number;
  getVideoData?: () => { title?: string; video_id?: string };
}

export interface YTPlayerOptions {
  videoId?: string;
  width?: string | number;
  height?: string | number;
  playerVars?: Record<string, string | number | undefined>;
  events?: {
    onReady?: (e: { target: YTPlayerInstance }) => void;
    onStateChange?: (e: { target: YTPlayerInstance; data: number }) => void;
    onError?: (e: { data: number }) => void;
  };
}

export interface YTApiNamespace {
  Player: new (element: HTMLElement | string, options: YTPlayerOptions) => YTPlayerInstance;
  PlayerState: {
    UNSTARTED: -1;
    ENDED: 0;
    PLAYING: 1;
    PAUSED: 2;
    BUFFERING: 3;
    CUED: 5;
  };
}

declare global {
  interface Window {
    YT?: YTApiNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

export const YT_PLAYER_STATE = {
  UNSTARTED: -1,
  ENDED: 0,
  PLAYING: 1,
  PAUSED: 2,
  BUFFERING: 3,
  CUED: 5,
} as const;

let apiLoadPromise: Promise<YTApiNamespace> | null = null;

export function getYouTubeWatchUrl(videoId: string): string {
  return `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;
}

export function getYouTubeIframeErrorMessage(code: number): string {
  switch (code) {
    case 2:
      return 'Invalid YouTube video ID or playback parameter.';
    case 5:
      return 'This video cannot be played in an embedded HTML5 player.';
    case 100:
      return 'This YouTube video was removed or is set to private.';
    case 101:
    case 150:
      return 'Embedding is disabled by the video owner. Use "Open on YouTube" to watch it officially.';
    default:
      return `YouTube playback error (code ${code}).`;
  }
}

export function loadYouTubeIframeApi(): Promise<YTApiNamespace> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('YouTube IFrame API requires a browser environment.'));
  }

  if (window.YT?.Player) {
    return Promise.resolve(window.YT);
  }

  if (apiLoadPromise) {
    return apiLoadPromise;
  }

  apiLoadPromise = new Promise<YTApiNamespace>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      apiLoadPromise = null;
      reject(new Error('Timed out while loading https://www.youtube.com/iframe_api.'));
    }, 12_000);

    const prevReady = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (typeof prevReady === 'function') {
        try {
          prevReady();
        } catch {
          // Ignore errors from any prior listener.
        }
      }
      window.clearTimeout(timer);
      if (window.YT?.Player) {
        resolve(window.YT);
      } else {
        apiLoadPromise = null;
        reject(new Error('YouTube IFrame API loaded without YT.Player.'));
      }
    };

    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://www.youtube.com/iframe_api"]'
    );
    if (!existing) {
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      script.onerror = () => {
        window.clearTimeout(timer);
        apiLoadPromise = null;
        reject(
          new Error('Unable to load the YouTube IFrame Player script. Check network connectivity.')
        );
      };
      document.head.appendChild(script);
    }
  });

  return apiLoadPromise;
}
