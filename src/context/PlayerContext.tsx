import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { ExternalLink, Maximize2, Minimize2, Tv, X } from 'lucide-react';
import { SAMPLE_TRACKS } from '@/data/mockUiData';
import { allowDemoMode, isSupabaseConfigured } from '@/lib/env';
import { useOptionalAuth } from '@/context/AuthContext';
import { pickNextQueueIndex, reorderQueueItems } from '@/lib/playerQueue';
import {
  getYouTubeIframeErrorMessage,
  getYouTubeWatchUrl,
  loadYouTubeIframeApi,
  YT_PLAYER_STATE,
  type YTPlayerInstance,
} from '@/lib/youtubeIframeApi';
import { ensureAudioAnalyser, type AnalyserMode } from '@/services/audioAnalyser';
import {
  clearRegisteredCatalogTracks,
  getRegisteredCatalogTracks,
} from '@/services/musicProvider';
import { fetchAvailableTracks, recordListeningHistory } from '@/services/tracksService';
import {
  cacheSessionYouTubeTracks,
  clearSessionYouTubeTracks,
  getSessionYouTubeTracks,
} from '@/services/youtubeSearchService';
import type { PlayerTrack, RepeatMode } from '@/types';

function isYouTubeTrack(track: PlayerTrack | null | undefined): boolean {
  return Boolean(track && (track.provider === 'youtube' || track.youtubeVideoId));
}

function getYouTubeIdFromTrack(track: PlayerTrack | null | undefined): string {
  if (!track) return '';
  if (track.youtubeVideoId) return track.youtubeVideoId;
  if (track.id.startsWith('yt:')) return track.id.slice(3);
  return '';
}

interface PlayerContextValue {
  catalog: PlayerTrack[];
  catalogSource: 'supabase' | 'sample';
  queue: PlayerTrack[];
  currentIndex: number;
  currentTrack: PlayerTrack | null;
  isPlaying: boolean;
  isLoading: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  isMuted: boolean;
  shuffle: boolean;
  repeat: RepeatMode;
  error: string | null;
  playTrack: (track: PlayerTrack, customQueue?: PlayerTrack[]) => void;
  playTrackById: (trackId: string) => void;
  playIndex: (index: number) => void;
  togglePlayPause: () => void;
  nextTrack: () => void;
  previousTrack: () => void;
  seek: (seconds: number) => void;
  setVolume: (value: number) => void;
  toggleMute: () => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  addToQueue: (track: PlayerTrack) => void;
  removeFromQueue: (index: number) => void;
  reorderQueue: (fromIndex: number, toIndex: number) => void;
  clearQueue: () => void;
  clearError: () => void;
  pausePlayback: () => void;
  requestAudioAnalyser: (optIn?: boolean) => AnalyserMode;
  // Room synchronization primitives (reuses the single persistent HTMLAudioElement & YouTube IFrame player)
  syncApplyState: (
    track: PlayerTrack | null,
    targetPositionSec: number,
    shouldPlay: boolean
  ) => Promise<void>;
  syncSeekOnly: (targetPositionSec: number) => void;
  getAudioPosition: () => number;
  setRoomEndedHandler: (handler: (() => void) | null) => void;
}

const PlayerContext = createContext<PlayerContextValue | null>(null);

function describeMediaError(mediaError: MediaError | null): string {
  if (!mediaError) {
    return 'Audio playback failed. Please try another track.';
  }
  switch (mediaError.code) {
    case MediaError.MEDIA_ERR_ABORTED:
      return 'Audio loading was interrupted before completion.';
    case MediaError.MEDIA_ERR_NETWORK:
      return 'Network interruption occurred while loading audio.';
    case MediaError.MEDIA_ERR_DECODE:
      return 'Audio file could not be decoded or is corrupted.';
    case MediaError.MEDIA_ERR_SRC_NOT_SUPPORTED:
      return 'Audio source is unavailable or format is unsupported by your browser.';
    default:
      return 'Audio playback failed unexpectedly.';
  }
}

export function PlayerProvider({ children }: { children: ReactNode }) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const ytHostRef = useRef<HTMLDivElement | null>(null);
  const ytPlayerRef = useRef<YTPlayerInstance | null>(null);
  const ytTimePollRef = useRef<number | null>(null);
  const activeProviderRef = useRef<'html5' | 'youtube'>('html5');
  const loadedTrackIdRef = useRef<string | null>(null);
  const loadedUrlRef = useRef<string | null>(null);
  const historyRecordedKeyRef = useRef<string | null>(null);
  const playSessionKeyRef = useRef<string | null>(null);
  const ytPlayerReadyRef = useRef<boolean>(false);
  const playbackEpochRef = useRef(0);
  const handleYouTubeEndedRef = useRef<() => void>(() => {});
  const roomEndedHandlerRef = useRef<(() => void) | null>(null);
  const pendingRoomYtSyncRef = useRef<{
    videoId: string;
    targetPositionSec: number;
    shouldPlay: boolean;
  } | null>(null);
  const visualizerOptInRef = useRef(false);

  const auth = useOptionalAuth();
  const shouldPreloadSample = allowDemoMode && !isSupabaseConfigured;

  const [baseCatalog, setBaseCatalog] = useState<PlayerTrack[]>(
    shouldPreloadSample ? SAMPLE_TRACKS : []
  );
  const [ytCacheVersion, setYtCacheVersion] = useState(0);
  const [ytDockExpanded, setYtDockExpanded] = useState(false);
  const [ytDockClosed, setYtDockClosed] = useState(false);
  const [catalogSource, setCatalogSource] = useState<'supabase' | 'sample'>(
    shouldPreloadSample ? 'sample' : 'supabase'
  );
  const [queue, setQueue] = useState<PlayerTrack[]>(shouldPreloadSample ? SAMPLE_TRACKS : []);
  const [currentIndex, setCurrentIndex] = useState<number>(shouldPreloadSample ? 0 : -1);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(
    shouldPreloadSample ? (SAMPLE_TRACKS[0]?.durationSeconds ?? 0) : 0
  );
  const [volume, setVolumeState] = useState(0.8);
  const [isMuted, setIsMuted] = useState(false);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState<RepeatMode>('all');
  const [error, setError] = useState<string | null>(null);

  // Latest state refs for DOM & YouTube IFrame callbacks
  const queueRef = useRef(queue);
  const currentIndexRef = useRef(currentIndex);
  const shuffleRef = useRef(shuffle);
  const repeatRef = useRef(repeat);
  const volumeRef = useRef(volume);
  const isMutedRef = useRef(isMuted);

  useEffect(() => {
    volumeRef.current = volume;
  }, [volume]);

  useEffect(() => {
    isMutedRef.current = isMuted;
  }, [isMuted]);

  useEffect(() => {
    const onYtCache = () => setYtCacheVersion((prev) => prev + 1);
    window.addEventListener('cadence:youtube-cache-updated', onYtCache);
    window.addEventListener('cadence:catalog-tracks-updated', onYtCache);
    return () => {
      window.removeEventListener('cadence:youtube-cache-updated', onYtCache);
      window.removeEventListener('cadence:catalog-tracks-updated', onYtCache);
    };
  }, []);

  const catalog = useMemo(() => {
    const registered = getRegisteredCatalogTracks();
    const cachedYt = getSessionYouTubeTracks();
    const map = new Map<string, PlayerTrack>();
    const ytIdToKey = new Map<string, string>();

    const upsert = (item: PlayerTrack) => {
      const ytId = item.youtubeVideoId;
      if (ytId) {
        const existingKey = ytIdToKey.get(ytId);
        if (existingKey && existingKey !== item.id) {
          // Prefer persisted non-yt UUID entry over ephemeral yt: session copy
          if (existingKey.startsWith('yt:') && !item.id.startsWith('yt:')) {
            map.delete(existingKey);
          } else if (!existingKey.startsWith('yt:') && item.id.startsWith('yt:')) {
            return;
          }
        }
        ytIdToKey.set(ytId, item.id);
      }
      if (!map.has(item.id)) {
        map.set(item.id, item);
      }
    };

    for (const item of baseCatalog) upsert(item);
    for (const item of registered) upsert(item);
    for (const item of cachedYt) upsert(item);
    return Array.from(map.values());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [baseCatalog, ytCacheVersion]);

  useEffect(() => {
    queueRef.current = queue;
  }, [queue]);

  useEffect(() => {
    currentIndexRef.current = currentIndex;
  }, [currentIndex]);

  useEffect(() => {
    shuffleRef.current = shuffle;
  }, [shuffle]);

  useEffect(() => {
    repeatRef.current = repeat;
  }, [repeat]);

  // Fetch catalog from Supabase if configured & available.
  // Only preload initial queue in local Demo Mode; in Supabase/Production mode,
  // personal playback stays empty until the user selects a track or joins a room.
  useEffect(() => {
    let active = true;
    void fetchAvailableTracks()
      .then((res) => {
        if (!active) return;
        setBaseCatalog(res.tracks);
        setCatalogSource(res.source);
        if (!loadedTrackIdRef.current && res.tracks.length > 0 && !isSupabaseConfigured && allowDemoMode) {
          setQueue(res.tracks);
          setCurrentIndex(0);
          setDuration(res.tracks[0].durationSeconds);
        }
      })
      .catch(() => {
        if (!active) return;
        if (!allowDemoMode || isSupabaseConfigured) {
          setBaseCatalog([]);
          setCatalogSource('supabase');
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const stopYouTubeTimePoll = useCallback(() => {
    if (ytTimePollRef.current !== null) {
      window.clearInterval(ytTimePollRef.current);
      ytTimePollRef.current = null;
    }
  }, []);

  const startYouTubeTimePoll = useCallback(() => {
    stopYouTubeTimePoll();
    ytTimePollRef.current = window.setInterval(() => {
      if (activeProviderRef.current !== 'youtube') return;
      const yt = ytPlayerRef.current;
      if (!yt) return;
      try {
        const cur = yt.getCurrentTime?.() ?? 0;
        const dur = yt.getDuration?.() ?? 0;
        if (Number.isFinite(cur) && cur >= 0) {
          setCurrentTime(cur);
        }
        if (Number.isFinite(dur) && dur > 0) {
          setDuration(dur);
        }
      } catch {
        // Ignore transient YouTube IFrame polling errors.
      }
    }, 250);
  }, [stopYouTubeTimePoll]);

  useEffect(() => {
    return () => {
      stopYouTubeTimePoll();
      ytPlayerReadyRef.current = false;
      try {
        ytPlayerRef.current?.destroy();
      } catch {
        // ignore cleanup error
      }
      ytPlayerRef.current = null;
    };
  }, [stopYouTubeTimePoll]);

  const prevAuthIdentityRef = useRef<{ userId: string | null; status: string } | null>(null);
  useEffect(() => {
    if (!auth) return;
    if (auth.authStatus === 'loading') return;

    const currentIdentity = {
      userId: auth.user?.id ?? null,
      status: auth.authStatus,
    };
    const prev = prevAuthIdentityRef.current;
    prevAuthIdentityRef.current = currentIdentity;

    if (!prev) {
      if (isSupabaseConfigured && !currentIdentity.userId && !loadedTrackIdRef.current) {
        setQueue([]);
        queueRef.current = [];
        setCurrentIndex(-1);
        currentIndexRef.current = -1;
        setDuration(0);
      }
      return;
    }

    const userChanged = prev.userId !== currentIdentity.userId;
    const signedOutFromSession =
      prev.status === 'authenticated' && currentIdentity.status === 'signed_out';

    if (userChanged || signedOutFromSession) {
      audioRef.current?.pause();
      audioRef.current?.removeAttribute('src');
      stopYouTubeTimePoll();
      try {
        ytPlayerRef.current?.pauseVideo();
      } catch {
        // ignore if YouTube player is not ready
      }
      loadedTrackIdRef.current = null;
      loadedUrlRef.current = null;
      historyRecordedKeyRef.current = null;
      playSessionKeyRef.current = null;
      pendingRoomYtSyncRef.current = null;
      clearRegisteredCatalogTracks();
      clearSessionYouTubeTracks();
      setQueue([]);
      queueRef.current = [];
      setCurrentIndex(-1);
      currentIndexRef.current = -1;
      setIsPlaying(false);
      setIsLoading(false);
      setCurrentTime(0);
      setDuration(0);
      setError(null);
    }
  }, [auth, stopYouTubeTimePoll]);

  const startAudioElement = useCallback(async (track: PlayerTrack) => {
    const audio = audioRef.current;
    if (!audio) return;

    activeProviderRef.current = 'html5';
    stopYouTubeTimePoll();
    try {
      ytPlayerRef.current?.pauseVideo();
    } catch {
      // ignore if YouTube player is not ready
    }

    if (!track.audioUrl || !track.audioUrl.trim()) {
      audio.pause();
      audio.removeAttribute('src');
      loadedTrackIdRef.current = null;
      loadedUrlRef.current = null;
      setIsPlaying(false);
      setIsLoading(false);
      setCurrentTime(0);
      setDuration(track.durationSeconds || 0);
      setError(`Missing audio URL for "${track.title}".`);
      return;
    }

    setError(null);

    const sameLoaded =
      loadedTrackIdRef.current === track.id && loadedUrlRef.current === track.audioUrl;

    if (!sameLoaded) {
      playbackEpochRef.current += 1;
      setIsLoading(true);
      setCurrentTime(0);
      setDuration(track.durationSeconds || 0);
      loadedTrackIdRef.current = track.id;
      loadedUrlRef.current = track.audioUrl;
      audio.crossOrigin = 'anonymous';
      audio.src = track.audioUrl;
      audio.load();
    }

    const playSessionKey = `${track.id}@${playbackEpochRef.current}`;

    try {
      if (visualizerOptInRef.current) {
        ensureAudioAnalyser(audio, { allowRealtime: true });
      }
      await audio.play();
      setIsPlaying(true);
      setIsLoading(false);
      if (historyRecordedKeyRef.current !== playSessionKey) {
        historyRecordedKeyRef.current = playSessionKey;
        void recordListeningHistory(track.id, track);
      }
    } catch (err) {
      setIsLoading(false);
      setIsPlaying(false);
      if (err instanceof DOMException) {
        if (err.name === 'AbortError') {
          // Superseded by a newer track selection — ignore silently
          return;
        }
        if (err.name === 'NotAllowedError') {
          setError('Browser blocked playback until you click Play directly.');
          return;
        }
        if (err.name === 'NotSupportedError') {
          setError(`Unsupported audio source or format for "${track.title}".`);
          return;
        }
      }
      setError(`Could not start playback for "${track.title}".`);
    }
  }, [stopYouTubeTimePoll]);

  const startYouTubePlayback = useCallback(
    async (track: PlayerTrack, startSeconds = 0, forceReload = false) => {
      setYtDockClosed(false);
      const videoId = getYouTubeIdFromTrack(track);
      activeProviderRef.current = 'youtube';

      const audio = audioRef.current;
      if (audio) {
        audio.pause();
        audio.removeAttribute('src');
      }

      if (!videoId) {
        loadedTrackIdRef.current = track.id;
        loadedUrlRef.current = null;
        setIsPlaying(false);
        setIsLoading(false);
        setError(`Invalid or missing YouTube video ID for "${track.title}".`);
        return;
      }

      if (track.embeddable === false) {
        loadedTrackIdRef.current = track.id;
        loadedUrlRef.current = track.audioUrl;
        setIsPlaying(false);
        setIsLoading(false);
        setCurrentTime(0);
        setDuration(track.durationSeconds || 0);
        setError('Embedding is disabled by the video owner. Use "Open on YouTube" to watch it officially.');
        return;
      }

      cacheSessionYouTubeTracks([track]);
      setError(null);

      const sameLoaded =
        !forceReload && loadedTrackIdRef.current === track.id && Boolean(ytPlayerRef.current);

      if (sameLoaded && ytPlayerRef.current && ytPlayerReadyRef.current) {
        setIsLoading(true);
        try {
          ytPlayerRef.current.setVolume(Math.round(volumeRef.current * 100));
          if (isMutedRef.current) ytPlayerRef.current.mute();
          else ytPlayerRef.current.unMute();
          ytPlayerRef.current.playVideo();
        } catch {
          setIsLoading(false);
          setIsPlaying(false);
          setError(`Unable to resume YouTube playback for "${track.title}".`);
        }
        return;
      }

      playbackEpochRef.current += 1;
      const epoch = playbackEpochRef.current;
      playSessionKeyRef.current = `${track.id}@${epoch}`;

      setIsLoading(true);
      setIsPlaying(false);
      setCurrentTime(startSeconds);
      setDuration(track.durationSeconds || 0);
      loadedTrackIdRef.current = track.id;
      loadedUrlRef.current = track.audioUrl;

      if (ytPlayerRef.current && !ytPlayerReadyRef.current) {
        pendingRoomYtSyncRef.current = {
          videoId,
          targetPositionSec: Math.max(0, startSeconds),
          shouldPlay: true,
        };
        return;
      }

      try {
        const YT = await loadYouTubeIframeApi();
        if (playbackEpochRef.current !== epoch || activeProviderRef.current !== 'youtube') {
          return;
        }
        const host = ytHostRef.current;
        if (!host) {
          setIsLoading(false);
          setError('YouTube player container is unavailable.');
          return;
        }

        if (!ytPlayerRef.current) {
          ytPlayerReadyRef.current = false;
          ytPlayerRef.current = new YT.Player(host, {
            videoId,
            width: '100%',
            height: '100%',
            playerVars: {
              autoplay: 1,
              controls: 1,
              modestbranding: 1,
              playsinline: 1,
              rel: 0,
              enablejsapi: 1,
              origin: typeof window !== 'undefined' ? window.location.origin : undefined,
              start: Math.floor(Math.max(0, startSeconds)),
            },
            events: {
              onReady: ({ target }) => {
                ytPlayerReadyRef.current = true;
                target.setVolume(Math.round(volumeRef.current * 100));
                if (isMutedRef.current) target.mute();
                else target.unMute();
                const pendingRoom = pendingRoomYtSyncRef.current;
                if (pendingRoom) {
                  pendingRoomYtSyncRef.current = null;
                  if (pendingRoom.shouldPlay) {
                    target.loadVideoById({
                      videoId: pendingRoom.videoId,
                      startSeconds: Math.max(0, pendingRoom.targetPositionSec),
                    });
                  } else {
                    target.cueVideoById({
                      videoId: pendingRoom.videoId,
                      startSeconds: Math.max(0, pendingRoom.targetPositionSec),
                    });
                    setIsLoading(false);
                    setIsPlaying(false);
                  }
                }
              },
              onStateChange: ({ target, data }) => {
                if (activeProviderRef.current !== 'youtube') return;
                if (data === YT_PLAYER_STATE.BUFFERING) {
                  setIsLoading(true);
                  return;
                }
                if (data === YT_PLAYER_STATE.PLAYING) {
                  setIsLoading(false);
                  setIsPlaying(true);
                  setError(null);
                  const realDur = target.getDuration?.() ?? 0;
                  if (Number.isFinite(realDur) && realDur > 0) {
                    setDuration(realDur);
                  }
                  startYouTubeTimePoll();
                  const curTrack = queueRef.current[currentIndexRef.current];
                  const activeSessionKey = playSessionKeyRef.current;
                  if (curTrack && activeSessionKey && historyRecordedKeyRef.current !== activeSessionKey) {
                    historyRecordedKeyRef.current = activeSessionKey;
                    void recordListeningHistory(curTrack.id, curTrack);
                  }
                  return;
                }
                if (data === YT_PLAYER_STATE.PAUSED || data === YT_PLAYER_STATE.CUED) {
                  setIsLoading(false);
                  setIsPlaying(false);
                  stopYouTubeTimePoll();
                  return;
                }
                if (data === YT_PLAYER_STATE.ENDED) {
                  setIsLoading(false);
                  setIsPlaying(false);
                  stopYouTubeTimePoll();
                  handleYouTubeEndedRef.current();
                }
              },
              onError: ({ data }) => {
                if (activeProviderRef.current !== 'youtube') return;
                setIsLoading(false);
                setIsPlaying(false);
                stopYouTubeTimePoll();
                setError(getYouTubeIframeErrorMessage(data));
              },
            },
          });
        } else {
          ytPlayerRef.current.setVolume(Math.round(volumeRef.current * 100));
          if (isMutedRef.current) ytPlayerRef.current.mute();
          else ytPlayerRef.current.unMute();
          ytPlayerRef.current.loadVideoById({ videoId, startSeconds });
        }
      } catch (err) {
        if (playbackEpochRef.current !== epoch || activeProviderRef.current !== 'youtube') {
          return;
        }
        setIsLoading(false);
        setIsPlaying(false);
        stopYouTubeTimePoll();
        setError(
          err instanceof Error ? err.message : `Unable to load YouTube video for "${track.title}".`
        );
      }
    },
    [startYouTubeTimePoll, stopYouTubeTimePoll]
  );

  const startTrackPlayback = useCallback(
    (track: PlayerTrack, startSeconds = 0, forceReload = false) => {
      if (isYouTubeTrack(track)) {
        return startYouTubePlayback(track, startSeconds, forceReload);
      }
      return startAudioElement(track);
    },
    [startAudioElement, startYouTubePlayback]
  );

  const pickNextIndex = useCallback(
    (fromIndex: number, list: PlayerTrack[], isAutoEnd: boolean): number =>
      pickNextQueueIndex(fromIndex, list.length, {
        shuffle: shuffleRef.current,
        repeat: repeatRef.current,
        isAutoEnd,
      }),
    []
  );

  // Create single persistent HTMLAudioElement once
  useEffect(() => {
    const audio = new Audio();
    audio.preload = 'metadata';
    audio.volume = volume;
    audio.muted = isMuted;
    audioRef.current = audio;

    const handleTimeUpdate = () => {
      if (activeProviderRef.current !== 'html5') return;
      setCurrentTime(audio.currentTime || 0);
    };

    const handleLoadedMetadata = () => {
      if (activeProviderRef.current !== 'html5') return;
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setDuration(audio.duration);
      }
    };

    const handleWaiting = () => {
      if (activeProviderRef.current !== 'html5') return;
      setIsLoading(true);
    };
    const handleCanPlay = () => {
      if (activeProviderRef.current !== 'html5') return;
      setIsLoading(false);
    };
    const handlePlaying = () => {
      if (activeProviderRef.current !== 'html5') return;
      setIsLoading(false);
      setIsPlaying(true);
    };
    const handlePause = () => {
      if (activeProviderRef.current !== 'html5') return;
      setIsPlaying(false);
    };

    const handleStalled = () => {
      if (activeProviderRef.current !== 'html5') return;
      if (!audio.paused) {
        setIsLoading(true);
      }
    };

    const handleError = () => {
      if (activeProviderRef.current !== 'html5') return;
      setIsLoading(false);
      setIsPlaying(false);
      setError(describeMediaError(audio.error));
    };

    const handleEnded = () => {
      if (activeProviderRef.current !== 'html5') return;
      if (roomEndedHandlerRef.current) {
        setIsPlaying(false);
        roomEndedHandlerRef.current();
        return;
      }
      const list = queueRef.current;
      const idx = currentIndexRef.current;

      if (list.length === 0) {
        setIsPlaying(false);
        return;
      }

      if (repeatRef.current === 'one') {
        audio.currentTime = 0;
        void audio.play().catch(() => {
          setIsPlaying(false);
        });
        return;
      }

      const nextIdx = pickNextIndex(idx, list, true);
      if (nextIdx === -1) {
        setIsPlaying(false);
        setCurrentTime(0);
        return;
      }

      const nextTrackItem = list[nextIdx];
      setCurrentIndex(nextIdx);
      currentIndexRef.current = nextIdx;
      if (nextTrackItem) {
        void startTrackPlayback(nextTrackItem);
      }
    };

    audio.addEventListener('timeupdate', handleTimeUpdate);
    audio.addEventListener('loadedmetadata', handleLoadedMetadata);
    audio.addEventListener('durationchange', handleLoadedMetadata);
    audio.addEventListener('waiting', handleWaiting);
    audio.addEventListener('canplay', handleCanPlay);
    audio.addEventListener('playing', handlePlaying);
    audio.addEventListener('pause', handlePause);
    audio.addEventListener('stalled', handleStalled);
    audio.addEventListener('error', handleError);
    audio.addEventListener('ended', handleEnded);

    return () => {
      audio.pause();
      audio.removeEventListener('timeupdate', handleTimeUpdate);
      audio.removeEventListener('loadedmetadata', handleLoadedMetadata);
      audio.removeEventListener('durationchange', handleLoadedMetadata);
      audio.removeEventListener('waiting', handleWaiting);
      audio.removeEventListener('canplay', handleCanPlay);
      audio.removeEventListener('playing', handlePlaying);
      audio.removeEventListener('pause', handlePause);
      audio.removeEventListener('stalled', handleStalled);
      audio.removeEventListener('error', handleError);
      audio.removeEventListener('ended', handleEnded);
      audio.removeAttribute('src');
      audioRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pickNextIndex, startTrackPlayback]);

  useEffect(() => {
    handleYouTubeEndedRef.current = () => {
      if (roomEndedHandlerRef.current) {
        setIsPlaying(false);
        roomEndedHandlerRef.current();
        return;
      }
      const list = queueRef.current;
      const idx = currentIndexRef.current;
      if (list.length === 0) {
        setIsPlaying(false);
        return;
      }
      if (repeatRef.current === 'one') {
        const current = list[idx];
        if (current) {
          void startTrackPlayback(current, 0, true);
        }
        return;
      }
      const nextIdx = pickNextIndex(idx, list, true);
      if (nextIdx === -1) {
        setIsPlaying(false);
        setCurrentTime(0);
        return;
      }
      const nextItem = list[nextIdx];
      setCurrentIndex(nextIdx);
      currentIndexRef.current = nextIdx;
      if (nextItem) {
        void startTrackPlayback(nextItem);
      }
    };
  }, [pickNextIndex, startTrackPlayback]);

  const currentTrack = useMemo(() => {
    if (currentIndex < 0 || currentIndex >= queue.length) return null;
    return queue[currentIndex] ?? null;
  }, [queue, currentIndex]);

  const togglePlayPause = useCallback(() => {
    const audio = audioRef.current;

    if (queueRef.current.length === 0) {
      setError('Playback queue is empty. Add or select a track to listen.');
      return;
    }

    const active = queueRef.current[currentIndexRef.current] ?? queueRef.current[0];
    if (!active) {
      setError('Track not found in queue.');
      return;
    }

    if (isYouTubeTrack(active)) {
      if (loadedTrackIdRef.current === active.id && ytPlayerRef.current) {
        const ytState = ytPlayerRef.current.getPlayerState?.();
        if (ytState === YT_PLAYER_STATE.PLAYING || isPlaying) {
          ytPlayerRef.current.pauseVideo();
          setIsPlaying(false);
          stopYouTubeTimePoll();
          return;
        }
      }
      void startYouTubePlayback(active);
      return;
    }

    if (!audio) return;

    if (!audio.paused && loadedTrackIdRef.current === active.id) {
      audio.pause();
      setIsPlaying(false);
      return;
    }

    void startAudioElement(active);
  }, [isPlaying, startAudioElement, startYouTubePlayback, stopYouTubeTimePoll]);

  const playTrack = useCallback(
    (track: PlayerTrack, customQueue?: PlayerTrack[]) => {
      if (!track) {
        setError('Track not found.');
        return;
      }

      if (isYouTubeTrack(track)) {
        cacheSessionYouTubeTracks([track]);
      }

      const activeCurrent = queueRef.current[currentIndexRef.current];
      // Prevent accidentally restarting the exact same already-loaded track
      if (!customQueue && activeCurrent?.id === track.id && loadedTrackIdRef.current === track.id) {
        togglePlayPause();
        return;
      }

      let nextQueue = customQueue ?? queueRef.current;
      if (customQueue) {
        const ytTracks = customQueue.filter(isYouTubeTrack);
        if (ytTracks.length > 0) cacheSessionYouTubeTracks(ytTracks);
      }
      let targetIdx = nextQueue.findIndex((item) => item.id === track.id);

      if (targetIdx === -1) {
        nextQueue = [track, ...nextQueue];
        targetIdx = 0;
      }

      setQueue(nextQueue);
      setCurrentIndex(targetIdx);
      queueRef.current = nextQueue;
      currentIndexRef.current = targetIdx;
      void startTrackPlayback(track);
    },
    [startTrackPlayback, togglePlayPause]
  );

  const playTrackById = useCallback(
    (trackId: string) => {
      const found =
        queueRef.current.find((t) => t.id === trackId) ??
        catalog.find((t) => t.id === trackId);
      if (!found) {
        setError(`Track "${trackId}" was not found.`);
        return;
      }
      playTrack(found);
    },
    [catalog, playTrack]
  );

  const playIndex = useCallback(
    (index: number) => {
      const list = queueRef.current;
      if (list.length === 0) {
        setError('Playback queue is empty.');
        return;
      }
      const target = list[index];
      if (!target) {
        setError('Selected track not found in queue.');
        return;
      }
      setCurrentIndex(index);
      currentIndexRef.current = index;
      void startTrackPlayback(target);
    },
    [startTrackPlayback]
  );

  const nextTrack = useCallback(() => {
    const list = queueRef.current;
    if (list.length === 0) {
      setError('Playback queue is empty.');
      return;
    }
    const nextIdx = pickNextIndex(currentIndexRef.current, list, false);
    if (nextIdx === -1) return;
    setCurrentIndex(nextIdx);
    currentIndexRef.current = nextIdx;
    void startTrackPlayback(list[nextIdx]);
  }, [pickNextIndex, startTrackPlayback]);

  const previousTrack = useCallback(() => {
    const list = queueRef.current;
    const audio = audioRef.current;
    if (list.length === 0) {
      setError('Playback queue is empty.');
      return;
    }

    if (activeProviderRef.current === 'youtube' && ytPlayerRef.current) {
      const ytCur = ytPlayerRef.current.getCurrentTime?.() ?? 0;
      if (ytCur > 3) {
        ytPlayerRef.current.seekTo(0, true);
        setCurrentTime(0);
        return;
      }
    } else if (audio && audio.currentTime > 3) {
      audio.currentTime = 0;
      setCurrentTime(0);
      return;
    }

    const prevIdx = (currentIndexRef.current - 1 + list.length) % list.length;
    setCurrentIndex(prevIdx);
    currentIndexRef.current = prevIdx;
    void startTrackPlayback(list[prevIdx]);
  }, [startTrackPlayback]);

  const seek = useCallback(
    (seconds: number) => {
      if (activeProviderRef.current === 'youtube' && ytPlayerRef.current) {
        const ytDur = ytPlayerRef.current.getDuration?.() ?? 0;
        const maxDur = Number.isFinite(ytDur) && ytDur > 0 ? ytDur : duration;
        const clamped = Math.max(0, Math.min(seconds, maxDur || 0));
        ytPlayerRef.current.seekTo(clamped, true);
        setCurrentTime(clamped);
        return;
      }

      const audio = audioRef.current;
      if (!audio) return;
      const maxDur =
        Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : duration;
      const clamped = Math.max(0, Math.min(seconds, maxDur || 0));
      audio.currentTime = clamped;
      setCurrentTime(clamped);
    },
    [duration]
  );

  const setVolume = useCallback((value: number) => {
    const clamped = Math.max(0, Math.min(1, value));
    setVolumeState(clamped);
    if (audioRef.current) {
      audioRef.current.volume = clamped;
      if (clamped > 0 && audioRef.current.muted) {
        audioRef.current.muted = false;
        setIsMuted(false);
      }
    }
    if (ytPlayerRef.current) {
      try {
        ytPlayerRef.current.setVolume(Math.round(clamped * 100));
        if (clamped > 0 && ytPlayerRef.current.isMuted?.()) {
          ytPlayerRef.current.unMute();
          setIsMuted(false);
        }
      } catch {
        // ignore if YT player is not ready
      }
    }
  }, []);

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => {
      const next = !prev;
      if (audioRef.current) {
        audioRef.current.muted = next;
      }
      if (ytPlayerRef.current) {
        try {
          if (next) ytPlayerRef.current.mute();
          else ytPlayerRef.current.unMute();
        } catch {
          // ignore if YT player is not ready
        }
      }
      return next;
    });
  }, []);

  const toggleShuffle = useCallback(() => {
    setShuffle((prev) => !prev);
  }, []);

  const cycleRepeat = useCallback(() => {
    setRepeat((prev) => (prev === 'off' ? 'all' : prev === 'all' ? 'one' : 'off'));
  }, []);

  const addToQueue = useCallback((track: PlayerTrack) => {
    if (isYouTubeTrack(track)) {
      cacheSessionYouTubeTracks([track]);
    }
    setQueue((prev) => {
      if (prev.some((t) => t.id === track.id)) return prev;
      const updated = [...prev, track];
      if (currentIndexRef.current === -1) {
        setCurrentIndex(0);
        currentIndexRef.current = 0;
      }
      return updated;
    });
  }, []);

  const removeFromQueue = useCallback((index: number) => {
    setQueue((prev) => {
      if (index < 0 || index >= prev.length) return prev;
      const next = prev.filter((_, idx) => idx !== index);

      if (next.length === 0) {
        audioRef.current?.pause();
        stopYouTubeTimePoll();
        try {
          ytPlayerRef.current?.pauseVideo();
        } catch {
          // ignore
        }
        loadedTrackIdRef.current = null;
        loadedUrlRef.current = null;
        setIsPlaying(false);
        setCurrentTime(0);
        setDuration(0);
        setCurrentIndex(-1);
        currentIndexRef.current = -1;
        return next;
      }

      if (index < currentIndexRef.current) {
        const shifted = currentIndexRef.current - 1;
        setCurrentIndex(shifted);
        currentIndexRef.current = shifted;
      } else if (index === currentIndexRef.current) {
        const bounded = Math.min(index, next.length - 1);
        setCurrentIndex(bounded);
        currentIndexRef.current = bounded;
        if (isPlaying) {
          void startTrackPlayback(next[bounded]);
        } else {
          audioRef.current?.pause();
          stopYouTubeTimePoll();
          try {
            ytPlayerRef.current?.pauseVideo();
          } catch {
            // ignore
          }
          loadedTrackIdRef.current = null;
          setIsPlaying(false);
        }
      }
      return next;
    });
  }, [isPlaying, startTrackPlayback, stopYouTubeTimePoll]);

  const reorderQueue = useCallback((fromIndex: number, toIndex: number) => {
    setQueue((prev) => {
      const { nextQueue, nextCurrentIndex } = reorderQueueItems(
        prev,
        currentIndexRef.current,
        fromIndex,
        toIndex
      );
      queueRef.current = nextQueue;
      setCurrentIndex(nextCurrentIndex);
      currentIndexRef.current = nextCurrentIndex;
      return nextQueue;
    });
  }, []);

  const clearQueue = useCallback(() => {
    audioRef.current?.pause();
    audioRef.current?.removeAttribute('src');
    stopYouTubeTimePoll();
    try {
      ytPlayerRef.current?.pauseVideo();
    } catch {
      // ignore
    }
    loadedTrackIdRef.current = null;
    loadedUrlRef.current = null;
    setQueue([]);
    queueRef.current = [];
    setCurrentIndex(-1);
    currentIndexRef.current = -1;
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);
  }, [stopYouTubeTimePoll]);

  const clearError = useCallback(() => setError(null), []);

  const pausePlayback = useCallback(() => {
    const audio = audioRef.current;
    if (audio && !audio.paused) {
      audio.pause();
    }
    stopYouTubeTimePoll();
    try {
      if (activeProviderRef.current === 'youtube') {
        ytPlayerRef.current?.pauseVideo();
      }
    } catch {
      // ignore if YouTube player is not ready
    }
    setIsPlaying(false);
    setIsLoading(false);
  }, [stopYouTubeTimePoll]);

  const closeYouTubeDock = useCallback(() => {
    pausePlayback();
    setYtDockClosed(true);
  }, [pausePlayback]);

  const requestAudioAnalyser = useCallback((optIn = true): AnalyserMode => {
    visualizerOptInRef.current = optIn;
    if (!optIn) return 'restricted';
    return ensureAudioAnalyser(audioRef.current, { allowRealtime: true });
  }, []);

  const mediaActionRefs = useRef({
    play: () => {},
    pause: () => {},
    previousTrack: () => {},
    nextTrack: () => {},
    seek: (_seconds: number) => {},
  });
  mediaActionRefs.current = {
    play: () => {
      const active = queueRef.current[currentIndexRef.current] ?? queueRef.current[0];
      if (active && !isYouTubeTrack(active)) {
        void startAudioElement(active);
      }
    },
    pause: pausePlayback,
    previousTrack,
    nextTrack,
    seek,
  };

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) {
      return;
    }
    const mediaSession = navigator.mediaSession;
    if (!mediaSession) return;

    const clearHandlers = () => {
      const actions: MediaSessionAction[] = [
        'play',
        'pause',
        'previoustrack',
        'nexttrack',
        'seekto',
      ];
      for (const action of actions) {
        try {
          mediaSession.setActionHandler(action, null);
        } catch {
          // ignore unsupported action
        }
      }
    };

    if (!currentTrack || isYouTubeTrack(currentTrack)) {
      mediaSession.metadata = null;
      mediaSession.playbackState = 'none';
      clearHandlers();
      return;
    }

    if (typeof window !== 'undefined' && typeof window.MediaMetadata === 'function') {
      mediaSession.metadata = new window.MediaMetadata({
        title: currentTrack.title,
        artist: currentTrack.artist,
        album: currentTrack.album || 'Cadence',
        artwork: currentTrack.artworkUrl
          ? [{ src: currentTrack.artworkUrl, sizes: '512x512', type: 'image/png' }]
          : [],
      });
    }

    const setSafeHandler = (
      action: MediaSessionAction,
      handler: MediaSessionActionHandler | null
    ) => {
      try {
        mediaSession.setActionHandler(action, handler);
      } catch {
        // unsupported Media Session action
      }
    };

    setSafeHandler('play', () => mediaActionRefs.current.play());
    setSafeHandler('pause', () => mediaActionRefs.current.pause());
    setSafeHandler('previoustrack', () => mediaActionRefs.current.previousTrack());
    setSafeHandler('nexttrack', () => mediaActionRefs.current.nextTrack());
    setSafeHandler('seekto', (details) => {
      if (typeof details.seekTime === 'number' && Number.isFinite(details.seekTime)) {
        mediaActionRefs.current.seek(details.seekTime);
      }
    });

    return () => {
      clearHandlers();
      mediaSession.metadata = null;
      mediaSession.playbackState = 'none';
    };
  }, [currentTrack]);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) {
      return;
    }
    const mediaSession = navigator.mediaSession;
    if (!mediaSession) return;

    if (!currentTrack || isYouTubeTrack(currentTrack)) {
      mediaSession.playbackState = 'none';
      return;
    }

    mediaSession.playbackState = isPlaying ? 'playing' : 'paused';

    if (
      typeof mediaSession.setPositionState === 'function' &&
      Number.isFinite(duration) &&
      duration > 0 &&
      Number.isFinite(currentTime)
    ) {
      try {
        mediaSession.setPositionState({
          duration,
          playbackRate: 1,
          position: Math.min(Math.max(0, currentTime), duration),
        });
      } catch {
        // ignore out-of-range transient position state
      }
    }
  }, [currentTrack, isPlaying, currentTime, duration]);

  const setRoomEndedHandler = useCallback((handler: (() => void) | null) => {
    roomEndedHandlerRef.current = handler;
  }, []);

  const syncSeekOnly = useCallback(
    (targetPositionSec: number) => {
      if (activeProviderRef.current === 'youtube' && ytPlayerRef.current) {
        const ytDur = ytPlayerRef.current.getDuration?.() ?? 0;
        const maxDur = Number.isFinite(ytDur) && ytDur > 0 ? ytDur : duration;
        const clamped = Math.max(
          0,
          maxDur > 0 ? Math.min(targetPositionSec, maxDur) : targetPositionSec
        );
        try {
          ytPlayerRef.current.seekTo(clamped, true);
          setCurrentTime(clamped);
        } catch {
          // ignore if YouTube player is not ready yet
        }
        return;
      }

      const audio = audioRef.current;
      if (!audio) return;
      const maxDur =
        Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : duration;
      const clamped = Math.max(
        0,
        maxDur > 0 ? Math.min(targetPositionSec, maxDur) : targetPositionSec
      );
      audio.currentTime = clamped;
      setCurrentTime(clamped);
    },
    [duration]
  );

  const getAudioPosition = useCallback(() => {
    if (activeProviderRef.current === 'youtube' && ytPlayerRef.current) {
      try {
        const ytPos = ytPlayerRef.current.getCurrentTime?.() ?? 0;
        return Number.isFinite(ytPos) && ytPos >= 0 ? ytPos : 0;
      } catch {
        return 0;
      }
    }
    return audioRef.current?.currentTime ?? 0;
  }, []);

  const syncApplyState = useCallback(
    async (track: PlayerTrack | null, targetPositionSec: number, shouldPlay: boolean) => {
      const audio = audioRef.current;

      if (!track) {
        audio?.pause();
        stopYouTubeTimePoll();
        try {
          ytPlayerRef.current?.pauseVideo();
        } catch {
          // ignore
        }
        setIsPlaying(false);
        return;
      }

      // Align global player track & queue with the room's active track
      const idxInQueue = queueRef.current.findIndex((t) => t.id === track.id);
      if (idxInQueue !== -1) {
        setCurrentIndex(idxInQueue);
        currentIndexRef.current = idxInQueue;
      } else {
        const nextQueue = [track, ...queueRef.current];
        setQueue(nextQueue);
        queueRef.current = nextQueue;
        setCurrentIndex(0);
        currentIndexRef.current = 0;
      }

      if (isYouTubeTrack(track)) {
        audio?.pause();
        if (audio) {
          audio.removeAttribute('src');
        }
        activeProviderRef.current = 'youtube';

        const videoId = getYouTubeIdFromTrack(track);
        if (!videoId) {
          setIsPlaying(false);
          setIsLoading(false);
          setError(`Invalid YouTube video ID for "${track.title}".`);
          return;
        }
        if (track.embeddable === false) {
          setIsPlaying(false);
          setIsLoading(false);
          setCurrentTime(0);
          setDuration(track.durationSeconds || 0);
          setError(
            'Embedding is disabled by the video owner. Use "Open on YouTube" to watch officially.'
          );
          return;
        }

        cacheSessionYouTubeTracks([track]);
        setError(null);
        if (shouldPlay) {
          setYtDockClosed(false);
        }

        const safePos = Math.max(0, targetPositionSec);
        const sameLoaded =
          loadedTrackIdRef.current === track.id && Boolean(ytPlayerRef.current);

        if (!ytPlayerRef.current) {
          pendingRoomYtSyncRef.current = {
            videoId,
            targetPositionSec: safePos,
            shouldPlay,
          };
          await startYouTubePlayback(track, safePos, true);
          if (!shouldPlay) {
            const initializedYt = ytPlayerRef.current as YTPlayerInstance | null;
            try {
              initializedYt?.cueVideoById({ videoId, startSeconds: safePos });
              initializedYt?.pauseVideo();
            } catch {
              // onReady handles pendingRoomYtSyncRef when player finishes mounting
            }
            setIsPlaying(false);
            setIsLoading(false);
          }
          return;
        }

        const yt = ytPlayerRef.current;
        if (!sameLoaded) {
          playbackEpochRef.current += 1;
          playSessionKeyRef.current = `${track.id}@${playbackEpochRef.current}`;
          loadedTrackIdRef.current = track.id;
          loadedUrlRef.current = track.audioUrl;
          setDuration(track.durationSeconds || 0);
          setCurrentTime(safePos);
          if (!ytPlayerReadyRef.current) {
            pendingRoomYtSyncRef.current = {
              videoId,
              targetPositionSec: safePos,
              shouldPlay,
            };
            return;
          }
          try {
            yt.setVolume(Math.round(volumeRef.current * 100));
            if (isMutedRef.current) yt.mute();
            else yt.unMute();
            if (shouldPlay) {
              setIsLoading(true);
              yt.loadVideoById({ videoId, startSeconds: safePos });
            } else {
              yt.cueVideoById({ videoId, startSeconds: safePos });
              setIsPlaying(false);
              setIsLoading(false);
              stopYouTubeTimePoll();
            }
          } catch {
            setIsLoading(false);
            setIsPlaying(false);
            setError(`Unable to load YouTube video "${track.title}".`);
          }
          return;
        }

        try {
          const cur = yt.getCurrentTime?.() ?? 0;
          if (Math.abs(cur - safePos) > 1.0) {
            yt.seekTo(safePos, true);
            setCurrentTime(safePos);
          }
          if (shouldPlay) {
            setIsLoading(true);
            yt.playVideo();
          } else {
            yt.pauseVideo();
            setIsPlaying(false);
            setIsLoading(false);
            stopYouTubeTimePoll();
          }
        } catch {
          setIsLoading(false);
          setIsPlaying(false);
        }
        return;
      }

      if (!audio) return;

      activeProviderRef.current = 'html5';
      stopYouTubeTimePoll();
      try {
        ytPlayerRef.current?.pauseVideo();
      } catch {
        // ignore
      }

      if (!track.audioUrl || !track.audioUrl.trim()) {
        audio.pause();
        setIsPlaying(false);
        setError(`Track "${track.title}" has no available audio URL.`);
        return;
      }

      setError(null);

      const needsLoad =
        loadedTrackIdRef.current !== track.id || loadedUrlRef.current !== track.audioUrl;

      if (needsLoad) {
        setIsLoading(true);
        loadedTrackIdRef.current = track.id;
        loadedUrlRef.current = track.audioUrl;
        audio.src = track.audioUrl;
        audio.load();

        // Wait until audio metadata/canplay is ready before seeking
        await new Promise<void>((resolve) => {
          if (audio.readyState >= 1) {
            resolve();
            return;
          }
          const onReady = () => {
            cleanup();
            resolve();
          };
          const onErr = () => {
            cleanup();
            resolve();
          };
          const timer = window.setTimeout(() => {
            cleanup();
            resolve();
          }, 4000);
          const cleanup = () => {
            window.clearTimeout(timer);
            audio.removeEventListener('loadedmetadata', onReady);
            audio.removeEventListener('canplay', onReady);
            audio.removeEventListener('error', onErr);
          };
          audio.addEventListener('loadedmetadata', onReady);
          audio.addEventListener('canplay', onReady);
          audio.addEventListener('error', onErr);
        });
      }

      const maxDur =
        Number.isFinite(audio.duration) && audio.duration > 0
          ? audio.duration
          : track.durationSeconds;
      const clampedPos = Math.max(
        0,
        maxDur > 0 ? Math.min(targetPositionSec, maxDur) : targetPositionSec
      );
      setDuration(maxDur || 0);

      if (Math.abs((audio.currentTime || 0) - clampedPos) > 0.35 || needsLoad) {
        try {
          audio.currentTime = clampedPos;
          setCurrentTime(clampedPos);
        } catch {
          // Ignore seek error if stream not seekable yet
        }
      }

      if (shouldPlay) {
        try {
          await audio.play();
          setIsPlaying(true);
          setIsLoading(false);
        } catch (err) {
          setIsLoading(false);
          setIsPlaying(false);
          if (err instanceof DOMException && err.name === 'NotAllowedError') {
            setError('Click "Enable Synced Audio" or Play to allow browser audio playback.');
          } else if (err instanceof DOMException && err.name === 'AbortError') {
            return;
          } else {
            setError(`Unable to play "${track.title}".`);
          }
        }
      } else {
        audio.pause();
        setIsPlaying(false);
        setIsLoading(false);
      }
    },
    [startYouTubePlayback, stopYouTubeTimePoll]
  );

  const showYouTubeDock = Boolean(currentTrack && isYouTubeTrack(currentTrack) && !ytDockClosed);
  const activeVideoId = getYouTubeIdFromTrack(currentTrack);
  const officialWatchUrl =
    currentTrack?.youtubeUrl || (activeVideoId ? getYouTubeWatchUrl(activeVideoId) : '');

  const value: PlayerContextValue = {
    catalog,
    catalogSource,
    queue,
    currentIndex,
    currentTrack,
    isPlaying,
    isLoading,
    currentTime,
    duration,
    volume,
    isMuted,
    shuffle,
    repeat,
    error,
    playTrack,
    playTrackById,
    playIndex,
    togglePlayPause,
    nextTrack,
    previousTrack,
    seek,
    setVolume,
    toggleMute,
    toggleShuffle,
    cycleRepeat,
    addToQueue,
    removeFromQueue,
    reorderQueue,
    clearQueue,
    clearError,
    pausePlayback,
    requestAudioAnalyser,
    syncApplyState,
    syncSeekOnly,
    getAudioPosition,
    setRoomEndedHandler,
  };

  return (
    <PlayerContext.Provider value={value}>
      {children}

      {/* Single persistent visible official YouTube IFrame Player dock (never hidden while active) */}
      <aside
        data-testid="cadence-youtube-player-dock"
        aria-label="Official YouTube video player"
        className={
          showYouTubeDock
            ? `fixed bottom-28 right-3 z-[var(--cadence-z-modal)] overflow-hidden rounded-2xl border border-[var(--cadence-border-strong)] bg-[var(--cadence-surface)] shadow-[var(--cadence-shadow-elevated)] transition-all sm:right-5 lg:bottom-24 ${
                ytDockExpanded ? 'w-80 sm:w-96' : 'w-64 sm:w-72'
              }`
            : 'pointer-events-none fixed bottom-0 right-0 h-0 w-0 overflow-hidden opacity-0'
        }
      >
        {showYouTubeDock && currentTrack && (
          <div className="flex items-center justify-between gap-2 border-b border-[var(--cadence-divider)] bg-[var(--cadence-surface-elevated)] px-3 py-2">
            <div className="flex min-w-0 items-center gap-1.5">
              <Tv className="h-3.5 w-3.5 shrink-0 text-[var(--cadence-accent-primary)]" aria-hidden="true" />
              <span className="truncate text-[11px] font-semibold text-[var(--cadence-text)]">
                {currentTrack.title}
              </span>
            </div>

            <div className="flex shrink-0 items-center gap-1">
              {officialWatchUrl && (
                <a
                  href={officialWatchUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Open on YouTube"
                  title="Open on YouTube"
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--cadence-border)] bg-[var(--cadence-surface)] px-2 py-1 text-[10px] font-semibold text-[var(--cadence-accent-cyan)] hover:bg-[var(--cadence-surface-hover)]"
                >
                  YouTube
                  <ExternalLink className="h-2.5 w-2.5" aria-hidden="true" />
                </a>
              )}
              <button
                type="button"
                onClick={() => setYtDockExpanded((prev) => !prev)}
                aria-label={ytDockExpanded ? 'Shrink video player' : 'Expand video player'}
                className="flex h-6 w-6 items-center justify-center rounded-lg border border-[var(--cadence-border)] bg-[var(--cadence-surface)] text-[var(--cadence-text-secondary)] hover:text-[var(--cadence-text)] cursor-pointer"
              >
                {ytDockExpanded ? (
                  <Minimize2 className="h-3 w-3" />
                ) : (
                  <Maximize2 className="h-3 w-3" />
                )}
              </button>
              <button
                type="button"
                onClick={closeYouTubeDock}
                aria-label="Close video player"
                title="Close video"
                className="flex h-6 w-6 items-center justify-center rounded-lg border border-[var(--cadence-border)] bg-[var(--cadence-surface)] text-[var(--cadence-text-secondary)] hover:border-[var(--cadence-error-border)] hover:bg-[var(--cadence-error-bg)] hover:text-[var(--cadence-error)] cursor-pointer"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          </div>
        )}

        <div className={showYouTubeDock ? 'aspect-video w-full bg-black' : 'h-0 w-0'}>
          <div ref={ytHostRef} data-testid="cadence-yt-iframe-host" className="h-full w-full" />
        </div>

        {showYouTubeDock && error && (
          <div className="border-t border-[var(--cadence-error-border)] bg-[var(--cadence-error-bg)] px-3 py-2 text-[11px] text-[var(--cadence-error)]">
            <p className="line-clamp-2">{error}</p>
            {officialWatchUrl && (
              <a
                href={officialWatchUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-1 inline-flex items-center gap-1 font-semibold underline"
              >
                Open on YouTube
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </a>
            )}
          </div>
        )}
      </aside>
    </PlayerContext.Provider>
  );
}

export function useOptionalPlayer(): PlayerContextValue | null {
  return useContext(PlayerContext);
}

export function usePlayer(): PlayerContextValue {
  const ctx = useContext(PlayerContext);
  if (!ctx) {
    throw new Error('usePlayer must be used inside a PlayerProvider');
  }
  return ctx;
}
