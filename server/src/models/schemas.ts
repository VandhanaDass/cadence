import { z } from 'zod';

export type ThemeAccent = 'violet-sky' | 'indigo-cyan' | 'midnight-plum';
export type ThemeMode = 'dark' | 'light' | 'system';

export interface RefreshTokenRecord {
  tokenId: string;
  tokenHash: string;
  expiresAt: string;
  createdAt: string;
  revokedAt?: string | null;
}

export interface PasswordResetRecord {
  tokenHash: string;
  expiresAt: string;
  requestedAt: string;
}

export interface UserProfileEmbedded {
  username: string;
  displayName: string;
  avatarUrl: string | null;
  bio: string;
  onboardingCompleted: boolean;
  favoriteGenres: string[];
}

export interface UserSettingsEmbedded {
  privateRoomsDefault: boolean;
  showListeningActivity: boolean;
  allowFriendRequests: boolean;
  allowRoomInvites: boolean;
  joinNotifications: boolean;
  reactionSounds: boolean;
  themeAccent: ThemeAccent;
  themeMode: ThemeMode;
}

export interface UserDoc {
  _id: string;
  email: string;
  emailNormalized: string;
  usernameNormalized: string;
  passwordHash: string;
  profile: UserProfileEmbedded;
  settings: UserSettingsEmbedded;
  refreshTokens: RefreshTokenRecord[];
  passwordResetToken?: PasswordResetRecord | null;
  createdAt: string;
  updatedAt: string;
}

export interface TrackDoc {
  _id: string;
  title: string;
  artistName: string;
  album: string;
  genre: string;
  durationSeconds: number;
  bpm: number;
  artworkUrl: string | null;
  audioUrl: string;
  gradientFrom: string;
  gradientTo: string;
  sourceNote: string;
  provider: 'html5' | 'youtube';
  youtubeVideoId?: string | null;
  youtubeUrl?: string | null;
  embeddable: boolean;
  publishedAt?: string | null;
  languageTag?: string | null;
  createdAt: string;
  updatedAt: string;
}

export const DEFAULT_USER_SETTINGS: UserSettingsEmbedded = {
  privateRoomsDefault: true,
  showListeningActivity: true,
  allowFriendRequests: true,
  allowRoomInvites: true,
  joinNotifications: true,
  reactionSounds: false,
  themeAccent: 'violet-sky',
  themeMode: 'dark',
};

export function toPublicUser(user: UserDoc) {
  return {
    id: user._id,
    email: user.email,
    profile: {
      id: user._id,
      ...user.profile,
    },
    settings: user.settings,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

export function toPublicTrack(doc: TrackDoc) {
  return {
    id: doc._id,
    title: doc.title,
    artist: doc.artistName,
    album: doc.album,
    genre: doc.genre,
    durationSeconds: doc.durationSeconds,
    bpm: doc.bpm,
    artworkUrl: doc.artworkUrl,
    audioUrl: doc.audioUrl,
    gradientFrom: doc.gradientFrom,
    gradientTo: doc.gradientTo,
    sourceNote: doc.sourceNote,
    provider: doc.provider,
    youtubeVideoId: doc.youtubeVideoId ?? undefined,
    youtubeUrl: doc.youtubeUrl ?? undefined,
    embeddable: doc.embeddable,
    publishedAt: doc.publishedAt ?? undefined,
    languageTag: doc.languageTag ?? undefined,
  };
}

export const USERNAME_REGEX = /^[a-z0-9_]{3,24}$/;

export const signUpSchema = z.object({
  fullName: z.string().trim().min(2).max(80),
  username: z.string().trim().toLowerCase().regex(USERNAME_REGEX, 'Username must be 3-24 lowercase letters, numbers, or underscores.'),
  email: z.string().trim().email().max(254),
  password: z.string().min(8).max(128),
});

export const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1).max(128),
});

export const refreshSchema = z.object({
  refreshToken: z.string().min(16),
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email(),
});

export const resetPasswordSchema = z.object({
  token: z.string().min(16),
  newPassword: z.string().min(8).max(128),
});

export const updateProfileSchema = z.object({
  displayName: z.string().trim().min(1).max(80).optional(),
  username: z.string().trim().toLowerCase().regex(USERNAME_REGEX).optional(),
  avatarUrl: z.string().url().max(2048).nullable().optional(),
  bio: z.string().trim().max(300).optional(),
  favoriteGenres: z.array(z.string().trim().min(1).max(40)).max(15).optional(),
});

export const updateSettingsSchema = z.object({
  privateRoomsDefault: z.boolean().optional(),
  showListeningActivity: z.boolean().optional(),
  allowFriendRequests: z.boolean().optional(),
  allowRoomInvites: z.boolean().optional(),
  joinNotifications: z.boolean().optional(),
  reactionSounds: z.boolean().optional(),
  themeAccent: z.enum(['violet-sky', 'indigo-cyan', 'midnight-plum']).optional(),
  themeMode: z.enum(['dark', 'light', 'system']).optional(),
});

export const onboardingSchema = z.object({
  displayName: z.string().trim().min(1).max(80),
  username: z.string().trim().toLowerCase().regex(USERNAME_REGEX),
  avatarUrl: z.string().url().max(2048).nullable().optional(),
  bio: z.string().trim().max(300).default(''),
  favoriteGenres: z.array(z.string().trim().min(1).max(40)).max(15).default([]),
  showListeningActivity: z.boolean().default(true),
  allowFriendRequests: z.boolean().default(true),
  allowRoomInvites: z.boolean().default(true),
  skipped: z.boolean().optional(),
});

export const youtubeUpsertSchema = z.object({
  youtubeVideoId: z.string().trim().min(3).max(32),
  title: z.string().trim().min(1).max(200),
  artistName: z.string().trim().min(1).max(120),
  album: z.string().trim().max(120).default('YouTube Music'),
  genre: z.string().trim().max(60).default('YouTube'),
  durationSeconds: z.coerce.number().int().min(0).max(86400).default(0),
  artworkUrl: z.string().url().max(2048).nullable().optional(),
  youtubeUrl: z.string().url().max(2048).optional(),
  embeddable: z.boolean().default(true),
  publishedAt: z.string().nullable().optional(),
  languageTag: z.string().trim().max(12).nullable().optional(),
});

// ============================================================================
// PROMPT 3 SCHEMAS: Library, Playlists, Rooms, Chat, Watch Parties, Notifs
// ============================================================================

export type LibraryItemKind = 'favorite' | 'saved';
export type PlaybackStatus = 'playing' | 'paused' | 'buffering';
export type RoomRole = 'host' | 'moderator' | 'listener';
export type LivingRoomThemeId = 'late-night' | 'road-trip' | 'study' | 'throwback' | 'chill';

export interface LibraryItemDoc {
  _id: string;
  userId: string;
  trackId: string;
  kind: LibraryItemKind;
  createdAt: string;
}

export interface ListeningHistoryDoc {
  _id: string;
  userId: string;
  trackId: string;
  playedAt: string;
}

export interface PlaylistTrackItemEmbedded {
  trackId: string;
  position: number;
  addedAt: string;
}

export interface PlaylistDoc {
  _id: string;
  ownerId: string;
  name: string;
  description: string;
  coverUrl: string | null;
  isPublic: boolean;
  items: PlaylistTrackItemEmbedded[];
  gradientFrom: string;
  gradientTo: string;
  createdAt: string;
  updatedAt: string;
}

export interface RoomMemberEmbedded {
  userId: string;
  role: RoomRole;
  joinedAt: string;
}

export interface RoomPlaybackStateEmbedded {
  currentTrackId: string | null;
  playbackStatus: PlaybackStatus;
  playbackPosition: number;
  serverTimestamp: string;
  updatedBy: string | null;
  stateVersion: number;
}

export interface RoomQueueItemEmbedded {
  id: string;
  trackId: string;
  addedBy: string;
  addedByName: string;
  position: number;
  status: 'queued' | 'played';
  createdAt: string;
}

export interface RoomDoc {
  _id: string;
  name: string;
  description: string;
  artworkUrl: string | null;
  hostId: string;
  isPublic: boolean;
  isActive: boolean;
  inviteCode: string;
  maxMembers: number;
  themeId: LivingRoomThemeId;
  gradientFrom: string;
  gradientTo: string;
  members: RoomMemberEmbedded[];
  playbackState: RoomPlaybackStateEmbedded;
  queue: RoomQueueItemEmbedded[];
  queueVersion?: number;
  createdAt: string;
  updatedAt: string;
}

export interface RoomMessageDoc {
  _id: string;
  roomId: string;
  userId: string;
  content: string;
  messageType: 'message' | 'system';
  createdAt: string;
}

export interface RoomDedicationDoc {
  _id: string;
  roomId: string;
  fromUserId: string;
  toUserId: string | null;
  trackId: string;
  note: string;
  createdAt: string;
}

export interface NotificationDoc {
  _id: string;
  userId: string;
  type: string;
  title: string;
  body: string;
  metadata: Record<string, unknown>;
  isRead: boolean;
  createdAt: string;
}

export interface WatchPartyDoc {
  _id: string;
  roomId: string;
  hostId: string;
  title: string;
  youtubeVideoId: string;
  inviteCode: string;
  isPublic: boolean;
  isActive: boolean;
  playbackStatus: PlaybackStatus;
  playbackPosition: number;
  serverTimestamp: string;
  updatedBy: string | null;
  stateVersion: number;
  members: RoomMemberEmbedded[];
  createdAt: string;
  updatedAt: string;
}

export const createPlaylistSchema = z.object({
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(500).default(''),
  coverUrl: z.string().url().max(2048).nullable().optional(),
  isPublic: z.boolean().default(false),
});

export const updatePlaylistSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  description: z.string().trim().max(500).optional(),
  coverUrl: z.string().url().max(2048).nullable().optional(),
  isPublic: z.boolean().optional(),
});

export const playlistTrackSchema = z.object({
  trackId: z.string().trim().min(1),
});

export const reorderPlaylistSchema = z.object({
  orderedTrackIds: z.array(z.string().trim().min(1)).min(1),
});

export const historyRecordSchema = z.object({
  trackId: z.string().trim().min(1),
});

export const createRoomSchema = z.object({
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(300).default(''),
  artworkUrl: z.string().url().max(2048).nullable().optional(),
  isPublic: z.boolean().default(true),
  maxMembers: z.coerce.number().int().min(2).max(100).default(25),
  themeId: z.enum(['late-night', 'road-trip', 'study', 'throwback', 'chill']).default('late-night'),
});

export const joinRoomSchema = z.object({
  identifier: z.string().trim().min(1).max(120),
});

export const updateRoomSettingsSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  description: z.string().trim().max(300).optional(),
  isPublic: z.boolean().optional(),
  maxMembers: z.coerce.number().int().min(2).max(100).optional(),
  artworkUrl: z.string().url().max(2048).nullable().optional(),
});

export const updateRoomThemeSchema = z.object({
  themeId: z.enum(['late-night', 'road-trip', 'study', 'throwback', 'chill']),
});

export const promoteHostSchema = z.object({
  newHostId: z.string().trim().min(1),
});

export const roomPlaybackSchema = z.object({
  trackId: z.string().trim().min(1).nullable().optional(),
  playbackStatus: z.enum(['playing', 'paused', 'buffering']),
  playbackPosition: z.coerce.number().min(0).default(0),
  expectedVersion: z.coerce.number().int().min(0).optional(),
});

export const roomQueueActionSchema = z.object({
  action: z.enum(['add', 'play_next', 'remove', 'reorder']),
  trackId: z.string().trim().min(1).optional(),
  queueItemId: z.string().trim().min(1).optional(),
  orderedIds: z.array(z.string().trim().min(1)).optional(),
});

export const sendMessageSchema = z.object({
  content: z.string().trim().min(1).max(1000),
});

export const createDedicationSchema = z.object({
  toUserId: z.string().trim().min(1).nullable().optional(),
  trackId: z.string().trim().min(1),
  note: z.string().trim().max(300).default(''),
});

export const createWatchPartySchema = z.object({
  title: z.string().trim().min(2).max(120),
  youtubeVideoId: z.string().trim().min(3).max(32),
  isPublic: z.boolean().default(true),
});

export const joinWatchPartySchema = z.object({
  inviteCode: z.string().trim().min(1).max(64),
});

export const watchPartyPlaybackSchema = z.object({
  youtubeVideoId: z.string().trim().min(3).max(32).optional(),
  playbackStatus: z.enum(['playing', 'paused', 'buffering']),
  playbackPosition: z.coerce.number().min(0).default(0),
  expectedVersion: z.coerce.number().int().min(0).optional(),
});
