import {
  getLibraryItemsCollection,
  getListeningHistoryCollection,
  getPlaylistsCollection,
  getTracksCollection,
  getUsersCollection,
} from '../database/mongo.js';
import type { LibraryItemKind, PlaylistDoc, PlaylistTrackItemEmbedded } from '../models/schemas.js';
import { generateUuid } from '../utils/crypto.js';
import { BadRequestError, ForbiddenError, NotFoundError } from '../utils/errors.js';

const ACCENT_PAIRS: Array<[string, string]> = [
  ['#1E1B4B', '#F59E0B'],
  ['#4338CA', '#F59E0B'],
  ['#0F0F23', '#4338CA'],
  ['#1E1B4B', '#38BDF8'],
];

async function assertTrackExists(trackId: string): Promise<void> {
  const track = await getTracksCollection().findOne({ _id: trackId }, { projection: { _id: 1 } });
  if (!track) {
    throw new NotFoundError('Track not found in catalogue.');
  }
}

export async function getLibrarySnapshot(userId: string) {
  const [items, history, playlists] = await Promise.all([
    getLibraryItemsCollection().find({ userId }).sort({ createdAt: -1 }).toArray(),
    getListeningHistoryCollection().find({ userId }).sort({ playedAt: -1 }).limit(25).toArray(),
    getPlaylistsCollection().find({ ownerId: userId }).sort({ updatedAt: -1 }).toArray(),
  ]);

  const favoriteIds = items.filter((i) => i.kind === 'favorite').map((i) => i.trackId);
  const savedTrackIds = items.filter((i) => i.kind === 'saved').map((i) => i.trackId);
  const recentHistoryIds = Array.from(new Set(history.map((h) => h.trackId)));

  const user = await getUsersCollection().findOne(
    { _id: userId },
    { projection: { 'profile.displayName': 1 } }
  );
  const creatorName = user?.profile?.displayName ?? 'You';

  return {
    favoriteIds,
    savedTrackIds,
    recentHistoryIds,
    playlists: playlists.map((pl) => formatPlaylistDto(pl, userId, creatorName)),
  };
}

export async function addLibraryItem(userId: string, trackId: string, kind: LibraryItemKind) {
  await assertTrackExists(trackId);
  const col = getLibraryItemsCollection();
  const existing = await col.findOne({ userId, trackId, kind });
  if (existing) return existing;

  const doc = {
    _id: generateUuid(),
    userId,
    trackId,
    kind,
    createdAt: new Date().toISOString(),
  };
  await col.insertOne(doc);
  return doc;
}

export async function removeLibraryItem(userId: string, trackId: string, kind: LibraryItemKind) {
  await getLibraryItemsCollection().deleteOne({ userId, trackId, kind });
}

export async function recordListeningHistory(userId: string, trackId: string) {
  await assertTrackExists(trackId);
  const doc = {
    _id: generateUuid(),
    userId,
    trackId,
    playedAt: new Date().toISOString(),
  };
  await getListeningHistoryCollection().insertOne(doc);
  return doc;
}

function formatPlaylistDto(pl: PlaylistDoc, viewerId: string | null, creatorName: string) {
  const ordered = [...pl.items].sort((a, b) => a.position - b.position);
  return {
    id: pl._id,
    ownerId: pl.ownerId,
    creatorName,
    isOwner: Boolean(viewerId && pl.ownerId === viewerId),
    name: pl.name,
    description: pl.description,
    coverUrl: pl.coverUrl,
    isPublic: pl.isPublic,
    trackIds: ordered.map((i) => i.trackId),
    gradientFrom: pl.gradientFrom,
    gradientTo: pl.gradientTo,
    createdAt: pl.createdAt,
    updatedAt: pl.updatedAt,
  };
}

export async function listUserAndPublicPlaylists(userId: string) {
  const docs = await getPlaylistsCollection()
    .find({ $or: [{ ownerId: userId }, { isPublic: true }] })
    .sort({ updatedAt: -1 })
    .limit(50)
    .toArray();

  const ownerIds = Array.from(new Set(docs.map((d) => d.ownerId)));
  const owners =
    ownerIds.length > 0
      ? await getUsersCollection()
          .find({ _id: { $in: ownerIds } }, { projection: { _id: 1, 'profile.displayName': 1 } })
          .toArray()
      : [];
  const ownerMap = new Map(owners.map((u) => [u._id, u.profile.displayName]));

  return docs.map((pl) => formatPlaylistDto(pl, userId, ownerMap.get(pl.ownerId) ?? 'Listener'));
}

export async function getPlaylistById(playlistId: string, viewerId: string | null) {
  const pl = await getPlaylistsCollection().findOne({ _id: playlistId });
  if (!pl) throw new NotFoundError('Playlist not found.');
  if (!pl.isPublic && pl.ownerId !== viewerId) {
    throw new ForbiddenError('You do not have access to this private playlist.');
  }
  const owner = await getUsersCollection().findOne(
    { _id: pl.ownerId },
    { projection: { 'profile.displayName': 1 } }
  );
  return formatPlaylistDto(pl, viewerId, owner?.profile?.displayName ?? 'Listener');
}

export async function createPlaylist(
  userId: string,
  input: { name: string; description: string; coverUrl?: string | null; isPublic: boolean }
) {
  const now = new Date().toISOString();
  const [gradientFrom, gradientTo] = ACCENT_PAIRS[Math.floor(Math.random() * ACCENT_PAIRS.length)]!;
  const doc: PlaylistDoc = {
    _id: generateUuid(),
    ownerId: userId,
    name: input.name.trim(),
    description: input.description.trim(),
    coverUrl: input.coverUrl ?? null,
    isPublic: input.isPublic,
    items: [],
    gradientFrom,
    gradientTo,
    createdAt: now,
    updatedAt: now,
  };
  await getPlaylistsCollection().insertOne(doc);
  const owner = await getUsersCollection().findOne(
    { _id: userId },
    { projection: { 'profile.displayName': 1 } }
  );
  return formatPlaylistDto(doc, userId, owner?.profile?.displayName ?? 'You');
}

export async function updatePlaylist(
  userId: string,
  playlistId: string,
  updates: { name?: string; description?: string; coverUrl?: string | null; isPublic?: boolean }
) {
  const col = getPlaylistsCollection();
  const pl = await col.findOne({ _id: playlistId });
  if (!pl) throw new NotFoundError('Playlist not found.');
  if (pl.ownerId !== userId) {
    throw new ForbiddenError('Only the playlist owner can update this playlist.');
  }

  const next: PlaylistDoc = {
    ...pl,
    name: updates.name !== undefined ? updates.name.trim() : pl.name,
    description: updates.description !== undefined ? updates.description.trim() : pl.description,
    coverUrl: updates.coverUrl !== undefined ? updates.coverUrl : pl.coverUrl,
    isPublic: updates.isPublic !== undefined ? updates.isPublic : pl.isPublic,
    updatedAt: new Date().toISOString(),
  };

  await col.updateOne(
    { _id: playlistId },
    {
      $set: {
        name: next.name,
        description: next.description,
        coverUrl: next.coverUrl,
        isPublic: next.isPublic,
        updatedAt: next.updatedAt,
      },
    }
  );
  return formatPlaylistDto(next, userId, 'You');
}

export async function deletePlaylist(userId: string, playlistId: string) {
  const col = getPlaylistsCollection();
  const pl = await col.findOne({ _id: playlistId });
  if (!pl) throw new NotFoundError('Playlist not found.');
  if (pl.ownerId !== userId) {
    throw new ForbiddenError('Only the playlist owner can delete this playlist.');
  }
  await col.deleteOne({ _id: playlistId });
}

export async function addTrackToPlaylist(userId: string, playlistId: string, trackId: string) {
  await assertTrackExists(trackId);
  const col = getPlaylistsCollection();
  const pl = await col.findOne({ _id: playlistId });
  if (!pl) throw new NotFoundError('Playlist not found.');
  if (pl.ownerId !== userId) {
    throw new ForbiddenError('Only the playlist owner can modify tracks.');
  }
  if (pl.items.some((i) => i.trackId === trackId)) {
    return formatPlaylistDto(pl, userId, 'You');
  }

  const nextItems: PlaylistTrackItemEmbedded[] = [
    ...pl.items,
    { trackId, position: pl.items.length, addedAt: new Date().toISOString() },
  ];
  const updatedAt = new Date().toISOString();
  await col.updateOne({ _id: playlistId }, { $set: { items: nextItems, updatedAt } });
  return formatPlaylistDto({ ...pl, items: nextItems, updatedAt }, userId, 'You');
}

export async function removeTrackFromPlaylist(userId: string, playlistId: string, trackId: string) {
  const col = getPlaylistsCollection();
  const pl = await col.findOne({ _id: playlistId });
  if (!pl) throw new NotFoundError('Playlist not found.');
  if (pl.ownerId !== userId) {
    throw new ForbiddenError('Only the playlist owner can modify tracks.');
  }

  const nextItems = pl.items
    .filter((i) => i.trackId !== trackId)
    .sort((a, b) => a.position - b.position)
    .map((item, idx) => ({ ...item, position: idx }));
  const updatedAt = new Date().toISOString();
  await col.updateOne({ _id: playlistId }, { $set: { items: nextItems, updatedAt } });
  return formatPlaylistDto({ ...pl, items: nextItems, updatedAt }, userId, 'You');
}

export async function reorderPlaylistTracks(
  userId: string,
  playlistId: string,
  orderedTrackIds: string[]
) {
  const col = getPlaylistsCollection();
  const pl = await col.findOne({ _id: playlistId });
  if (!pl) throw new NotFoundError('Playlist not found.');
  if (pl.ownerId !== userId) {
    throw new ForbiddenError('Only the playlist owner can reorder tracks.');
  }

  if (new Set(orderedTrackIds).size !== orderedTrackIds.length) {
    throw new BadRequestError('Duplicate track IDs in reorder payload.');
  }

  const byId = new Map(pl.items.map((i) => [i.trackId, i]));
  const reordered: PlaylistTrackItemEmbedded[] = [];
  for (const tid of orderedTrackIds) {
    const item = byId.get(tid);
    if (item) {
      reordered.push({ ...item, position: reordered.length });
      byId.delete(tid);
    }
  }
  for (const leftover of byId.values()) {
    reordered.push({ ...leftover, position: reordered.length });
  }

  const updatedAt = new Date().toISOString();
  await col.updateOne({ _id: playlistId }, { $set: { items: reordered, updatedAt } });
  return formatPlaylistDto({ ...pl, items: reordered, updatedAt }, userId, 'You');
}
