import { pathToFileURL } from 'node:url';
import dotenv from 'dotenv';
import type { Db } from 'mongodb';
import { closeDatabase, connectDatabase } from '../database/mongo.js';
import {
  DEFAULT_USER_SETTINGS,
  type LibraryItemDoc,
  type ListeningHistoryDoc,
  type NotificationDoc,
  type PlaylistDoc,
  type RoomDedicationDoc,
  type RoomDoc,
  type RoomMessageDoc,
  type TrackDoc,
  type UserDoc,
  type WatchPartyDoc,
} from '../models/schemas.js';

dotenv.config();

export interface MigrationCounts {
  users: number;
  tracks: number;
  libraryItems: number;
  listeningHistory: number;
  playlists: number;
  rooms: number;
  messages: number;
  dedications: number;
  notifications: number;
  watchParties: number;
  skipped: Array<{ table: string; id: string; reason: string }>;
}

export interface MigrationOptions {
  supabaseUrl?: string;
  supabaseServiceRoleKey?: string;
  mongoUri?: string;
  mongoDbName?: string;
  dbOverride?: Db;
  fetchTableOverride?: (table: string) => Promise<Array<Record<string, unknown>>>;
}

async function fetchSupabaseTable(
  supabaseUrl: string,
  serviceKey: string,
  table: string
): Promise<Array<Record<string, unknown>>> {
  const rows: Array<Record<string, unknown>> = [];
  const pageSize = 1000;
  let offset = 0;

  while (true) {
    const url = `${supabaseUrl.replace(/\/$/, '')}/rest/v1/${table}?select=*&limit=${pageSize}&offset=${offset}`;
    const res = await fetch(url, {
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        Accept: 'application/json',
      },
    });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw new Error(`Failed to fetch Supabase table "${table}" (${res.status}): ${body}`);
    }
    const batch = (await res.json()) as Array<Record<string, unknown>>;
    rows.push(...batch);
    if (batch.length < pageSize) break;
    offset += pageSize;
  }

  return rows;
}

export async function runSupabaseToMongoMigration(
  options: MigrationOptions = {}
): Promise<MigrationCounts> {
  const supabaseUrl = options.supabaseUrl ?? process.env.SUPABASE_URL?.trim();
  const serviceKey = options.supabaseServiceRoleKey ?? process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  const mongoUri = options.mongoUri ?? process.env.MONGODB_URI?.trim();
  const mongoDbName = options.mongoDbName ?? process.env.MONGODB_DB_NAME?.trim() ?? 'cadence';

  if (!options.fetchTableOverride && (!supabaseUrl || !serviceKey)) {
    throw new Error(
      'Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY. Cannot export live Supabase tables.'
    );
  }
  if (!options.dbOverride && !mongoUri) {
    throw new Error('Missing MONGODB_URI. Cannot connect to target MongoDB cluster.');
  }

  const fetchTable =
    options.fetchTableOverride ??
    ((table: string) => fetchSupabaseTable(supabaseUrl!, serviceKey!, table));

  const db = options.dbOverride ?? (await connectDatabase(mongoUri!, mongoDbName));
  const shouldClose = !options.dbOverride;

  const counts: MigrationCounts = {
    users: 0,
    tracks: 0,
    libraryItems: 0,
    listeningHistory: 0,
    playlists: 0,
    rooms: 0,
    messages: 0,
    dedications: 0,
    notifications: 0,
    watchParties: 0,
    skipped: [],
  };

  try {
    const [
      profiles,
      userSettings,
      tracks,
      favorites,
      savedTracks,
      history,
      playlists,
      playlistTracks,
      rooms,
      roomMembers,
      roomStates,
      roomQueue,
      messages,
      dedications,
      notifications,
      watchParties,
    ] = await Promise.all([
      fetchTable('profiles'),
      fetchTable('user_settings'),
      fetchTable('tracks'),
      fetchTable('favorites'),
      fetchTable('saved_tracks'),
      fetchTable('listening_history'),
      fetchTable('playlists'),
      fetchTable('playlist_tracks'),
      fetchTable('rooms'),
      fetchTable('room_members'),
      fetchTable('room_state'),
      fetchTable('room_queue'),
      fetchTable('messages'),
      fetchTable('dedications'),
      fetchTable('notifications'),
      fetchTable('watch_parties'),
    ]);

    const settingsByUser = new Map<string, Record<string, unknown>>();
    for (const s of userSettings) {
      if (s.user_id) settingsByUser.set(String(s.user_id), s);
    }

    const usersCol = db.collection<UserDoc>('users');
    for (const p of profiles) {
      const id = String(p.id ?? '');
      const username = String(p.username ?? '').trim().toLowerCase();
      if (!id || !username) {
        counts.skipped.push({ table: 'profiles', id: id || 'unknown', reason: 'Missing id or username' });
        continue;
      }
      const s = settingsByUser.get(id);
      const email = String(p.email ?? `${username}@migrated.cadence.local`).toLowerCase();
      const now = new Date().toISOString();

      await usersCol.updateOne(
        { _id: id },
        {
          $setOnInsert: {
            _id: id,
            email,
            emailNormalized: email,
            usernameNormalized: username,
            // Password hashes from auth.users are never blindly copied; user must reset password on first login.
            passwordHash: '',
            refreshTokens: [],
            passwordResetToken: null,
            createdAt: String(p.created_at ?? now),
          },
          $set: {
            profile: {
              username,
              displayName: String(p.display_name ?? username),
              avatarUrl: p.avatar_url ? String(p.avatar_url) : null,
              bio: String(p.bio ?? ''),
              onboardingCompleted: Boolean(p.onboarding_completed),
              favoriteGenres: Array.isArray(p.favorite_genres)
                ? p.favorite_genres.map(String)
                : [],
            },
            settings: {
              ...DEFAULT_USER_SETTINGS,
              privateRoomsDefault: Boolean(s?.private_rooms_default ?? true),
              showListeningActivity: Boolean(s?.show_listening_activity ?? true),
              allowFriendRequests: Boolean(s?.allow_friend_requests ?? true),
              allowRoomInvites: Boolean(s?.allow_room_invites ?? true),
              joinNotifications: Boolean(s?.join_notifications ?? true),
              reactionSounds: Boolean(s?.reaction_sounds ?? false),
            },
            updatedAt: now,
          },
        },
        { upsert: true }
      );
      counts.users += 1;
    }

    const tracksCol = db.collection<TrackDoc>('tracks');
    for (const t of tracks) {
      const id = String(t.id ?? '');
      if (!id || !t.title) {
        counts.skipped.push({ table: 'tracks', id: id || 'unknown', reason: 'Missing id or title' });
        continue;
      }
      const now = new Date().toISOString();
      await tracksCol.updateOne(
        { _id: id },
        {
          $set: {
            _id: id,
            title: String(t.title),
            artistName: String(t.artist_name ?? 'Unknown Artist'),
            album: String(t.album ?? 'Catalogue'),
            genre: String(t.genre ?? 'Music'),
            durationSeconds: Number(t.duration_seconds ?? 0),
            bpm: Number(t.bpm ?? 100),
            artworkUrl: t.artwork_url ? String(t.artwork_url) : null,
            audioUrl: String(t.audio_url ?? ''),
            gradientFrom: '#1E1B4B',
            gradientTo: '#F59E0B',
            sourceNote: String(t.source_info ?? 'Migrated from Supabase'),
            provider: t.provider === 'youtube' || t.youtube_video_id ? 'youtube' : 'html5',
            youtubeVideoId: t.youtube_video_id ? String(t.youtube_video_id) : null,
            youtubeUrl: t.youtube_video_id
              ? `https://www.youtube.com/watch?v=${String(t.youtube_video_id)}`
              : null,
            embeddable: t.embeddable !== undefined ? Boolean(t.embeddable) : true,
            createdAt: String(t.created_at ?? now),
            updatedAt: now,
          },
        },
        { upsert: true }
      );
      counts.tracks += 1;
    }

    const libCol = db.collection<LibraryItemDoc>('library_items');
    for (const [kind, list] of [
      ['favorite', favorites] as const,
      ['saved', savedTracks] as const,
    ]) {
      for (const row of list) {
        const userId = String(row.user_id ?? '');
        const trackId = String(row.track_id ?? '');
        if (!userId || !trackId) continue;
        await libCol.updateOne(
          { userId, trackId, kind },
          {
            $setOnInsert: {
              _id: `${kind}:${userId}:${trackId}`,
              userId,
              trackId,
              kind,
              createdAt: String(row.created_at ?? new Date().toISOString()),
            },
          },
          { upsert: true }
        );
        counts.libraryItems += 1;
      }
    }

    const histCol = db.collection<ListeningHistoryDoc>('listening_history');
    for (const h of history) {
      const id = String(h.id ?? `${h.user_id}:${h.track_id}:${h.played_at}`);
      if (!h.user_id || !h.track_id) continue;
      await histCol.updateOne(
        { _id: id },
        {
          $setOnInsert: {
            _id: id,
            userId: String(h.user_id),
            trackId: String(h.track_id),
            playedAt: String(h.played_at ?? new Date().toISOString()),
          },
        },
        { upsert: true }
      );
      counts.listeningHistory += 1;
    }

    const plTracksByPl = new Map<string, Array<Record<string, unknown>>>();
    for (const pt of playlistTracks) {
      const pid = String(pt.playlist_id ?? '');
      if (!pid) continue;
      const arr = plTracksByPl.get(pid) ?? [];
      arr.push(pt);
      plTracksByPl.set(pid, arr);
    }

    const playlistsCol = db.collection<PlaylistDoc>('playlists');
    for (const pl of playlists) {
      const id = String(pl.id ?? '');
      const ownerId = String(pl.user_id ?? '');
      if (!id || !ownerId || !pl.name) continue;
      const items = (plTracksByPl.get(id) ?? [])
        .sort((a, b) => Number(a.position ?? 0) - Number(b.position ?? 0))
        .map((pt, idx) => ({
          trackId: String(pt.track_id),
          position: idx,
          addedAt: String(pt.created_at ?? new Date().toISOString()),
        }));
      await playlistsCol.updateOne(
        { _id: id },
        {
          $set: {
            _id: id,
            ownerId,
            name: String(pl.name),
            description: String(pl.description ?? ''),
            coverUrl: pl.cover_url ? String(pl.cover_url) : null,
            isPublic: Boolean(pl.is_public),
            items,
            gradientFrom: '#1E1B4B',
            gradientTo: '#F59E0B',
            createdAt: String(pl.created_at ?? new Date().toISOString()),
            updatedAt: String(pl.updated_at ?? new Date().toISOString()),
          },
        },
        { upsert: true }
      );
      counts.playlists += 1;
    }

    const membersByRoom = new Map<string, Array<Record<string, unknown>>>();
    for (const m of roomMembers) {
      const rid = String(m.room_id ?? '');
      if (!rid) continue;
      const arr = membersByRoom.get(rid) ?? [];
      arr.push(m);
      membersByRoom.set(rid, arr);
    }
    const stateByRoom = new Map<string, Record<string, unknown>>();
    for (const st of roomStates) {
      if (st.room_id) stateByRoom.set(String(st.room_id), st);
    }
    const queueByRoom = new Map<string, Array<Record<string, unknown>>>();
    for (const q of roomQueue) {
      const rid = String(q.room_id ?? '');
      if (!rid) continue;
      const arr = queueByRoom.get(rid) ?? [];
      arr.push(q);
      queueByRoom.set(rid, arr);
    }

    const roomsCol = db.collection<RoomDoc>('rooms');
    for (const r of rooms) {
      const id = String(r.id ?? '');
      if (!id || !r.host_id) continue;
      const st = stateByRoom.get(id);
      const now = new Date().toISOString();
      await roomsCol.updateOne(
        { _id: id },
        {
          $set: {
            _id: id,
            name: String(r.name ?? 'Listening Room'),
            description: String(r.description ?? ''),
            artworkUrl: r.artwork_url ? String(r.artwork_url) : null,
            hostId: String(r.host_id),
            isPublic: Boolean(r.is_public),
            isActive: Boolean(r.is_active ?? true),
            inviteCode: String(r.invite_code ?? id.slice(0, 8).toUpperCase()),
            maxMembers: Number(r.max_members ?? 25),
            themeId: (r.theme_id as RoomDoc['themeId']) ?? 'late-night',
            gradientFrom: '#1E1B4B',
            gradientTo: '#F59E0B',
            members: (membersByRoom.get(id) ?? []).map((m) => ({
              userId: String(m.user_id),
              role: (m.role as 'host' | 'moderator' | 'listener') ?? 'listener',
              joinedAt: String(m.joined_at ?? now),
            })),
            playbackState: {
              currentTrackId: st?.current_track_id ? String(st.current_track_id) : null,
              playbackStatus: (st?.playback_status as 'playing' | 'paused' | 'buffering') ?? 'paused',
              playbackPosition: Number(st?.playback_position ?? 0),
              serverTimestamp: String(st?.server_timestamp ?? now),
              updatedBy: st?.updated_by ? String(st.updated_by) : null,
              stateVersion: Number(st?.state_version ?? 1),
            },
            queue: (queueByRoom.get(id) ?? []).map((q, idx) => ({
              id: String(q.id ?? `${id}-q-${idx}`),
              trackId: String(q.track_id),
              addedBy: String(q.added_by ?? r.host_id),
              addedByName: 'Member',
              position: Number(q.position ?? idx),
              status: q.status === 'played' ? 'played' : 'queued',
              createdAt: String(q.created_at ?? now),
            })),
            queueVersion: 1,
            createdAt: String(r.created_at ?? now),
            updatedAt: now,
          },
        },
        { upsert: true }
      );
      counts.rooms += 1;
    }

    const msgCol = db.collection<RoomMessageDoc>('messages');
    for (const m of messages) {
      const id = String(m.id ?? '');
      if (!id || !m.room_id || !m.user_id) continue;
      await msgCol.updateOne(
        { _id: id },
        {
          $setOnInsert: {
            _id: id,
            roomId: String(m.room_id),
            userId: String(m.user_id),
            content: String(m.content ?? ''),
            messageType: m.message_type === 'system' ? 'system' : 'message',
            createdAt: String(m.created_at ?? new Date().toISOString()),
          },
        },
        { upsert: true }
      );
      counts.messages += 1;
    }

    const dedCol = db.collection<RoomDedicationDoc>('dedications');
    for (const d of dedications) {
      const id = String(d.id ?? '');
      if (!id || !d.room_id || !d.from_user_id || !d.track_id) continue;
      await dedCol.updateOne(
        { _id: id },
        {
          $setOnInsert: {
            _id: id,
            roomId: String(d.room_id),
            fromUserId: String(d.from_user_id),
            toUserId: d.to_user_id ? String(d.to_user_id) : null,
            trackId: String(d.track_id),
            note: String(d.note ?? ''),
            createdAt: String(d.created_at ?? new Date().toISOString()),
          },
        },
        { upsert: true }
      );
      counts.dedications += 1;
    }

    const notifCol = db.collection<NotificationDoc>('notifications');
    for (const n of notifications) {
      const id = String(n.id ?? '');
      if (!id || !n.user_id) continue;
      await notifCol.updateOne(
        { _id: id },
        {
          $setOnInsert: {
            _id: id,
            userId: String(n.user_id),
            type: String(n.type ?? 'system'),
            title: String(n.title ?? ''),
            body: String(n.body ?? ''),
            metadata: (n.metadata as Record<string, unknown>) ?? {},
            isRead: Boolean(n.is_read),
            createdAt: String(n.created_at ?? new Date().toISOString()),
          },
        },
        { upsert: true }
      );
      counts.notifications += 1;
    }

    const wpCol = db.collection<WatchPartyDoc>('watch_parties');
    for (const wp of watchParties) {
      const id = String(wp.id ?? '');
      if (!id || !wp.host_id || !wp.youtube_video_id) continue;
      const rid = String(wp.room_id ?? id);
      const now = new Date().toISOString();
      await wpCol.updateOne(
        { _id: id },
        {
          $set: {
            _id: id,
            roomId: rid,
            hostId: String(wp.host_id),
            title: String(wp.title ?? 'Watch Party'),
            youtubeVideoId: String(wp.youtube_video_id),
            inviteCode: String(wp.invite_code ?? id.slice(0, 8).toUpperCase()),
            isPublic: Boolean(wp.is_public),
            isActive: Boolean(wp.is_active ?? true),
            playbackStatus: (wp.playback_status as 'playing' | 'paused' | 'buffering') ?? 'paused',
            playbackPosition: Number(wp.playback_position ?? 0),
            serverTimestamp: String(wp.server_timestamp ?? now),
            updatedBy: wp.updated_by ? String(wp.updated_by) : null,
            stateVersion: Number(wp.state_version ?? 1),
            members: (membersByRoom.get(rid) ?? []).map((m) => ({
              userId: String(m.user_id),
              role: (m.role as 'host' | 'moderator' | 'listener') ?? 'listener',
              joinedAt: String(m.joined_at ?? now),
            })),
            createdAt: String(wp.created_at ?? now),
            updatedAt: now,
          },
        },
        { upsert: true }
      );
      counts.watchParties += 1;
    }

    return counts;
  } finally {
    if (shouldClose) {
      await closeDatabase();
    }
  }
}

const isCli =
  typeof process !== 'undefined' &&
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isCli) {
  runSupabaseToMongoMigration()
    .then((counts) => {
      console.log('[cadence-migrate] Completed:', JSON.stringify(counts, null, 2));
      process.exit(0);
    })
    .catch((err) => {
      console.error('[cadence-migrate] Blocked:', err instanceof Error ? err.message : err);
      process.exit(1);
    });
}
