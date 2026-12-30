import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Db } from 'mongodb';
import { createApp } from '../src/app.js';
import { ensureIndexes, setDatabaseForTesting } from '../src/database/mongo.js';
import {
  setStorageProviderForTesting,
  type StorageProvider,
  type StorageUploadInput,
} from '../src/services/storageService.js';

type Doc = Record<string, unknown>;

function getByPath(doc: Doc, path: string): unknown {
  return path.split('.').reduce<unknown>(
    (acc, part) => (acc && typeof acc === 'object' ? (acc as Doc)[part] : undefined),
    doc
  );
}

function matchesFilter(doc: Doc, filter: Doc): boolean {
  if (!filter || Object.keys(filter).length === 0) return true;
  if (Array.isArray(filter.$or)) {
    return (filter.$or as Doc[]).some((sub) => matchesFilter(doc, sub));
  }
  if (filter.$expr && typeof filter.$expr === 'object') {
    const expr = filter.$expr as { $lt?: [{ $size?: string }, string] };
    if (expr.$lt && expr.$lt[0]?.$size) {
      const arrField = expr.$lt[0].$size.replace(/^\$/, '');
      const maxField = expr.$lt[1].replace(/^\$/, '');
      const arr = getByPath(doc, arrField);
      const max = Number(getByPath(doc, maxField) ?? 0);
      if (!Array.isArray(arr) || !(arr.length < max)) return false;
    }
  }
  for (const [key, value] of Object.entries(filter)) {
    if (key === '$or' || key === '$expr') continue;
    const actual = getByPath(doc, key);
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      const ops = value as Doc;
      if ('$ne' in ops) {
        if (Array.isArray(actual)) {
          // e.g., members.userId: { $ne: userId }
          if (key.includes('.')) {
            const [arrKey, propKey] = key.split('.');
            const arr = doc[arrKey!] as Doc[] | undefined;
            if (arr?.some((item) => item[propKey!] === ops.$ne)) return false;
          } else if (actual.includes(ops.$ne)) {
            return false;
          }
        } else if (key.includes('.')) {
          const [arrKey, propKey] = key.split('.');
          const arr = doc[arrKey!] as Doc[] | undefined;
          if (arr?.some((item) => item[propKey!] === ops.$ne)) return false;
        } else if (actual === ops.$ne) {
          return false;
        }
      }
      if ('$in' in ops && Array.isArray(ops.$in)) {
        if (!ops.$in.includes(actual)) return false;
      }
      if ('$exists' in ops) {
        if ((actual !== undefined) !== Boolean(ops.$exists)) return false;
      }
      if ('$gt' in ops && !(String(actual ?? '') > String(ops.$gt))) return false;
    } else if (key.includes('.') && Array.isArray(doc[key.split('.')[0]!])) {
      const [arrKey, propKey] = key.split('.');
      const arr = doc[arrKey!] as Doc[];
      if (!arr.some((item) => item[propKey!] === value)) return false;
    } else if (actual !== value) {
      return false;
    }
  }
  return true;
}

function applyUpdate(target: Doc, update: { $set?: Doc; $push?: Doc }) {
  if (update.$set) {
    Object.assign(target, structuredClone(update.$set));
  }
  if (update.$push) {
    for (const [k, v] of Object.entries(update.$push)) {
      if (!Array.isArray(target[k])) target[k] = [];
      (target[k] as unknown[]).push(structuredClone(v));
    }
  }
}

function createMemoryDb(): Db {
  const stores = new Map<string, Doc[]>();
  const getStore = (name: string) => {
    if (!stores.has(name)) stores.set(name, []);
    return stores.get(name)!;
  };

  const makeCollection = (name: string) => ({
    async createIndex(_spec: Doc, opts?: { name?: string }) {
      return opts?.name ?? 'idx';
    },
    async findOne(filter: Doc) {
      const hit = getStore(name).find((d) => matchesFilter(d, filter));
      return hit ? structuredClone(hit) : null;
    },
    find(filter: Doc = {}) {
      let rows = getStore(name)
        .filter((d) => matchesFilter(d, filter))
        .map((d) => structuredClone(d));
      const cursor = {
        sort() {
          return cursor;
        },
        limit(n: number) {
          rows = rows.slice(0, n);
          return cursor;
        },
        async toArray() {
          return rows;
        },
      };
      return cursor;
    },
    async insertOne(doc: Doc) {
      getStore(name).push(structuredClone(doc));
      return { insertedId: doc._id };
    },
    async updateOne(filter: Doc, update: { $set?: Doc; $push?: Doc }) {
      const target = getStore(name).find((d) => matchesFilter(d, filter));
      if (!target) return { matchedCount: 0 };
      applyUpdate(target, update);
      return { matchedCount: 1 };
    },
    async updateMany(filter: Doc, update: { $set?: Doc }) {
      let count = 0;
      for (const d of getStore(name)) {
        if (matchesFilter(d, filter)) {
          applyUpdate(d, update);
          count += 1;
        }
      }
      return { matchedCount: count };
    },
    async findOneAndUpdate(filter: Doc, update: { $set?: Doc; $push?: Doc }) {
      const target = getStore(name).find((d) => matchesFilter(d, filter));
      if (!target) return null;
      applyUpdate(target, update);
      return structuredClone(target);
    },
    async deleteOne(filter: Doc) {
      const store = getStore(name);
      const idx = store.findIndex((d) => matchesFilter(d, filter));
      if (idx >= 0) {
        store.splice(idx, 1);
        return { deletedCount: 1 };
      }
      return { deletedCount: 0 };
    },
  });

  return {
    collection: (name: string) => makeCollection(name),
  } as unknown as Db;
}

async function signupUser(app: ReturnType<typeof createApp>, username: string, email: string) {
  const res = await request(app).post('/api/auth/signup').send({
    fullName: username,
    username,
    email,
    password: 'Password123!',
  });
  return {
    userId: res.body.user.id as string,
    token: res.body.accessToken as string,
  };
}

const PNG_BYTES = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]);
const JPEG_BYTES = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]);
const GIF_BYTES = Buffer.from('GIF89a\x01\x00\x01\x00\x00\x00\x00;', 'binary');
const WEBP_BYTES = Buffer.concat([
  Buffer.from('RIFF'),
  Buffer.from([0x10, 0x00, 0x00, 0x00]),
  Buffer.from('WEBP'),
  Buffer.from('VP8 '),
]);

interface CapturedUpload extends StorageUploadInput {
  body: Uint8Array;
}

function createFakeStorage() {
  const uploads: CapturedUpload[] = [];
  const provider: StorageProvider = {
    async uploadObject(input) {
      uploads.push({
        ...input,
        body: new Uint8Array(input.body),
      });
      return {
        publicUrl: `https://storage.test/${input.bucket}/${input.objectPath}`,
      };
    },
  };
  return { provider, uploads };
}

function sendRawUpload(
  app: ReturnType<typeof createApp>,
  path: '/api/uploads/avatar' | '/api/uploads/playlist-cover',
  token: string | null,
  contentType: string,
  body: Buffer
) {
  const req = request(app).post(path).set('Content-Type', contentType);
  if (token) req.set('Authorization', `Bearer ${token}`);
  return req.send(body);
}

describe('Cadence Backend Features (Prompt 3/5)', () => {
  const app = createApp();

  beforeEach(async () => {
    const mem = createMemoryDb();
    setDatabaseForTesting(mem);
    await ensureIndexes(mem);
  });

  afterEach(() => {
    setDatabaseForTesting(null);
  });

  it('handles library favorites, saved tracks, history, and playlist CRUD with ownership checks', async () => {
    const host = await signupUser(app, 'maya_host', 'maya@example.com');
    const other = await signupUser(app, 'arjun_user', 'arjun@example.com');

    const trackRes = await request(app)
      .post('/api/tracks/youtube-upsert')
      .set('Authorization', `Bearer ${host.token}`)
      .send({ youtubeVideoId: 'abc123xyz', title: 'Vaseegara', artistName: 'Bombay Jayashri' });
    const trackId = trackRes.body.track.id as string;

    await request(app)
      .post(`/api/library/favorites/${trackId}`)
      .set('Authorization', `Bearer ${host.token}`)
      .expect(200);
    await request(app)
      .post('/api/library/history')
      .set('Authorization', `Bearer ${host.token}`)
      .send({ trackId })
      .expect(201);

    const pl = await request(app)
      .post('/api/playlists')
      .set('Authorization', `Bearer ${host.token}`)
      .send({ name: 'Tamil Night Drive', isPublic: false });
    expect(pl.status).toBe(201);
    const playlistId = pl.body.playlist.id as string;

    await request(app)
      .post(`/api/playlists/${playlistId}/tracks`)
      .set('Authorization', `Bearer ${host.token}`)
      .send({ trackId })
      .expect(200);

    // Other user cannot read or modify private playlist
    await request(app)
      .get(`/api/playlists/${playlistId}`)
      .set('Authorization', `Bearer ${other.token}`)
      .expect(403);
    await request(app)
      .delete(`/api/playlists/${playlistId}`)
      .set('Authorization', `Bearer ${other.token}`)
      .expect(403);

    const snap = await request(app)
      .get('/api/library/snapshot')
      .set('Authorization', `Bearer ${host.token}`);
    expect(snap.status).toBe(200);
    expect(snap.body.favoriteIds).toContain(trackId);
    expect(snap.body.recentHistoryIds).toContain(trackId);
    expect(snap.body.playlists).toHaveLength(1);
  });

  it('enforces private room isolation, capacity, collaborative playback, queue, dedications, and notifications', async () => {
    const host = await signupUser(app, 'room_host', 'host@example.com');
    const listener = await signupUser(app, 'room_guest', 'guest@example.com');
    const outsider = await signupUser(app, 'room_out', 'out@example.com');
    const nonMember = await signupUser(app, 'room_nonmember', 'nonmember@example.com');

    const trackRes = await request(app)
      .post('/api/tracks/youtube-upsert')
      .set('Authorization', `Bearer ${host.token}`)
      .send({ youtubeVideoId: 'vid999111', title: 'Munbe Vaa', artistName: 'A. R. Rahman' });
    const trackId = trackRes.body.track.id as string;
    const track2Res = await request(app)
      .post('/api/tracks/youtube-upsert')
      .set('Authorization', `Bearer ${host.token}`)
      .send({ youtubeVideoId: 'vid999112', title: 'Kannukkul Nilavu', artistName: 'Ilaiyaraaja' });
    const track2Id = track2Res.body.track.id as string;

    const roomRes = await request(app)
      .post('/api/rooms')
      .set('Authorization', `Bearer ${host.token}`)
      .send({ name: 'Private Tamil Lounge', isPublic: false, maxMembers: 2, themeId: 'late-night' });
    expect(roomRes.status).toBe(201);
    const roomId = roomRes.body.room.id as string;
    const inviteCode = roomRes.body.room.inviteCode as string;

    // Non-member cannot read private room
    await request(app)
      .get(`/api/rooms/${roomId}`)
      .set('Authorization', `Bearer ${listener.token}`)
      .expect(403);

    // Join via invite code
    const joined = await request(app)
      .post('/api/rooms/join')
      .set('Authorization', `Bearer ${listener.token}`)
      .send({ identifier: inviteCode });
    expect(joined.status).toBe(200);
    expect(joined.body.isMember).toBe(true);

    // Capacity reached (maxMembers = 2)
    const full = await request(app)
      .post('/api/rooms/join')
      .set('Authorization', `Bearer ${outsider.token}`)
      .send({ identifier: inviteCode });
    expect(full.status).toBe(409);

    // Non-members cannot control playback or queue in a private room
    await request(app)
      .post(`/api/rooms/${roomId}/playback`)
      .set('Authorization', `Bearer ${nonMember.token}`)
      .send({ trackId, playbackStatus: 'playing', playbackPosition: 10 })
      .expect(403);
    await request(app)
      .post(`/api/rooms/${roomId}/queue`)
      .set('Authorization', `Bearer ${nonMember.token}`)
      .send({ action: 'add', trackId })
      .expect(403);
    await request(app)
      .post(`/api/rooms/${roomId}/queue/advance`)
      .set('Authorization', `Bearer ${nonMember.token}`)
      .expect(403);

    // Any normal room member can play, pause, and seek playback
    const play = await request(app)
      .post(`/api/rooms/${roomId}/playback`)
      .set('Authorization', `Bearer ${listener.token}`)
      .send({ playbackStatus: 'playing', playbackPosition: 10 });
    expect(play.status).toBe(200);
    expect(play.body.state.playbackStatus).toBe('playing');
    expect(play.body.state.playbackPosition).toBe(10);

    const pause = await request(app)
      .post(`/api/rooms/${roomId}/playback`)
      .set('Authorization', `Bearer ${listener.token}`)
      .send({ playbackStatus: 'paused', playbackPosition: 25 });
    expect(pause.status).toBe(200);
    expect(pause.body.state.playbackStatus).toBe('paused');
    expect(pause.body.state.playbackPosition).toBe(25);

    const seek = await request(app)
      .post(`/api/rooms/${roomId}/playback`)
      .set('Authorization', `Bearer ${listener.token}`)
      .send({ playbackStatus: 'paused', playbackPosition: 42 });
    expect(seek.status).toBe(200);
    expect(seek.body.state.playbackPosition).toBe(42);

    // Members can manage and advance the shared queue; payloads stay hydrated for the UI
    const queueAdd = await request(app)
      .post(`/api/rooms/${roomId}/queue`)
      .set('Authorization', `Bearer ${listener.token}`)
      .send({ action: 'add', trackId });
    expect(queueAdd.status).toBe(200);
    expect(queueAdd.body.queue).toHaveLength(1);
    expect(queueAdd.body.queue[0]).toMatchObject({
      roomId,
      trackId,
      addedByName: 'room_guest',
      status: 'queued',
      track: {
        id: trackId,
        title: 'Munbe Vaa',
        artist: 'A. R. Rahman',
      },
    });
    await request(app)
      .post(`/api/rooms/${roomId}/queue`)
      .set('Authorization', `Bearer ${listener.token}`)
      .send({ action: 'add', trackId: track2Id })
      .expect(200);

    const adv = await request(app)
      .post(`/api/rooms/${roomId}/queue/advance`)
      .set('Authorization', `Bearer ${listener.token}`);
    expect(adv.status).toBe(200);
    expect(adv.body.state.currentTrackId).toBe(trackId);
    expect(adv.body.state.playbackStatus).toBe('playing');
    expect(Array.isArray(adv.body.queue)).toBe(true);
    expect(adv.body.queue).toHaveLength(1);
    expect(adv.body.queue[0]).toMatchObject({
      roomId,
      trackId: track2Id,
      status: 'queued',
      track: {
        id: track2Id,
        title: 'Kannukkul Nilavu',
        artist: 'Ilaiyaraaja',
      },
    });

    // Dedication to non-member fails; dedication to member creates notification
    await request(app)
      .post(`/api/rooms/${roomId}/dedications`)
      .set('Authorization', `Bearer ${host.token}`)
      .send({ toUserId: outsider.userId, trackId, note: 'For you' })
      .expect(400);

    await request(app)
      .post(`/api/rooms/${roomId}/dedications`)
      .set('Authorization', `Bearer ${host.token}`)
      .send({ toUserId: listener.userId, trackId, note: 'Enjoy!' })
      .expect(201);

    const notifs = await request(app)
      .get('/api/notifications')
      .set('Authorization', `Bearer ${listener.token}`);
    expect(notifs.status).toBe(200);
    expect(notifs.body.notifications).toHaveLength(1);
    expect(notifs.body.notifications[0].isRead).toBe(false);

    await request(app)
      .patch('/api/notifications/read-all')
      .set('Authorization', `Bearer ${listener.token}`)
      .expect(200);
  });

  it('serializes concurrent room queue updates without losing tracks', async () => {
    const host = await signupUser(app, 'queue_host', 'queuehost@example.com');
    const trackOne = await request(app)
      .post('/api/tracks/youtube-upsert')
      .set('Authorization', `Bearer ${host.token}`)
      .send({ youtubeVideoId: 'vidqueue1', title: 'Track One', artistName: 'Artist One' });
    const trackTwo = await request(app)
      .post('/api/tracks/youtube-upsert')
      .set('Authorization', `Bearer ${host.token}`)
      .send({ youtubeVideoId: 'vidqueue2', title: 'Track Two', artistName: 'Artist Two' });
    const trackOneId = trackOne.body.track.id as string;
    const trackTwoId = trackTwo.body.track.id as string;

    const room = await request(app)
      .post('/api/rooms')
      .set('Authorization', `Bearer ${host.token}`)
      .send({ name: 'Concurrent Queue Room', isPublic: true, maxMembers: 5 });
    expect(room.status).toBe(201);
    const roomId = room.body.room.id as string;

    const [first, second] = await Promise.all([
      request(app)
        .post(`/api/rooms/${roomId}/queue`)
        .set('Authorization', `Bearer ${host.token}`)
        .send({ action: 'add', trackId: trackOneId }),
      request(app)
        .post(`/api/rooms/${roomId}/queue`)
        .set('Authorization', `Bearer ${host.token}`)
        .send({ action: 'add', trackId: trackTwoId }),
    ]);
    expect(first.status).toBe(200);
    expect(second.status).toBe(200);

    const detail = await request(app)
      .get(`/api/rooms/${roomId}`)
      .set('Authorization', `Bearer ${host.token}`);
    expect(detail.status).toBe(200);
    expect(detail.body.queue).toHaveLength(2);
    expect(detail.body.queue.map((q: { trackId: string }) => q.trackId).sort()).toEqual(
      [trackOneId, trackTwoId].sort()
    );
    for (const item of detail.body.queue as Array<{ trackId: string; track: { id: string } | null }>) {
      expect(item.track?.id).toBe(item.trackId);
    }
  });

  it('lets every active Watch Party member control playback while keeping admin actions host-only', async () => {
    const host = await signupUser(app, 'wp_host', 'wphost@example.com');
    const member = await signupUser(app, 'wp_member', 'wpmember@example.com');
    const outsider = await signupUser(app, 'wp_outsider', 'wpoutsider@example.com');

    const wp = await request(app)
      .post('/api/watch-parties')
      .set('Authorization', `Bearer ${host.token}`)
      .send({ title: 'Live Concert', youtubeVideoId: 'jfKfPfyJRdk', isPublic: true });
    expect(wp.status).toBe(201);
    const partyId = wp.body.party.id as string;
    const inviteCode = wp.body.party.inviteCode as string;

    await request(app)
      .post('/api/watch-parties/join')
      .set('Authorization', `Bearer ${member.token}`)
      .send({ inviteCode })
      .expect(200);

    // Non-members cannot control playback (403), even for a public party.
    await request(app)
      .post(`/api/watch-parties/${partyId}/playback`)
      .set('Authorization', `Bearer ${outsider.token}`)
      .send({ playbackStatus: 'playing', playbackPosition: 42 })
      .expect(403);

    // Any active member can play, pause, seek and change the video.
    const play = await request(app)
      .post(`/api/watch-parties/${partyId}/playback`)
      .set('Authorization', `Bearer ${member.token}`)
      .send({ playbackStatus: 'playing', playbackPosition: 42 });
    expect(play.status).toBe(200);
    expect(play.body.state.playbackStatus).toBe('playing');
    expect(play.body.state.playbackPosition).toBe(42);

    const pause = await request(app)
      .post(`/api/watch-parties/${partyId}/playback`)
      .set('Authorization', `Bearer ${member.token}`)
      .send({ playbackStatus: 'paused', playbackPosition: 60 });
    expect(pause.status).toBe(200);
    expect(pause.body.state.playbackStatus).toBe('paused');
    expect(pause.body.state.playbackPosition).toBe(60);

    const seek = await request(app)
      .post(`/api/watch-parties/${partyId}/playback`)
      .set('Authorization', `Bearer ${member.token}`)
      .send({ playbackStatus: 'paused', playbackPosition: 128 });
    expect(seek.status).toBe(200);
    expect(seek.body.state.playbackPosition).toBe(128);

    const videoChange = await request(app)
      .post(`/api/watch-parties/${partyId}/playback`)
      .set('Authorization', `Bearer ${member.token}`)
      .send({ youtubeVideoId: 'dQw4w9WgXcQ', playbackStatus: 'playing', playbackPosition: 0 });
    expect(videoChange.status).toBe(200);
    expect(videoChange.body.state.youtubeVideoId).toBe('dQw4w9WgXcQ');

    // The host retains full playback control as well.
    const hostPlay = await request(app)
      .post(`/api/watch-parties/${partyId}/playback`)
      .set('Authorization', `Bearer ${host.token}`)
      .send({ playbackStatus: 'paused', playbackPosition: 5 });
    expect(hostPlay.status).toBe(200);
    expect(hostPlay.body.state.playbackStatus).toBe('paused');

    const detail = await request(app)
      .get(`/api/watch-parties/${partyId}`)
      .set('Authorization', `Bearer ${host.token}`);
    expect(detail.status).toBe(200);
    expect(detail.body.party.title).toBe('Live Concert');
    expect(detail.body.party.inviteCode).toBe(inviteCode);
    expect(detail.body.party.hostId).toBe(host.userId);
    const currentVersion = detail.body.party.version as number;

    // Stale expectedVersion conflicts are rejected instead of silently overwriting.
    const stale = await request(app)
      .post(`/api/watch-parties/${partyId}/playback`)
      .set('Authorization', `Bearer ${member.token}`)
      .send({ playbackStatus: 'playing', playbackPosition: 9, expectedVersion: currentVersion - 1 });
    expect(stale.status).toBe(409);
    expect(stale.body.error).toBe('stale_state');

    // Concurrent updates carrying the same expectedVersion: exactly one wins.
    const [first, second] = await Promise.all([
      request(app)
        .post(`/api/watch-parties/${partyId}/playback`)
        .set('Authorization', `Bearer ${member.token}`)
        .send({ playbackStatus: 'playing', playbackPosition: 10, expectedVersion: currentVersion }),
      request(app)
        .post(`/api/watch-parties/${partyId}/playback`)
        .set('Authorization', `Bearer ${member.token}`)
        .send({ playbackStatus: 'paused', playbackPosition: 20, expectedVersion: currentVersion }),
    ]);
    expect([first.status, second.status].sort()).toEqual([200, 409]);

    const afterConflict = await request(app)
      .get(`/api/watch-parties/${partyId}`)
      .set('Authorization', `Bearer ${host.token}`);
    expect(afterConflict.body.party.version).toBe(currentVersion + 1);

    // Ending the party stays host-only.
    await request(app)
      .post(`/api/watch-parties/${partyId}/end`)
      .set('Authorization', `Bearer ${member.token}`)
      .expect(403);
    await request(app)
      .post(`/api/watch-parties/${partyId}/end`)
      .set('Authorization', `Bearer ${host.token}`)
      .expect(200);

    const ended = await request(app)
      .get(`/api/watch-parties/${partyId}`)
      .set('Authorization', `Bearer ${host.token}`);
    expect(ended.body.party.isActive).toBe(false);
  });

});

describe('Cadence backend image uploads', () => {
  const app = createApp();
  let fakeStorage: ReturnType<typeof createFakeStorage>;

  beforeEach(async () => {
    const mem = createMemoryDb();
    setDatabaseForTesting(mem);
    await ensureIndexes(mem);
    fakeStorage = createFakeStorage();
    setStorageProviderForTesting(fakeStorage.provider);
  });

  afterEach(() => {
    setDatabaseForTesting(null);
    setStorageProviderForTesting(undefined);
  });

  it('uploads all supported formats to owner-scoped avatar and playlist-cover paths', async () => {
    const user = await signupUser(app, 'upload_formats', 'uploadformats@example.com');
    const formats = [
      { mime: 'image/png', bytes: PNG_BYTES, ext: 'png' },
      { mime: 'image/jpeg', bytes: JPEG_BYTES, ext: 'jpg' },
      { mime: 'image/webp', bytes: WEBP_BYTES, ext: 'webp' },
      { mime: 'image/gif', bytes: GIF_BYTES, ext: 'gif' },
    ] as const;

    for (const format of formats) {
      const avatarRes = await sendRawUpload(
        app,
        '/api/uploads/avatar',
        user.token,
        format.mime,
        Buffer.from(format.bytes)
      );
      expect(avatarRes.status).toBe(200);
      expect(Object.keys(avatarRes.body)).toEqual(['avatarUrl']);
      expect(avatarRes.body.avatarUrl).toMatch(
        new RegExp(
          `^https://storage\\.test/avatars/${user.userId}/avatar-[0-9a-f-]{36}\\.${format.ext}$`
        )
      );

      const coverRes = await sendRawUpload(
        app,
        '/api/uploads/playlist-cover',
        user.token,
        format.mime,
        Buffer.from(format.bytes)
      );
      expect(coverRes.status).toBe(200);
      expect(Object.keys(coverRes.body)).toEqual(['coverUrl']);
      expect(coverRes.body.coverUrl).toMatch(
        new RegExp(
          `^https://storage\\.test/playlist-covers/${user.userId}/cover-[0-9a-f-]{36}\\.${format.ext}$`
        )
      );
    }

    expect(fakeStorage.uploads).toHaveLength(8);
    expect(new Set(fakeStorage.uploads.map((u) => u.objectPath)).size).toBe(8);
    for (let i = 0; i < fakeStorage.uploads.length; i += 1) {
      const captured = fakeStorage.uploads[i]!;
      const format = formats[Math.floor(i / 2)]!;
      expect(captured.objectPath.startsWith(`${user.userId}/`)).toBe(true);
      expect(captured.bucket).toBe(i % 2 === 0 ? 'avatars' : 'playlist-covers');
      expect(captured.contentType).toBe(format.mime);
      expect(Buffer.from(captured.body).equals(format.bytes)).toBe(true);
    }
  });

  it('rejects unauthenticated upload requests on both endpoints', async () => {
    const avatarRes = await sendRawUpload(
      app,
      '/api/uploads/avatar',
      null,
      'image/png',
      PNG_BYTES
    );
    expect(avatarRes.status).toBe(401);

    const coverRes = await request(app)
      .post('/api/uploads/playlist-cover')
      .set('Authorization', 'Bearer invalid-token')
      .set('Content-Type', 'image/png')
      .send(PNG_BYTES);
    expect(coverRes.status).toBe(401);
    expect(fakeStorage.uploads).toHaveLength(0);
  });

  it('rejects unsupported media types and spoofed MIME or signature mismatches', async () => {
    const user = await signupUser(app, 'upload_spoof', 'uploadspoof@example.com');
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>');

    const unsupported = await sendRawUpload(
      app,
      '/api/uploads/avatar',
      user.token,
      'image/svg+xml',
      svg
    );
    expect(unsupported.status).toBe(400);
    expect(unsupported.body.error).toBe('invalid_file_type');

    const mismatched = await sendRawUpload(
      app,
      '/api/uploads/avatar',
      user.token,
      'image/png',
      JPEG_BYTES
    );
    expect(mismatched.status).toBe(400);
    expect(mismatched.body.error).toBe('file_type_mismatch');

    const notAnImage = await sendRawUpload(
      app,
      '/api/uploads/playlist-cover',
      user.token,
      'image/jpeg',
      Buffer.from('not really a jpeg file')
    );
    expect(notAnImage.status).toBe(400);
    expect(notAnImage.body.error).toBe('invalid_file_signature');

    const legacyMetadataOnly = await request(app)
      .post('/api/uploads/avatar')
      .set('Authorization', `Bearer ${user.token}`)
      .send({ contentType: 'image/png', sizeBytes: 1024 });
    expect(legacyMetadataOnly.status).toBe(400);
    expect(legacyMetadataOnly.body.error).toBe('invalid_file_type');

    expect(fakeStorage.uploads).toHaveLength(0);
  });

  it('rejects empty and oversized files while accepting an exact 2 MB image', async () => {
    const user = await signupUser(app, 'upload_sizes', 'uploadsizes@example.com');

    const emptyAvatar = await sendRawUpload(
      app,
      '/api/uploads/avatar',
      user.token,
      'image/png',
      Buffer.alloc(0)
    );
    expect(emptyAvatar.status).toBe(400);
    expect(emptyAvatar.body.error).toBe('invalid_file_size');

    const emptyCover = await request(app)
      .post('/api/uploads/playlist-cover')
      .set('Authorization', `Bearer ${user.token}`)
      .set('Content-Type', 'image/png')
      .send();
    expect(emptyCover.status).toBe(400);
    expect(emptyCover.body.error).toBe('invalid_file_size');

    const exactMax = Buffer.concat([PNG_BYTES, Buffer.alloc(2 * 1024 * 1024 - PNG_BYTES.length)]);
    const accepted = await sendRawUpload(
      app,
      '/api/uploads/avatar',
      user.token,
      'image/png',
      exactMax
    );
    expect(accepted.status).toBe(200);
    expect(fakeStorage.uploads).toHaveLength(1);
    expect(fakeStorage.uploads[0]!.body.length).toBe(2 * 1024 * 1024);

    const tooLarge = Buffer.concat([PNG_BYTES, Buffer.alloc(2 * 1024 * 1024 + 1)]);
    const oversizedAvatar = await sendRawUpload(
      app,
      '/api/uploads/avatar',
      user.token,
      'image/png',
      tooLarge
    );
    expect(oversizedAvatar.status).toBe(413);
    expect(oversizedAvatar.body.error).toBe('file_too_large');

    const oversizedCover = await sendRawUpload(
      app,
      '/api/uploads/playlist-cover',
      user.token,
      'image/png',
      tooLarge
    );
    expect(oversizedCover.status).toBe(413);
    expect(oversizedCover.body.error).toBe('file_too_large');
    expect(fakeStorage.uploads).toHaveLength(1);
  });

  it('returns 503 storage_not_configured when storage credentials are absent', async () => {
    const user = await signupUser(app, 'upload_missing_cfg', 'uploadmissingcfg@example.com');
    setStorageProviderForTesting(null);

    const avatarRes = await sendRawUpload(
      app,
      '/api/uploads/avatar',
      user.token,
      'image/png',
      PNG_BYTES
    );
    expect(avatarRes.status).toBe(503);
    expect(avatarRes.body.error).toBe('storage_not_configured');

    const coverRes = await sendRawUpload(
      app,
      '/api/uploads/playlist-cover',
      user.token,
      'image/jpeg',
      JPEG_BYTES
    );
    expect(coverRes.status).toBe(503);
    expect(coverRes.body.error).toBe('storage_not_configured');
    expect(fakeStorage.uploads).toHaveLength(0);
  });

  it('maps storage provider failures to a safe 502 response on both endpoints', async () => {
    const user = await signupUser(app, 'upload_provider_fail', 'uploadproviderfail@example.com');
    const failingProvider: StorageProvider = {
      async uploadObject() {
        throw new Error('provider-secret-detail-should-not-leak');
      },
    };
    setStorageProviderForTesting(failingProvider);

    for (const path of ['/api/uploads/avatar', '/api/uploads/playlist-cover'] as const) {
      const res = await sendRawUpload(app, path, user.token, 'image/png', PNG_BYTES);
      expect(res.status).toBe(502);
      expect(res.body).toEqual({
        error: 'storage_provider_error',
        message: 'Image storage is temporarily unavailable. Please try again.',
      });
      expect(JSON.stringify(res.body)).not.toContain('provider-secret-detail');
    }
  });

  it('derives unique user-owned paths and ignores client-supplied path or bucket hints', async () => {
    const userA = await signupUser(app, 'upload_owner_a', 'uploadownera@example.com');
    const userB = await signupUser(app, 'upload_owner_b', 'uploadownerb@example.com');

    const first = await request(app)
      .post('/api/uploads/avatar?bucket=evil&path=../../etc/passwd')
      .set('Authorization', `Bearer ${userA.token}`)
      .set('Content-Type', 'image/png')
      .set('x-object-path', '../override.png')
      .set('x-bucket', 'evil-bucket')
      .send(PNG_BYTES);
    expect(first.status).toBe(200);

    const second = await sendRawUpload(
      app,
      '/api/uploads/avatar',
      userA.token,
      'image/png',
      PNG_BYTES
    );
    expect(second.status).toBe(200);

    const otherUser = await sendRawUpload(
      app,
      '/api/uploads/playlist-cover',
      userB.token,
      'image/png',
      PNG_BYTES
    );
    expect(otherUser.status).toBe(200);

    expect(fakeStorage.uploads).toHaveLength(3);
    const [firstUpload, secondUpload, thirdUpload] = fakeStorage.uploads;
    expect(firstUpload!.bucket).toBe('avatars');
    expect(firstUpload!.objectPath).toMatch(
      new RegExp(`^${userA.userId}/avatar-[0-9a-f-]{36}\\.png$`)
    );
    expect(firstUpload!.objectPath).not.toContain('..');
    expect(firstUpload!.objectPath).not.toContain('evil');
    expect(secondUpload!.objectPath).not.toBe(firstUpload!.objectPath);
    expect(secondUpload!.objectPath.startsWith(`${userA.userId}/`)).toBe(true);
    expect(thirdUpload!.bucket).toBe('playlist-covers');
    expect(thirdUpload!.objectPath).toMatch(
      new RegExp(`^${userB.userId}/cover-[0-9a-f-]{36}\\.png$`)
    );
  });

  it('rate limits uploads per authenticated user', async () => {
    const user = await signupUser(app, 'upload_ratelimit', 'uploadratelimit@example.com');

    for (let attempt = 0; attempt < 10; attempt += 1) {
      const res = await sendRawUpload(
        app,
        '/api/uploads/avatar',
        user.token,
        'image/png',
        PNG_BYTES
      );
      expect(res.status).toBe(200);
    }

    const limited = await sendRawUpload(
      app,
      '/api/uploads/avatar',
      user.token,
      'image/png',
      PNG_BYTES
    );
    expect(limited.status).toBe(429);
    expect(limited.body.error).toBe('rate_limited');
    expect(fakeStorage.uploads).toHaveLength(10);
  });
});
