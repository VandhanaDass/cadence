export type RepeatMode = 'off' | 'all' | 'one';
export type TrackProvider = 'html5' | 'youtube';
export type YouTubeLanguageFilter = 'all' | 'ta' | 'en' | 'hi' | 'te';

export interface PlayerTrack {
  id: string;
  title: string;
  artist: string;
  album: string;
  genre: string;
  durationSeconds: number;
  duration: string;
  bpm: number;
  artworkUrl?: string | null;
  audioUrl: string;
  gradientFrom: string;
  gradientTo: string;
  sourceNote: string;
  isFavorite?: boolean;
  provider?: TrackProvider;
  youtubeVideoId?: string;
  youtubeUrl?: string;
  embeddable?: boolean;
  publishedAt?: string;
  languageTag?: string;
}

export interface YouTubeSearchPageResult {
  items: PlayerTrack[];
  nextPageToken: string | null;
  prevPageToken: string | null;
  totalResults: number;
  query: string;
  language: YouTubeLanguageFilter;
  fromCache: boolean;
}

export interface Profile {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  bio: string | null;
  createdAt: string;
}

export interface Track {
  id: string;
  title: string;
  artistName: string;
  genre: string;
  durationSeconds: number;
  artworkUrl: string;
  audioUrl: string;
  sourceInfo: string;
}

export type LibraryStorageMode = 'supabase' | 'local';

export interface LibraryPlaylist {
  id: string;
  ownerId: string;
  creatorName: string;
  isOwner: boolean;
  name: string;
  description: string;
  coverUrl: string | null;
  isPublic: boolean;
  trackIds: string[];
  gradientFrom: string;
  gradientTo: string;
  createdAt: string;
  updatedAt: string;
}

export interface Playlist {
  id: string;
  ownerId: string;
  name: string;
  description: string | null;
  coverUrl: string | null;
  isPublic: boolean;
  trackCount: number;
  createdAt: string;
}

export type PlaybackStatus = 'playing' | 'paused' | 'buffering';
export type RoomRole = 'host' | 'moderator' | 'listener';
export type LivingRoomThemeId =
  | 'late-night'
  | 'road-trip'
  | 'study'
  | 'throwback'
  | 'chill';

export interface RoomSummary {
  id: string;
  name: string;
  description: string;
  artworkUrl: string | null;
  hostId: string;
  hostName: string;
  hostUsername: string;
  hostAvatarUrl: string | null;
  isPublic: boolean;
  isActive: boolean;
  inviteCode: string;
  maxMembers: number;
  participantCount: number | null;
  currentTrackTitle: string;
  currentTrackArtist: string;
  playbackStatus: PlaybackStatus;
  gradientFrom: string;
  gradientTo: string;
  themeId?: LivingRoomThemeId;
  createdAt: string;
  isSamplePreview?: boolean;
}

export interface RoomMemberDetail {
  id: string;
  roomId: string;
  userId: string;
  displayName: string;
  username: string;
  avatarUrl: string | null;
  role: RoomRole;
  joinedAt: string;
  isOnline: boolean;
}

export interface RoomQueueItem {
  id: string;
  roomId: string;
  trackId: string;
  track: PlayerTrack;
  position: number;
  status: 'queued' | 'playing' | 'played';
  addedBy?: string | null;
  addedByName?: string;
  addedByUsername?: string;
}

export interface RoomDetailData {
  room: RoomSummary;
  state: RoomState | null;
  members: RoomMemberDetail[];
  queue: RoomQueueItem[];
  currentUserId: string | null;
  currentUserRole: RoomRole | null;
  isMember: boolean;
  source: 'supabase' | 'sample';
}

export interface Room {
  id: string;
  name: string;
  description: string | null;
  hostId: string;
  isPublic: boolean;
  inviteCode: string;
  memberCount: number;
  createdAt: string;
}

export interface RoomState {
  roomId: string;
  currentTrackId: string | null;
  status: PlaybackStatus;
  positionSeconds: number;
  serverTimestamp: string;
  hostId: string;
  updatedBy?: string | null;
  version: number;
}

export type SyncConnectionStatus =
  | 'connecting'
  | 'synced'
  | 'reconnecting'
  | 'buffering'
  | 'host_disconnected'
  | 'error'
  | 'demo_sync';

export interface PlaybackSyncEvent {
  roomId: string;
  currentTrackId: string | null;
  status: PlaybackStatus;
  positionSeconds: number;
  serverTimestamp: string;
  hostId: string;
  updatedBy: string;
  version: number;
  action: 'play' | 'pause' | 'seek' | 'track_change' | 'resync';
}

export interface ChatMessage {
  id: string;
  roomId: string;
  userId: string;
  senderName: string;
  senderUsername: string;
  avatarUrl: string | null;
  content: string;
  type: 'message' | 'system';
  createdAt: string;
}

export interface LiveReaction {
  id: string;
  roomId: string;
  userId: string;
  senderName: string;
  emoji: string;
  label: string;
  trackId?: string | null;
  createdAt: string;
  expiresAt: number;
}

export interface RoomDedication {
  id: string;
  roomId: string;
  fromUserId: string;
  fromName: string;
  toUserId: string | null;
  toName: string;
  trackId: string;
  trackTitle: string;
  trackArtist: string;
  note: string;
  createdAt: string;
}

export interface AppNotification {
  id: string;
  userId: string;
  type: string;
  title: string;
  body: string;
  isRead: boolean;
  createdAt: string;
  roomId?: string | null;
}

export interface WatchParty {
  id: string;
  roomId: string;
  title: string;
  hostId: string;
  hostName?: string;
  inviteCode: string;
  youtubeVideoId: string;
  isPublic: boolean;
  isActive: boolean;
  playbackStatus: PlaybackStatus;
  playbackPosition: number;
  serverTimestamp: string;
  updatedBy?: string | null;
  version: number;
  viewerCount: number;
  createdAt: string;
}

export interface WatchPartyDetailData {
  party: WatchParty;
  members: RoomMemberDetail[];
  currentUserId: string | null;
  currentUserRole: RoomRole | null;
  isMember: boolean;
  source: 'supabase' | 'sample';
}

export interface VideoSyncEvent {
  partyId: string;
  roomId: string;
  youtubeVideoId: string;
  status: PlaybackStatus;
  positionSeconds: number;
  serverTimestamp: string;
  hostId: string;
  updatedBy: string;
  version: number;
  action: 'play' | 'pause' | 'seek' | 'video_change' | 'resync';
}
