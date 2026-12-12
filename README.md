# Cadence — Social Music & Watch-Together Web Application

Cadence is an original social music-listening and synchronized YouTube watch-party web application built with **React, TypeScript, Vite, Tailwind CSS, and Supabase**.

---

## Features

- **Authentication & User Profiles**: Email/password registration, login, logout, password recovery, route protection (`ProtectedRoute` when Supabase is configured), customizable profile (`display_name`, `username`, `bio`), and user privacy/notification/theme preferences.
- **Music Discovery & HTML5 Audio Player**: Search, genre filters, sorting (`Newest`, `Title`, `Artist`), persistent global `HTMLAudioElement` playback across page navigation, mini-player, seek bar, volume/mute, shuffle, repeat (`Off` / `All` / `One`), queue management, and 6 self-created original `.wav` sample tracks (`public/audio/`).
- **Personal Library, Favourites & Playlists**: Personal Music Library (`/library`) with saved tracks, saved artists & albums, real listening history, search, and sorting; duplicate-protected favourites (`/favorites`); create/edit/delete playlists with confirmation dialog, artwork upload, track reordering via atomic PostgreSQL RPCs, share links, and global queue playback.
- **Living Rooms & Social Listening**: Create public or private rooms with invite codes, join across browser tabs, choose from 5 signature Living Room atmosphere themes (`Late Night`, `Road Trip`, `Study`, `Throwback`, `Chill`) with Web Audio frequency-reactive glows, ambient particles, glowing avatar auras, floating visual reactions, collaborative song requests, host/moderator controls, and Supabase Realtime Presence & Broadcast sync.
- **Real-Time Synchronized Music Playback**: Server-timestamped `room_state` with monotonic `state_version`, Supabase Realtime Broadcast (`playback_sync` / `queue_sync`), `±0.75s` drift correction threshold, late-joiner catchup, reconnect resync, shared queue reordering, and host/moderator-only enforcement in PostgreSQL.
- **Live Chat, Reactions, Dedications & Notifications**: Real-time room chat with message history, rate limiting (both client & PostgreSQL triggers), expiring emoji reactions, song dedications, and in-app notifications (`NotificationBell`).
- **Watch Parties (YouTube IFrame Player API)**: Dedicated video rooms supporting `watch?v=`, `youtu.be/`, `embed/`, `live/`, and `shorts/` URLs, synced play/pause/seek, `1.25s` drift correction, owner-embed restriction handling, and integrated chat/reactions.

---

## Technology Stack

- **Frontend**: React 19, TypeScript, Vite 8, Tailwind CSS v4, React Router v7, Lucide Icons
- **Backend & Realtime**: Supabase Auth, Supabase PostgreSQL (Row Level Security + `SECURITY DEFINER` RPCs), Supabase Realtime (Broadcast, Presence, Postgres Changes)
- **Media**: HTML5 Audio API, Official YouTube IFrame Player API
- **Testing & Deployment**: Vitest + React Testing Library (`tests/unit`, `tests/components`), Playwright Chromium E2E (`tests/app.spec.ts`), Vercel (`https://cadence-chi-cyan.vercel.app`)

---

## Architecture & Folder Structure

```text
cadence/
├── public/audio/                # 6 self-created sample .wav tracks
├── docs/
│   ├── DATABASE_ARCHITECTURE.md # ER diagram, schema, RLS & RPC docs
│   └── DESIGN_SYSTEM.md         # CSS tokens, themes, UI component rules
├── supabase/migrations/         # Sequential SQL migrations (001–009)
├── src/
│   ├── components/
│   │   ├── auth/                # AuthCardLayout
│   │   ├── common/              # Logo, Badge, Button, EqualizerBars
│   │   ├── feedback/            # ToastProvider
│   │   ├── layout/              # Sidebar, TopBar, MobileNav, MiniPlayerSlot
│   │   ├── media/               # AudioVisualizer, MusicReactiveBackdrop
│   │   ├── motion/              # MotionPrimitives
│   │   ├── rooms/               # LivingRoomStage, ChatPanel (chat, reactions, dedications)
│   │   ├── ui/                  # ArtworkCover, Avatar, TrackCard, RoomCard, Dialog, etc.
│   │   └── watch/               # YouTubeSyncPlayer (YT IFrame API wrapper)
│   ├── context/                 # ThemeContext, AuthContext, LibraryContext, PlayerContext
│   ├── data/                    # Landing preview & sample catalog metadata
│   ├── hooks/                   # useRoomPresence, useRoomSync, useRoomSocial, useWatchPartySync
│   ├── layouts/                 # PublicLayout, AppLayout
│   ├── lib/                     # env.ts, supabase.ts, syncMath.ts, youtube.ts, livingRoomThemes.ts
│   ├── pages/                   # Landing, Auth, App, and Social pages (19 routes)
│   ├── services/                # Dashboard, Tracks, MusicProvider, Library, Rooms, Sync, Social, WatchParty
│   ├── styles/                  # tokens.css design tokens
│   └── types/                   # Shared TypeScript interfaces
├── tests/                       # Vitest unit/component tests & Playwright E2E spec
├── vercel.json                  # SPA routing rewrites & security headers
└── .env.example                 # Public environment variable template
```

---

## Local Setup & Installation

### 1. Install Dependencies
```bash
cd cadence
npm install
```

### 2. Configure Environment Variables
Copy `.env.example` to `.env`:
```env
VITE_SUPABASE_URL=https://your-project-id.supabase.co
VITE_SUPABASE_ANON_KEY=your-supabase-anon-key
VITE_APP_NAME=Cadence
VITE_APP_URL=http://localhost:5173
```
> **Security Note:** Never expose `SUPABASE_SERVICE_ROLE_KEY` in any `VITE_*` variable or frontend source file.

When `.env` is not configured, Cadence runs transparently in **Demo Mode** with self-created sample audio, local browser persistence (`localStorage`), and multi-tab demo sync (`BroadcastChannel`).

### 3. Apply Supabase Database Migrations & Avatar Storage
Run the migrations in [`supabase/migrations/`](./supabase/migrations) in order (`001` through `009`) via the Supabase SQL Editor or Supabase CLI (`supabase db push`).
- Migration `007` extends `profiles` & `user_settings` for onboarding, enforces username format/uniqueness, protects immutable columns, and provisions the `avatars` Storage bucket (PNG/JPG/WebP/GIF, max 2 MB, owner-scoped `${auth.uid()}/` RLS).
- Migration `008` adds `saved_tracks`, playlist owner/description integrity triggers & constraints, atomic `SECURITY DEFINER` playlist RPCs (`add_playlist_track`, `remove_playlist_track`, `reorder_playlist_tracks`), and the `playlist-covers` Storage bucket (max 3 MB, owner-folder RLS).
- Migration `009` adds persisted Living Room atmosphere `theme_id` (`late-night`, `road-trip`, `study`, `throwback`, `chill`) on `public.rooms` and host/moderator-validated `update_room_theme` RPC.
See [`docs/DATABASE_ARCHITECTURE.md`](./docs/DATABASE_ARCHITECTURE.md) for full details.

### 4. Configure Supabase Authentication & Redirect URLs
In **Supabase Dashboard → Authentication → URL Configuration**:
- **Site URL**: `http://localhost:5173` (update to your Vercel production URL upon deployment)
- **Additional Redirect URLs**:
  - `http://localhost:5173/onboarding`
  - `http://localhost:5173/reset-password`
  - `http://localhost:5173/dashboard`
  - `http://localhost:5173/home`
  - `https://your-vercel-domain.vercel.app/onboarding`
  - `https://your-vercel-domain.vercel.app/reset-password`
  - `https://your-vercel-domain.vercel.app/dashboard`
  - `https://your-vercel-domain.vercel.app/home`

In **Authentication → Providers → Email**:
- Enable **Email** sign-in and optionally **Confirm email** for verification links before onboarding.

### 5. Local Development & Quality Checks
```bash
npm run dev        # Start Vite dev server
npm run lint       # ESLint check
npm run typecheck  # Strict TypeScript check
npm test           # Vitest unit & component tests
npm run build      # Production build to dist/
npm run preview    # Preview built dist/ locally
npm run test:e2e   # Playwright end-to-end tests
```

---

## Testing

- **TypeScript & Build**: `npm run typecheck && npm run build`
- **Database & RLS Verification**: Tested migrations `001`–`009` in embedded PostgreSQL (`PGlite`) covering user isolation, `saved_tracks` & playlist/favourite ownership, atomic playlist RPCs, Living Room `theme_id` & `update_room_theme` permissions, private room access, host-only playback & settings RPCs, message/reaction rate limits, and dedication auto-notifications.
- **Browser E2E Flows**: Verified in headless Chromium across desktop (`1280x800`), tablet (`768x1024`), and mobile (`390x844`) viewports for all routes, audio playback controls, library CRUD + refresh persistence, 3-session demo sync, two-tab chat/reactions/dedications, and Watch Party YouTube URL handling.

---

## Deploying to Vercel & Live Preview

- **Verified GitHub Repository:** https://github.com/VandhanaDass/cadence (`main` branch)
- **Current Production Deployment:** https://cadence-chi-cyan.vercel.app (configured in **Demo Mode** until Supabase environment variables are added)

1. Push updates to GitHub (`git push origin main`) or deploy directly via Vercel CLI (`npx vercel --prod`).
2. Import or link the project in **Vercel** (Framework Preset: **Vite**, Build Command: `npm run build`, Output Directory: `dist`).
3. Add Environment Variables in Vercel Project Settings:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
   - `VITE_APP_NAME=Cadence`
   - `VITE_APP_URL=https://cadence-chi-cyan.vercel.app`
4. [`vercel.json`](./vercel.json) handles SPA client-side route rewrites (`/(.*) -> /index.html`) so refreshing `/rooms/...`, `/playlists/...`, or `/watch/...` works cleanly.
5. Update **Supabase → Authentication → URL Configuration** with your deployed Vercel domain.

---

## Known Limitations

- **Synchronization Accuracy**: Browser audio/video playback across networks cannot guarantee sample-accurate lockstep due to RTT jitter, buffering, and browser autoplay policies; Cadence targets practical synchronization (`±0.75s` for audio, `±1.25s` for YouTube video).
- **YouTube Platform Constraints**: Videos whose owners disable embedding (errors `101`/`150`), private/deleted videos (`100`), and some YouTube Shorts cannot be embedded outside YouTube.
- **Unconfigured Cloud State**: Without `.env` Supabase credentials, authentication and cross-device cloud sync remain inactive and the app operates in local Demo Mode.
