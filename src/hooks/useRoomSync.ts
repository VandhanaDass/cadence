import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { usePlayer } from '@/context/PlayerContext';
import { isBackendConfigured } from '@/lib/env';
import { getSocketClient } from '@/lib/socketClient';
import { getSupabaseClient } from '@/lib/supabase';
import { computeExpectedPosition, shouldCorrectDrift } from '@/lib/syncMath';
import {
  addTrackToRoomQueue,
  removeTrackFromRoomQueue,
  updateRoomThemeRpc,
} from '@/services/roomsService';
import { isLivingRoomThemeId } from '@/lib/livingRoomThemes';
import {
  advanceRoomQueueRpc,
  ensureTrackUuidInSupabase,
  fetchLatestRoomSyncSnapshot,
  fetchServerClockOffsetMs,
  fetchTrackByIdFromSupabase,
  playNextRoomQueueRpc,
  pushRoomPlaybackState,
  reorderRoomQueueRpc,
} from '@/services/roomSyncService';
import type {
  LivingRoomThemeId,
  PlaybackSyncEvent,
  PlayerTrack,
  RoomQueueItem,
  RoomState,
  SyncConnectionStatus,
} from '@/types';

interface UseRoomSyncOptions {
  roomId: string;
  initialState: RoomState | null;
  initialQueue: RoomQueueItem[];
  initialThemeId?: LivingRoomThemeId;
  source: 'supabase' | 'sample' | 'loading';
  canControlPlayback: boolean;
  hostUserId: string;
  currentUserId: string | null;
  currentUserName?: string;
  hostOnlineInPresence: boolean;
  onRefreshRoom?: () => Promise<void>;
}

interface DemoQueueEntry {
  trackId: string;
  addedByName?: string;
}

interface DemoStoredSnapshot {
  state: RoomState;
  queueIds: Array<string | DemoQueueEntry>;
  themeId?: LivingRoomThemeId;
  hostHeartbeatMs: number;
}

const DEMO_STATE_KEY_PREFIX = 'cadence_demo_room_sync_v1_';

function getDemoStateKey(roomId: string) {
  return `${DEMO_STATE_KEY_PREFIX}${roomId}`;
}

function buildDemoQueueItems(
  queueIds: Array<string | DemoQueueEntry>,
  catalog: PlayerTrack[],
  roomId: string
): RoomQueueItem[] {
  const items: RoomQueueItem[] = [];
  queueIds.forEach((entry, idx) => {
    const id = typeof entry === 'string' ? entry : entry.trackId;
    const addedByName = typeof entry === 'string' ? undefined : entry.addedByName;
    const t = catalog.find((c) => c.id === id);
    if (t) {
      items.push({
        id: `demo-q-${idx}-${id}`,
        roomId,
        trackId: id,
        track: t,
        position: idx,
        status: 'queued',
        addedByName,
      });
    }
  });
  return items;
}

function serializeDemoQueue(items: RoomQueueItem[]): DemoQueueEntry[] {
  return items.map((q) => ({
    trackId: q.trackId,
    addedByName: q.addedByName,
  }));
}

export function sanitizeRoomQueue(items: unknown): RoomQueueItem[] {
  if (!Array.isArray(items)) return [];
  return items.filter((item): item is RoomQueueItem => {
    if (!item || typeof item !== 'object') return false;
    const candidate = item as Partial<RoomQueueItem>;
    if (typeof candidate.id !== 'string' || typeof candidate.trackId !== 'string') {
      return false;
    }
    const track = candidate.track as Partial<PlayerTrack> | null | undefined;
    if (!track || typeof track !== 'object') return false;
    return (
      typeof track.id === 'string' &&
      typeof track.title === 'string' &&
      typeof track.artist === 'string' &&
      typeof track.audioUrl === 'string' &&
      typeof track.gradientFrom === 'string' &&
      typeof track.gradientTo === 'string'
    );
  });
}

export function useRoomSync({
  roomId,
  initialState,
  initialQueue,
  initialThemeId = 'late-night',
  source,
  canControlPlayback,
  hostUserId,
  currentUserId,
  currentUserName = 'Member',
  hostOnlineInPresence,
  onRefreshRoom,
}: UseRoomSyncOptions) {
  const {
    catalog,
    isLoading: isAudioBuffering,
    error: audioError,
    syncApplyState,
    syncSeekOnly,
    getAudioPosition,
    setRoomEndedHandler,
  } = usePlayer();

  const initialSafeQueue = useMemo(() => sanitizeRoomQueue(initialQueue), [initialQueue]);
  const [roomState, setRoomState] = useState<RoomState | null>(initialState);
  const [queue, setQueue] = useState<RoomQueueItem[]>(initialSafeQueue);
  const [queueHydrated, setQueueHydrated] = useState(initialSafeQueue.length > 0);
  const displayQueue = queueHydrated ? queue : initialSafeQueue;
  const [themeOverride, setThemeOverride] = useState<LivingRoomThemeId | null>(null);
  const themeId: LivingRoomThemeId = themeOverride ?? initialThemeId;
  const [activeTrack, setActiveTrack] = useState<PlayerTrack | null>(
    () =>
      (initialState?.currentTrackId
        ? catalog.find((t) => t.id === initialState.currentTrackId)
        : null) ??
      initialQueue[0]?.track ??
      catalog[0] ??
      null
  );
  const [syncStatus, setSyncStatus] = useState<SyncConnectionStatus>(
    source === 'sample' ? 'demo_sync' : 'connecting'
  );
  const [syncError, setSyncError] = useState<string | null>(null);
  const [roomClosed, setRoomClosed] = useState(false);
  const [lastDriftMs, setLastDriftMs] = useState<number>(0);

  const serverOffsetMsRef = useRef<number>(0);
  const lastVersionRef = useRef<number>(initialState?.version ?? 0);
  const roomStateRef = useRef<RoomState | null>(initialState);
  const activeTrackRef = useRef<PlayerTrack | null>(activeTrack);
  const channelRef = useRef<RealtimeChannel | null>(null);
  const demoChannelRef = useRef<BroadcastChannel | null>(null);
  const isBufferingRef = useRef<boolean>(isAudioBuffering);
  const canControlRef = useRef<boolean>(canControlPlayback);
  const hydratedSourceRef = useRef<string | null>(null);
  const queueRefreshTimerRef = useRef<number | null>(null);
  const roomRefreshTimerRef = useRef<number | null>(null);
  const queueFetchInFlightRef = useRef<boolean>(false);

  useEffect(() => {
    isBufferingRef.current = isAudioBuffering;
  }, [isAudioBuffering]);

  useEffect(() => {
    canControlRef.current = canControlPlayback;
  }, [canControlPlayback]);

  useEffect(() => {
    roomStateRef.current = roomState;
  }, [roomState]);

  useEffect(() => {
    const key = `${roomId}:${source}`;
    if (source === 'loading') {
      hydratedSourceRef.current = null;
      return;
    }
    if (hydratedSourceRef.current !== key) {
      hydratedSourceRef.current = key;
      if (initialState) {
        setRoomState(initialState);
        roomStateRef.current = initialState;
        lastVersionRef.current = Math.max(lastVersionRef.current, initialState.version);
      }
      if (initialSafeQueue.length > 0) {
        setQueue(initialSafeQueue);
        setQueueHydrated(true);
      }
      const resolvedInitTrack =
        (initialState?.currentTrackId
          ? catalog.find((t) => t.id === initialState.currentTrackId) ??
            initialSafeQueue.find((q) => q.trackId === initialState.currentTrackId)?.track
          : null) ??
        initialSafeQueue[0]?.track ??
        null;
      if (resolvedInitTrack) {
        setActiveTrack(resolvedInitTrack);
        activeTrackRef.current = resolvedInitTrack;
      }
      setSyncStatus(source === 'sample' ? 'demo_sync' : 'connecting');
    }
  }, [catalog, initialSafeQueue, initialState, roomId, source]);

  useEffect(() => {
    setThemeOverride(null);
  }, [roomId]);

  useEffect(() => {
    activeTrackRef.current = activeTrack;
  }, [activeTrack]);

  // Apply authoritative state snapshot with version deduplication & timestamp math
  const applyAuthoritativeSnapshot = useCallback(
    async (
      incoming: RoomState,
      resolvedTrack?: PlayerTrack | null,
      force = false
    ) => {
      if (!force && incoming.version <= lastVersionRef.current) {
        // Ignore outdated or duplicate event
        return;
      }

      lastVersionRef.current = incoming.version;
      roomStateRef.current = incoming;
      setRoomState(incoming);

      const track =
        resolvedTrack ??
        (incoming.currentTrackId
          ? await fetchTrackByIdFromSupabase(incoming.currentTrackId, catalog)
          : null);

      if (!track && incoming.currentTrackId) {
        setSyncError('Current room track is unavailable.');
        return;
      }

      setActiveTrack(track);
      activeTrackRef.current = track;

      const expectedPos = computeExpectedPosition(
        incoming.positionSeconds,
        incoming.status,
        incoming.serverTimestamp,
        Date.now(),
        serverOffsetMsRef.current,
        track?.durationSeconds
      );

      await syncApplyState(track, expectedPos, incoming.status === 'playing');
    },
    [catalog, syncApplyState]
  );

  // Refetch full room state & queue on late join or reconnect
  const resyncFromBackend = useCallback(async () => {
    if (source === 'loading') return;
    if (source === 'sample') {
      try {
        const raw = window.localStorage.getItem(getDemoStateKey(roomId));
        if (raw) {
          const parsed = JSON.parse(raw) as DemoStoredSnapshot;
          setQueue(buildDemoQueueItems(parsed.queueIds, catalog, roomId));
          setQueueHydrated(true);
          if (isLivingRoomThemeId(parsed.themeId)) {
            setThemeOverride(parsed.themeId);
          }
          await applyAuthoritativeSnapshot(parsed.state, null, true);
        } else if (initialState) {
          await applyAuthoritativeSnapshot(initialState, null, true);
        }
        setSyncStatus('demo_sync');
      } catch {
        setSyncError('Could not restore demo room sync state.');
      }
      return;
    }

    try {
      serverOffsetMsRef.current = await fetchServerClockOffsetMs();
      const snapshot = await fetchLatestRoomSyncSnapshot(roomId, catalog);
      setQueue(sanitizeRoomQueue(snapshot.queue));
      setQueueHydrated(true);
      if (snapshot.state) {
        await applyAuthoritativeSnapshot(snapshot.state, snapshot.currentTrack, true);
      }
      setSyncStatus('synced');
      setSyncError(null);
    } catch (err) {
      setSyncStatus('error');
      setSyncError(err instanceof Error ? err.message : 'Failed to synchronize room state.');
    }
  }, [applyAuthoritativeSnapshot, catalog, initialState, roomId, source]);

  // Subscribe to Supabase Realtime Broadcast + Postgres Changes OR Demo BroadcastChannel
  useEffect(() => {
    if (source === 'loading') {
      return;
    }
    if (source === 'sample') {
      setSyncStatus('demo_sync');
      const bc =
        typeof BroadcastChannel !== 'undefined'
          ? new BroadcastChannel(`cadence_demo_sync_${roomId}`)
          : null;
      demoChannelRef.current = bc;

      void resyncFromBackend();

      const handleMessage = (event: MessageEvent) => {
        const msg = event.data as
          | { type: 'playback_sync'; payload: RoomState }
          | { type: 'queue_sync'; queueIds: Array<string | DemoQueueEntry> }
          | { type: 'theme_sync'; themeId: LivingRoomThemeId }
          | { type: 'host_heartbeat'; ts: number }
          | { type: 'host_disconnected' };

        if (msg.type === 'playback_sync') {
          setSyncStatus('demo_sync');
          setSyncError(null);
          void applyAuthoritativeSnapshot(msg.payload);
        } else if (msg.type === 'queue_sync') {
          setQueue(buildDemoQueueItems(msg.queueIds, catalog, roomId));
        } else if (msg.type === 'theme_sync' && isLivingRoomThemeId(msg.themeId)) {
          setThemeOverride(msg.themeId);
        } else if (msg.type === 'host_heartbeat') {
          setSyncStatus('demo_sync');
        } else if (msg.type === 'host_disconnected') {
          setSyncStatus('host_disconnected');
        }
      };

      bc?.addEventListener('message', handleMessage);

      // Host heartbeat + disconnection detector for multi-tab demo mode
      const heartbeatTimer = window.setInterval(() => {
        if (canControlRef.current) {
          const raw = window.localStorage.getItem(getDemoStateKey(roomId));
          const existing: DemoStoredSnapshot = raw
            ? (JSON.parse(raw) as DemoStoredSnapshot)
            : {
                state: roomStateRef.current ?? {
                  roomId,
                  currentTrackId: catalog[0]?.id ?? null,
                  status: 'paused',
                  positionSeconds: 0,
                  serverTimestamp: new Date().toISOString(),
                  hostId: hostUserId,
                  version: 1,
                },
                queueIds: queue.map((q) => q.trackId),
                hostHeartbeatMs: Date.now(),
              };
          existing.hostHeartbeatMs = Date.now();
          window.localStorage.setItem(getDemoStateKey(roomId), JSON.stringify(existing));
          bc?.postMessage({ type: 'host_heartbeat', ts: Date.now() });
        } else {
          const raw = window.localStorage.getItem(getDemoStateKey(roomId));
          if (raw) {
            const parsed = JSON.parse(raw) as DemoStoredSnapshot;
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

      const onRoomState = (payload: {
        roomId?: string;
        currentTrackId: string | null;
        playbackStatus: RoomState['status'];
        playbackPosition: number;
        serverTimestamp: string;
        updatedBy: string | null;
        version: number;
        track?: PlayerTrack | null;
      }) => {
        if (unmounted || (payload.roomId && payload.roomId !== roomId)) return;
        void applyAuthoritativeSnapshot(
          {
            roomId,
            currentTrackId: payload.currentTrackId,
            status: payload.playbackStatus,
            positionSeconds: payload.playbackPosition,
            serverTimestamp: payload.serverTimestamp,
            hostId: hostUserId,
            updatedBy: payload.updatedBy,
            version: payload.version,
          },
          payload.track ?? null
        );
      };

      const onQueueUpdated = (payload: { roomId?: string; queue?: unknown }) => {
        if (unmounted || (payload.roomId && payload.roomId !== roomId)) return;
        if (Array.isArray(payload.queue)) {
          setQueue(sanitizeRoomQueue(payload.queue));
          setQueueHydrated(true);
        } else {
          void fetchLatestRoomSyncSnapshot(roomId, catalog).then((snap) => {
            if (!unmounted) {
              setQueue(sanitizeRoomQueue(snap.queue));
              setQueueHydrated(true);
            }
          });
        }
      };

      const onThemeUpdated = (payload: { roomId?: string; themeId?: string }) => {
        if (unmounted || (payload.roomId && payload.roomId !== roomId)) return;
        if (isLivingRoomThemeId(payload.themeId)) {
          setThemeOverride(payload.themeId);
        }
      };

      const onRoomClosed = (payload: { roomId?: string }) => {
        if (unmounted || (payload.roomId && payload.roomId !== roomId)) return;
        setRoomClosed(true);
        setSyncError('This listening room was closed by the host.');
        if (onRefreshRoom) void onRefreshRoom();
      };

      const joinSyncSocket = () => {
        socket.emit('room:join', { roomId }, (ack?: { ok?: boolean }) => {
          if (!unmounted && ack?.ok) {
            void resyncFromBackend();
          }
        });
      };

      const onReconnect = () => {
        if (!unmounted) {
          setSyncStatus('reconnecting');
          joinSyncSocket();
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
          setSyncError('Realtime room connection lost. Retrying...');
        }
      };

      const handleOnline = () => {
        if (!unmounted) {
          setSyncStatus('reconnecting');
          void resyncFromBackend();
        }
      };

      const handleOffline = () => {
        if (!unmounted) {
          setSyncStatus('reconnecting');
          setSyncError('Network connection lost. Waiting to reconnect...');
        }
      };

      socket.on('room:state_updated', onRoomState);
      socket.on('room:queue_updated', onQueueUpdated);
      socket.on('room:theme_updated', onThemeUpdated);
      socket.on('room:closed', onRoomClosed);
      socket.on('connect', onReconnect);
      socket.on('disconnect', onDisconnect);
      socket.on('connect_error', onConnectError);
      window.addEventListener('online', handleOnline);
      window.addEventListener('offline', handleOffline);
      if (socket.connected) joinSyncSocket();

      return () => {
        unmounted = true;
        window.removeEventListener('online', handleOnline);
        window.removeEventListener('offline', handleOffline);
        socket.off('room:state_updated', onRoomState);
        socket.off('room:queue_updated', onQueueUpdated);
        socket.off('room:theme_updated', onThemeUpdated);
        socket.off('room:closed', onRoomClosed);
        socket.off('connect', onReconnect);
        socket.off('disconnect', onDisconnect);
        socket.off('connect_error', onConnectError);
        socket.emit('room:leave', { roomId });
      };
    }

    const supabase = getSupabaseClient();
    if (!supabase || !currentUserId) return;

    let unmounted = false;
    setSyncStatus('connecting');

    // Clean up any existing channel before subscribing (prevents duplicates on reconnect)
    if (channelRef.current) {
      void supabase.removeChannel(channelRef.current);
      channelRef.current = null;
    }

    const channel = supabase.channel(`room-sync:${roomId}`, {
      config: {
        broadcast: { self: false },
        private: true,
      },
    });
    channelRef.current = channel;

    channel
      .on('broadcast', { event: 'playback_sync' }, ({ payload }) => {
        if (unmounted || !payload) return;
        const ev = payload as PlaybackSyncEvent;
        void applyAuthoritativeSnapshot({
          roomId: ev.roomId,
          currentTrackId: ev.currentTrackId,
          status: ev.status,
          positionSeconds: ev.positionSeconds,
          serverTimestamp: ev.serverTimestamp,
          hostId: ev.hostId,
          updatedBy: ev.updatedBy,
          version: ev.version,
        });
      })
      .on('broadcast', { event: 'queue_sync' }, () => {
        if (unmounted) return;
        if (queueRefreshTimerRef.current !== null) {
          window.clearTimeout(queueRefreshTimerRef.current);
        }
        queueRefreshTimerRef.current = window.setTimeout(() => {
          queueRefreshTimerRef.current = null;
          if (unmounted || queueFetchInFlightRef.current) return;
          queueFetchInFlightRef.current = true;
          void fetchLatestRoomSyncSnapshot(roomId, catalog)
            .then((snap) => {
              if (!unmounted) {
                setQueue(sanitizeRoomQueue(snap.queue));
                setQueueHydrated(true);
              }
            })
            .finally(() => {
              queueFetchInFlightRef.current = false;
            });
        }, 250);
      })
      .on('broadcast', { event: 'theme_sync' }, ({ payload }) => {
        if (unmounted || !payload) return;
        const incomingTheme = (payload as { themeId?: string }).themeId;
        if (isLivingRoomThemeId(incomingTheme)) {
          setThemeOverride(incomingTheme);
        }
      })
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'room_state',
          filter: `room_id=eq.${roomId}`,
        },
        (payload) => {
          if (unmounted || !payload.new) return;
          const rec = payload.new as Record<string, unknown>;
          void applyAuthoritativeSnapshot({
            roomId: String(rec.room_id),
            currentTrackId: rec.current_track_id ? String(rec.current_track_id) : null,
            status: (rec.playback_status as RoomState['status']) ?? 'paused',
            positionSeconds: Number(rec.playback_position ?? 0),
            serverTimestamp: String(rec.server_timestamp),
            hostId: String(rec.host_id),
            updatedBy: rec.updated_by ? String(rec.updated_by) : null,
            version: Number(rec.state_version ?? 1),
          });
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'room_queue',
          filter: `room_id=eq.${roomId}`,
        },
        () => {
          if (unmounted) return;
          if (queueRefreshTimerRef.current !== null) {
            window.clearTimeout(queueRefreshTimerRef.current);
          }
          queueRefreshTimerRef.current = window.setTimeout(() => {
            queueRefreshTimerRef.current = null;
            if (unmounted || queueFetchInFlightRef.current) return;
            queueFetchInFlightRef.current = true;
            void fetchLatestRoomSyncSnapshot(roomId, catalog)
              .then((snap) => {
                if (!unmounted) {
                  setQueue(sanitizeRoomQueue(snap.queue));
                  setQueueHydrated(true);
                }
              })
              .finally(() => {
                queueFetchInFlightRef.current = false;
              });
          }, 250);
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'room_members',
          filter: `room_id=eq.${roomId}`,
        },
        () => {
          if (unmounted || !onRefreshRoom) return;
          if (roomRefreshTimerRef.current !== null) {
            window.clearTimeout(roomRefreshTimerRef.current);
          }
          roomRefreshTimerRef.current = window.setTimeout(() => {
            roomRefreshTimerRef.current = null;
            if (!unmounted) {
              void onRefreshRoom();
            }
          }, 350);
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'rooms',
          filter: `id=eq.${roomId}`,
        },
        (payload) => {
          if (unmounted || !payload.new) return;
          const rec = payload.new as Record<string, unknown>;
          if (rec.is_active === false) {
            setRoomClosed(true);
            setSyncError('This listening room was closed by the host.');
          }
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

    const handleOnline = () => {
      setSyncStatus('reconnecting');
      void resyncFromBackend();
    };
    const handleOffline = () => {
      setSyncStatus('reconnecting');
      setSyncError('Network connection lost. Waiting to reconnect...');
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      unmounted = true;
      if (queueRefreshTimerRef.current !== null) {
        window.clearTimeout(queueRefreshTimerRef.current);
        queueRefreshTimerRef.current = null;
      }
      if (roomRefreshTimerRef.current !== null) {
        window.clearTimeout(roomRefreshTimerRef.current);
        roomRefreshTimerRef.current = null;
      }
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      void supabase.removeChannel(channel);
      if (channelRef.current === channel) {
        channelRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomId, source, currentUserId]);

  // Periodic drift correction when playing (pauses during buffering!)
  useEffect(() => {
    const timer = window.setInterval(() => {
      const state = roomStateRef.current;
      const track = activeTrackRef.current;
      if (!state || state.status !== 'playing' || isBufferingRef.current) return;

      const expected = computeExpectedPosition(
        state.positionSeconds,
        state.status,
        state.serverTimestamp,
        Date.now(),
        serverOffsetMsRef.current,
        track?.durationSeconds
      );
      const local = getAudioPosition();
      const diffSec = expected - local;
      setLastDriftMs(Math.round(diffSec * 1000));

      if (shouldCorrectDrift(local, expected)) {
        syncSeekOnly(expected);
      }
    }, 2500);

    return () => window.clearInterval(timer);
  }, [getAudioPosition, syncSeekOnly]);

  // Surface host disconnection in real Supabase rooms
  const effectiveStatus: SyncConnectionStatus =
    isAudioBuffering
      ? 'buffering'
      : source === 'supabase' && syncStatus === 'synced' && !hostOnlineInPresence && currentUserId !== hostUserId
        ? 'host_disconnected'
        : syncStatus;

  // Persist & broadcast server-ordered state update (deterministic across simultaneous room actions)
  const commitPlaybackChange = useCallback(
    async (
      nextTrackId: string | null,
      nextStatus: RoomState['status'],
      nextPositionSeconds: number,
      action: PlaybackSyncEvent['action'],
      resolvedTrack?: PlayerTrack | null
    ) => {
      if (!canControlPlayback) {
        setSyncError('Only active room members can control playback.');
        return;
      }

      setSyncError(null);

      if (source === 'sample') {
        const currentVer = roomStateRef.current?.version;
        let storedVer = 0;
        let storedTheme: LivingRoomThemeId | undefined;
        try {
          const rawStored = window.localStorage.getItem(getDemoStateKey(roomId));
          if (rawStored) {
            const parsedStored = JSON.parse(rawStored) as DemoStoredSnapshot;
            storedVer = parsedStored.state?.version ?? 0;
            storedTheme = parsedStored.themeId;
          }
        } catch {
          storedVer = 0;
        }
        const nextVer = Math.max(currentVer ?? 0, lastVersionRef.current, storedVer) + 1;
        const nextState: RoomState = {
          roomId,
          currentTrackId: nextTrackId,
          status: nextStatus,
          positionSeconds: Math.max(0, nextPositionSeconds),
          serverTimestamp: new Date().toISOString(),
          hostId: hostUserId,
          updatedBy: currentUserId ?? hostUserId,
          version: nextVer,
        };
        const snap: DemoStoredSnapshot = {
          state: nextState,
          queueIds: serializeDemoQueue(queue),
          themeId: storedTheme ?? themeId,
          hostHeartbeatMs: Date.now(),
        };
        window.localStorage.setItem(getDemoStateKey(roomId), JSON.stringify(snap));
        demoChannelRef.current?.postMessage({ type: 'playback_sync', payload: nextState });
        await applyAuthoritativeSnapshot(nextState, resolvedTrack);
        return;
      }

      try {
        // Omit expectedVersion so PostgreSQL FOR UPDATE serializes simultaneous room edits deterministically
        const updated = await pushRoomPlaybackState(
          roomId,
          nextTrackId,
          nextStatus,
          nextPositionSeconds
        );

        const broadcastPayload: PlaybackSyncEvent = {
          roomId: updated.roomId,
          currentTrackId: updated.currentTrackId,
          status: updated.status,
          positionSeconds: updated.positionSeconds,
          serverTimestamp: updated.serverTimestamp,
          hostId: updated.hostId,
          updatedBy: currentUserId ?? updated.hostId,
          version: updated.version,
          action,
        };

        await channelRef.current?.send({
          type: 'broadcast',
          event: 'playback_sync',
          payload: broadcastPayload,
        });

        await applyAuthoritativeSnapshot(updated, resolvedTrack);
      } catch (err) {
        setSyncError(err instanceof Error ? err.message : 'Failed to update shared playback.');
        await resyncFromBackend();
      }
    },
    [
      applyAuthoritativeSnapshot,
      canControlPlayback,
      currentUserId,
      hostUserId,
      queue,
      resyncFromBackend,
      roomId,
      source,
      themeId,
    ]
  );

  const hostPlay = useCallback(async () => {
    const fallback = activeTrackRef.current ?? catalog[0] ?? null;
    const rawTrackId = roomStateRef.current?.currentTrackId ?? fallback?.id ?? null;
    const pos = getAudioPosition() || roomStateRef.current?.positionSeconds || 0;
    const resolvedId =
      source === 'supabase' && fallback && rawTrackId === fallback.id
        ? await ensureTrackUuidInSupabase(fallback)
        : rawTrackId;
    await commitPlaybackChange(resolvedId, 'playing', pos, 'play', fallback);
  }, [catalog, commitPlaybackChange, getAudioPosition, source]);

  const hostPause = useCallback(async () => {
    const trackId = roomStateRef.current?.currentTrackId ?? activeTrackRef.current?.id ?? null;
    const pos = getAudioPosition();
    await commitPlaybackChange(trackId, 'paused', pos, 'pause', activeTrackRef.current);
  }, [commitPlaybackChange, getAudioPosition]);

  const hostSeek = useCallback(
    async (seconds: number) => {
      const trackId = roomStateRef.current?.currentTrackId ?? activeTrackRef.current?.id ?? null;
      const status = roomStateRef.current?.status ?? 'paused';
      await commitPlaybackChange(trackId, status, seconds, 'seek', activeTrackRef.current);
    },
    [commitPlaybackChange]
  );

  const hostChangeTrack = useCallback(
    async (track: PlayerTrack) => {
      try {
        const resolvedId =
          source === 'sample' ? track.id : await ensureTrackUuidInSupabase(track);
        const persistedTrack =
          source === 'sample' ? track : { ...track, id: resolvedId };
        await commitPlaybackChange(resolvedId, 'playing', 0, 'track_change', persistedTrack);
      } catch (err) {
        setSyncError(err instanceof Error ? err.message : 'Unable to switch room track.');
      }
    },
    [commitPlaybackChange, source]
  );

  const hostNextTrack = useCallback(async () => {
    if (!canControlPlayback) {
      setSyncError('Only active room members can skip tracks.');
      return;
    }

    if (source === 'sample') {
      const list = queue.length > 0 ? queue.map((q) => q.track) : catalog;
      const idx = list.findIndex((t) => t.id === activeTrackRef.current?.id);
      const next = list[(idx + 1) % list.length];
      if (next) {
        await commitPlaybackChange(next.id, 'playing', 0, 'track_change', next);
      }
      return;
    }

    try {
      if (queue.length > 0) {
        const updated = await advanceRoomQueueRpc(roomId);
        await channelRef.current?.send({
          type: 'broadcast',
          event: 'playback_sync',
          payload: { ...updated, updatedBy: currentUserId ?? updated.hostId, action: 'track_change' },
        });
        await channelRef.current?.send({ type: 'broadcast', event: 'queue_sync', payload: { roomId } });
        await resyncFromBackend();
      } else {
        const idx = catalog.findIndex((t) => t.id === activeTrackRef.current?.id);
        const next = catalog[(idx + 1) % catalog.length];
        if (next) await hostChangeTrack(next);
      }
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : 'Unable to advance track.');
    }
  }, [
    canControlPlayback,
    catalog,
    commitPlaybackChange,
    currentUserId,
    hostChangeTrack,
    queue,
    resyncFromBackend,
    roomId,
    source,
  ]);

  const hostPreviousTrack = useCallback(async () => {
    if (!canControlPlayback) {
      setSyncError('Only active room members can control playback.');
      return;
    }
    if (getAudioPosition() > 3) {
      await hostSeek(0);
      return;
    }
    const list = queue.length > 0 ? queue.map((q) => q.track) : catalog;
    const idx = list.findIndex((t) => t.id === activeTrackRef.current?.id);
    const prev = list[(idx - 1 + list.length) % list.length];
    if (prev) {
      await hostChangeTrack(prev);
    }
  }, [canControlPlayback, catalog, getAudioPosition, hostChangeTrack, hostSeek, queue]);

  const broadcastDemoQueue = useCallback(
    (nextEntries: Array<string | DemoQueueEntry>) => {
      setQueue(buildDemoQueueItems(nextEntries, catalog, roomId));
      const raw = window.localStorage.getItem(getDemoStateKey(roomId));
      const snap: DemoStoredSnapshot = raw
        ? { ...(JSON.parse(raw) as DemoStoredSnapshot), queueIds: nextEntries }
        : {
            state: roomStateRef.current!,
            queueIds: nextEntries,
            hostHeartbeatMs: Date.now(),
          };
      window.localStorage.setItem(getDemoStateKey(roomId), JSON.stringify(snap));
      demoChannelRef.current?.postMessage({ type: 'queue_sync', queueIds: nextEntries });
    },
    [catalog, roomId]
  );

  const hostAddQueueTrack = useCallback(
    async (trackOrId: string | PlayerTrack) => {
      if (!canControlPlayback) {
        setSyncError('Only active room members can manage the room queue.');
        return;
      }
      const trackObj =
        typeof trackOrId === 'string'
          ? catalog.find((c) => c.id === trackOrId) ?? null
          : trackOrId;

      if (source === 'sample') {
        const id = trackObj?.id ?? (typeof trackOrId === 'string' ? trackOrId : '');
        if (!id) return;
        const nextEntries = [
          ...serializeDemoQueue(queue),
          { trackId: id, addedByName: currentUserName },
        ];
        broadcastDemoQueue(nextEntries);
        return;
      }

      try {
        const trackUuid = trackObj
          ? await ensureTrackUuidInSupabase(trackObj)
          : String(trackOrId);
        await addTrackToRoomQueue(roomId, trackUuid);
        await channelRef.current?.send({
          type: 'broadcast',
          event: 'queue_sync',
          payload: { roomId },
        });
        await resyncFromBackend();
      } catch (err) {
        setSyncError(err instanceof Error ? err.message : 'Unable to add track to room queue.');
      }
    },
    [broadcastDemoQueue, canControlPlayback, catalog, currentUserName, queue, resyncFromBackend, roomId, source]
  );

  const hostPlayNextQueueItem = useCallback(
    async (item: RoomQueueItem) => {
      if (!canControlPlayback) {
        setSyncError('Only active room members can manage the room queue.');
        return;
      }
      if (source === 'sample') {
        const remaining = queue.filter((q) => q.id !== item.id);
        broadcastDemoQueue(serializeDemoQueue([item, ...remaining]));
        return;
      }
      try {
        await playNextRoomQueueRpc(roomId, { queueItemId: item.id });
        await channelRef.current?.send({
          type: 'broadcast',
          event: 'queue_sync',
          payload: { roomId },
        });
        await resyncFromBackend();
      } catch (err) {
        setSyncError(err instanceof Error ? err.message : 'Unable to move track to Play Next.');
      }
    },
    [broadcastDemoQueue, canControlPlayback, queue, resyncFromBackend, roomId, source]
  );

  const hostPlayNextTrack = useCallback(
    async (track: PlayerTrack) => {
      if (!canControlPlayback) {
        setSyncError('Only active room members can manage the room queue.');
        return;
      }
      if (source === 'sample') {
        const nextEntries = [
          { trackId: track.id, addedByName: currentUserName },
          ...serializeDemoQueue(queue),
        ];
        broadcastDemoQueue(nextEntries);
        return;
      }
      try {
        const trackUuid = await ensureTrackUuidInSupabase(track);
        await playNextRoomQueueRpc(roomId, { trackId: trackUuid });
        await channelRef.current?.send({
          type: 'broadcast',
          event: 'queue_sync',
          payload: { roomId },
        });
        await resyncFromBackend();
      } catch (err) {
        setSyncError(err instanceof Error ? err.message : 'Unable to queue track as Play Next.');
      }
    },
    [broadcastDemoQueue, canControlPlayback, currentUserName, queue, resyncFromBackend, roomId, source]
  );

  const hostRemoveQueueItem = useCallback(
    async (queueItemId: string) => {
      if (!canControlPlayback) {
        setSyncError('Only active room members can manage the room queue.');
        return;
      }
      if (source === 'sample') {
        const nextEntries = serializeDemoQueue(queue.filter((q) => q.id !== queueItemId));
        broadcastDemoQueue(nextEntries);
        return;
      }
      try {
        await removeTrackFromRoomQueue(roomId, queueItemId);
        await channelRef.current?.send({
          type: 'broadcast',
          event: 'queue_sync',
          payload: { roomId },
        });
        await resyncFromBackend();
      } catch (err) {
        setSyncError(err instanceof Error ? err.message : 'Unable to remove track from queue.');
      }
    },
    [broadcastDemoQueue, canControlPlayback, queue, resyncFromBackend, roomId, source]
  );

  const hostMoveQueueItem = useCallback(
    async (index: number, direction: 'up' | 'down') => {
      if (!canControlPlayback) {
        setSyncError('Only active room members can reorder the room queue.');
        return;
      }
      const target = direction === 'up' ? index - 1 : index + 1;
      if (target < 0 || target >= queue.length) return;
      const reordered = [...queue];
      const [moved] = reordered.splice(index, 1);
      reordered.splice(target, 0, moved);

      if (source === 'sample') {
        broadcastDemoQueue(serializeDemoQueue(reordered));
        return;
      }

      setQueue(reordered);
      try {
        await reorderRoomQueueRpc(
          roomId,
          reordered.map((q) => q.id)
        );
        await channelRef.current?.send({
          type: 'broadcast',
          event: 'queue_sync',
          payload: { roomId },
        });
      } catch (err) {
        setSyncError(err instanceof Error ? err.message : 'Unable to reorder queue.');
        await resyncFromBackend();
      }
    },
    [broadcastDemoQueue, canControlPlayback, queue, resyncFromBackend, roomId, source]
  );

  // Auto-advance room queue cleanly on track end without duplicate RPC storms across peers
  useEffect(() => {
    setRoomEndedHandler(() => {
      if (!canControlPlayback) return;
      const isAuthoritative =
        source === 'sample' ||
        currentUserId === hostUserId ||
        (!hostOnlineInPresence && roomStateRef.current?.updatedBy === currentUserId);
      if (isAuthoritative) {
        void hostNextTrack();
      }
    });
    return () => setRoomEndedHandler(null);
  }, [
    canControlPlayback,
    currentUserId,
    hostNextTrack,
    hostOnlineInPresence,
    hostUserId,
    setRoomEndedHandler,
    source,
  ]);

  const hostChangeTheme = useCallback(
    async (nextThemeId: LivingRoomThemeId) => {
      if (!canControlPlayback) {
        setSyncError('Only the room host or moderator can switch Living Room themes.');
        return;
      }
      const previousTheme = themeOverride;
      setThemeOverride(nextThemeId);
      setSyncError(null);

      try {
        await updateRoomThemeRpc(roomId, nextThemeId);
        if (source === 'sample') {
          const raw = window.localStorage.getItem(getDemoStateKey(roomId));
          const parsed: DemoStoredSnapshot = raw
            ? (JSON.parse(raw) as DemoStoredSnapshot)
            : {
                state: roomStateRef.current!,
                queueIds: queue.map((q) => q.trackId),
                hostHeartbeatMs: Date.now(),
              };
          parsed.themeId = nextThemeId;
          window.localStorage.setItem(getDemoStateKey(roomId), JSON.stringify(parsed));
          demoChannelRef.current?.postMessage({ type: 'theme_sync', themeId: nextThemeId });
        } else {
          await channelRef.current?.send({
            type: 'broadcast',
            event: 'theme_sync',
            payload: { roomId, themeId: nextThemeId },
          });
        }
      } catch (err) {
        setThemeOverride(previousTheme);
        setSyncError(err instanceof Error ? err.message : 'Unable to switch Living Room theme.');
      }
    },
    [canControlPlayback, queue, roomId, source, themeOverride]
  );

  return {
    roomState,
    queue: displayQueue,
    themeId,
    activeTrack,
    roomClosed,
    syncStatus: effectiveStatus,
    syncError: syncError ?? audioError,
    lastDriftMs,
    resyncFromBackend,
    hostPlay,
    hostPause,
    hostSeek,
    hostChangeTrack,
    hostNextTrack,
    hostPreviousTrack,
    hostAddQueueTrack,
    hostPlayNextQueueItem,
    hostPlayNextTrack,
    hostRemoveQueueItem,
    hostMoveQueueItem,
    hostChangeTheme,
    clearSyncError: () => setSyncError(null),
  };
}
