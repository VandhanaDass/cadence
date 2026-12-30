import { apiRequest, getAccessToken } from '@/lib/apiClient';
import { SAMPLE_PLAYLISTS, SAMPLE_TRACKS } from '@/data/mockUiData';
import { validateAvatarFile } from '@/lib/authValidation';
import { allowDemoMode, isBackendConfigured, isSupabaseConfigured } from '@/lib/env';
import { getSupabaseClient } from '@/lib/supabase';
import { mapSupabaseTrackRow, registerCatalogTracks } from '@/services/musicProvider';
import type { LibraryPlaylist, LibraryStorageMode } from '@/types';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function assertSupabaseTrackUuid(trackId: string, actionLabel: string): void {
  if (!UUID_REGEX.test(trackId)) {
    throw new Error(
      `Only Supabase catalogue tracks can be ${actionLabel} right now (external YouTube tracks are session-only).`
    );
  }
}

const FAV_STORAGE_KEY = 'cadence_demo_favorites_v1';
const SAVED_TRACKS_STORAGE_KEY = 'cadence_demo_saved_tracks_v1';
const PLAYLIST_STORAGE_KEY = 'cadence_demo_playlists_v1';
const DEMO_HISTORY_STORAGE_KEY = 'cadence_demo_history_v1';

export const MAX_PLAYLIST_NAME_LENGTH = 120;
export const MAX_PLAYLIST_DESC_LENGTH = 500;
export const PLAYLIST_COVER_BUCKET = 'playlist-covers';

const ACCENT_PAIRS: Array<[string, string]> = [
  ['#6d28d9', '#0284c7'],
  ['#4338ca', '#a855f7'],
  ['#0369a1', '#7c3aed'],
  ['#7c3aed', '#38bdf8'],
];

export interface PlaylistInput {
  name: string;
  description: string;
  coverUrl?: string | null;
  isPublic: boolean;
}

export interface LibrarySnapshot {
  favoriteIds: string[];
  savedTrackIds: string[];
  recentHistoryIds: string[];
  playlists: LibraryPlaylist[];
  storageMode: LibraryStorageMode;
  userId: string | null;
}

function getDefaultLocalPlaylists(): LibraryPlaylist[] {
  const sampleTrackIds = [
    [SAMPLE_TRACKS[0].id, SAMPLE_TRACKS[2].id, SAMPLE_TRACKS[5].id],
    [SAMPLE_TRACKS[3].id, SAMPLE_TRACKS[0].id],
    [SAMPLE_TRACKS[1].id, SAMPLE_TRACKS[4].id],
  ];

  return SAMPLE_PLAYLISTS.map((pl, idx) => ({
    id: `local-${pl.id}`,
    ownerId: 'local-demo-user',
    creatorName: 'You (Demo)',
    isOwner: true,
    name: pl.name,
    description: pl.description,
    coverUrl: null,
    isPublic: pl.isPublic,
    trackIds: sampleTrackIds[idx] ?? [],
    gradientFrom: pl.gradientFrom,
    gradientTo: pl.gradientTo,
    createdAt: new Date(Date.now() - (idx + 1) * 86400_000).toISOString(),
    updatedAt: new Date().toISOString(),
  }));
}

function readLocalIdList(key: string, defaultValue: string[]): string[] {
  if (typeof window === 'undefined') return defaultValue;
  try {
    const raw = window.localStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return Array.from(new Set(parsed.map(String)));
    }
  } catch {
    // ignore corrupted local storage
  }
  return defaultValue;
}

function writeLocalIdList(key: string, ids: string[]) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(Array.from(new Set(ids))));
  } catch {
    // ignore storage quota errors
  }
}

function readLocalFavorites(): string[] {
  const rawExists =
    typeof window !== 'undefined' ? window.localStorage.getItem(FAV_STORAGE_KEY) : null;
  if (rawExists !== null) {
    return readLocalIdList(FAV_STORAGE_KEY, []);
  }
  const initial = SAMPLE_TRACKS.filter((t) => t.isFavorite).map((t) => t.id);
  writeLocalIdList(FAV_STORAGE_KEY, initial);
  return initial;
}

function readLocalSavedTracks(): string[] {
  const rawExists =
    typeof window !== 'undefined' ? window.localStorage.getItem(SAVED_TRACKS_STORAGE_KEY) : null;
  if (rawExists !== null) {
    return readLocalIdList(SAVED_TRACKS_STORAGE_KEY, []);
  }
  const initial = SAMPLE_TRACKS.slice(0, 4).map((t) => t.id);
  writeLocalIdList(SAVED_TRACKS_STORAGE_KEY, initial);
  return initial;
}

export function readDemoListeningHistory(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(DEMO_HISTORY_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed.map(String);
    }
  } catch {
    // ignore
  }
  return [];
}

export function appendDemoListeningHistory(trackId: string): string[] {
  if (!trackId || typeof window === 'undefined') return [];
  const current = readDemoListeningHistory().filter((id) => id !== trackId);
  const next = [trackId, ...current].slice(0, 25);
  try {
    window.localStorage.setItem(DEMO_HISTORY_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

function readLocalPlaylists(): LibraryPlaylist[] {
  if (typeof window === 'undefined') return getDefaultLocalPlaylists();
  try {
    const raw = window.localStorage.getItem(PLAYLIST_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed as LibraryPlaylist[];
    }
  } catch {
    // ignore
  }
  const defaults = getDefaultLocalPlaylists();
  writeLocalPlaylists(defaults);
  return defaults;
}

function writeLocalPlaylists(list: LibraryPlaylist[]) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PLAYLIST_STORAGE_KEY, JSON.stringify(list));
  } catch {
    // ignore
  }
}

export function isValidOptionalCoverUrl(url: string | null | undefined): boolean {
  if (!url || !url.trim()) return true;
  const trimmed = url.trim();
  if (trimmed.startsWith('/') || trimmed.startsWith('data:image/')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function validatePlaylistInput(input: PlaylistInput): string | null {
  const name = input.name.trim();
  const description = input.description.trim();
  const coverUrl = input.coverUrl?.trim() || null;

  if (!name) return 'Playlist name is required.';
  if (name.length > MAX_PLAYLIST_NAME_LENGTH) {
    return `Playlist name must be ${MAX_PLAYLIST_NAME_LENGTH} characters or fewer.`;
  }
  if (description.length > MAX_PLAYLIST_DESC_LENGTH) {
    return `Description must be ${MAX_PLAYLIST_DESC_LENGTH} characters or fewer.`;
  }
  if (!isValidOptionalCoverUrl(coverUrl)) {
    return 'Cover URL must start with https://, http://, or /.';
  }
  return null;
}

export async function uploadPlaylistCoverImage(
  userId: string | null,
  file: File
): Promise<string> {
  const err = validateAvatarFile(file);
  if (err) throw new Error(err);

  if (isBackendConfigured) {
    const res = await apiRequest<{ coverUrl: string }>('/api/uploads/playlist-cover', {
      method: 'POST',
      headers: { 'Content-Type': file.type },
      body: file,
    });
    return res.coverUrl;
  }

  const supabase = getSupabaseClient();
  if (!supabase || !isSupabaseConfigured || !userId) {
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result ?? ''));
      reader.onerror = () => reject(new Error('Could not read cover image.'));
      reader.readAsDataURL(file);
    });
  }

  const ext = file.type.split('/')[1]?.replace('jpeg', 'jpg') || 'png';
  const safePath = `${userId}/cover-${Date.now()}.${ext}`;
  const { error: uploadError } = await supabase.storage
    .from(PLAYLIST_COVER_BUCKET)
    .upload(safePath, file, {
      cacheControl: '3600',
      contentType: file.type,
      upsert: true,
    });

  if (uploadError) {
    throw new Error(
      uploadError.message.includes('Bucket not found')
        ? 'Playlist cover storage bucket is not provisioned yet. Apply Migration 008 or paste an image URL instead.'
        : uploadError.message
    );
  }

  const { data } = supabase.storage.from(PLAYLIST_COVER_BUCKET).getPublicUrl(safePath);
  return data.publicUrl;
}

async function getAuthenticatedUserId(): Promise<string | null> {
  const supabase = getSupabaseClient();
  if (!supabase) return null;
  try {
    const { data } = await supabase.auth.getUser();
    return data?.user?.id ?? null;
  } catch {
    return null;
  }
}

export async function loadLibrarySnapshot(): Promise<LibrarySnapshot> {
  if (isBackendConfigured) {
    if (!getAccessToken()) {
      return {
        favoriteIds: [],
        savedTrackIds: [],
        recentHistoryIds: [],
        playlists: [],
        storageMode: 'supabase',
        userId: null,
      };
    }
    const [meRes, snap] = await Promise.all([
      apiRequest<{ user: { id: string } }>('/api/auth/me'),
      apiRequest<{
        favoriteIds: string[];
        savedTrackIds: string[];
        recentHistoryIds: string[];
        playlists: LibraryPlaylist[];
      }>('/api/library/snapshot'),
    ]);
    return {
      favoriteIds: snap.favoriteIds,
      savedTrackIds: snap.savedTrackIds,
      recentHistoryIds: snap.recentHistoryIds,
      playlists: snap.playlists,
      storageMode: 'supabase',
      userId: meRes.user.id,
    };
  }

  const supabase = getSupabaseClient();
  const userId = await getAuthenticatedUserId();

  if (supabase && userId) {
    try {
      const [favRes, savedRes, plRes, histRes] = await Promise.all([
        supabase.from('favorites').select('track_id').eq('user_id', userId),
        supabase
          .from('saved_tracks')
          .select('track_id')
          .eq('user_id', userId)
          .order('created_at', { ascending: false }),
        supabase
          .from('playlists')
          .select(
            'id, user_id, name, description, cover_url, is_public, created_at, updated_at, playlist_tracks(track_id, position)'
          )
          .or(`user_id.eq.${userId},is_public.eq.true`)
          .order('updated_at', { ascending: false }),
        supabase
          .from('listening_history')
          .select('track_id')
          .eq('user_id', userId)
          .order('played_at', { ascending: false })
          .limit(25),
      ]);

      if (favRes.error || plRes.error) {
        throw new Error(
          favRes.error?.message || plRes.error?.message || 'Unable to load library from Supabase.'
        );
      }

      const favoriteIds = (favRes.data ?? []).map((row) => String(row.track_id));
      const savedTrackIds =
        !savedRes.error && savedRes.data
          ? savedRes.data.map((row) => String(row.track_id))
          : [];
      const recentHistoryIds =
        !histRes.error && histRes.data
          ? Array.from(new Set(histRes.data.map((row) => String(row.track_id))))
          : [];

      const ownerIds = Array.from(
        new Set((plRes.data ?? []).map((row) => String(row.user_id)))
      );
      const creatorMap = new Map<string, string>();
      if (ownerIds.length > 0) {
        const { data: profileRows } = await supabase
          .from('profiles')
          .select('id, display_name, username')
          .in('id', ownerIds);
        for (const p of profileRows ?? []) {
          const rec = p as Record<string, unknown>;
          creatorMap.set(
            String(rec.id),
            String(rec.display_name || rec.username || 'Listener')
          );
        }
      }

      const playlists: LibraryPlaylist[] = (plRes.data ?? []).map((row, idx) => {
        const [from, to] = ACCENT_PAIRS[idx % ACCENT_PAIRS.length];
        const relTracks = Array.isArray(row.playlist_tracks)
          ? [...(row.playlist_tracks as Array<{ track_id: string; position: number }>)].sort(
              (a, b) => a.position - b.position
            )
          : [];

        const owner = String(row.user_id);
        return {
          id: String(row.id),
          ownerId: owner,
          creatorName:
            owner === userId ? 'You' : creatorMap.get(owner) ?? 'Community Member',
          isOwner: owner === userId,
          name: String(row.name),
          description: String(row.description ?? ''),
          coverUrl: row.cover_url ? String(row.cover_url) : null,
          isPublic: Boolean(row.is_public),
          trackIds: relTracks.map((t) => String(t.track_id)),
          gradientFrom: from,
          gradientTo: to,
          createdAt: String(row.created_at),
          updatedAt: String(row.updated_at),
        };
      });

      const referencedTrackIds = Array.from(
        new Set([
          ...favoriteIds,
          ...savedTrackIds,
          ...recentHistoryIds,
          ...playlists.flatMap((pl) => pl.trackIds),
        ])
      ).filter((id) => UUID_REGEX.test(id));

      if (referencedTrackIds.length > 0) {
        try {
          const tracksQuery = supabase
            .from('tracks')
            .select(
              'id, title, artist_name, artwork_url, audio_url, duration_seconds, genre, source_info, provider, youtube_video_id, embeddable'
            );
          if (tracksQuery && typeof tracksQuery.in === 'function') {
            const { data: hydratedRows, error: hydrateErr } = await tracksQuery.in(
              'id',
              referencedTrackIds
            );
            if (!hydrateErr && Array.isArray(hydratedRows) && hydratedRows.length > 0) {
              registerCatalogTracks(
                hydratedRows.map((row, idx) =>
                  mapSupabaseTrackRow(row as Record<string, unknown>, idx)
                )
              );
            }
          }
        } catch {
          // Non-fatal: base catalogue already loads recent tracks
        }
      }

      return {
        favoriteIds,
        savedTrackIds,
        recentHistoryIds,
        playlists,
        storageMode: 'supabase',
        userId,
      };
    } catch (err) {
      throw err instanceof Error ? err : new Error('Unable to load library from Supabase.');
    }
  }

  if (isSupabaseConfigured || !allowDemoMode) {
    return {
      favoriteIds: [],
      savedTrackIds: [],
      recentHistoryIds: [],
      playlists: [],
      storageMode: 'supabase',
      userId: null,
    };
  }

  return {
    favoriteIds: readLocalFavorites(),
    savedTrackIds: readLocalSavedTracks(),
    recentHistoryIds: readDemoListeningHistory(),
    playlists: readLocalPlaylists(),
    storageMode: 'local',
    userId: null,
  };
}

export async function saveFavoriteToggle(
  trackId: string,
  currentlyFavorite: boolean,
  mode: LibraryStorageMode,
  userId: string | null
): Promise<string[]> {
  if (isBackendConfigured && mode === 'supabase' && userId) {
    assertSupabaseTrackUuid(trackId, 'favourited');
    if (currentlyFavorite) {
      await apiRequest(`/api/library/favorites/${encodeURIComponent(trackId)}`, { method: 'DELETE' });
    } else {
      await apiRequest(`/api/library/favorites/${encodeURIComponent(trackId)}`, { method: 'POST' });
    }
    const snap = await apiRequest<{ favoriteIds: string[] }>('/api/library/snapshot');
    return snap.favoriteIds;
  }

  const supabase = getSupabaseClient();
  if (mode === 'supabase' && supabase && userId) {
    assertSupabaseTrackUuid(trackId, 'favourited in Supabase');
    if (currentlyFavorite) {
      const { error } = await supabase
        .from('favorites')
        .delete()
        .eq('user_id', userId)
        .eq('track_id', trackId);
      if (error) throw new Error(error.message);
    } else {
      const { error } = await supabase
        .from('favorites')
        .upsert({ user_id: userId, track_id: trackId }, { onConflict: 'user_id,track_id' });
      if (error) throw new Error(error.message);
    }
    const { data, error: fetchErr } = await supabase
      .from('favorites')
      .select('track_id')
      .eq('user_id', userId);
    if (fetchErr) throw new Error(fetchErr.message);
    return (data ?? []).map((r) => String(r.track_id));
  }

  const existing = readLocalFavorites();
  const next = currentlyFavorite
    ? existing.filter((id) => id !== trackId)
    : Array.from(new Set([trackId, ...existing]));
  writeLocalIdList(FAV_STORAGE_KEY, next);
  return next;
}

export async function saveSavedTrackToggle(
  trackId: string,
  currentlySaved: boolean,
  mode: LibraryStorageMode,
  userId: string | null
): Promise<string[]> {
  if (isBackendConfigured && mode === 'supabase' && userId) {
    assertSupabaseTrackUuid(trackId, 'saved to your library');
    if (currentlySaved) {
      await apiRequest(`/api/library/saved/${encodeURIComponent(trackId)}`, { method: 'DELETE' });
    } else {
      await apiRequest(`/api/library/saved/${encodeURIComponent(trackId)}`, { method: 'POST' });
    }
    const snap = await apiRequest<{ savedTrackIds: string[] }>('/api/library/snapshot');
    return snap.savedTrackIds;
  }

  const supabase = getSupabaseClient();
  if (mode === 'supabase' && supabase && userId) {
    assertSupabaseTrackUuid(trackId, 'saved to your Supabase library');
    if (currentlySaved) {
      const { error } = await supabase
        .from('saved_tracks')
        .delete()
        .eq('user_id', userId)
        .eq('track_id', trackId);
      if (error) {
        throw new Error(
          error.message.includes('saved_tracks')
            ? 'Saved tracks table is missing in Supabase. Run Migration 008 (20261210_008_library_saved_tracks_and_playlist_rpcs.sql) in the SQL Editor.'
            : error.message
        );
      }
    } else {
      const { error } = await supabase
        .from('saved_tracks')
        .upsert({ user_id: userId, track_id: trackId }, { onConflict: 'user_id,track_id' });
      if (error) {
        throw new Error(
          error.message.includes('saved_tracks')
            ? 'Saved tracks table is missing in Supabase. Run Migration 008 (20261210_008_library_saved_tracks_and_playlist_rpcs.sql) in the SQL Editor.'
            : error.message
        );
      }
    }
    const { data, error: fetchErr } = await supabase
      .from('saved_tracks')
      .select('track_id')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });
    if (fetchErr) throw new Error(fetchErr.message);
    return (data ?? []).map((r) => String(r.track_id));
  }

  const existing = readLocalSavedTracks();
  const next = currentlySaved
    ? existing.filter((id) => id !== trackId)
    : Array.from(new Set([trackId, ...existing]));
  writeLocalIdList(SAVED_TRACKS_STORAGE_KEY, next);
  return next;
}

export async function createPlaylistRecord(
  input: PlaylistInput,
  mode: LibraryStorageMode,
  userId: string | null
): Promise<LibraryPlaylist> {
  const validationErr = validatePlaylistInput(input);
  if (validationErr) throw new Error(validationErr);

  const name = input.name.trim();
  const description = input.description.trim();
  const coverUrl = input.coverUrl?.trim() || null;

  if (isBackendConfigured && mode === 'supabase' && userId) {
    const res = await apiRequest<{ playlist: LibraryPlaylist }>('/api/playlists', {
      method: 'POST',
      body: { name, description, coverUrl, isPublic: input.isPublic },
    });
    return res.playlist;
  }

  const supabase = getSupabaseClient();
  if (mode === 'supabase' && supabase && userId) {
    const { data, error } = await supabase
      .from('playlists')
      .insert({
        user_id: userId,
        name,
        description,
        cover_url: coverUrl,
        is_public: input.isPublic,
      })
      .select()
      .single();

    if (error || !data) throw new Error(error?.message || 'Failed to create playlist.');
    const [from, to] = ACCENT_PAIRS[0];
    return {
      id: String(data.id),
      ownerId: userId,
      creatorName: 'You',
      isOwner: true,
      name: String(data.name),
      description: String(data.description ?? ''),
      coverUrl: data.cover_url ? String(data.cover_url) : null,
      isPublic: Boolean(data.is_public),
      trackIds: [],
      gradientFrom: from,
      gradientTo: to,
      createdAt: String(data.created_at),
      updatedAt: String(data.updated_at),
    };
  }

  const existing = readLocalPlaylists();
  const [from, to] = ACCENT_PAIRS[existing.length % ACCENT_PAIRS.length];
  const now = new Date().toISOString();
  const created: LibraryPlaylist = {
    id: crypto.randomUUID(),
    ownerId: 'local-demo-user',
    creatorName: 'You (Demo)',
    isOwner: true,
    name,
    description,
    coverUrl,
    isPublic: input.isPublic,
    trackIds: [],
    gradientFrom: from,
    gradientTo: to,
    createdAt: now,
    updatedAt: now,
  };
  writeLocalPlaylists([created, ...existing]);
  return created;
}

export async function updatePlaylistRecord(
  playlistId: string,
  input: PlaylistInput,
  mode: LibraryStorageMode,
  userId: string | null
): Promise<void> {
  const validationErr = validatePlaylistInput(input);
  if (validationErr) throw new Error(validationErr);

  const name = input.name.trim();
  const description = input.description.trim();
  const coverUrl = input.coverUrl?.trim() || null;

  if (isBackendConfigured && mode === 'supabase' && userId) {
    await apiRequest(`/api/playlists/${encodeURIComponent(playlistId)}`, {
      method: 'PATCH',
      body: { name, description, coverUrl, isPublic: input.isPublic },
    });
    return;
  }

  const supabase = getSupabaseClient();
  if (mode === 'supabase' && supabase && userId) {
    const { error } = await supabase
      .from('playlists')
      .update({
        name,
        description,
        cover_url: coverUrl,
        is_public: input.isPublic,
      })
      .eq('id', playlistId)
      .eq('user_id', userId);
    if (error) throw new Error(error.message);
    return;
  }

  const existing = readLocalPlaylists();
  const updated = existing.map((pl) =>
    pl.id === playlistId && pl.isOwner
      ? {
          ...pl,
          name,
          description,
          coverUrl,
          isPublic: input.isPublic,
          updatedAt: new Date().toISOString(),
        }
      : pl
  );
  writeLocalPlaylists(updated);
}

export async function deletePlaylistRecord(
  playlistId: string,
  mode: LibraryStorageMode,
  userId: string | null
): Promise<void> {
  if (isBackendConfigured && mode === 'supabase' && userId) {
    await apiRequest(`/api/playlists/${encodeURIComponent(playlistId)}`, {
      method: 'DELETE',
    });
    return;
  }

  const supabase = getSupabaseClient();
  if (mode === 'supabase' && supabase && userId) {
    const { error } = await supabase
      .from('playlists')
      .delete()
      .eq('id', playlistId)
      .eq('user_id', userId);
    if (error) throw new Error(error.message);
    return;
  }

  const existing = readLocalPlaylists();
  writeLocalPlaylists(existing.filter((pl) => !(pl.id === playlistId && pl.isOwner)));
}

export async function addTrackToPlaylistRecord(
  playlistId: string,
  trackId: string,
  currentTrackIds: string[],
  mode: LibraryStorageMode
): Promise<string[]> {
  if (currentTrackIds.includes(trackId)) {
    return currentTrackIds;
  }

  if (isBackendConfigured && mode === 'supabase') {
    assertSupabaseTrackUuid(trackId, 'added to a playlist');
    const res = await apiRequest<{ playlist: LibraryPlaylist }>(
      `/api/playlists/${encodeURIComponent(playlistId)}/tracks`,
      { method: 'POST', body: { trackId } }
    );
    return res.playlist.trackIds;
  }

  const supabase = getSupabaseClient();
  if (mode === 'supabase' && supabase) {
    assertSupabaseTrackUuid(trackId, 'added to a Supabase playlist');
    const { data: rpcTracks, error: rpcErr } = await supabase.rpc('add_playlist_track', {
      p_playlist_id: playlistId,
      p_track_id: trackId,
    });
    if (!rpcErr && Array.isArray(rpcTracks)) {
      return rpcTracks.map(String);
    }
    if (rpcErr && !rpcErr.message.includes('add_playlist_track')) {
      throw new Error(rpcErr.message);
    }

    const { error } = await supabase.from('playlist_tracks').insert({
      playlist_id: playlistId,
      track_id: trackId,
      position: currentTrackIds.length,
    });
    if (error) throw new Error(error.message);
    return [...currentTrackIds, trackId];
  }

  const nextTrackIds = [...currentTrackIds, trackId];
  const existing = readLocalPlaylists();
  const target = existing.find((pl) => pl.id === playlistId);
  if (target && !target.isOwner) {
    throw new Error('Only the playlist owner can modify tracks in this playlist.');
  }
  writeLocalPlaylists(
    existing.map((pl) =>
      pl.id === playlistId && pl.isOwner
        ? { ...pl, trackIds: nextTrackIds, updatedAt: new Date().toISOString() }
        : pl
    )
  );
  return nextTrackIds;
}

export async function removeTrackFromPlaylistRecord(
  playlistId: string,
  trackId: string,
  currentTrackIds: string[],
  mode: LibraryStorageMode
): Promise<string[]> {
  if (isBackendConfigured && mode === 'supabase') {
    const res = await apiRequest<{ playlist: LibraryPlaylist }>(
      `/api/playlists/${encodeURIComponent(playlistId)}/tracks/${encodeURIComponent(trackId)}`,
      { method: 'DELETE' }
    );
    return res.playlist.trackIds;
  }

  const supabase = getSupabaseClient();
  if (mode === 'supabase' && supabase) {
    const { data: rpcTracks, error: rpcErr } = await supabase.rpc('remove_playlist_track', {
      p_playlist_id: playlistId,
      p_track_id: trackId,
    });
    if (!rpcErr && Array.isArray(rpcTracks)) {
      return rpcTracks.map(String);
    }
    if (rpcErr && !rpcErr.message.includes('remove_playlist_track')) {
      throw new Error(rpcErr.message);
    }

    const { error } = await supabase
      .from('playlist_tracks')
      .delete()
      .eq('playlist_id', playlistId)
      .eq('track_id', trackId);
    if (error) throw new Error(error.message);
    return currentTrackIds.filter((id) => id !== trackId);
  }

  const nextTrackIds = currentTrackIds.filter((id) => id !== trackId);
  const existing = readLocalPlaylists();
  const target = existing.find((pl) => pl.id === playlistId);
  if (target && !target.isOwner) {
    throw new Error('Only the playlist owner can modify tracks in this playlist.');
  }
  writeLocalPlaylists(
    existing.map((pl) =>
      pl.id === playlistId && pl.isOwner
        ? { ...pl, trackIds: nextTrackIds, updatedAt: new Date().toISOString() }
        : pl
    )
  );
  return nextTrackIds;
}

export async function reorderPlaylistTracksRecord(
  playlistId: string,
  orderedTrackIds: string[],
  mode: LibraryStorageMode
): Promise<void> {
  if (isBackendConfigured && mode === 'supabase') {
    await apiRequest(`/api/playlists/${encodeURIComponent(playlistId)}/tracks/reorder`, {
      method: 'PUT',
      body: { orderedTrackIds },
    });
    return;
  }

  const supabase = getSupabaseClient();
  if (mode === 'supabase' && supabase) {
    const { error: rpcErr } = await supabase.rpc('reorder_playlist_tracks', {
      p_playlist_id: playlistId,
      p_ordered_track_ids: orderedTrackIds,
    });
    if (!rpcErr) return;
    if (!rpcErr.message.includes('reorder_playlist_tracks')) {
      throw new Error(rpcErr.message);
    }

    const results = await Promise.all(
      orderedTrackIds.map((trackId, position) =>
        supabase
          .from('playlist_tracks')
          .update({ position })
          .eq('playlist_id', playlistId)
          .eq('track_id', trackId)
      )
    );
    const failed = results.find((r) => r.error);
    if (failed?.error) throw new Error(failed.error.message);
    return;
  }

  const existing = readLocalPlaylists();
  const target = existing.find((pl) => pl.id === playlistId);
  if (target && !target.isOwner) {
    throw new Error('Only the playlist owner can modify tracks in this playlist.');
  }
  writeLocalPlaylists(
    existing.map((pl) =>
      pl.id === playlistId && pl.isOwner
        ? { ...pl, trackIds: orderedTrackIds, updatedAt: new Date().toISOString() }
        : pl
    )
  );
}
