import { MongoClient, type Collection, type Db } from 'mongodb';
import { env } from '../config/env.js';
import type {
  LibraryItemDoc,
  ListeningHistoryDoc,
  NotificationDoc,
  PlaylistDoc,
  RoomDedicationDoc,
  RoomDoc,
  RoomMessageDoc,
  TrackDoc,
  UserDoc,
  WatchPartyDoc,
} from '../models/schemas.js';

let client: MongoClient | null = null;
let db: Db | null = null;

export async function connectDatabase(
  uri: string | undefined = env.MONGODB_URI,
  dbName: string = env.MONGODB_DB_NAME
): Promise<Db> {
  if (db) return db;

  if (!uri) {
    throw new Error('MONGODB_URI is not configured.');
  }

  client = new MongoClient(uri, {
    maxPoolSize: 20,
    minPoolSize: 2,
    serverSelectionTimeoutMS: 15000,
    family: 4,
  });

  await client.connect();
  db = client.db(dbName);
  await ensureIndexes(db);
  return db;
}

export function setDatabaseForTesting(testDb: Db | null): void {
  db = testDb;
}

export function getDb(): Db {
  if (!db) {
    throw new Error('Database has not been initialized. Call connectDatabase() first.');
  }
  return db;
}

export function getUsersCollection(database: Db = getDb()): Collection<UserDoc> {
  return database.collection<UserDoc>('users');
}

export function getTracksCollection(database: Db = getDb()): Collection<TrackDoc> {
  return database.collection<TrackDoc>('tracks');
}

export function getLibraryItemsCollection(database: Db = getDb()): Collection<LibraryItemDoc> {
  return database.collection<LibraryItemDoc>('library_items');
}

export function getListeningHistoryCollection(
  database: Db = getDb()
): Collection<ListeningHistoryDoc> {
  return database.collection<ListeningHistoryDoc>('listening_history');
}

export function getPlaylistsCollection(database: Db = getDb()): Collection<PlaylistDoc> {
  return database.collection<PlaylistDoc>('playlists');
}

export function getRoomsCollection(database: Db = getDb()): Collection<RoomDoc> {
  return database.collection<RoomDoc>('rooms');
}

export function getMessagesCollection(database: Db = getDb()): Collection<RoomMessageDoc> {
  return database.collection<RoomMessageDoc>('messages');
}

export function getDedicationsCollection(database: Db = getDb()): Collection<RoomDedicationDoc> {
  return database.collection<RoomDedicationDoc>('dedications');
}

export function getNotificationsCollection(database: Db = getDb()): Collection<NotificationDoc> {
  return database.collection<NotificationDoc>('notifications');
}

export function getWatchPartiesCollection(database: Db = getDb()): Collection<WatchPartyDoc> {
  return database.collection<WatchPartyDoc>('watch_parties');
}

export async function ensureIndexes(database: Db = getDb()): Promise<void> {
  const users = getUsersCollection(database);
  const tracks = getTracksCollection(database);
  const libraryItems = getLibraryItemsCollection(database);
  const history = getListeningHistoryCollection(database);
  const playlists = getPlaylistsCollection(database);
  const rooms = getRoomsCollection(database);
  const messages = getMessagesCollection(database);
  const dedications = getDedicationsCollection(database);
  const notifications = getNotificationsCollection(database);
  const watchParties = getWatchPartiesCollection(database);

  await Promise.all([
    users.createIndex({ emailNormalized: 1 }, { unique: true, name: 'uniq_users_email' }),
    users.createIndex({ usernameNormalized: 1 }, { unique: true, name: 'uniq_users_username' }),
    users.createIndex(
      { 'refreshTokens.tokenId': 1 },
      { sparse: true, name: 'idx_users_refresh_token_id' }
    ),
    tracks.createIndex(
      { youtubeVideoId: 1 },
      { unique: true, sparse: true, name: 'uniq_tracks_youtube_video_id' }
    ),
    tracks.createIndex({ genre: 1 }, { name: 'idx_tracks_genre' }),
    tracks.createIndex({ createdAt: -1 }, { name: 'idx_tracks_created_at' }),
    tracks.createIndex({ title: 'text', artistName: 'text' }, { name: 'idx_tracks_text_search' }),
    libraryItems.createIndex(
      { userId: 1, trackId: 1, kind: 1 },
      { unique: true, name: 'uniq_library_user_track_kind' }
    ),
    history.createIndex({ userId: 1, playedAt: -1 }, { name: 'idx_history_user_played_at' }),
    playlists.createIndex({ ownerId: 1, updatedAt: -1 }, { name: 'idx_playlists_owner_updated' }),
    playlists.createIndex({ isPublic: 1 }, { name: 'idx_playlists_public' }),
    rooms.createIndex({ inviteCode: 1 }, { unique: true, name: 'uniq_rooms_invite_code' }),
    rooms.createIndex({ isPublic: 1, isActive: 1 }, { name: 'idx_rooms_public_active' }),
    rooms.createIndex({ 'members.userId': 1 }, { name: 'idx_rooms_member_user' }),
    messages.createIndex({ roomId: 1, createdAt: 1 }, { name: 'idx_messages_room_created' }),
    dedications.createIndex({ roomId: 1, createdAt: -1 }, { name: 'idx_dedications_room_created' }),
    notifications.createIndex(
      { userId: 1, isRead: 1, createdAt: -1 },
      { name: 'idx_notifications_user_read' }
    ),
    watchParties.createIndex(
      { inviteCode: 1 },
      { unique: true, name: 'uniq_watch_parties_invite_code' }
    ),
    watchParties.createIndex(
      { isPublic: 1, isActive: 1 },
      { name: 'idx_watch_parties_public_active' }
    ),
    watchParties.createIndex({ hostId: 1 }, { name: 'idx_watch_parties_host' }),
  ]);
}

export async function closeDatabase(): Promise<void> {
  if (client) {
    await client.close();
    client = null;
  }
  db = null;
}
