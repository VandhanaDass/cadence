import { describe, expect, it } from 'vitest';
import type { Db } from 'mongodb';
import { runSupabaseToMongoMigration } from '../src/scripts/migrateFromSupabase.js';

type Doc = Record<string, unknown>;

function createUpsertMemoryDb() {
  const stores = new Map<string, Map<string, Doc>>();
  const getMap = (name: string) => {
    if (!stores.has(name)) stores.set(name, new Map());
    return stores.get(name)!;
  };

  const db = {
    collection: (name: string) => ({
      async updateOne(filter: Doc, update: { $set?: Doc; $setOnInsert?: Doc }) {
        const store = getMap(name);
        const key = String(filter._id ?? `${filter.kind}:${filter.userId}:${filter.trackId}`);
        const existing = store.get(key) ?? {};
        const next: Doc = { ...existing };
        if (!store.has(key) && update.$setOnInsert) {
          Object.assign(next, structuredClone(update.$setOnInsert));
        }
        if (update.$set) {
          Object.assign(next, structuredClone(update.$set));
        }
        store.set(key, next);
        return { matchedCount: existing._id ? 1 : 0, upsertedCount: existing._id ? 0 : 1 };
      },
    }),
  } as unknown as Db;

  return { db, stores };
}

describe('Supabase-to-MongoDB Migration Utility (Prompt 5/5)', () => {
  it('fails explicitly when live Supabase or MongoDB credentials are absent', async () => {
    await expect(
      runSupabaseToMongoMigration({
        supabaseUrl: '',
        supabaseServiceRoleKey: '',
        mongoUri: '',
      })
    ).rejects.toThrow('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY');
  });

  it('migrates all supported collections idempotently, preserves IDs, and skips invalid rows', async () => {
    const { db, stores } = createUpsertMemoryDb();

    const fixtures: Record<string, Doc[]> = {
      profiles: [
        { id: 'u-1', username: 'ananya', display_name: 'Ananya', bio: 'Tamil Indie', favorite_genres: ['Tamil'] },
        { id: '', username: '' }, // invalid -> skipped
      ],
      user_settings: [{ user_id: 'u-1', private_rooms_default: false, show_listening_activity: true }],
      tracks: [{ id: 't-1', title: 'Vaseegara', artist_name: 'Bombay Jayashri', duration_seconds: 290 }],
      favorites: [{ user_id: 'u-1', track_id: 't-1' }],
      saved_tracks: [{ user_id: 'u-1', track_id: 't-1' }],
      listening_history: [{ id: 'h-1', user_id: 'u-1', track_id: 't-1', played_at: '2026-12-30T00:00:00Z' }],
      playlists: [{ id: 'p-1', user_id: 'u-1', name: 'Favorites Mix', is_public: true }],
      playlist_tracks: [{ playlist_id: 'p-1', track_id: 't-1', position: 0 }],
      rooms: [{ id: 'r-1', host_id: 'u-1', name: 'Late Night', is_public: true, invite_code: 'CAD-1234' }],
      room_members: [{ room_id: 'r-1', user_id: 'u-1', role: 'host' }],
      room_state: [{ room_id: 'r-1', current_track_id: 't-1', playback_status: 'playing', state_version: 2 }],
      room_queue: [{ id: 'q-1', room_id: 'r-1', track_id: 't-1', added_by: 'u-1', position: 0, status: 'queued' }],
      messages: [{ id: 'm-1', room_id: 'r-1', user_id: 'u-1', content: 'Hello!', message_type: 'message' }],
      dedications: [{ id: 'd-1', room_id: 'r-1', from_user_id: 'u-1', to_user_id: null, track_id: 't-1', note: 'Vibes' }],
      notifications: [{ id: 'n-1', user_id: 'u-1', type: 'dedication', title: 'Hi', body: 'Listen', is_read: false }],
      watch_parties: [{ id: 'w-1', room_id: 'r-1', host_id: 'u-1', title: 'Live', youtube_video_id: 'jfKfPfyJRdk', invite_code: 'WP-999' }],
    };

    const fetchTableOverride = async (table: string) => fixtures[table] ?? [];

    const first = await runSupabaseToMongoMigration({ dbOverride: db, fetchTableOverride });
    const second = await runSupabaseToMongoMigration({ dbOverride: db, fetchTableOverride });

    expect(first.users).toBe(1);
    expect(first.tracks).toBe(1);
    expect(first.libraryItems).toBe(2);
    expect(first.playlists).toBe(1);
    expect(first.rooms).toBe(1);
    expect(first.messages).toBe(1);
    expect(first.dedications).toBe(1);
    expect(first.notifications).toBe(1);
    expect(first.watchParties).toBe(1);
    expect(first.skipped).toHaveLength(1);

    // Retry is idempotent (same document count in store)
    expect(second.users).toBe(1);
    expect(stores.get('users')?.size).toBe(1);
    expect(stores.get('users')?.get('u-1')?.passwordHash).toBe('');
  });
});
