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
import { useToast } from '@/components/feedback/ToastProvider';
import { useAuth } from '@/context/AuthContext';
import { isSupabaseConfigured } from '@/lib/env';
import {
  addTrackToPlaylistRecord,
  createPlaylistRecord,
  deletePlaylistRecord,
  loadLibrarySnapshot,
  removeTrackFromPlaylistRecord,
  reorderPlaylistTracksRecord,
  saveFavoriteToggle,
  saveSavedTrackToggle,
  updatePlaylistRecord,
  type PlaylistInput,
} from '@/services/libraryService';
import { registerCatalogTracks } from '@/services/musicProvider';
import { ensureTrackUuidInSupabase, isUuidString } from '@/services/roomSyncService';
import type { LibraryPlaylist, LibraryStorageMode, PlayerTrack } from '@/types';

interface LibraryContextValue {
  favoriteIds: Set<string>;
  savedTrackIds: Set<string>;
  recentHistoryIds: string[];
  playlists: LibraryPlaylist[];
  storageMode: LibraryStorageMode;
  isLoading: boolean;
  error: string | null;
  isFavorite: (trackId: string) => boolean;
  isSavedTrack: (trackId: string) => boolean;
  toggleFavorite: (trackId: string, track?: PlayerTrack) => Promise<void>;
  toggleSavedTrack: (trackId: string, track?: PlayerTrack) => Promise<void>;
  createPlaylist: (input: PlaylistInput) => Promise<LibraryPlaylist>;
  updatePlaylist: (playlistId: string, input: PlaylistInput) => Promise<void>;
  deletePlaylist: (playlistId: string) => Promise<void>;
  addTrackToPlaylist: (playlistId: string, trackId: string, track?: PlayerTrack) => Promise<void>;
  removeTrackFromPlaylist: (playlistId: string, trackId: string) => Promise<void>;
  moveTrackInPlaylist: (playlistId: string, fromIndex: number, direction: 'up' | 'down') => Promise<void>;
  refreshLibrary: () => Promise<void>;
  clearError: () => void;
}

const LibraryContext = createContext<LibraryContextValue | null>(null);

export function LibraryProvider({ children }: { children: ReactNode }) {
  const { pushToast } = useToast();
  const { authStatus, user: authUser } = useAuth();
  const authUserId = authUser?.id ?? null;

  const [favoriteIdList, setFavoriteIdList] = useState<string[]>([]);
  const [savedTrackIdList, setSavedTrackIdList] = useState<string[]>([]);
  const [ytToUuidMap, setYtToUuidMap] = useState<Record<string, string>>({});
  const [recentHistoryIds, setRecentHistoryIds] = useState<string[]>([]);
  const [playlists, setPlaylists] = useState<LibraryPlaylist[]>([]);
  const playlistsRef = useRef<LibraryPlaylist[]>([]);
  const [storageMode, setStorageMode] = useState<LibraryStorageMode>('local');

  const commitPlaylists = useCallback(
    (updater: LibraryPlaylist[] | ((prev: LibraryPlaylist[]) => LibraryPlaylist[])) => {
      const next =
        typeof updater === 'function' ? updater(playlistsRef.current) : updater;
      playlistsRef.current = next;
      setPlaylists(next);
    },
    []
  );
  const [userId, setUserId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refreshLibrary = useCallback(async () => {
    if (authStatus === 'loading') {
      setIsLoading(true);
      return;
    }
    if (isSupabaseConfigured && authStatus === 'signed_out') {
      setFavoriteIdList([]);
      setSavedTrackIdList([]);
      setRecentHistoryIds([]);
      commitPlaylists([]);
      setStorageMode('supabase');
      setUserId(null);
      setError(null);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setError(null);
    try {
      const snapshot = await loadLibrarySnapshot();
      setFavoriteIdList(snapshot.favoriteIds);
      setSavedTrackIdList(snapshot.savedTrackIds);
      setRecentHistoryIds(snapshot.recentHistoryIds);
      commitPlaylists(snapshot.playlists);
      setStorageMode(snapshot.storageMode);
      setUserId(snapshot.userId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load library.');
    } finally {
      setIsLoading(false);
    }
  }, [authStatus, commitPlaylists]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void refreshLibrary();
    }, 0);
    return () => clearTimeout(timer);
  }, [authUserId, refreshLibrary]);

  useEffect(() => {
    const handleHistoryUpdate = (event: Event) => {
      const detail = (event as CustomEvent<{ trackId?: string }>).detail;
      const trackId = detail?.trackId;
      if (!trackId) return;
      setRecentHistoryIds((prev) =>
        [trackId, ...prev.filter((id) => id !== trackId)].slice(0, 25)
      );
    };

    window.addEventListener('cadence:history-updated', handleHistoryUpdate);
    return () => {
      window.removeEventListener('cadence:history-updated', handleHistoryUpdate);
    };
  }, []);

  const favoriteIds = useMemo(() => new Set(favoriteIdList), [favoriteIdList]);
  const savedTrackIds = useMemo(() => new Set(savedTrackIdList), [savedTrackIdList]);

  const resolveLookupId = useCallback(
    (trackId: string) => ytToUuidMap[trackId] ?? trackId,
    [ytToUuidMap]
  );

  const resolvePersistTrackId = useCallback(
    async (trackId: string, track?: PlayerTrack): Promise<string> => {
      const mapped = ytToUuidMap[trackId];
      if (mapped) return mapped;
      if (
        storageMode === 'supabase' &&
        !isUuidString(trackId) &&
        track &&
        (track.provider === 'youtube' || track.youtubeVideoId || trackId.startsWith('yt:'))
      ) {
        const uuid = await ensureTrackUuidInSupabase(track);
        setYtToUuidMap((prev) => ({ ...prev, [trackId]: uuid }));
        registerCatalogTracks([{ ...track, id: uuid }]);
        return uuid;
      }
      return trackId;
    },
    [storageMode, ytToUuidMap]
  );

  const isFavorite = useCallback(
    (trackId: string) => favoriteIds.has(trackId) || favoriteIds.has(resolveLookupId(trackId)),
    [favoriteIds, resolveLookupId]
  );

  const isSavedTrack = useCallback(
    (trackId: string) => savedTrackIds.has(trackId) || savedTrackIds.has(resolveLookupId(trackId)),
    [resolveLookupId, savedTrackIds]
  );

  const toggleFavorite = useCallback(
    async (trackId: string, track?: PlayerTrack) => {
      setError(null);
      if (storageMode === 'supabase' && !userId) {
        const msg = 'Sign in with your Cadence account to save favourites.';
        setError(msg);
        pushToast({ title: 'Sign in required', description: msg, tone: 'error' });
        return;
      }
      const previous = favoriteIdList;
      try {
        const persistedId = await resolvePersistTrackId(trackId, track);
        const currently = previous.includes(persistedId);
        const optimistic = currently
          ? previous.filter((id) => id !== persistedId)
          : Array.from(new Set([persistedId, ...previous]));

        setFavoriteIdList(optimistic);

        const nextIds = await saveFavoriteToggle(persistedId, currently, storageMode, userId);
        setFavoriteIdList(nextIds);
        pushToast({
          title: currently ? 'Removed from Favourites' : 'Added to Favourites',
          tone: 'success',
          durationMs: 2000,
        });
      } catch (err) {
        // Revert optimistic update cleanly so we never falsely indicate a save succeeded
        setFavoriteIdList(previous);
        const msg = err instanceof Error ? err.message : 'Could not update favourite.';
        setError(msg);
        pushToast({ title: 'Favourite update failed', description: msg, tone: 'error' });
      }
    },
    [favoriteIdList, pushToast, resolvePersistTrackId, storageMode, userId]
  );

  const toggleSavedTrack = useCallback(
    async (trackId: string, track?: PlayerTrack) => {
      setError(null);
      if (storageMode === 'supabase' && !userId) {
        const msg = 'Sign in with your Cadence account to save tracks.';
        setError(msg);
        pushToast({ title: 'Sign in required', description: msg, tone: 'error' });
        return;
      }
      const previous = savedTrackIdList;
      try {
        const persistedId = await resolvePersistTrackId(trackId, track);
        const currently = previous.includes(persistedId);
        const optimistic = currently
          ? previous.filter((id) => id !== persistedId)
          : Array.from(new Set([persistedId, ...previous]));

        setSavedTrackIdList(optimistic);

        const nextIds = await saveSavedTrackToggle(persistedId, currently, storageMode, userId);
        setSavedTrackIdList(nextIds);
        pushToast({
          title: currently ? 'Removed from Library' : 'Saved to Library',
          tone: 'success',
          durationMs: 2200,
        });
      } catch (err) {
        setSavedTrackIdList(previous);
        const msg = err instanceof Error ? err.message : 'Could not update saved library.';
        setError(msg);
        pushToast({ title: 'Library update failed', description: msg, tone: 'error' });
      }
    },
    [pushToast, resolvePersistTrackId, savedTrackIdList, storageMode, userId]
  );

  const createPlaylist = useCallback(
    async (input: PlaylistInput) => {
      setError(null);
      const created = await createPlaylistRecord(input, storageMode, userId);
      commitPlaylists((prev) => [created, ...prev]);
      pushToast({
        title: 'Playlist created',
        description:
          storageMode === 'supabase'
            ? `"${created.name}" saved to Supabase.`
            : `"${created.name}" saved locally in Demo Mode.`,
        tone: 'success',
      });
      return created;
    },
    [commitPlaylists, pushToast, storageMode, userId]
  );

  const updatePlaylist = useCallback(
    async (playlistId: string, input: PlaylistInput) => {
      setError(null);
      await updatePlaylistRecord(playlistId, input, storageMode, userId);
      commitPlaylists((prev) =>
        prev.map((pl) =>
          pl.id === playlistId
            ? {
                ...pl,
                name: input.name.trim(),
                description: input.description.trim(),
                coverUrl: input.coverUrl?.trim() || null,
                isPublic: input.isPublic,
                updatedAt: new Date().toISOString(),
              }
            : pl
        )
      );
      pushToast({ title: 'Playlist updated', tone: 'success' });
    },
    [commitPlaylists, pushToast, storageMode, userId]
  );

  const deletePlaylist = useCallback(
    async (playlistId: string) => {
      setError(null);
      await deletePlaylistRecord(playlistId, storageMode, userId);
      commitPlaylists((prev) => prev.filter((pl) => pl.id !== playlistId));
      pushToast({ title: 'Playlist deleted', tone: 'info' });
    },
    [commitPlaylists, pushToast, storageMode, userId]
  );

  const addTrackToPlaylist = useCallback(
    async (playlistId: string, trackId: string, track?: PlayerTrack) => {
      setError(null);
      const target = playlistsRef.current.find((pl) => pl.id === playlistId);
      if (!target) throw new Error('Playlist not found.');
      if (!target.isOwner) {
        throw new Error('Only the playlist owner can add tracks to this playlist.');
      }
      const previousTrackIds = target.trackIds;
      try {
        const persistedId = await resolvePersistTrackId(trackId, track);
        if (previousTrackIds.includes(persistedId)) {
          pushToast({ title: 'Already in playlist', tone: 'info', durationMs: 2000 });
          return;
        }
        const optimisticTrackIds = [...previousTrackIds, persistedId];
        commitPlaylists((prev) =>
          prev.map((pl) =>
            pl.id === playlistId
              ? { ...pl, trackIds: optimisticTrackIds, updatedAt: new Date().toISOString() }
              : pl
          )
        );
        const nextTrackIds = await addTrackToPlaylistRecord(
          playlistId,
          persistedId,
          previousTrackIds,
          storageMode
        );
        commitPlaylists((prev) =>
          prev.map((pl) =>
            pl.id === playlistId
              ? { ...pl, trackIds: nextTrackIds, updatedAt: new Date().toISOString() }
              : pl
          )
        );
        pushToast({ title: `Added to "${target.name}"`, tone: 'success', durationMs: 2200 });
      } catch (err) {
        commitPlaylists((prev) =>
          prev.map((pl) =>
            pl.id === playlistId ? { ...pl, trackIds: previousTrackIds } : pl
          )
        );
        const msg = err instanceof Error ? err.message : 'Failed to add track.';
        setError(msg);
        pushToast({ title: 'Could not add track', description: msg, tone: 'error' });
      }
    },
    [commitPlaylists, pushToast, resolvePersistTrackId, storageMode]
  );

  const removeTrackFromPlaylist = useCallback(
    async (playlistId: string, trackId: string) => {
      setError(null);
      const target = playlistsRef.current.find((pl) => pl.id === playlistId);
      if (!target) throw new Error('Playlist not found.');
      if (!target.isOwner) {
        throw new Error('Only the playlist owner can remove tracks from this playlist.');
      }
      const nextTrackIds = await removeTrackFromPlaylistRecord(
        playlistId,
        trackId,
        target.trackIds,
        storageMode
      );
      commitPlaylists((prev) =>
        prev.map((pl) =>
          pl.id === playlistId
            ? { ...pl, trackIds: nextTrackIds, updatedAt: new Date().toISOString() }
            : pl
        )
      );
      pushToast({ title: 'Track removed from playlist', tone: 'info', durationMs: 2200 });
    },
    [commitPlaylists, pushToast, storageMode]
  );

  const moveTrackInPlaylist = useCallback(
    async (playlistId: string, fromIndex: number, direction: 'up' | 'down') => {
      setError(null);
      const target = playlistsRef.current.find((pl) => pl.id === playlistId);
      if (!target) return;
      if (!target.isOwner) {
        throw new Error('Only the playlist owner can reorder tracks in this playlist.');
      }
      const toIndex = direction === 'up' ? fromIndex - 1 : fromIndex + 1;
      if (toIndex < 0 || toIndex >= target.trackIds.length) return;

      const reordered = [...target.trackIds];
      const [moved] = reordered.splice(fromIndex, 1);
      reordered.splice(toIndex, 0, moved);

      await reorderPlaylistTracksRecord(playlistId, reordered, storageMode);
      commitPlaylists((prev) =>
        prev.map((pl) =>
          pl.id === playlistId
            ? { ...pl, trackIds: reordered, updatedAt: new Date().toISOString() }
            : pl
        )
      );
    },
    [commitPlaylists, storageMode]
  );

  const clearError = useCallback(() => setError(null), []);

  const value: LibraryContextValue = {
    favoriteIds,
    savedTrackIds,
    recentHistoryIds,
    playlists,
    storageMode,
    isLoading,
    error,
    isFavorite,
    isSavedTrack,
    toggleFavorite,
    toggleSavedTrack,
    createPlaylist,
    updatePlaylist,
    deletePlaylist,
    addTrackToPlaylist,
    removeTrackFromPlaylist,
    moveTrackInPlaylist,
    refreshLibrary,
    clearError,
  };

  return <LibraryContext.Provider value={value}>{children}</LibraryContext.Provider>;
}

export function useLibrary(): LibraryContextValue {
  const ctx = useContext(LibraryContext);
  if (!ctx) {
    throw new Error('useLibrary must be used inside a LibraryProvider');
  }
  return ctx;
}
