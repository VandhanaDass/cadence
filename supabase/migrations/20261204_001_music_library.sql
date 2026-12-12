-- Cadence Music Library, Favourites & Playlists Schema
-- Idempotent migration: checks existence before creating tables, indexes, and RLS policies.
-- Uses built-in PostgreSQL 13+ gen_random_uuid().

-- 1. Profiles (created if not yet provisioned by Auth phase)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text unique,
  display_name text,
  avatar_url text,
  bio text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Artists & Genres (normalized catalog lookup tables)
create table if not exists public.artists (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  bio text,
  image_url text,
  created_at timestamptz not null default now()
);

create table if not exists public.genres (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  slug text not null unique,
  created_at timestamptz not null default now()
);

-- 3. Tracks
create table if not exists public.tracks (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(trim(title)) between 1 and 200),
  artist_id uuid references public.artists(id) on delete set null,
  artist_name text not null,
  genre_id uuid references public.genres(id) on delete set null,
  genre text not null default 'Music',
  duration_seconds integer not null check (duration_seconds > 0),
  artwork_url text,
  audio_url text not null,
  source_info text not null default 'Authorized Sample',
  created_at timestamptz not null default now()
);

create index if not exists idx_tracks_created_at on public.tracks (created_at desc);
create index if not exists idx_tracks_genre on public.tracks (genre);

-- Seed self-created sample tracks (safe idempotent upsert)
insert into public.tracks (id, title, artist_name, genre, duration_seconds, audio_url, source_info)
values
  ('00000000-0000-4000-8000-000000000001', 'Moonlit Cassette', 'Kaito & Solis', 'Lo-Fi Beats', 16, '/audio/moonlit-cassette.wav', 'Self-Created Original Synth WAV'),
  ('00000000-0000-4000-8000-000000000002', 'Orbital Drift', 'Vesper Wave', 'Synthwave', 16, '/audio/orbital-drift.wav', 'Self-Created Original Synth WAV'),
  ('00000000-0000-4000-8000-000000000003', 'Glass Horizon', 'Nora Halcyon', 'Ambient', 18, '/audio/glass-horizon.wav', 'Self-Created Original Synth WAV'),
  ('00000000-0000-4000-8000-000000000004', 'Velvet Rain', 'Milo Park', 'Chillhop', 15, '/audio/velvet-rain.wav', 'Self-Created Original Synth WAV'),
  ('00000000-0000-4000-8000-000000000005', 'Subtle Parallax', 'Aether Unit', 'Indie Electronic', 16, '/audio/subtle-parallax.wav', 'Self-Created Original Synth WAV'),
  ('00000000-0000-4000-8000-000000000006', 'Quiet Architecture', 'Sora Lind', 'Deep Focus', 18, '/audio/quiet-architecture.wav', 'Self-Created Original Synth WAV')
on conflict (id) do nothing;

-- 4. Favourites
create table if not exists public.favorites (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  track_id uuid not null references public.tracks(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint favorites_user_track_unique unique (user_id, track_id)
);

create index if not exists idx_favorites_user_created on public.favorites (user_id, created_at desc);

-- 5. Playlists
create table if not exists public.playlists (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 120),
  description text not null default '',
  cover_url text,
  is_public boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_playlists_user_updated on public.playlists (user_id, updated_at desc);
create index if not exists idx_playlists_public on public.playlists (is_public) where is_public = true;

-- 6. Playlist Tracks
create table if not exists public.playlist_tracks (
  id uuid primary key default gen_random_uuid(),
  playlist_id uuid not null references public.playlists(id) on delete cascade,
  track_id uuid not null references public.tracks(id) on delete cascade,
  position integer not null default 0 check (position >= 0),
  added_at timestamptz not null default now(),
  constraint playlist_tracks_unique_track unique (playlist_id, track_id)
);

create index if not exists idx_playlist_tracks_order on public.playlist_tracks (playlist_id, position asc);

-- Updated_at trigger for playlists
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_playlists_updated_at on public.playlists;
create trigger trg_playlists_updated_at
before update on public.playlists
for each row execute function public.set_updated_at();

-- Enable Row Level Security
alter table public.profiles enable row level security;
alter table public.artists enable row level security;
alter table public.genres enable row level security;
alter table public.tracks enable row level security;
alter table public.favorites enable row level security;
alter table public.playlists enable row level security;
alter table public.playlist_tracks enable row level security;

-- Public catalogue read policies
drop policy if exists "Public tracks are viewable by everyone" on public.tracks;
create policy "Public tracks are viewable by everyone"
  on public.tracks for select
  using (true);

drop policy if exists "Public artists are viewable by everyone" on public.artists;
create policy "Public artists are viewable by everyone"
  on public.artists for select
  using (true);

drop policy if exists "Public genres are viewable by everyone" on public.genres;
create policy "Public genres are viewable by everyone"
  on public.genres for select
  using (true);

-- Profiles policies
drop policy if exists "Profiles are viewable by authenticated users" on public.profiles;
create policy "Profiles are viewable by authenticated users"
  on public.profiles for select
  using (auth.role() = 'authenticated');

drop policy if exists "Users can update own profile" on public.profiles;
create policy "Users can update own profile"
  on public.profiles for update
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- Favourites policies (strictly user-owned)
drop policy if exists "Users can view own favorites" on public.favorites;
create policy "Users can view own favorites"
  on public.favorites for select
  using (auth.uid() = user_id);

drop policy if exists "Users can insert own favorites" on public.favorites;
create policy "Users can insert own favorites"
  on public.favorites for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete own favorites" on public.favorites;
create policy "Users can delete own favorites"
  on public.favorites for delete
  using (auth.uid() = user_id);

-- Playlists policies (owner full CRUD; public playlists readable)
drop policy if exists "Users can view own or public playlists" on public.playlists;
create policy "Users can view own or public playlists"
  on public.playlists for select
  using (auth.uid() = user_id or is_public = true);

drop policy if exists "Users can create own playlists" on public.playlists;
create policy "Users can create own playlists"
  on public.playlists for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users can update own playlists" on public.playlists;
create policy "Users can update own playlists"
  on public.playlists for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete own playlists" on public.playlists;
create policy "Users can delete own playlists"
  on public.playlists for delete
  using (auth.uid() = user_id);

-- Playlist tracks policies (scoped by parent playlist ownership/privacy)
drop policy if exists "Users can view tracks of accessible playlists" on public.playlist_tracks;
create policy "Users can view tracks of accessible playlists"
  on public.playlist_tracks for select
  using (
    exists (
      select 1 from public.playlists p
      where p.id = playlist_id and (p.user_id = auth.uid() or p.is_public = true)
    )
  );

drop policy if exists "Users can add tracks to own playlists" on public.playlist_tracks;
create policy "Users can add tracks to own playlists"
  on public.playlist_tracks for insert
  with check (
    exists (
      select 1 from public.playlists p
      where p.id = playlist_id and p.user_id = auth.uid()
    )
  );

drop policy if exists "Users can update tracks in own playlists" on public.playlist_tracks;
create policy "Users can update tracks in own playlists"
  on public.playlist_tracks for update
  using (
    exists (
      select 1 from public.playlists p
      where p.id = playlist_id and p.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.playlists p
      where p.id = playlist_id and p.user_id = auth.uid()
    )
  );

drop policy if exists "Users can delete tracks from own playlists" on public.playlist_tracks;
create policy "Users can delete tracks from own playlists"
  on public.playlist_tracks for delete
  using (
    exists (
      select 1 from public.playlists p
      where p.id = playlist_id and p.user_id = auth.uid()
    )
  );
