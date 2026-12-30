import { randomBytes } from 'node:crypto';
import {
  getDedicationsCollection,
  getMessagesCollection,
  getRoomsCollection,
  getTracksCollection,
  getUsersCollection,
} from '../database/mongo.js';
import {
  toPublicTrack,
  type LivingRoomThemeId,
  type PlaybackStatus,
  type RoomDedicationDoc,
  type RoomDoc,
  type RoomMemberEmbedded,
  type RoomMessageDoc,
  type RoomQueueItemEmbedded,
} from '../models/schemas.js';
import { emitToRoom } from '../realtime/socketServer.js';
import { generateUuid } from '../utils/crypto.js';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../utils/errors.js';
import { createNotification } from './notificationsService.js';

const messageRateBuckets = new Map<string, number[]>();

function generateInviteCode(prefix = 'CAD'): string {
  const token = randomBytes(3).toString('hex').toUpperCase();
  return `${prefix}-${token}`;
}

function assertMember(room: RoomDoc, userId: string): RoomMemberEmbedded {
  const member = room.members.find((m) => m.userId === userId);
  if (!member) {
    throw new ForbiddenError('You must be a member of this listening room.');
  }
  return member;
}

function assertHost(room: RoomDoc, userId: string): void {
  if (room.hostId !== userId) {
    throw new ForbiddenError('Only the room host can perform this action.');
  }
}

const MAX_QUEUE_CONFLICT_RETRIES = 6;

function buildQueueVersionFilter(room: RoomDoc): Record<string, unknown> {
  if (typeof room.queueVersion === 'number') {
    return { queueVersion: room.queueVersion };
  }
  return { $or: [{ queueVersion: { $exists: false } }, { queueVersion: null }] };
}

async function hydrateProfilesMap(userIds: string[]) {
  const unique = Array.from(new Set(userIds));
  if (unique.length === 0) return new Map<string, { displayName: string; username: string; avatarUrl: string | null }>();
  const users = await getUsersCollection()
    .find({ _id: { $in: unique } }, { projection: { _id: 1, profile: 1 } })
    .toArray();
  return new Map(
    users.map((u) => [
      u._id,
      {
        displayName: u.profile.displayName,
        username: u.profile.username,
        avatarUrl: u.profile.avatarUrl,
      },
    ])
  );
}

async function hydrateTracksMap(trackIds: string[]) {
  const unique = Array.from(new Set(trackIds.filter(Boolean)));
  if (unique.length === 0) return new Map<string, ReturnType<typeof toPublicTrack>>();
  const docs = await getTracksCollection().find({ _id: { $in: unique } }).toArray();
  return new Map(docs.map((t) => [t._id, toPublicTrack(t)]));
}

async function buildHydratedQueueDto(roomId: string, queue: RoomQueueItemEmbedded[]) {
  const queued = queue
    .filter((q) => q.status === 'queued')
    .sort((a, b) => a.position - b.position);
  const trackMap = await hydrateTracksMap(queued.map((q) => q.trackId));
  return queued.map((q) => ({
    id: q.id,
    roomId,
    trackId: q.trackId,
    addedBy: q.addedBy,
    addedByName: q.addedByName,
    position: q.position,
    status: q.status,
    track: trackMap.get(q.trackId) ?? null,
  }));
}

export async function listPublicRooms() {
  const rooms = await getRoomsCollection()
    .find({ isPublic: true, isActive: true })
    .sort({ createdAt: -1 })
    .limit(30)
    .toArray();

  const hostMap = await hydrateProfilesMap(rooms.map((r) => r.hostId));
  const trackMap = await hydrateTracksMap(
    rooms.map((r) => r.playbackState.currentTrackId ?? '').filter(Boolean)
  );

  return rooms.map((room) => {
    const host = hostMap.get(room.hostId);
    const track = room.playbackState.currentTrackId
      ? trackMap.get(room.playbackState.currentTrackId)
      : undefined;
    return {
      id: room._id,
      name: room.name,
      description: room.description,
      artworkUrl: room.artworkUrl,
      hostId: room.hostId,
      hostName: host?.displayName ?? 'Host',
      hostUsername: host?.username ?? 'host',
      hostAvatarUrl: host?.avatarUrl ?? null,
      isPublic: room.isPublic,
      isActive: room.isActive,
      inviteCode: room.inviteCode,
      maxMembers: room.maxMembers,
      participantCount: room.members.length,
      currentTrackTitle: track?.title ?? 'Waiting for track',
      currentTrackArtist: track?.artist ?? 'Host queue',
      playbackStatus: room.playbackState.playbackStatus,
      gradientFrom: room.gradientFrom,
      gradientTo: room.gradientTo,
      themeId: room.themeId,
      createdAt: room.createdAt,
    };
  });
}

export async function createListeningRoom(
  userId: string,
  input: {
    name: string;
    description: string;
    artworkUrl?: string | null;
    isPublic: boolean;
    maxMembers: number;
    themeId: LivingRoomThemeId;
  }
) {
  const now = new Date().toISOString();
  const roomId = generateUuid();
  const doc: RoomDoc = {
    _id: roomId,
    name: input.name.trim(),
    description: input.description.trim(),
    artworkUrl: input.artworkUrl ?? null,
    hostId: userId,
    isPublic: input.isPublic,
    isActive: true,
    inviteCode: generateInviteCode('CAD'),
    maxMembers: input.maxMembers,
    themeId: input.themeId,
    gradientFrom: '#1E1B4B',
    gradientTo: '#F59E0B',
    members: [{ userId, role: 'host', joinedAt: now }],
    playbackState: {
      currentTrackId: null,
      playbackStatus: 'paused',
      playbackPosition: 0,
      serverTimestamp: now,
      updatedBy: userId,
      stateVersion: 1,
    },
    queue: [],
    queueVersion: 1,
    createdAt: now,
    updatedAt: now,
  };

  await getRoomsCollection().insertOne(doc);
  return getRoomDetail(roomId, userId);
}

export async function joinRoomByIdentifier(userId: string, identifier: string) {
  const trimmed = identifier.trim();
  const roomsCol = getRoomsCollection();

  // Look up by exact ID (public only) or invite code (public or private)
  const room = await roomsCol.findOne({
    isActive: true,
    $or: [{ inviteCode: trimmed.toUpperCase() }, { _id: trimmed, isPublic: true }],
  });

  if (!room) {
    throw new NotFoundError('Listening room not found, closed, or invite code is invalid.');
  }

  const alreadyMember = room.members.some((m) => m.userId === userId);
  if (!alreadyMember) {
    const now = new Date().toISOString();
    const res = await roomsCol.findOneAndUpdate(
      {
        _id: room._id,
        isActive: true,
        'members.userId': { $ne: userId },
        $expr: { $lt: [{ $size: '$members' }, '$maxMembers'] },
      },
      {
        $push: {
          members: { userId, role: 'listener', joinedAt: now },
        },
        $set: { updatedAt: now },
      },
      { returnDocument: 'after' }
    );

    if (!res) {
      throw new ConflictError('Room is at full capacity or no longer active.', 'room_full');
    }
  }

  return getRoomDetail(room._id, userId);
}

export async function getRoomDetail(roomId: string, viewerId: string) {
  const room = await getRoomsCollection().findOne({ _id: roomId });
  if (!room) throw new NotFoundError('Listening room not found.');

  const member = room.members.find((m) => m.userId === viewerId);
  if (!room.isPublic && !member && room.hostId !== viewerId) {
    throw new ForbiddenError('You do not have access to this private room.');
  }

  const userIds = [room.hostId, ...room.members.map((m) => m.userId)];
  const profileMap = await hydrateProfilesMap(userIds);
  const trackIds = [
    room.playbackState.currentTrackId ?? '',
    ...room.queue.map((q) => q.trackId),
  ].filter(Boolean);
  const trackMap = await hydrateTracksMap(trackIds);

  const host = profileMap.get(room.hostId);
  const currentTrack = room.playbackState.currentTrackId
    ? trackMap.get(room.playbackState.currentTrackId) ?? null
    : null;

  return {
    room: {
      id: room._id,
      name: room.name,
      description: room.description,
      artworkUrl: room.artworkUrl,
      hostId: room.hostId,
      hostName: host?.displayName ?? 'Host',
      hostUsername: host?.username ?? 'host',
      hostAvatarUrl: host?.avatarUrl ?? null,
      isPublic: room.isPublic,
      isActive: room.isActive,
      inviteCode: room.inviteCode,
      maxMembers: room.maxMembers,
      participantCount: room.members.length,
      currentTrackTitle: currentTrack?.title ?? 'Waiting for track',
      currentTrackArtist: currentTrack?.artist ?? 'Host queue',
      playbackStatus: room.playbackState.playbackStatus,
      gradientFrom: room.gradientFrom,
      gradientTo: room.gradientTo,
      themeId: room.themeId,
      createdAt: room.createdAt,
    },
    state: {
      roomId: room._id,
      currentTrackId: room.playbackState.currentTrackId,
      playbackStatus: room.playbackState.playbackStatus,
      playbackPosition: room.playbackState.playbackPosition,
      serverTimestamp: room.playbackState.serverTimestamp,
      updatedBy: room.playbackState.updatedBy,
      version: room.playbackState.stateVersion,
      track: currentTrack,
    },
    members: room.members.map((m) => {
      const prof = profileMap.get(m.userId);
      return {
        id: `${room._id}:${m.userId}`,
        roomId: room._id,
        userId: m.userId,
        displayName: prof?.displayName ?? 'Listener',
        username: prof?.username ?? 'listener',
        avatarUrl: prof?.avatarUrl ?? null,
        role: m.role,
        joinedAt: m.joinedAt,
      };
    }),
    queue: room.queue
      .filter((q) => q.status === 'queued')
      .sort((a, b) => a.position - b.position)
      .map((q) => ({
        id: q.id,
        roomId: room._id,
        trackId: q.trackId,
        addedBy: q.addedBy,
        addedByName: q.addedByName,
        position: q.position,
        status: q.status,
        track: trackMap.get(q.trackId) ?? null,
      })),
    currentUserRole: member?.role ?? null,
    isMember: Boolean(member),
  };
}

export async function leaveRoom(roomId: string, userId: string) {
  const roomsCol = getRoomsCollection();
  const room = await roomsCol.findOne({ _id: roomId });
  if (!room) throw new NotFoundError('Listening room not found.');
  assertMember(room, userId);

  const remaining = room.members.filter((m) => m.userId !== userId);
  const now = new Date().toISOString();

  if (remaining.length === 0) {
    await roomsCol.updateOne(
      { _id: roomId },
      { $set: { members: [], isActive: false, updatedAt: now } }
    );
    return;
  }

  let nextHostId = room.hostId;
  if (room.hostId === userId) {
    const promoted = remaining[0]!;
    promoted.role = 'host';
    nextHostId = promoted.userId;
  }

  await roomsCol.updateOne(
    { _id: roomId },
    { $set: { members: remaining, hostId: nextHostId, updatedAt: now } }
  );
}

export async function updateRoomSettings(
  roomId: string,
  userId: string,
  updates: {
    name?: string;
    description?: string;
    isPublic?: boolean;
    maxMembers?: number;
    artworkUrl?: string | null;
  }
) {
  const roomsCol = getRoomsCollection();
  const room = await roomsCol.findOne({ _id: roomId });
  if (!room) throw new NotFoundError('Listening room not found.');
  assertHost(room, userId);

  if (updates.maxMembers !== undefined && updates.maxMembers < room.members.length) {
    throw new BadRequestError('maxMembers cannot be smaller than current member count.');
  }

  const now = new Date().toISOString();
  await roomsCol.updateOne(
    { _id: roomId },
    {
      $set: {
        ...(updates.name !== undefined ? { name: updates.name.trim() } : {}),
        ...(updates.description !== undefined ? { description: updates.description.trim() } : {}),
        ...(updates.isPublic !== undefined ? { isPublic: updates.isPublic } : {}),
        ...(updates.maxMembers !== undefined ? { maxMembers: updates.maxMembers } : {}),
        ...(updates.artworkUrl !== undefined ? { artworkUrl: updates.artworkUrl } : {}),
        updatedAt: now,
      },
    }
  );
  return getRoomDetail(roomId, userId);
}

export async function updateRoomTheme(roomId: string, userId: string, themeId: LivingRoomThemeId) {
  const roomsCol = getRoomsCollection();
  const room = await roomsCol.findOne({ _id: roomId });
  if (!room) throw new NotFoundError('Listening room not found.');
  assertHost(room, userId);

  const now = new Date().toISOString();
  await roomsCol.updateOne({ _id: roomId }, { $set: { themeId, updatedAt: now } });
  emitToRoom(roomId, 'room:theme_updated', { roomId, themeId, updatedAt: now });
  return { roomId, themeId };
}

export async function promoteRoomHost(roomId: string, userId: string, newHostId: string) {
  const roomsCol = getRoomsCollection();
  const room = await roomsCol.findOne({ _id: roomId });
  if (!room) throw new NotFoundError('Listening room not found.');
  assertHost(room, userId);

  if (!room.members.some((m) => m.userId === newHostId)) {
    throw new BadRequestError('Target user must be a room member.');
  }

  const now = new Date().toISOString();
  const updatedMembers = room.members.map((m) => {
    if (m.userId === newHostId) return { ...m, role: 'host' as const };
    if (m.userId === userId) return { ...m, role: 'moderator' as const };
    return m;
  });

  await roomsCol.updateOne(
    { _id: roomId },
    { $set: { hostId: newHostId, members: updatedMembers, updatedAt: now } }
  );
  return getRoomDetail(roomId, userId);
}

export async function removeRoomMember(roomId: string, userId: string, targetUserId: string) {
  const roomsCol = getRoomsCollection();
  const room = await roomsCol.findOne({ _id: roomId });
  if (!room) throw new NotFoundError('Listening room not found.');
  assertHost(room, userId);
  if (targetUserId === userId) {
    throw new BadRequestError('Host cannot remove themselves; use leave or close instead.');
  }

  const updatedMembers = room.members.filter((m) => m.userId !== targetUserId);
  await roomsCol.updateOne(
    { _id: roomId },
    { $set: { members: updatedMembers, updatedAt: new Date().toISOString() } }
  );
}

export async function closeRoom(roomId: string, userId: string) {
  const roomsCol = getRoomsCollection();
  const room = await roomsCol.findOne({ _id: roomId });
  if (!room) throw new NotFoundError('Listening room not found.');
  assertHost(room, userId);

  const now = new Date().toISOString();
  await roomsCol.updateOne({ _id: roomId }, { $set: { isActive: false, updatedAt: now } });
  emitToRoom(roomId, 'room:closed', { roomId, closedAt: now });
}

export async function updateRoomPlaybackState(
  roomId: string,
  userId: string,
  input: {
    trackId?: string | null;
    playbackStatus: PlaybackStatus;
    playbackPosition: number;
    expectedVersion?: number;
  }
) {
  const roomsCol = getRoomsCollection();
  const room = await roomsCol.findOne({ _id: roomId, isActive: true });
  if (!room) throw new NotFoundError('Listening room not found or closed.');
  assertMember(room, userId);

  const nextTrackId =
    input.trackId !== undefined ? input.trackId : room.playbackState.currentTrackId;
  const now = new Date().toISOString();

  const filter: Record<string, unknown> = { _id: roomId, isActive: true };
  if (input.expectedVersion !== undefined) {
    filter['playbackState.stateVersion'] = input.expectedVersion;
  }

  const nextVersion = room.playbackState.stateVersion + 1;
  const nextState = {
    currentTrackId: nextTrackId,
    playbackStatus: input.playbackStatus,
    playbackPosition: input.playbackPosition,
    serverTimestamp: now,
    updatedBy: userId,
    stateVersion: nextVersion,
  };

  const updated = await roomsCol.findOneAndUpdate(
    filter,
    { $set: { playbackState: nextState, updatedAt: now } },
    { returnDocument: 'after' }
  );

  if (!updated) {
    throw new ConflictError('Stale playback version; refresh room state and retry.', 'stale_state');
  }

  const trackMap = nextTrackId ? await hydrateTracksMap([nextTrackId]) : new Map();
  const payload = {
    roomId,
    currentTrackId: nextState.currentTrackId,
    playbackStatus: nextState.playbackStatus,
    playbackPosition: nextState.playbackPosition,
    serverTimestamp: nextState.serverTimestamp,
    updatedBy: nextState.updatedBy,
    version: nextState.stateVersion,
    track: nextTrackId ? trackMap.get(nextTrackId) ?? null : null,
  };

  emitToRoom(roomId, 'room:state_updated', payload);
  return payload;
}

export async function manageRoomQueue(
  roomId: string,
  userId: string,
  input: {
    action: 'add' | 'play_next' | 'remove' | 'reorder';
    trackId?: string;
    queueItemId?: string;
    orderedIds?: string[];
  }
) {
  const roomsCol = getRoomsCollection();
  const user = await getUsersCollection().findOne(
    { _id: userId },
    { projection: { 'profile.displayName': 1 } }
  );
  const addedByName = user?.profile?.displayName ?? 'Member';

  for (let attempt = 0; attempt < MAX_QUEUE_CONFLICT_RETRIES; attempt += 1) {
    const room = await roomsCol.findOne({ _id: roomId, isActive: true });
    if (!room) throw new NotFoundError('Listening room not found or closed.');
    assertMember(room, userId);

    const now = new Date().toISOString();
    let queued = room.queue
      .filter((q) => q.status === 'queued')
      .sort((a, b) => a.position - b.position);
    const played = room.queue.filter((q) => q.status === 'played');

    if (input.action === 'add') {
      if (!input.trackId) throw new BadRequestError('trackId is required.');
      const exists = await getTracksCollection().findOne({ _id: input.trackId }, { projection: { _id: 1 } });
      if (!exists) throw new NotFoundError('Track not found.');
      queued.push({
        id: generateUuid(),
        trackId: input.trackId,
        addedBy: userId,
        addedByName,
        position: queued.length,
        status: 'queued',
        createdAt: now,
      });
    } else if (input.action === 'play_next') {
      if (input.queueItemId) {
        const target = queued.find((q) => q.id === input.queueItemId);
        if (!target) throw new NotFoundError('Queue item not found.');
        queued = [target, ...queued.filter((q) => q.id !== input.queueItemId)];
      } else if (input.trackId) {
        const exists = await getTracksCollection().findOne({ _id: input.trackId }, { projection: { _id: 1 } });
        if (!exists) throw new NotFoundError('Track not found.');
        queued = [
          {
            id: generateUuid(),
            trackId: input.trackId,
            addedBy: userId,
            addedByName,
            position: 0,
            status: 'queued',
            createdAt: now,
          },
          ...queued,
        ];
      } else {
        throw new BadRequestError('queueItemId or trackId is required for play_next.');
      }
    } else if (input.action === 'remove') {
      if (!input.queueItemId) throw new BadRequestError('queueItemId is required.');
      queued = queued.filter((q) => q.id !== input.queueItemId);
    } else if (input.action === 'reorder') {
      if (!input.orderedIds || input.orderedIds.length === 0) {
        throw new BadRequestError('orderedIds array is required.');
      }
      if (new Set(input.orderedIds).size !== input.orderedIds.length) {
        throw new BadRequestError('Duplicate IDs in reorder payload.');
      }
      const byId = new Map(queued.map((q) => [q.id, q]));
      const nextQueued: RoomQueueItemEmbedded[] = [];
      for (const qid of input.orderedIds) {
        const item = byId.get(qid);
        if (item) {
          nextQueued.push(item);
          byId.delete(qid);
        }
      }
      for (const leftover of byId.values()) nextQueued.push(leftover);
      queued = nextQueued;
    }

    const normalized = queued.map((q, idx) => ({ ...q, position: idx }));
    const nextQueue = [...played, ...normalized];
    const currentQueueVersion = room.queueVersion ?? 0;

    const updated = await roomsCol.findOneAndUpdate(
      { _id: roomId, isActive: true, ...buildQueueVersionFilter(room) },
      {
        $set: {
          queue: nextQueue,
          queueVersion: currentQueueVersion + 1,
          updatedAt: now,
        },
      },
      { returnDocument: 'after' }
    );

    if (!updated) continue;

    const dtoQueue = await buildHydratedQueueDto(roomId, updated.queue);
    emitToRoom(roomId, 'room:queue_updated', { roomId, queue: dtoQueue });
    return dtoQueue;
  }

  throw new ConflictError('Room queue changed concurrently; please retry.', 'stale_queue');
}

export async function advanceRoomQueue(roomId: string, userId: string) {
  const roomsCol = getRoomsCollection();

  for (let attempt = 0; attempt < MAX_QUEUE_CONFLICT_RETRIES; attempt += 1) {
    const room = await roomsCol.findOne({ _id: roomId, isActive: true });
    if (!room) throw new NotFoundError('Listening room not found or closed.');
    assertMember(room, userId);

    const queued = room.queue
      .filter((q) => q.status === 'queued')
      .sort((a, b) => a.position - b.position);
    const nextItem = queued[0];
    if (!nextItem) {
      throw new BadRequestError('No upcoming tracks in room queue.', 'queue_empty');
    }

    const now = new Date().toISOString();
    const nextQueue = room.queue.map((q) =>
      q.id === nextItem.id ? { ...q, status: 'played' as const } : q
    );
    const currentQueueVersion = room.queueVersion ?? 0;
    const currentStateVersion = room.playbackState.stateVersion;
    const nextState = {
      currentTrackId: nextItem.trackId,
      playbackStatus: 'playing' as const,
      playbackPosition: 0,
      serverTimestamp: now,
      updatedBy: userId,
      stateVersion: currentStateVersion + 1,
    };

    const updated = await roomsCol.findOneAndUpdate(
      {
        _id: roomId,
        isActive: true,
        ...buildQueueVersionFilter(room),
        'playbackState.stateVersion': currentStateVersion,
      },
      {
        $set: {
          queue: nextQueue,
          queueVersion: currentQueueVersion + 1,
          playbackState: nextState,
          updatedAt: now,
        },
      },
      { returnDocument: 'after' }
    );

    if (!updated) continue;

    const trackMap = await hydrateTracksMap([nextItem.trackId]);
    const payload = {
      roomId,
      currentTrackId: nextState.currentTrackId,
      playbackStatus: nextState.playbackStatus,
      playbackPosition: nextState.playbackPosition,
      serverTimestamp: nextState.serverTimestamp,
      updatedBy: nextState.updatedBy,
      version: nextState.stateVersion,
      track: trackMap.get(nextItem.trackId) ?? null,
    };
    const dtoQueue = await buildHydratedQueueDto(roomId, updated.queue);

    emitToRoom(roomId, 'room:state_updated', payload);
    emitToRoom(roomId, 'room:queue_updated', { roomId, queue: dtoQueue });
    return { state: payload, queue: dtoQueue };
  }

  throw new ConflictError('Room queue changed concurrently; please retry.', 'stale_queue');
}

export async function listRoomMessages(roomId: string, viewerId: string) {
  const room = await getRoomsCollection().findOne({ _id: roomId });
  if (!room) throw new NotFoundError('Listening room not found.');
  if (!room.isPublic && !room.members.some((m) => m.userId === viewerId)) {
    throw new ForbiddenError('Not authorized to read messages in this private room.');
  }

  const docs = await getMessagesCollection()
    .find({ roomId })
    .sort({ createdAt: 1 })
    .limit(100)
    .toArray();
  const profileMap = await hydrateProfilesMap(docs.map((d) => d.userId));

  return docs.map((d) => {
    const prof = profileMap.get(d.userId);
    return {
      id: d._id,
      roomId: d.roomId,
      userId: d.userId,
      senderName: prof?.displayName ?? 'Listener',
      senderUsername: prof?.username ?? 'listener',
      avatarUrl: prof?.avatarUrl ?? null,
      content: d.content,
      type: d.messageType,
      createdAt: d.createdAt,
    };
  });
}

export async function sendRoomMessage(roomId: string, userId: string, content: string) {
  const room = await getRoomsCollection().findOne({ _id: roomId, isActive: true });
  if (!room) throw new NotFoundError('Listening room not found or closed.');
  assertMember(room, userId);

  const nowMs = Date.now();
  const key = `${roomId}:${userId}`;
  const recent = (messageRateBuckets.get(key) ?? []).filter((ts) => nowMs - ts < 10_000);
  if (recent.length >= 5) {
    throw new BadRequestError('You are sending messages too fast. Please wait a moment.', 'rate_limited');
  }
  recent.push(nowMs);
  messageRateBuckets.set(key, recent);

  const doc: RoomMessageDoc = {
    _id: generateUuid(),
    roomId,
    userId,
    content: content.trim(),
    messageType: 'message',
    createdAt: new Date(nowMs).toISOString(),
  };

  await getMessagesCollection().insertOne(doc);
  const prof = (await hydrateProfilesMap([userId])).get(userId);
  const dto = {
    id: doc._id,
    roomId: doc.roomId,
    userId: doc.userId,
    senderName: prof?.displayName ?? 'Listener',
    senderUsername: prof?.username ?? 'listener',
    avatarUrl: prof?.avatarUrl ?? null,
    content: doc.content,
    type: doc.messageType,
    createdAt: doc.createdAt,
  };

  emitToRoom(roomId, 'room:message', dto);
  return dto;
}

export async function listRoomDedications(roomId: string, viewerId: string) {
  const room = await getRoomsCollection().findOne({ _id: roomId });
  if (!room) throw new NotFoundError('Listening room not found.');
  if (!room.isPublic && !room.members.some((m) => m.userId === viewerId)) {
    throw new ForbiddenError('Not authorized to read dedications in this private room.');
  }

  const docs = await getDedicationsCollection()
    .find({ roomId })
    .sort({ createdAt: -1 })
    .limit(25)
    .toArray();
  const userIds = docs.flatMap((d) => (d.toUserId ? [d.fromUserId, d.toUserId] : [d.fromUserId]));
  const profileMap = await hydrateProfilesMap(userIds);
  const trackMap = await hydrateTracksMap(docs.map((d) => d.trackId));

  return docs.map((d) => {
    const track = trackMap.get(d.trackId);
    return {
      id: d._id,
      roomId: d.roomId,
      fromUserId: d.fromUserId,
      fromUserName: profileMap.get(d.fromUserId)?.displayName ?? 'Listener',
      toUserId: d.toUserId,
      toUserName: d.toUserId ? profileMap.get(d.toUserId)?.displayName ?? 'Listener' : null,
      trackId: d.trackId,
      trackTitle: track?.title ?? 'Track',
      trackArtist: track?.artist ?? 'Artist',
      note: d.note,
      createdAt: d.createdAt,
    };
  });
}

export async function createRoomDedication(
  roomId: string,
  fromUserId: string,
  input: { toUserId?: string | null; trackId: string; note: string }
) {
  const room = await getRoomsCollection().findOne({ _id: roomId, isActive: true });
  if (!room) throw new NotFoundError('Listening room not found or closed.');
  assertMember(room, fromUserId);

  if (input.toUserId && !room.members.some((m) => m.userId === input.toUserId)) {
    throw new BadRequestError('Dedication recipient must be a member of the room.');
  }

  const track = await getTracksCollection().findOne({ _id: input.trackId });
  if (!track) throw new NotFoundError('Dedicated track not found.');

  const doc: RoomDedicationDoc = {
    _id: generateUuid(),
    roomId,
    fromUserId,
    toUserId: input.toUserId ?? null,
    trackId: input.trackId,
    note: input.note.trim(),
    createdAt: new Date().toISOString(),
  };

  await getDedicationsCollection().insertOne(doc);
  const profileMap = await hydrateProfilesMap(
    doc.toUserId ? [fromUserId, doc.toUserId] : [fromUserId]
  );
  const senderName = profileMap.get(fromUserId)?.displayName ?? 'A listener';

  if (doc.toUserId && doc.toUserId !== fromUserId) {
    await createNotification({
      userId: doc.toUserId,
      type: 'dedication',
      title: `${senderName} dedicated "${track.title}" to you`,
      body: doc.note || 'Listen together in the room!',
      metadata: {
        roomId,
        dedicationId: doc._id,
        trackId: doc.trackId,
        fromUserId,
      },
    });
  }

  const dto = {
    id: doc._id,
    roomId: doc.roomId,
    fromUserId: doc.fromUserId,
    fromUserName: senderName,
    toUserId: doc.toUserId,
    toUserName: doc.toUserId ? profileMap.get(doc.toUserId)?.displayName ?? 'Listener' : null,
    trackId: doc.trackId,
    trackTitle: track.title,
    trackArtist: track.artistName,
    note: doc.note,
    createdAt: doc.createdAt,
  };

  emitToRoom(roomId, 'room:dedication', dto);
  return dto;
}
