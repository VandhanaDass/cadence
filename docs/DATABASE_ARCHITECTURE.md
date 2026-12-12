# Cadence Database Architecture & Security Guide

## 1. Overview

The database runs on **Supabase PostgreSQL** with **UUID primary keys**, strict foreign-key referential integrity, **Row Level Security (RLS)** on every user/room table, `SECURITY DEFINER` RPC functions for sensitive multi-table mutations, and **Supabase Realtime** channel authorization for private rooms and watch parties.

Migration files live in [`supabase/migrations/`](../supabase/migrations):
1. [`20261204_001_music_library.sql`](../supabase/migrations/20261204_001_music_library.sql) — Core music catalogue (`artists`, `genres`, `tracks`), `profiles`, `favorites`, `playlists`, `playlist_tracks`, seed tracks, and initial RLS policies.
2. [`20261204_002_complete_schema_and_security.sql`](../supabase/migrations/20261204_002_complete_schema_and_security.sql) — Adds `user_settings`, `radio_stations`, `listening_history`, `rooms`, `room_members`, `room_state`, `room_queue`, `messages`, `reactions`, `dedications`, `notifications`, `watch_parties`, `skip_votes`, triggers, non-recursive RLS helper functions, room RPC functions, and Realtime channel policies.

---

## 2. Entity-Relationship Diagram

```mermaid
erDiagram
    AUTH_USERS ||--|| PROFILES : "1:1"
    AUTH_USERS ||--|| USER_SETTINGS : "1:1"
    AUTH_USERS ||--o{ FAVORITES : "saves"
    AUTH_USERS ||--o{ PLAYLISTS : "owns"
    AUTH_USERS ||--o{ LISTENING_HISTORY : "logs"
    AUTH_USERS ||--o{ ROOMS : "hosts"
    AUTH_USERS ||--o{ ROOM_MEMBERS : "joins"
    AUTH_USERS ||--o{ MESSAGES : "posts"
    AUTH_USERS ||--o{ REACTIONS : "sends"
    AUTH_USERS ||--o{ NOTIFICATIONS : "receives"

    ARTISTS ||--o{ TRACKS : "creates"
    GENRES ||--o{ TRACKS : "categorizes"
    GENRES ||--o{ RADIO_STATIONS : "categorizes"

    TRACKS ||--o{ FAVORITES : "starred_in"
    TRACKS ||--o{ PLAYLIST_TRACKS : "included_in"
    TRACKS ||--o{ LISTENING_HISTORY : "played_in"
    TRACKS ||--o{ ROOM_QUEUE : "queued_in"
    TRACKS ||--o{ DEDICATIONS : "dedicated_in"

    PLAYLISTS ||--o{ PLAYLIST_TRACKS : "contains"

    ROOMS ||--o{ ROOM_MEMBERS : "has"
    ROOMS ||--|| ROOM_STATE : "tracks_playback"
    ROOMS ||--o{ ROOM_QUEUE : "queues"
    ROOMS ||--o{ MESSAGES : "contains"
    ROOMS ||--o{ REACTIONS : "contains"
    ROOMS ||--o{ DEDICATIONS : "contains"
    ROOMS ||--o| WATCH_PARTIES : "hosts_video"

    WATCH_PARTIES ||--o{ SKIP_VOTES : "collects"
```

---

## 3. Tables & Columns

### User Management
| Table | Purpose | Key Columns & Constraints |
|---|---|---|
| `profiles` | Public user profile linked 1:1 to `auth.users` | `id` (UUID PK/FK -> `auth.users`), `username` (UNIQUE), `display_name`, `avatar_url`, `bio`, `created_at`, `updated_at` |
| `user_settings` | Personal privacy, notification & theme settings | `user_id` (UUID PK/FK -> `auth.users`), `private_rooms_default`, `show_listening_activity`, `join_notifications`, `reaction_sounds`, `theme_accent` (CHECK), `created_at`, `updated_at` |

### Music Library
| Table | Purpose | Key Columns & Constraints |
|---|---|---|
| `artists` | Normalized artist directory | `id` (UUID PK), `name` (UNIQUE NOT NULL), `bio`, `image_url`, `created_at` |
| `genres` | Normalized genre taxonomy | `id` (UUID PK), `name` (UNIQUE), `slug` (UNIQUE), `created_at` |
| `tracks` | Authorized / self-created audio tracks | `id` (UUID PK), `title` (NOT NULL), `artist_id` (FK -> `artists`), `artist_name`, `genre_id` (FK -> `genres`), `genre`, `duration_seconds` (CHECK > 0), `artwork_url`, `audio_url`, `source_info`, `created_at`, `updated_at` |
| `radio_stations` | Curated radio streams | `id` (UUID PK), `name`, `genre_id` (FK -> `genres`), `stream_url`, `artwork_url`, `is_active`, `created_at` |
| `favorites` | Saved favourite tracks per user | `id` (UUID PK), `user_id` (FK -> `auth.users`), `track_id` (FK -> `tracks`), `created_at`, `UNIQUE(user_id, track_id)` |
| `playlists` | User-created playlists | `id` (UUID PK), `user_id` (FK -> `auth.users`), `name`, `description`, `cover_url`, `is_public`, `created_at`, `updated_at` |
| `playlist_tracks` | Ordered track entries in playlists | `id` (UUID PK), `playlist_id` (FK -> `playlists`), `track_id` (FK -> `tracks`), `position` (CHECK >= 0), `added_at`, `UNIQUE(playlist_id, track_id)` |
| `listening_history` | User playback audit trail | `id` (UUID PK), `user_id` (FK -> `auth.users`), `track_id` (FK -> `tracks`), `played_at` |

### Listening Rooms
| Table | Purpose | Key Columns & Constraints |
|---|---|---|
| `rooms` | Audio listening rooms & watch-party backing rooms | `id` (UUID PK), `name`, `description`, `host_id` (FK -> `auth.users`), `room_type` (`'audio' \| 'watch_party'`), `is_public`, `invite_code` (UNIQUE), `max_members` (CHECK 2..500), `is_active`, `created_at`, `updated_at` |
| `room_members` | Active participants & roles in a room | `id` (UUID PK), `room_id` (FK -> `rooms`), `user_id` (FK -> `auth.users`), `role` (`'host' \| 'moderator' \| 'listener'`), `joined_at`, `last_seen_at`, `UNIQUE(room_id, user_id)` |
| `room_state` | Single source of truth for synchronized audio playback | `room_id` (UUID PK/FK -> `rooms`), `current_track_id` (FK -> `tracks`), `playback_status` (`'playing' \| 'paused' \| 'buffering'`), `playback_position` (CHECK >= 0), `server_timestamp`, `host_id` (FK -> `auth.users`), `state_version` (CHECK >= 1), `updated_at` |
| `room_queue` | Upcoming shared track queue | `id` (UUID PK), `room_id` (FK -> `rooms`), `track_id` (FK -> `tracks`), `added_by` (FK -> `auth.users`), `position` (CHECK >= 0), `status` (`'queued' \| 'playing' \| 'played'`), `created_at` |

### Social Features
| Table | Purpose | Key Columns & Constraints |
|---|---|---|
| `messages` | Real-time room chat & system join/leave entries | `id` (UUID PK), `room_id` (FK -> `rooms`), `user_id` (FK -> `auth.users`), `content` (CHECK 1..1000 chars), `message_type` (`'message' \| 'system'`), `created_at` |
| `reactions` | Emoji reactions to tracks or messages | `id` (UUID PK), `room_id` (FK -> `rooms`), `user_id` (FK -> `auth.users`), `track_id` (FK -> `tracks`), `message_id` (FK -> `messages`), `emoji` (CHECK 1..16 chars), `created_at` |
| `dedications` | Song dedications between room participants | `id` (UUID PK), `room_id` (FK -> `rooms`), `from_user_id` (FK -> `auth.users`), `to_user_id` (FK -> `auth.users`), `track_id` (FK -> `tracks`), `note`, `created_at` |
| `notifications` | User-targeted inbox notifications | `id` (UUID PK), `user_id` (FK -> `auth.users`), `type`, `title`, `body`, `metadata` (JSONB), `is_read`, `created_at` |

### Watch Parties
| Table | Purpose | Key Columns & Constraints |
|---|---|---|
| `watch_parties` | Synchronized YouTube watch-together sessions | `id` (UUID PK), `room_id` (UNIQUE FK -> `rooms`), `host_id` (FK -> `auth.users`), `title`, `youtube_video_id` (CHECK 11-char ID), `invite_code` (UNIQUE), `is_public`, `playback_status`, `playback_position`, `server_timestamp`, `state_version`, `created_at`, `updated_at` |
| `skip_votes` | Per-user skip votes for watch parties | `id` (UUID PK), `watch_party_id` (FK -> `watch_parties`), `user_id` (FK -> `auth.users`), `video_id`, `created_at`, `UNIQUE(watch_party_id, user_id, video_id)` |

---

## 4. Row Level Security (RLS) Summary

All user and room tables have `ENABLE ROW LEVEL SECURITY` active:
- **Catalogue (`tracks`, `artists`, `genres`, `radio_stations`)**: Read-only for clients; no client `INSERT/UPDATE/DELETE` policies.
- **Personal Data (`profiles`, `user_settings`, `favorites`, `listening_history`, `notifications`)**: Users can only read/modify rows where `auth.uid()` matches `id` / `user_id` (authenticated users can view basic profiles).
- **Playlists (`playlists`, `playlist_tracks`)**: Readable when owned by `auth.uid()` or `is_public = true`; mutable **only** by the playlist owner.
- **Rooms (`rooms`, `room_members`, `room_state`, `room_queue`, `watch_parties`)**:
  - Public rooms are discoverable (`is_public = true`); private rooms are invisible to non-members.
  - Only hosts/moderators can update room settings or queue; **only the room host** can update `room_state` or `watch_parties` playback state.
  - Non-recursive `SECURITY DEFINER` helpers (`is_room_member`, `can_access_room`, `is_room_host`, `is_room_host_or_mod`) prevent RLS infinite recursion.
- **Room Social (`messages`, `reactions`, `dedications`, `skip_votes`)**: Strictly scoped to current members of the room (`public.is_room_member(room_id, auth.uid())`), preventing unauthorized reads or message spoofing.

---

## 5. Secure Database Functions (RPC)

All functions run with `SECURITY DEFINER`, `SET search_path = public, pg_temp`, explicit `auth.uid()` checks, and `REVOKE ALL FROM PUBLIC` / `GRANT EXECUTE ... TO authenticated`:

1. `generate_unique_invite_code(p_prefix)` — Generates collision-free uppercase invite codes across `rooms` and `watch_parties`.
2. `create_listening_room(p_name, p_description, p_is_public, p_room_type, p_initial_track_id)` — Atomically creates the room, assigns the creator as `'host'` in `room_members`, and initializes `room_state`.
3. `join_room_by_invite_code(p_invite_code)` — Validates code & active status, enforces `max_members`, adds the caller to `room_members`, and logs a system join message.
4. `leave_room(p_room_id)` — Removes the caller; if the host leaves, automatically promotes the earliest moderator (or earliest listener) to host and updates `rooms`, `room_state`, and `watch_parties`, or closes the room if empty.
5. `promote_room_host(p_room_id, p_new_host_id)` — Allows the current host to transfer host ownership to an existing room member.
6. `update_room_playback_state(p_room_id, p_track_id, p_status, p_position, p_expected_version)` — Enforces host-only playback control, increments `state_version`, stamps `server_timestamp = now()`, and supports optimistic version checking.

---

## 6. Realtime Configuration & Channel Security

- **Postgres Changes Publication**: `rooms`, `room_members`, `room_state`, `room_queue`, `messages`, `reactions`, `watch_parties`, and `skip_votes` are added to `supabase_realtime`.
- **Private Channels (`realtime.messages` RLS)**: Channels using topic format `room:<room_uuid>` or `watch:<room_uuid>` with `private: true` verify `public.is_room_member(room_uuid, auth.uid())` on both `SELECT` (subscribe/receive) and `INSERT` (broadcast/presence).

---

## 7. Running Migrations

### Option A: Supabase CLI
```bash
supabase link --project-ref <your-project-ref>
supabase db push
```

### Option B: Supabase Dashboard SQL Editor
1. Open **SQL Editor** in your Supabase project.
2. Run migrations `001` through `007` sequentially from [`supabase/migrations/`](../supabase/migrations):
   - `20261204_001_music_library.sql`
   - `20261204_002_complete_schema_and_security.sql`
   - `20261204_003_rooms_artwork_and_controls.sql`
   - `20261204_004_realtime_playback_sync.sql`
   - `20261204_005_social_rate_limits_and_notifications.sql`
   - `20261204_006_watch_party_sync_and_rpcs.sql`
   - `20261209_007_auth_onboarding_and_avatar_storage.sql`
   - `20261210_008_library_saved_tracks_and_playlist_rpcs.sql`
   - `20261211_009_living_room_themes_and_requests.sql`
3. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in `.env` (never expose `SUPABASE_SERVICE_ROLE_KEY` in frontend code).

---

## 8. Migration 007 — Auth, Onboarding & Avatar Storage

- **`profiles` Additions**: `onboarding_completed boolean`, `favorite_genres text[]`, lowercase username format check (`^[a-z0-9._-]{3,32}$`), unique index on `lower(username)`, and `guard_profile_columns()` trigger preventing mutations to `id` / `created_at`.
- **`user_settings` Additions**: `allow_friend_requests boolean`, `allow_room_invites boolean`, and `theme_mode` (`dark | light | system`).
- **Hardened `handle_new_user()`**: Auto-provisions `profiles` + `user_settings` with collision-safe username resolution if two accounts submit matching handles.
- **`public.is_username_available(p_username)`**: Read-only `SECURITY DEFINER` check returning boolean availability without exposing private emails or user IDs.
- **Storage Bucket `avatars`**: Provisions public read bucket limited to `2 MB` and `image/png`, `image/jpeg`, `image/webp`, `image/gif` MIME types with owner-scoped RLS (`(storage.foldername(name))[1] = auth.uid()::text`) for `INSERT`, `UPDATE`, and `DELETE`.

---

## 9. Migration 008 — Personal Library, Playlist Track RPCs & Cover Storage

- **`saved_tracks` Table**: Stores user-bookmarked tracks (`user_id -> auth.users.id`, `track_id -> tracks.id`, `created_at`) with `UNIQUE(user_id, track_id)` and owner-only RLS (`SELECT`, `INSERT`, `DELETE` where `auth.uid() = user_id`).
- **Playlist Integrity Guards**: Enforces `playlists.description` max length (`<= 500` chars) and `guard_playlist_columns()` `BEFORE UPDATE` trigger so clients cannot reassign `user_id` or `created_at`.
- **Atomic Playlist RPCs (`SECURITY DEFINER`, `auth.uid()` owner check)**:
  - `public.add_playlist_track(p_playlist_id, p_track_id)` — Acquires row lock on `playlists`, verifies `user_id = auth.uid()`, prevents duplicate `(playlist_id, track_id)`, and assigns `COALESCE(MAX(position), -1) + 1`.
  - `public.remove_playlist_track(p_playlist_id, p_track_id)` — Verifies owner, removes entry, and compacts contiguous `0..N-1` positions cleanly.
  - `public.reorder_playlist_tracks(p_playlist_id, p_ordered_track_ids)` — Verifies owner and that `p_ordered_track_ids` is an exact permutation of existing tracks, then atomically rewrites positions via temporary offset.
- **Storage Bucket `playlist-covers`**: Public read bucket limited to `3 MB` and `image/png`, `image/jpeg`, `image/webp`, `image/gif` with owner-folder RLS (`(storage.foldername(name))[1] = auth.uid()::text`).

---

## 10. Migration 009 — Living Rooms Theme Persistence

- **`rooms.theme_id`**: Non-null text column defaulting to `'late-night'` with `rooms_theme_id_check` restricting values to `'late-night'`, `'road-trip'`, `'study'`, `'throwback'`, and `'chill'`.
- **`public.update_room_theme(p_room_id, p_theme_id)`**: `SECURITY DEFINER` RPC validating `auth.uid()` is host or moderator (`is_room_host_or_mod`) and updating `rooms.theme_id`.
