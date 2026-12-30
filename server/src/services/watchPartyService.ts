import { randomBytes } from 'node:crypto';
import { getUsersCollection, getWatchPartiesCollection } from '../database/mongo.js';
import type { PlaybackStatus, WatchPartyDoc } from '../models/schemas.js';
import { emitToWatchParty } from '../realtime/socketServer.js';
import { generateUuid } from '../utils/crypto.js';
import { ConflictError, ForbiddenError, NotFoundError } from '../utils/errors.js';

function generateWatchCode(): string {
  return `WP-${randomBytes(3).toString('hex').toUpperCase()}`;
}

export async function listPublicWatchParties() {
  const parties = await getWatchPartiesCollection()
    .find({ isPublic: true, isActive: true })
    .sort({ createdAt: -1 })
    .limit(20)
    .toArray();

  const hostIds = Array.from(new Set(parties.map((p) => p.hostId)));
  const hosts =
    hostIds.length > 0
      ? await getUsersCollection()
          .find({ _id: { $in: hostIds } }, { projection: { _id: 1, 'profile.displayName': 1 } })
          .toArray()
      : [];
  const hostMap = new Map(hosts.map((u) => [u._id, u.profile.displayName]));

  return parties.map((p) => ({
    id: p._id,
    roomId: p.roomId,
    title: p.title,
    hostId: p.hostId,
    hostName: hostMap.get(p.hostId) ?? 'Host',
    inviteCode: p.inviteCode,
    youtubeVideoId: p.youtubeVideoId,
    isPublic: p.isPublic,
    isActive: p.isActive,
    playbackStatus: p.playbackStatus,
    playbackPosition: p.playbackPosition,
    serverTimestamp: p.serverTimestamp,
    updatedBy: p.updatedBy,
    version: p.stateVersion,
    viewerCount: p.members.length,
    createdAt: p.createdAt,
  }));
}

export async function createWatchParty(
  userId: string,
  input: { title: string; youtubeVideoId: string; isPublic: boolean }
) {
  const now = new Date().toISOString();
  const id = generateUuid();
  const doc: WatchPartyDoc = {
    _id: id,
    roomId: id,
    hostId: userId,
    title: input.title.trim(),
    youtubeVideoId: input.youtubeVideoId.trim(),
    inviteCode: generateWatchCode(),
    isPublic: input.isPublic,
    isActive: true,
    playbackStatus: 'paused',
    playbackPosition: 0,
    serverTimestamp: now,
    updatedBy: userId,
    stateVersion: 1,
    members: [{ userId, role: 'host', joinedAt: now }],
    createdAt: now,
    updatedAt: now,
  };

  await getWatchPartiesCollection().insertOne(doc);
  return getWatchPartyDetail(id, userId);
}

export async function joinWatchPartyByCode(userId: string, inviteCode: string) {
  const col = getWatchPartiesCollection();
  const party = await col.findOne({
    isActive: true,
    inviteCode: inviteCode.trim().toUpperCase(),
  });
  if (!party) {
    throw new NotFoundError('Watch party not found, ended, or invite code is invalid.');
  }

  if (!party.members.some((m) => m.userId === userId)) {
    const now = new Date().toISOString();
    await col.updateOne(
      { _id: party._id, 'members.userId': { $ne: userId } },
      {
        $push: { members: { userId, role: 'listener', joinedAt: now } },
        $set: { updatedAt: now },
      }
    );
  }

  return getWatchPartyDetail(party._id, userId);
}

export async function getWatchPartyDetail(partyId: string, viewerId: string) {
  const party = await getWatchPartiesCollection().findOne({ _id: partyId });
  if (!party) throw new NotFoundError('Watch party not found.');

  const member = party.members.find((m) => m.userId === viewerId);
  if (!party.isPublic && !member && party.hostId !== viewerId) {
    throw new ForbiddenError('You do not have access to this private watch party.');
  }

  const userIds = Array.from(new Set([party.hostId, ...party.members.map((m) => m.userId)]));
  const users = await getUsersCollection()
    .find({ _id: { $in: userIds } }, { projection: { _id: 1, profile: 1 } })
    .toArray();
  const userMap = new Map(users.map((u) => [u._id, u.profile]));

  return {
    party: {
      id: party._id,
      roomId: party.roomId,
      title: party.title,
      hostId: party.hostId,
      hostName: userMap.get(party.hostId)?.displayName ?? 'Host',
      inviteCode: party.inviteCode,
      youtubeVideoId: party.youtubeVideoId,
      isPublic: party.isPublic,
      isActive: party.isActive,
      playbackStatus: party.playbackStatus,
      playbackPosition: party.playbackPosition,
      serverTimestamp: party.serverTimestamp,
      updatedBy: party.updatedBy,
      version: party.stateVersion,
      viewerCount: party.members.length,
      createdAt: party.createdAt,
    },
    members: party.members.map((m) => {
      const prof = userMap.get(m.userId);
      return {
        id: `${party._id}:${m.userId}`,
        roomId: party.roomId,
        userId: m.userId,
        displayName: prof?.displayName ?? 'Viewer',
        username: prof?.username ?? 'viewer',
        avatarUrl: prof?.avatarUrl ?? null,
        role: m.role,
        joinedAt: m.joinedAt,
      };
    }),
    currentUserRole: member?.role ?? null,
    isMember: Boolean(member),
  };
}

export async function updateWatchPartyPlayback(
  partyId: string,
  userId: string,
  input: {
    youtubeVideoId?: string;
    playbackStatus: PlaybackStatus;
    playbackPosition: number;
    expectedVersion?: number;
  }
) {
  const col = getWatchPartiesCollection();
  const party = await col.findOne({ _id: partyId, isActive: true });
  if (!party) throw new NotFoundError('Watch party not found or ended.');

  // Phase 1: every active member of the party (plus the host) may control playback.
  // Non-members remain forbidden; ending the party stays host-only (see endWatchParty).
  const isMember = party.members.some((m) => m.userId === userId);
  if (party.hostId !== userId && !isMember) {
    throw new ForbiddenError('Only Watch Party members can control playback.');
  }

  const now = new Date().toISOString();
  const filter: Record<string, unknown> = { _id: partyId, isActive: true };
  if (input.expectedVersion !== undefined) {
    filter.stateVersion = input.expectedVersion;
  }

  const nextVersion = party.stateVersion + 1;
  const nextVideoId = input.youtubeVideoId ?? party.youtubeVideoId;

  const updated = await col.findOneAndUpdate(
    filter,
    {
      $set: {
        youtubeVideoId: nextVideoId,
        playbackStatus: input.playbackStatus,
        playbackPosition: input.playbackPosition,
        serverTimestamp: now,
        updatedBy: userId,
        stateVersion: nextVersion,
        updatedAt: now,
      },
    },
    { returnDocument: 'after' }
  );

  if (!updated) {
    throw new ConflictError('Stale watch party playback version.', 'stale_state');
  }

  const payload = {
    partyId,
    roomId: party.roomId,
    youtubeVideoId: nextVideoId,
    playbackStatus: input.playbackStatus,
    playbackPosition: input.playbackPosition,
    serverTimestamp: now,
    updatedBy: userId,
    version: nextVersion,
  };

  emitToWatchParty(partyId, 'watch:state_updated', payload);
  return payload;
}

export async function endWatchParty(partyId: string, userId: string) {
  const col = getWatchPartiesCollection();
  const party = await col.findOne({ _id: partyId });
  if (!party) throw new NotFoundError('Watch party not found.');
  if (party.hostId !== userId) {
    throw new ForbiddenError('Only the host can end this watch party.');
  }
  const now = new Date().toISOString();
  await col.updateOne({ _id: partyId }, { $set: { isActive: false, updatedAt: now } });
  emitToWatchParty(partyId, 'watch:ended', { partyId, endedAt: now });
}

export async function leaveWatchParty(partyId: string, userId: string) {
  const col = getWatchPartiesCollection();
  const party = await col.findOne({ _id: partyId });
  if (!party) throw new NotFoundError('Watch party not found.');
  if (party.hostId === userId) {
    throw new ForbiddenError('The host must end the watch party rather than leaving.');
  }
  if (!party.members.some((m) => m.userId === userId)) {
    throw new ForbiddenError('You are not a member of this watch party.');
  }
  const remaining = party.members.filter((m) => m.userId !== userId);
  await col.updateOne(
    { _id: partyId },
    { $set: { members: remaining, updatedAt: new Date().toISOString() } }
  );
}
