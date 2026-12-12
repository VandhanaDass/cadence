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
import { SAMPLE_TRACKS } from '@/data/mockUiData';
import { pickNextQueueIndex, reorderQueueItems } from '@/lib/playerQueue';
import { ensureAudioAnalyser } from '@/services/audioAnalyser';
import { fetchAvailableTracks, recordListeningHistory } from '@/services/tracksService';
import type { PlayerTrack, RepeatMode } from '@/types';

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
  // Room synchronization primitives (reuses the single persistent HTMLAudioElement)
  syncApplyState: (
    track: PlayerTrack | null,
    targetPositionSec: number,
    shouldPlay: boolean
  ) => Promise<void>;
  syncSeekOnly: (targetPositionSec: number) => void;
  getAudioPosition: () => number;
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
  const loadedTrackIdRef = useRef<string | null>(null);
  const loadedUrlRef = useRef<string | null>(null);
  const historyRecordedKeyRef = useRef<string | null>(null);
  const playbackEpochRef = useRef(0);

  const [catalog, setCatalog] = useState<PlayerTrack[]>(SAMPLE_TRACKS);
  const [catalogSource, setCatalogSource] = useState<'supabase' | 'sample'>('sample');
  const [queue, setQueue] = useState<PlayerTrack[]>(SAMPLE_TRACKS);
  const [currentIndex, setCurrentIndex] = useState<number>(0);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(SAMPLE_TRACKS[0]?.durationSeconds ?? 0);
  const [volume, setVolumeState] = useState(0.8);
  const [isMuted, setIsMuted] = useState(false);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState<RepeatMode>('all');
  const [error, setError] = useState<string | null>(null);

  // Latest state refs for DOM audio event callbacks
  const queueRef = useRef(queue);
  const currentIndexRef = useRef(currentIndex);
  const shuffleRef = useRef(shuffle);
  const repeatRef = useRef(repeat);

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

  // Fetch catalog from Supabase if configured & available
  useEffect(() => {
    let active = true;
    void fetchAvailableTracks().then((res) => {
      if (!active) return;
      setCatalog(res.tracks);
      setCatalogSource(res.source);
      // Only replace initial queue if user hasn't started playing yet
      if (!loadedTrackIdRef.current && res.tracks.length > 0) {
        setQueue(res.tracks);
        setCurrentIndex(0);
        setDuration(res.tracks[0].durationSeconds);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const startAudioElement = useCallback(async (track: PlayerTrack) => {
    const audio = audioRef.current;
    if (!audio) return;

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
      ensureAudioAnalyser(audio);
      await audio.play();
      setIsPlaying(true);
      setIsLoading(false);
      if (historyRecordedKeyRef.current !== playSessionKey) {
        historyRecordedKeyRef.current = playSessionKey;
        void recordListeningHistory(track.id);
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
  }, []);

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
      setCurrentTime(audio.currentTime || 0);
    };

    const handleLoadedMetadata = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setDuration(audio.duration);
      }
    };

    const handleWaiting = () => setIsLoading(true);
    const handleCanPlay = () => setIsLoading(false);
    const handlePlaying = () => {
      setIsLoading(false);
      setIsPlaying(true);
    };
    const handlePause = () => {
      setIsPlaying(false);
    };

    const handleStalled = () => {
      if (!audio.paused) {
        setIsLoading(true);
      }
    };

    const handleError = () => {
      setIsLoading(false);
      setIsPlaying(false);
      setError(describeMediaError(audio.error));
    };

    const handleEnded = () => {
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
      if (nextTrackItem) {
        void startAudioElement(nextTrackItem);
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
  }, [pickNextIndex, startAudioElement]);

  const currentTrack = useMemo(() => {
    if (currentIndex < 0 || currentIndex >= queue.length) return null;
    return queue[currentIndex] ?? null;
  }, [queue, currentIndex]);

  const togglePlayPause = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;

    if (queueRef.current.length === 0) {
      setError('Playback queue is empty. Add or select a track to listen.');
      return;
    }

    const active = queueRef.current[currentIndexRef.current] ?? queueRef.current[0];
    if (!active) {
      setError('Track not found in queue.');
      return;
    }

    if (!audio.paused && loadedTrackIdRef.current === active.id) {
      audio.pause();
      setIsPlaying(false);
      return;
    }

    void startAudioElement(active);
  }, [startAudioElement]);

  const playTrack = useCallback(
    (track: PlayerTrack, customQueue?: PlayerTrack[]) => {
      if (!track) {
        setError('Track not found.');
        return;
      }

      const activeCurrent = queueRef.current[currentIndexRef.current];
      // Prevent accidentally restarting the exact same already-loaded track
      if (!customQueue && activeCurrent?.id === track.id && loadedTrackIdRef.current === track.id) {
        togglePlayPause();
        return;
      }

      let nextQueue = customQueue ?? queueRef.current;
      let targetIdx = nextQueue.findIndex((item) => item.id === track.id);

      if (targetIdx === -1) {
        nextQueue = [track, ...nextQueue];
        targetIdx = 0;
      }

      setQueue(nextQueue);
      setCurrentIndex(targetIdx);
      queueRef.current = nextQueue;
      currentIndexRef.current = targetIdx;
      void startAudioElement(track);
    },
    [startAudioElement, togglePlayPause]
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
      void startAudioElement(target);
    },
    [startAudioElement]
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
    void startAudioElement(list[nextIdx]);
  }, [pickNextIndex, startAudioElement]);

  const previousTrack = useCallback(() => {
    const list = queueRef.current;
    const audio = audioRef.current;
    if (list.length === 0) {
      setError('Playback queue is empty.');
      return;
    }

    if (audio && audio.currentTime > 3) {
      audio.currentTime = 0;
      setCurrentTime(0);
      return;
    }

    const prevIdx = (currentIndexRef.current - 1 + list.length) % list.length;
    setCurrentIndex(prevIdx);
    currentIndexRef.current = prevIdx;
    void startAudioElement(list[prevIdx]);
  }, [startAudioElement]);

  const seek = useCallback((seconds: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    const maxDur =
      Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : duration;
    const clamped = Math.max(0, Math.min(seconds, maxDur || 0));
    audio.currentTime = clamped;
    setCurrentTime(clamped);
  }, [duration]);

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
  }, []);

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => {
      const next = !prev;
      if (audioRef.current) {
        audioRef.current.muted = next;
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
          void startAudioElement(next[bounded]);
        } else {
          audioRef.current?.pause();
          loadedTrackIdRef.current = null;
          setIsPlaying(false);
        }
      }
      return next;
    });
  }, [isPlaying, startAudioElement]);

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
    loadedTrackIdRef.current = null;
    loadedUrlRef.current = null;
    setQueue([]);
    queueRef.current = [];
    setCurrentIndex(-1);
    currentIndexRef.current = -1;
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);
  }, []);

  const clearError = useCallback(() => setError(null), []);

  const syncSeekOnly = useCallback((targetPositionSec: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    const maxDur =
      Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : duration;
    const clamped = Math.max(0, maxDur > 0 ? Math.min(targetPositionSec, maxDur) : targetPositionSec);
    audio.currentTime = clamped;
    setCurrentTime(clamped);
  }, [duration]);

  const getAudioPosition = useCallback(() => {
    return audioRef.current?.currentTime ?? 0;
  }, []);

  const syncApplyState = useCallback(
    async (track: PlayerTrack | null, targetPositionSec: number, shouldPlay: boolean) => {
      const audio = audioRef.current;
      if (!audio) return;

      if (!track) {
        audio.pause();
        setIsPlaying(false);
        return;
      }

      if (!track.audioUrl || !track.audioUrl.trim()) {
        audio.pause();
        setIsPlaying(false);
        setError(`Track "${track.title}" has no available audio URL.`);
        return;
      }

      setError(null);

      // Keep global player state aligned with the room's active track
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
          ensureAudioAnalyser(audio);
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
    []
  );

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
    syncApplyState,
    syncSeekOnly,
    getAudioPosition,
  };

  return <PlayerContext.Provider value={value}>{children}</PlayerContext.Provider>;
}

export function usePlayer(): PlayerContextValue {
  const ctx = useContext(PlayerContext);
  if (!ctx) {
    throw new Error('usePlayer must be used inside a PlayerProvider');
  }
  return ctx;
}
