import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import { AlertTriangle, Play, Tv } from 'lucide-react';
import { getYouTubeErrorMessage } from '@/lib/youtube';

declare global {
  interface Window {
    YT?: {
      Player: new (
        element: HTMLElement | string,
        options: {
          videoId: string;
          width?: string | number;
          height?: string | number;
          playerVars?: Record<string, string | number>;
          events?: {
            onReady?: (e: { target: YTPlayerInstance }) => void;
            onStateChange?: (e: { target: YTPlayerInstance; data: number }) => void;
            onError?: (e: { data: number }) => void;
          };
        }
      ) => YTPlayerInstance;
      PlayerState: {
        UNSTARTED: -1;
        ENDED: 0;
        PLAYING: 1;
        PAUSED: 2;
        BUFFERING: 3;
        CUED: 5;
      };
    };
    onYouTubeIframeAPIReady?: () => void;
  }
}

interface YTPlayerInstance {
  destroy: () => void;
  loadVideoById: (videoId: string, startSeconds?: number) => void;
  cueVideoById: (videoId: string, startSeconds?: number) => void;
  playVideo: () => void;
  pauseVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead: boolean) => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  getPlayerState: () => number;
  getVideoData?: () => { title?: string; video_id?: string };
}

export interface YouTubePlayerHandle {
  applySync: (videoId: string, targetPositionSec: number, shouldPlay: boolean) => void;
  seekTo: (seconds: number) => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  isBuffering: () => boolean;
}

interface YouTubeSyncPlayerProps {
  videoId: string;
  canControl: boolean;
  onTitleDetected?: (title: string) => void;
  onDurationDetected?: (duration: number) => void;
  onTimeTick?: (seconds: number) => void;
  onBufferingChange?: (buffering: boolean) => void;
  onPlayerError?: (message: string | null) => void;
  onReady?: () => void;
}

let ytApiPromise: Promise<void> | null = null;

function loadYouTubeIframeApi(): Promise<void> {
  if (typeof window === 'undefined') return Promise.reject(new Error('No window'));
  if (window.YT?.Player) return Promise.resolve();
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise<void>((resolve, reject) => {
    const prevCallback = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prevCallback?.();
      resolve();
    };

    const scriptId = 'cadence-yt-iframe-api';
    if (!document.getElementById(scriptId)) {
      const tag = document.createElement('script');
      tag.id = scriptId;
      tag.src = 'https://www.youtube.com/iframe_api';
      tag.async = true;
      tag.onerror = () => {
        ytApiPromise = null;
        reject(new Error('Could not load official YouTube IFrame Player API.'));
      };
      document.head.appendChild(tag);
    }

    window.setTimeout(() => {
      if (!window.YT?.Player) {
        ytApiPromise = null;
        reject(new Error('YouTube IFrame Player API timed out. Check your network connection.'));
      }
    }, 10000);
  });

  return ytApiPromise;
}

export const YouTubeSyncPlayer = forwardRef<YouTubePlayerHandle, YouTubeSyncPlayerProps>(
  function YouTubeSyncPlayer(
    {
      videoId,
      canControl,
      onTitleDetected,
      onDurationDetected,
      onTimeTick,
      onBufferingChange,
      onPlayerError,
      onReady,
    },
    ref
  ) {
    const hostRef = useRef<HTMLDivElement | null>(null);
    const playerRef = useRef<YTPlayerInstance | null>(null);
    const readyRef = useRef(false);
    const activeVideoIdRef = useRef<string>(videoId);
    const bufferingRef = useRef(false);
    const pendingSyncRef = useRef<{
      videoId: string;
      pos: number;
      play: boolean;
    } | null>(null);

    const [apiError, setApiError] = useState<string | null>(null);
    const [playerReady, setPlayerReady] = useState(false);

    useImperativeHandle(
      ref,
      () => ({
        applySync(nextVideoId: string, targetPositionSec: number, shouldPlay: boolean) {
          const p = playerRef.current;
          if (!p || !readyRef.current) {
            pendingSyncRef.current = { videoId: nextVideoId, pos: targetPositionSec, play: shouldPlay };
            return;
          }

          setApiError(null);
          onPlayerError?.(null);

          const safePos = Math.max(0, targetPositionSec);
          if (activeVideoIdRef.current !== nextVideoId) {
            activeVideoIdRef.current = nextVideoId;
            if (shouldPlay) {
              p.loadVideoById(nextVideoId, safePos);
            } else {
              p.cueVideoById(nextVideoId, safePos);
            }
            return;
          }

          const current = p.getCurrentTime?.() ?? 0;
          if (Math.abs(current - safePos) > 1.0) {
            p.seekTo(safePos, true);
          }

          if (shouldPlay) {
            p.playVideo();
          } else {
            p.pauseVideo();
          }
        },
        seekTo(seconds: number) {
          const p = playerRef.current;
          if (!p || !readyRef.current) return;
          p.seekTo(Math.max(0, seconds), true);
        },
        getCurrentTime() {
          return playerRef.current && readyRef.current ? playerRef.current.getCurrentTime() || 0 : 0;
        },
        getDuration() {
          return playerRef.current && readyRef.current ? playerRef.current.getDuration() || 0 : 0;
        },
        isBuffering() {
          return bufferingRef.current;
        },
      }),
      [onPlayerError]
    );

    useEffect(() => {
      let cancelled = false;
      readyRef.current = false;
      setPlayerReady(false);
      setApiError(null);

      void loadYouTubeIframeApi()
        .then(() => {
          if (cancelled || !hostRef.current || !window.YT?.Player) return;

          // Clear previous player container safely
          hostRef.current.innerHTML = '';
          const mountNode = document.createElement('div');
          hostRef.current.appendChild(mountNode);

          activeVideoIdRef.current = videoId;

          playerRef.current = new window.YT.Player(mountNode, {
            videoId,
            width: '100%',
            height: '100%',
            playerVars: {
              controls: canControl ? 1 : 0,
              disablekb: canControl ? 0 : 1,
              rel: 0,
              modestbranding: 1,
              playsinline: 1,
              origin: window.location.origin,
            },
            events: {
              onReady: ({ target }) => {
                if (cancelled) return;
                readyRef.current = true;
                setPlayerReady(true);
                const data = target.getVideoData?.();
                if (data?.title) onTitleDetected?.(data.title);
                const dur = target.getDuration?.() ?? 0;
                if (dur > 0) onDurationDetected?.(dur);

                if (pendingSyncRef.current) {
                  const { videoId: pVid, pos, play } = pendingSyncRef.current;
                  pendingSyncRef.current = null;
                  activeVideoIdRef.current = pVid;
                  if (play) target.loadVideoById(pVid, pos);
                  else target.cueVideoById(pVid, pos);
                }

                onReady?.();
              },
              onStateChange: ({ target, data }) => {
                if (cancelled) return;
                const isBuf = data === 3; // BUFFERING
                bufferingRef.current = isBuf;
                onBufferingChange?.(isBuf);

                const vData = target.getVideoData?.();
                if (vData?.title) onTitleDetected?.(vData.title);
                const dur = target.getDuration?.() ?? 0;
                if (dur > 0) onDurationDetected?.(dur);
              },
              onError: ({ data }) => {
                if (cancelled) return;
                const msg = getYouTubeErrorMessage(data);
                setApiError(msg);
                onPlayerError?.(msg);
              },
            },
          });
        })
        .catch((err) => {
          if (cancelled) return;
          const msg = err instanceof Error ? err.message : 'Unable to load YouTube player.';
          setApiError(msg);
          onPlayerError?.(msg);
        });

      const pollTimer = window.setInterval(() => {
        if (!cancelled && playerRef.current && readyRef.current) {
          const state = playerRef.current.getPlayerState?.();
          const d = playerRef.current.getDuration?.() ?? 0;
          if (d > 0) onDurationDetected?.(d);
          // Only poll player clock while actively playing; paused seeks keep authoritative position
          if (state === 1) {
            const t = playerRef.current.getCurrentTime?.() ?? 0;
            onTimeTick?.(t);
          }
        }
      }, 500);

      return () => {
        cancelled = true;
        window.clearInterval(pollTimer);
        readyRef.current = false;
        try {
          playerRef.current?.destroy();
        } catch {
          // ignore cleanup error
        }
        playerRef.current = null;
      };
      // Recreate embed cleanly only when control permission changes or initial mount
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [canControl]);

    return (
      <div className="relative aspect-video w-full overflow-hidden rounded-2xl border border-white/10 bg-[#050814]">
        <div ref={hostRef} className="h-full w-full" />

        {!playerReady && !apiError && (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center bg-[#060a18]/90 text-center p-4">
            <Tv className="h-8 w-8 text-sky-400 animate-pulse" />
            <p className="mt-2 text-xs font-medium text-slate-300">
              Loading official YouTube IFrame Player...
            </p>
          </div>
        )}

        {apiError && (
          <div
            role="alert"
            className="absolute inset-0 flex flex-col items-center justify-center bg-[#070b18]/95 p-6 text-center"
          >
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-500/20 text-rose-300">
              <AlertTriangle className="h-6 w-6" />
            </div>
            <p className="mt-3 max-w-md text-sm font-semibold text-rose-100">{apiError}</p>
            <p className="mt-1.5 max-w-md text-xs text-slate-400">
              Thumbnail preview for ID <span className="font-mono text-sky-300">{videoId}</span>
            </p>
            <div className="mt-4 inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-slate-300">
              <Play className="h-3.5 w-3.5 text-sky-400" />
              Select another embeddable YouTube URL below
            </div>
          </div>
        )}
      </div>
    );
  }
);
