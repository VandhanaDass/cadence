import { useCallback, useEffect, useRef, useState } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import type { YouTubePlayerHandle } from '@/components/watch/YouTubeSyncPlayer';
import { isBackendConfigured } from '@/lib/env';
import { getSocketClient } from '@/lib/socketClient';
import { getSupabaseClient } from '@/lib/supabase';
import { computeExpectedPosition, shouldCorrectDrift } from '@/lib/syncMath';
import { fetchServerClockOffsetMs } from '@/services/roomSyncService';
import {
  fetchWatchPartyDetail,
  mergeWatchPartyPlaybackUpdate,
  updateWatchPartyPlaybackRpc,
} from '@/services/watchPartyService';
import type {
  PlaybackStatus,
  SyncConnectionStatus,
  VideoSyncEvent,
  WatchParty,
} from '@/types';

const VIDEO_DRIFT_THRESHOLD_SEC = 1.25;
const DEMO_WATCH_STATE_PREFIX = 'cadence_demo_watch_state_v1_';

interface DemoWatchSnapshot {
  party: WatchParty;
  hostHeartbeatMs: number;
}

interface UseWatchPartySyncOptions {
  party: WatchParty;
  source: 'supabase' | 'sample';
  canControl: boolean;
  currentUserId: string | null;
  hostOnlineInPresence: boolean;
  playerRef: React.RefObject<YouTubePlayerHandle | null>;
  onRefreshParty?: () => Promise<void>;
}

export function useWatchPartySync({
  party: initialParty,
  source,
  canControl,
  currentUserId,
  hostOnlineInPresence,
  playerRef,
  onRefreshParty,
}: UseWatchPartySyncOptions) {
  const [partyState, setPartyState] = useState<WatchParty>(initialParty);
  const [syncStatus, setSyncStatus] = useState<SyncConnectionStatus>(
    source === 'sample' ? 'demo_sync' : 'connecting'
  );
  const [syncError, setSyncError] = useState<string | null>(null);
  const [isBuffering, setIsBuffering] = useState(false);
  const [localTime, setLocalTime] = useState(initialParty.playbackPosition);
  const localTimeRef = useRef(initialParty.playbackPosition);
  const [videoDuration, setVideoDuration] = useState(0);
  const [videoTitle, setVideoTitle] = useState<string>('');
  const [lastDriftMs, setLastDriftMs] = useState(0);

  const serverOffsetMsRef = useRef(0);
  const lastVersionRef = useRef(initialParty.version);
  const partyRef = useRef<WatchParty>(initialParty);
  const canControlRef = useRef(canControl);
  const bufferingRef = useRef(isBuffering);
  const channelRef = useRef<RealtimeChannel | null>(null);
  const demoChannelRef = useRef<BroadcastChannel | null>(null);

  useEffect(() => {
    canControlRef.current = canControl;
  }, [canControl]);

  useEffect(() => {
    bufferingRef.current = isBuffering;
  }, [isBuffering]);

  useEffect(() => {
    localTimeRef.current = localTime;
  }, [localTime]);

  useEffect(() => {
    partyRef.current = partyState;
  }, [partyState]);

  const applyVideoSnapshot = useCallback(
    (incoming: WatchParty, force = false) => {
      if (!force && incoming.version <= lastVersionRef.current) {
        return;
      }

      lastVersionRef.current = incoming.version;
      partyRef.current = incoming;
      setPartyState(incoming);

      const expected = computeExpectedPosition(
        incoming.playbackPosition,
        incoming.playbackStatus,
        incoming.serverTimestamp,
        Date.now(),
        serverOffsetMsRef.current,
        videoDuration > 0 ? videoDuration : undefined
      );

      playerRef.current?.applySync(
        incoming.youtubeVideoId,
        expected,
        incoming.playbackStatus === 'playing'
      );
      setLocalTime(expected);
    },
    [playerRef, videoDuration]
  );

  const resyncFromBackend = useCallback(async () => {
    if (source === 'sample') {
      try {
        const raw = window.localStorage.getItem(`${DEMO_WATCH_STATE_PREFIX}${initialParty.id}`);
        if (raw) {
          const parsed = JSON.parse(raw) as DemoWatchSnapshot;
          applyVideoSnapshot(parsed.party, true);
        } else {
          applyVideoSnapshot(initialParty, true);
        }
        setSyncStatus('demo_sync');
      } catch {
        setSyncError('Could not restore demo watch party sync state.');
      }
      return;
    }

    try {
      serverOffsetMsRef.current = await fetchServerClockOffsetMs();
      const detail = await fetchWatchPartyDetail(initialParty.id);
      applyVideoSnapshot(detail.party, true);
      setSyncStatus('synced');
      setSyncError(null);
    } catch (err) {
      setSyncStatus('error');
      setSyncError(err instanceof Error ? err.message : 'Unable to sync watch party state.');
    }
  }, [applyVideoSnapshot, initialParty, source]);

  useEffect(() => {
    if (source === 'sample') {
      setSyncStatus('demo_sync');
      const bc =
        typeof BroadcastChannel !== 'undefined'
          ? new BroadcastChannel(`cadence_demo_watch_${initialParty.id}`)
          : null;
      demoChannelRef.current = bc;

      void resyncFromBackend();

      const handleMessage = (event: MessageEvent) => {
        const msg = event.data as
          | { type: 'video_sync'; payload: WatchParty }
          | { type: 'host_heartbeat'; ts: number }
          | { type: 'host_disconnected' };

        if (msg.type === 'video_sync') {
          setSyncStatus('demo_sync');
          setSyncError(null);
          applyVideoSnapshot(msg.payload);
        } else if (msg.type === 'host_heartbeat') {
          setSyncStatus('demo_sync');
        } else if (msg.type === 'host_disconnected') {
          setSyncStatus('host_disconnected');
        }
      };

      bc?.addEventListener('message', handleMessage);

      const handleStorage = (event: StorageEvent) => {
        if (event.key !== `${DEMO_WATCH_STATE_PREFIX}${initialParty.id}` || !event.newValue) {
          return;
        }
        try {
          const parsed = JSON.parse(event.newValue) as DemoWatchSnapshot;
          if (parsed.party) {
            setSyncStatus('demo_sync');
            setSyncError(null);
            applyVideoSnapshot(parsed.party);
          }
        } catch {
          // ignore malformed storage payload
        }
      };
      window.addEventListener('storage', handleStorage);

      const heartbeatTimer = window.setInterval(() => {
        const key = `${DEMO_WATCH_STATE_PREFIX}${initialParty.id}`;
        if (canControlRef.current) {
          const raw = window.localStorage.getItem(key);
          const snap: DemoWatchSnapshot = raw
            ? { ...(JSON.parse(raw) as DemoWatchSnapshot), hostHeartbeatMs: Date.now() }
            : { party: partyRef.current, hostHeartbeatMs: Date.now() };
          window.localStorage.setItem(key, JSON.stringify(snap));
          bc?.postMessage({ type: 'host_heartbeat', ts: Date.now() });
        } else {
          const raw = window.localStorage.getItem(key);
          if (raw) {
            const parsed = JSON.parse(raw) as DemoWatchSnapshot;
            if (parsed.party && parsed.party.version > lastVersionRef.current) {
              applyVideoSnapshot(parsed.party);
            }
            if (parsed.hostHeartbeatMs && Date.now() - parsed.hostHeartbeatMs > 6000) {
              setSyncStatus('host_disconnected');
            }
          }
        }
      }, 2000);

      const handleBeforeUnload = () => {
        if (canControlRef.current) {
          bc?.postMessage({ type: 'host_disconnected' });
        }
      };
      window.addEventListener('beforeunload', handleBeforeUnload);

      return () => {
        window.clearInterval(heartbeatTimer);
        window.removeEventListener('beforeunload', handleBeforeUnload);
        window.removeEventListener('storage', handleStorage);
        bc?.removeEventListener('message', handleMessage);
        bc?.close();
        demoChannelRef.current = null;
      };
    }

    if (isBackendConfigured) {
      const socket = getSocketClient();
      if (!socket || !currentUserId) return;

      let unmounted = false;
      setSyncStatus('connecting');

      const onWatchState = (payload: {
        partyId?: string;
        youtubeVideoId: string;
        playbackStatus: PlaybackStatus;
        playbackPosition: number;
        serverTimestamp: string;
        updatedBy: string | null;
        version: number;
      }) => {
        if (unmounted || (payload.partyId && payload.partyId !== initialParty.id)) return;
        applyVideoSnapshot({
          ...partyRef.current,
          youtubeVideoId: payload.youtubeVideoId,
          playbackStatus: payload.playbackStatus,
          playbackPosition: payload.playbackPosition,
          serverTimestamp: payload.serverTimestamp,
          updatedBy: payload.updatedBy,
          version: payload.version,
        });
      };

      const onWatchEnded = (payload: { partyId?: string }) => {
        if (unmounted || (payload.partyId && payload.partyId !== initialParty.id)) return;
        setPartyState((prev) => ({ ...prev, isActive: false }));
      };

      const joinWatchSocket = () => {
        socket.emit('watch:join', { partyId: initialParty.id }, (ack?: { ok?: boolean }) => {
          if (!unmounted && ack?.ok) {
            void resyncFromBackend();
          }
        });
      };

      const onReconnect = () => {
        if (!unmounted) {
          setSyncStatus('reconnecting');
          joinWatchSocket();
        }
      };

      const onDisconnect = () => {
        if (!unmounted) {
          setSyncStatus('reconnecting');
        }
      };

      const onConnectError = () => {
        if (!unmounted) {
          setSyncStatus('error');
          setSyncError('Realtime Watch Party connection lost. Retrying...');
        }
      };

      socket.on('watch:state_updated', onWatchState);
      socket.on('watch:ended', onWatchEnded);
      socket.on('connect', onReconnect);
      socket.on('disconnect', onDisconnect);
      socket.on('connect_error', onConnectError);
      if (socket.connected) joinWatchSocket();

      const onOnline = () => {
        setSyncStatus('reconnecting');
        void resyncFromBackend();
      };
      const onOffline = () => {
        setSyncStatus('reconnecting');
        setSyncError('Network offline — will resynchronize when reconnected.');
      };
      window.addEventListener('online', onOnline);
      window.addEventListener('offline', onOffline);

      return () => {
        unmounted = true;
        window.removeEventListener('online', onOnline);
        window.removeEventListener('offline', onOffline);
        socket.off('watch:state_updated', onWatchState);
        socket.off('watch:ended', onWatchEnded);
        socket.off('connect', onReconnect);
        socket.off('disconnect', onDisconnect);
        socket.off('connect_error', onConnectError);
        socket.emit('watch:leave', { partyId: initialParty.id });
      };
    }

    const supabase = getSupabaseClient();
    if (!supabase || !currentUserId) return;

    let unmounted = false;
    setSyncStatus('connecting');

    if (channelRef.current) {
      void supabase.removeChannel(channelRef.current);
      channelRef.current = null;
    }

    const channel = supabase.channel(`watch-sync:${initialParty.roomId}`, {
      config: {
        broadcast: { self: false },
        private: true,
      },
    });
    channelRef.current = channel;

    channel
      .on('broadcast', { event: 'video_sync' }, ({ payload }) => {
        if (unmounted || !payload) return;
        const ev = payload as VideoSyncEvent;
        applyVideoSnapshot({
          ...partyRef.current,
          youtubeVideoId: ev.youtubeVideoId,
          playbackStatus: ev.status,
          playbackPosition: ev.positionSeconds,
          serverTimestamp: ev.serverTimestamp,
          hostId: ev.hostId,
          updatedBy: ev.updatedBy,
          version: ev.version,
        });
      })
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'watch_parties',
          filter: `id=eq.${initialParty.id}`,
        },
        (payload) => {
          if (unmounted || !payload.new) return;
          const rec = payload.new as Record<string, unknown>;
          applyVideoSnapshot({
            ...partyRef.current,
            youtubeVideoId: String(rec.youtube_video_id),
            playbackStatus: (rec.playback_status as PlaybackStatus) ?? 'paused',
            playbackPosition: Number(rec.playback_position ?? 0),
            serverTimestamp: String(rec.server_timestamp),
            hostId: String(rec.host_id),
            updatedBy: rec.updated_by ? String(rec.updated_by) : null,
            version: Number(rec.state_version ?? 1),
            isActive: Boolean(rec.is_active ?? true),
          });
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'room_members',
          filter: `room_id=eq.${initialParty.roomId}`,
        },
        () => {
          if (!unmounted && onRefreshParty) void onRefreshParty();
        }
      )
      .subscribe((status) => {
        if (unmounted) return;
        if (status === 'SUBSCRIBED') {
          void resyncFromBackend();
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          setSyncStatus('reconnecting');
        }
      });

    const onOnline = () => {
      setSyncStatus('reconnecting');
      void resyncFromBackend();
    };
    const onOffline = () => {
      setSyncStatus('reconnecting');
      setSyncError('Network offline — will resynchronize when reconnected.');
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    return () => {
      unmounted = true;
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      void supabase.removeChannel(channel);
      if (channelRef.current === channel) {
        channelRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialParty.id, initialParty.roomId, source, currentUserId]);

  // Periodic timestamp drift check for embedded YouTube video
  useEffect(() => {
    const timer = window.setInterval(() => {
      const pState = partyRef.current;
      if (pState.playbackStatus !== 'playing' || bufferingRef.current) return;

      const expected = computeExpectedPosition(
        pState.playbackPosition,
        pState.playbackStatus,
        pState.serverTimestamp,
        Date.now(),
        serverOffsetMsRef.current,
        videoDuration > 0 ? videoDuration : undefined
      );
      const actual = playerRef.current?.getCurrentTime() ?? localTimeRef.current;
      const diffSec = expected - actual;
      setLastDriftMs(Math.round(diffSec * 1000));

      if (shouldCorrectDrift(actual, expected, VIDEO_DRIFT_THRESHOLD_SEC)) {
        playerRef.current?.seekTo(expected);
        setLocalTime(expected);
      }
    }, 3000);

    return () => window.clearInterval(timer);
  }, [playerRef, videoDuration]);

  const commitVideoChange = useCallback(
    async (
      nextVideoId: string,
      nextStatus: PlaybackStatus,
      nextPosition: number,
      action: VideoSyncEvent['action']
    ) => {
      if (!canControlRef.current) {
        setSyncError('You are not permitted to control playback for this Watch Party.');
        return;
      }

      setSyncError(null);
      const currentVer = partyRef.current.version;

      if (source === 'sample') {
        const nextParty: WatchParty = {
          ...partyRef.current,
          youtubeVideoId: nextVideoId,
          playbackStatus: nextStatus,
          playbackPosition: Math.max(0, nextPosition),
          serverTimestamp: new Date().toISOString(),
          updatedBy: currentUserId ?? partyRef.current.hostId,
          version: currentVer + 1,
        };
        const snap: DemoWatchSnapshot = {
          party: nextParty,
          hostHeartbeatMs: Date.now(),
        };
        window.localStorage.setItem(
          `${DEMO_WATCH_STATE_PREFIX}${initialParty.id}`,
          JSON.stringify(snap)
        );
        demoChannelRef.current?.postMessage({ type: 'video_sync', payload: nextParty });
        applyVideoSnapshot(nextParty);
        return;
      }

      try {
        const updated = await updateWatchPartyPlaybackRpc(
          initialParty.id,
          nextVideoId,
          nextStatus,
          nextPosition,
          currentVer
        );

        const mergedParty = mergeWatchPartyPlaybackUpdate(
          partyRef.current,
          updated,
          currentUserId
        );

        const ev: VideoSyncEvent = {
          partyId: partyRef.current.id,
          roomId: mergedParty.roomId,
          youtubeVideoId: mergedParty.youtubeVideoId,
          status: mergedParty.playbackStatus,
          positionSeconds: mergedParty.playbackPosition,
          serverTimestamp: mergedParty.serverTimestamp,
          hostId: mergedParty.hostId,
          updatedBy: currentUserId ?? mergedParty.hostId,
          version: mergedParty.version,
          action,
        };

        await channelRef.current?.send({
          type: 'broadcast',
          event: 'video_sync',
          payload: ev,
        });

        applyVideoSnapshot(mergedParty);
      } catch (err) {
        setSyncError(err instanceof Error ? err.message : 'Unable to update video state.');
        await resyncFromBackend();
      }
    },
    [applyVideoSnapshot, currentUserId, initialParty.id, resyncFromBackend, source]
  );

  const effectiveStatus: SyncConnectionStatus =
    isBuffering
      ? 'buffering'
      : source === 'supabase' && syncStatus === 'synced' && !hostOnlineInPresence && !canControl
        ? 'host_disconnected'
        : syncStatus;

  return {
    partyState,
    syncStatus: effectiveStatus,
    syncError,
    localTime,
    videoDuration,
    videoTitle,
    lastDriftMs,
    setLocalTime,
    setVideoDuration,
    setVideoTitle,
    setIsBuffering,
    setSyncError,
    resyncFromBackend,
    hostPlay: () =>
      commitVideoChange(
        partyRef.current.youtubeVideoId,
        'playing',
        playerRef.current?.getCurrentTime() || partyRef.current.playbackPosition,
        'play'
      ),
    hostPause: () =>
      commitVideoChange(
        partyRef.current.youtubeVideoId,
        'paused',
        playerRef.current?.getCurrentTime() || partyRef.current.playbackPosition,
        'pause'
      ),
    hostSeek: (seconds: number) =>
      commitVideoChange(
        partyRef.current.youtubeVideoId,
        partyRef.current.playbackStatus,
        seconds,
        'seek'
      ),
    hostChangeVideo: (newVideoId: string) =>
      commitVideoChange(newVideoId, 'playing', 0, 'video_change'),
  };
}
