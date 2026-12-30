import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Db } from 'mongodb';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import { connectDatabase, ensureIndexes, setDatabaseForTesting } from '../src/database/mongo.js';
import { clearYouTubeSearchCache } from '../src/services/youtubeService.js';

type Doc = Record<string, unknown>;

function matchesFilter(doc: Doc, filter: Doc): boolean {
  if (!filter || Object.keys(filter).length === 0) return true;
  if (Array.isArray(filter.$or)) {
    return (filter.$or as Doc[]).some((sub) => matchesFilter(doc, sub));
  }
  for (const [key, value] of Object.entries(filter)) {
    if (key === '$text') {
      const q = String((value as { $search?: string }).$search ?? '').toLowerCase();
      const hay = `${doc.title ?? ''} ${doc.artistName ?? ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
      continue;
    }
    const actual = key.split('.').reduce<unknown>(
      (acc, part) => (acc && typeof acc === 'object' ? (acc as Doc)[part] : undefined),
      doc
    );
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      const ops = value as Doc;
      if ('$ne' in ops && actual === ops.$ne) return false;
      if ('$gt' in ops && !(String(actual ?? '') > String(ops.$gt))) return false;
    } else if (Array.isArray(actual)) {
      // dot-path array match not needed beyond $
      if (actual !== value) return false;
    } else if (actual !== value) {
      return false;
    }
  }
  return true;
}

function createMemoryDb(): { db: Db; createdIndexes: string[] } {
  const stores = new Map<string, Doc[]>();
  const createdIndexes: string[] = [];

  const getStore = (name: string) => {
    if (!stores.has(name)) stores.set(name, []);
    return stores.get(name)!;
  };

  const makeCollection = (name: string) => ({
    async createIndex(_spec: Doc, opts?: { name?: string }) {
      if (opts?.name) createdIndexes.push(`${name}:${opts.name}`);
      return opts?.name ?? 'idx';
    },
    async findOne(filter: Doc) {
      const hit = getStore(name).find((d) => matchesFilter(d, filter));
      return hit ? structuredClone(hit) : null;
    },
    find(filter: Doc = {}) {
      let rows = getStore(name).filter((d) => matchesFilter(d, filter)).map((d) => structuredClone(d));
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
    async updateOne(filter: Doc, update: { $set?: Doc }) {
      const store = getStore(name);
      if ('refreshTokens.tokenHash' in filter) {
        const user = store.find((d) => d._id === filter._id);
        if (!user) return { matchedCount: 0 };
        const tokens = (user.refreshTokens as Doc[]) ?? [];
        const match = tokens.find((t) => t.tokenHash === filter['refreshTokens.tokenHash']);
        if (match && update.$set && 'refreshTokens.$.revokedAt' in update.$set) {
          match.revokedAt = update.$set['refreshTokens.$.revokedAt'];
        }
        return { matchedCount: 1 };
      }
      const target = store.find((d) => matchesFilter(d, filter));
      if (!target) return { matchedCount: 0 };
      if (update.$set) {
        Object.assign(target, structuredClone(update.$set));
      }
      return { matchedCount: 1 };
    },
  });

  const db = {
    collection: (name: string) => makeCollection(name),
  } as unknown as Db;

  return { db, createdIndexes };
}

describe('Cadence MongoDB Backend Foundation', () => {
  const app = createApp();
  let createdIndexes: string[] = [];

  beforeEach(async () => {
    const mem = createMemoryDb();
    createdIndexes = mem.createdIndexes;
    setDatabaseForTesting(mem.db);
    await ensureIndexes(mem.db);
    clearYouTubeSearchCache();
  });

  afterEach(() => {
    setDatabaseForTesting(null);
    vi.restoreAllMocks();
  });

  it('requires MONGODB_URI when connecting without an initialized test DB and creates all expected indexes', async () => {
    setDatabaseForTesting(null);
    const originalMongoUri = env.MONGODB_URI;
    env.MONGODB_URI = undefined;
    try {
      await expect(connectDatabase(undefined, 'cadence')).rejects.toThrow('MONGODB_URI');
    } finally {
      env.MONGODB_URI = originalMongoUri;
    }
    expect(createdIndexes).toEqual(
      expect.arrayContaining([
        'users:uniq_users_email',
        'users:uniq_users_username',
        'users:idx_users_refresh_token_id',
        'tracks:uniq_tracks_youtube_video_id',
        'tracks:idx_tracks_genre',
        'tracks:idx_tracks_created_at',
        'tracks:idx_tracks_text_search',
      ])
    );
  });

  it('signs up, prevents duplicate email/username, logs in, rotates refresh tokens, and detects reuse', async () => {
    const availBefore = await request(app).get('/api/auth/username-available?username=ananya_music');
    expect(availBefore.status).toBe(200);
    expect(availBefore.body.available).toBe(true);

    const signup = await request(app).post('/api/auth/signup').send({
      fullName: 'Ananya',
      username: 'ananya_music',
      email: 'ananya@example.com',
      password: 'Password123!',
    });

    expect(signup.status).toBe(201);
    expect(signup.body.accessToken).toBeTruthy();
    expect(signup.body.refreshToken).toBeTruthy();
    expect(signup.body.user.passwordHash).toBeUndefined();
    expect(signup.body.user.refreshTokens).toBeUndefined();

    const dupEmail = await request(app).post('/api/auth/signup').send({
      fullName: 'Other',
      username: 'other_user',
      email: 'ananya@example.com',
      password: 'Password123!',
    });
    expect(dupEmail.status).toBe(409);

    const dupUser = await request(app).post('/api/auth/signup').send({
      fullName: 'Other',
      username: 'ananya_music',
      email: 'other@example.com',
      password: 'Password123!',
    });
    expect(dupUser.status).toBe(409);

    const me = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${signup.body.accessToken}`);
    expect(me.status).toBe(200);
    expect(me.body.user.profile.username).toBe('ananya_music');

    const refreshed = await request(app).post('/api/auth/refresh').send({
      refreshToken: signup.body.refreshToken,
    });
    expect(refreshed.status).toBe(200);
    expect(refreshed.body.refreshToken).not.toBe(signup.body.refreshToken);

    // Reusing the rotated token must fail and revoke active sessions
    const reuse = await request(app).post('/api/auth/refresh').send({
      refreshToken: signup.body.refreshToken,
    });
    expect(reuse.status).toBe(401);

    const forgot = await request(app).post('/api/auth/forgot-password').send({
      email: 'ananya@example.com',
    });
    expect(forgot.status).toBe(200);
    expect(forgot.body.emailDeliveryConfigured).toBe(false);
  });

  it('updates profile, settings, and completes onboarding for authenticated users only', async () => {
    const unauth = await request(app).get('/api/profile');
    expect(unauth.status).toBe(401);

    const signup = await request(app).post('/api/auth/signup').send({
      fullName: 'Karthik',
      username: 'karthik_beats',
      email: 'karthik@example.com',
      password: 'Password123!',
    });
    const token = signup.body.accessToken as string;

    const onboard = await request(app)
      .post('/api/onboarding')
      .set('Authorization', `Bearer ${token}`)
      .send({
        displayName: 'Karthik R',
        username: 'karthik_beats',
        bio: 'Tamil indie & synthwave',
        favoriteGenres: ['Tamil', 'Synthwave'],
        showListeningActivity: false,
        allowFriendRequests: true,
        allowRoomInvites: true,
      });
    expect(onboard.status).toBe(200);
    expect(onboard.body.profile.onboardingCompleted).toBe(true);
    expect(onboard.body.settings.showListeningActivity).toBe(false);

    const patchSettings = await request(app)
      .patch('/api/settings')
      .set('Authorization', `Bearer ${token}`)
      .send({ themeMode: 'dark' });
    expect(patchSettings.status).toBe(200);
    expect(patchSettings.body.settings.themeMode).toBe('dark');
  });

  it('validates YouTube search, handles missing key & quota errors, and upserts tracks', async () => {
    const badQuery = await request(app).get('/api/youtube/search?q=');
    expect(badQuery.status).toBe(400);

    const origKey = env.YOUTUBE_API_KEY;
    env.YOUTUBE_API_KEY = '';
    const missingKey = await request(app).get('/api/youtube/search?q=anirudh');
    expect(missingKey.status).toBe(503);
    expect(missingKey.body.error).toBe('proxy_not_configured');

    env.YOUTUBE_API_KEY = 'test-server-key';
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          error: { message: 'Quota exceeded', errors: [{ reason: 'quotaExceeded' }] },
        }),
        { status: 403, headers: { 'Content-Type': 'application/json' } }
      )
    );
    const quotaErr = await request(app).get('/api/youtube/search?q=tamil+hits');
    expect(quotaErr.status).toBe(429);
    expect(quotaErr.body.error).toBe('quota_exceeded');
    env.YOUTUBE_API_KEY = origKey;

    const signup = await request(app).post('/api/auth/signup').send({
      fullName: 'DJ',
      username: 'dj_cadence',
      email: 'dj@example.com',
      password: 'Password123!',
    });

    const upsert = await request(app)
      .post('/api/tracks/youtube-upsert')
      .set('Authorization', `Bearer ${signup.body.accessToken}`)
      .send({
        youtubeVideoId: 'jfKfPfyJRdk',
        title: 'Lofi Beats',
        artistName: 'Lofi Girl',
      });
    expect(upsert.status).toBe(200);
    expect(upsert.body.track.youtubeVideoId).toBe('jfKfPfyJRdk');

    const tracks = await request(app).get('/api/tracks');
    expect(tracks.status).toBe(200);
    expect(tracks.body.tracks).toHaveLength(1);
  });
});
