-- Cadence Complete Database Architecture, Relationships, Functions & Security
-- Migration 002: Audits and completes all tables, constraints, triggers, RLS policies,
-- secure SECURITY DEFINER RPC functions, and Realtime authorization.
-- Safe to run on an existing database: preserves existing tables and user data.

-- ============================================================================
-- 1. SHARED TRIGGER HELPERS (pinned search_path for security)
-- ============================================================================

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ============================================================================
-- 2. USER MANAGEMENT: profiles & user_settings
-- ============================================================================

-- Ensure profiles has required constraints and updated_at trigger
alter table public.profiles
  add column if not exists updated_at timestamptz not null default now();

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
before update on public.profiles
for each row execute function public.set_updated_at();

create table if not exists public.user_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  private_rooms_default boolean not null default true,
  show_listening_activity boolean not null default true,
  join_notifications boolean not null default true,
  reaction_sounds boolean not null default false,
  theme_accent text not null default 'violet-sky'
    check (theme_accent in ('violet-sky', 'indigo-cyan', 'midnight-plum')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_user_settings_updated_at on public.user_settings;
create trigger trg_user_settings_updated_at
before update on public.user_settings
for each row execute function public.set_updated_at();

-- Auto-provision profile + user_settings when a new auth.users row is created
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  base_username text;
begin
  base_username := coalesce(
    nullif(regexp_replace(lower(coalesce(new.raw_user_meta_data->>'username', '')), '[^a-z0-9._-]', '', 'g'), ''),
    'user_' || substr(replace(new.id::text, '-', ''), 1, 10)
  );

  insert into public.profiles (id, username, display_name, avatar_url)
  values (
    new.id,
    base_username,
    coalesce(nullif(trim(new.raw_user_meta_data->>'display_name'), ''), split_part(coalesce(new.email, 'Listener'), '@', 1)),
    new.raw_user_meta_data->>'avatar_url'
  )
  on conflict (id) do nothing;

  insert into public.user_settings (user_id)
  values (new.id)
  on conflict (user_id) do nothing;

  return new;
end;
$$;

do $$
begin
  if exists (
    select 1 from information_schema.tables
    where table_schema = 'auth' and table_name = 'users'
  ) then
    drop trigger if exists on_auth_user_created on auth.users;
    create trigger on_auth_user_created
    after insert on auth.users
    for each row execute function public.handle_new_user();
  end if;
end;
$$;

-- ============================================================================
-- 3. MUSIC LIBRARY COMPLETION: tracks enhancements, radio_stations, listening_history
-- ============================================================================

alter table public.tracks
  add column if not exists updated_at timestamptz not null default now();

drop trigger if exists trg_tracks_updated_at on public.tracks;
create trigger trg_tracks_updated_at
before update on public.tracks
for each row execute function public.set_updated_at();

create index if not exists idx_tracks_title_lower on public.tracks (lower(title));
create index if not exists idx_tracks_artist_lower on public.tracks (lower(artist_name));

create table if not exists public.radio_stations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 1 and 120),
  genre_id uuid references public.genres(id) on delete set null,
  description text not null default '',
  stream_url text not null,
  artwork_url text,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.listening_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  track_id uuid not null references public.tracks(id) on delete cascade,
  played_at timestamptz not null default now()
);

create index if not exists idx_listening_history_user_played
  on public.listening_history (user_id, played_at desc);

-- ============================================================================
-- 4. LISTENING ROOMS: rooms, room_members, room_state, room_queue
-- ============================================================================

create table if not exists public.rooms (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 1 and 120),
  description text not null default '',
  host_id uuid not null references auth.users(id) on delete cascade,
  room_type text not null default 'audio'
    check (room_type in ('audio', 'watch_party')),
  is_public boolean not null default false,
  invite_code text not null unique
    check (char_length(trim(invite_code)) between 4 and 24),
  max_members integer not null default 50
    check (max_members between 2 and 500),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_rooms_public_active
  on public.rooms (is_public, is_active, created_at desc)
  where is_public = true and is_active = true;
create index if not exists idx_rooms_host_id on public.rooms (host_id);

drop trigger if exists trg_rooms_updated_at on public.rooms;
create trigger trg_rooms_updated_at
before update on public.rooms
for each row execute function public.set_updated_at();

create table if not exists public.room_members (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'listener'
    check (role in ('host', 'moderator', 'listener')),
  joined_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  constraint room_members_unique_user unique (room_id, user_id)
);

create index if not exists idx_room_members_room_role
  on public.room_members (room_id, role, joined_at asc);
create index if not exists idx_room_members_user
  on public.room_members (user_id);

create table if not exists public.room_state (
  room_id uuid primary key references public.rooms(id) on delete cascade,
  current_track_id uuid references public.tracks(id) on delete set null,
  playback_status text not null default 'paused'
    check (playback_status in ('playing', 'paused', 'buffering')),
  playback_position double precision not null default 0
    check (playback_position >= 0),
  server_timestamp timestamptz not null default now(),
  host_id uuid not null references auth.users(id) on delete cascade,
  state_version bigint not null default 1
    check (state_version >= 1),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_room_state_updated_at on public.room_state;
create trigger trg_room_state_updated_at
before update on public.room_state
for each row execute function public.set_updated_at();

create table if not exists public.room_queue (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  track_id uuid not null references public.tracks(id) on delete cascade,
  added_by uuid references auth.users(id) on delete set null,
  position integer not null default 0 check (position >= 0),
  status text not null default 'queued'
    check (status in ('queued', 'playing', 'played')),
  created_at timestamptz not null default now()
);

create index if not exists idx_room_queue_room_order
  on public.room_queue (room_id, status, position asc);

-- ============================================================================
-- 5. SOCIAL FEATURES: messages, reactions, dedications, notifications
-- ============================================================================

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  content text not null check (char_length(trim(content)) between 1 and 1000),
  message_type text not null default 'message'
    check (message_type in ('message', 'system')),
  created_at timestamptz not null default now()
);

create index if not exists idx_messages_room_created
  on public.messages (room_id, created_at desc);

create table if not exists public.reactions (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  track_id uuid references public.tracks(id) on delete set null,
  message_id uuid references public.messages(id) on delete cascade,
  emoji text not null check (char_length(trim(emoji)) between 1 and 16),
  created_at timestamptz not null default now()
);

create index if not exists idx_reactions_room_created
  on public.reactions (room_id, created_at desc);

create table if not exists public.dedications (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  from_user_id uuid not null references auth.users(id) on delete cascade,
  to_user_id uuid references auth.users(id) on delete set null,
  track_id uuid not null references public.tracks(id) on delete cascade,
  note text not null default '' check (char_length(note) <= 300),
  created_at timestamptz not null default now()
);

create index if not exists idx_dedications_room_created
  on public.dedications (room_id, created_at desc);

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  type text not null check (char_length(trim(type)) between 1 and 64),
  title text not null check (char_length(trim(title)) between 1 and 160),
  body text not null default '',
  metadata jsonb not null default '{}'::jsonb,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_notifications_user_unread
  on public.notifications (user_id, is_read, created_at desc);

-- ============================================================================
-- 6. WATCH PARTIES: watch_parties & skip_votes
-- ============================================================================

create table if not exists public.watch_parties (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null unique references public.rooms(id) on delete cascade,
  host_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 160),
  youtube_video_id text not null
    check (youtube_video_id ~ '^[A-Za-z0-9_-]{11}$'),
  invite_code text not null unique
    check (char_length(trim(invite_code)) between 4 and 24),
  is_public boolean not null default false,
  playback_status text not null default 'paused'
    check (playback_status in ('playing', 'paused', 'buffering')),
  playback_position double precision not null default 0
    check (playback_position >= 0),
  server_timestamp timestamptz not null default now(),
  state_version bigint not null default 1
    check (state_version >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_watch_parties_public
  on public.watch_parties (is_public, created_at desc)
  where is_public = true;

drop trigger if exists trg_watch_parties_updated_at on public.watch_parties;
create trigger trg_watch_parties_updated_at
before update on public.watch_parties
for each row execute function public.set_updated_at();

create table if not exists public.skip_votes (
  id uuid primary key default gen_random_uuid(),
  watch_party_id uuid not null references public.watch_parties(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  video_id text not null check (video_id ~ '^[A-Za-z0-9_-]{11}$'),
  created_at timestamptz not null default now(),
  constraint skip_votes_unique_user_video unique (watch_party_id, user_id, video_id)
);

create index if not exists idx_skip_votes_party_video
  on public.skip_votes (watch_party_id, video_id);

-- ============================================================================
-- 7. NON-RECURSIVE RLS HELPER FUNCTIONS
-- ============================================================================

create or replace function public.is_room_member(p_room_id uuid, p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.room_members rm
    where rm.room_id = p_room_id
      and rm.user_id = p_user_id
  );
$$;

create or replace function public.can_access_room(p_room_id uuid, p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.rooms r
    where r.id = p_room_id
      and (
        r.is_public = true
        or r.host_id = p_user_id
        or exists (
          select 1
          from public.room_members rm
          where rm.room_id = r.id
            and rm.user_id = p_user_id
        )
      )
  );
$$;

create or replace function public.is_room_host(p_room_id uuid, p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.rooms r
    where r.id = p_room_id
      and r.host_id = p_user_id
  );
$$;

create or replace function public.is_room_host_or_mod(p_room_id uuid, p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.rooms r
    where r.id = p_room_id
      and r.host_id = p_user_id
  )
  or exists (
    select 1
    from public.room_members rm
    where rm.room_id = p_room_id
      and rm.user_id = p_user_id
      and rm.role in ('host', 'moderator')
  );
$$;

-- ============================================================================
-- 8. SECURE RPC FUNCTIONS (ROOM LIFECYCLE & SYNC)
-- ============================================================================

create or replace function public.generate_unique_invite_code(p_prefix text default 'SYN')
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  chars constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  candidate text;
  i integer;
  suffix text;
begin
  loop
    suffix := '';
    for i in 1..6 loop
      suffix := suffix || substr(chars, 1 + floor(random() * length(chars))::integer, 1);
    end loop;
    candidate := upper(coalesce(nullif(trim(p_prefix), ''), 'SYN')) || '-' || suffix;

    exit when not exists (select 1 from public.rooms where invite_code = candidate)
          and not exists (select 1 from public.watch_parties where invite_code = candidate);
  end loop;
  return candidate;
end;
$$;

create or replace function public.create_listening_room(
  p_name text,
  p_description text default '',
  p_is_public boolean default false,
  p_room_type text default 'audio',
  p_initial_track_id uuid default null
)
returns public.rooms
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_code text;
  v_room public.rooms;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if p_name is null or char_length(trim(p_name)) = 0 then
    raise exception 'Room name is required';
  end if;

  if p_room_type not in ('audio', 'watch_party') then
    raise exception 'Invalid room_type';
  end if;

  v_code := public.generate_unique_invite_code(case when p_room_type = 'watch_party' then 'WCH' else 'SYN' end);

  insert into public.rooms (name, description, host_id, room_type, is_public, invite_code)
  values (trim(p_name), coalesce(trim(p_description), ''), v_uid, p_room_type, coalesce(p_is_public, false), v_code)
  returning * into v_room;

  insert into public.room_members (room_id, user_id, role)
  values (v_room.id, v_uid, 'host');

  insert into public.room_state (room_id, current_track_id, playback_status, playback_position, host_id, state_version)
  values (v_room.id, p_initial_track_id, 'paused', 0, v_uid, 1);

  return v_room;
end;
$$;

create or replace function public.join_room_by_invite_code(p_invite_code text)
returns public.rooms
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_code text := upper(trim(coalesce(p_invite_code, '')));
  v_room public.rooms;
  v_member_count integer;
  v_already_member boolean;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if v_code = '' then
    raise exception 'Invite code is required';
  end if;

  select * into v_room
  from public.rooms
  where invite_code = v_code
    and is_active = true
  limit 1;

  if v_room.id is null then
    raise exception 'Invalid or inactive invite code';
  end if;

  select exists (
    select 1 from public.room_members
    where room_id = v_room.id and user_id = v_uid
  ) into v_already_member;

  if not v_already_member then
    select count(*) into v_member_count
    from public.room_members
    where room_id = v_room.id;

    if v_member_count >= v_room.max_members then
      raise exception 'Room is at full capacity';
    end if;

    insert into public.room_members (room_id, user_id, role)
    values (v_room.id, v_uid, case when v_room.host_id = v_uid then 'host' else 'listener' end);

    insert into public.messages (room_id, user_id, content, message_type)
    values (v_room.id, v_uid, 'Joined the room.', 'system');
  else
    update public.room_members
    set last_seen_at = now()
    where room_id = v_room.id and user_id = v_uid;
  end if;

  return v_room;
end;
$$;

create or replace function public.leave_room(p_room_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_room public.rooms;
  v_next_host_id uuid;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select * into v_room
  from public.rooms
  where id = p_room_id;

  if v_room.id is null then
    raise exception 'Room not found';
  end if;

  if not public.is_room_member(p_room_id, v_uid) then
    raise exception 'Not a member of this room';
  end if;

  delete from public.room_members
  where room_id = p_room_id and user_id = v_uid;

  if v_room.host_id = v_uid then
    -- Promote earliest moderator first, otherwise earliest listener
    select rm.user_id into v_next_host_id
    from public.room_members rm
    where rm.room_id = p_room_id
    order by (case when rm.role = 'moderator' then 0 else 1 end) asc, rm.joined_at asc
    limit 1;

    if v_next_host_id is not null then
      update public.room_members
      set role = 'host'
      where room_id = p_room_id and user_id = v_next_host_id;

      update public.rooms
      set host_id = v_next_host_id
      where id = p_room_id;

      update public.room_state
      set host_id = v_next_host_id,
          state_version = state_version + 1,
          server_timestamp = now()
      where room_id = p_room_id;

      update public.watch_parties
      set host_id = v_next_host_id,
          state_version = state_version + 1,
          server_timestamp = now()
      where room_id = p_room_id;
    else
      update public.rooms
      set is_active = false
      where id = p_room_id;
    end if;
  end if;
end;
$$;

create or replace function public.promote_room_host(p_room_id uuid, p_new_host_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if not public.is_room_host(p_room_id, v_uid) then
    raise exception 'Only the current host can promote a new host';
  end if;

  if not public.is_room_member(p_room_id, p_new_host_id) then
    raise exception 'Target user must be a room member';
  end if;

  update public.room_members
  set role = 'moderator'
  where room_id = p_room_id and user_id = v_uid;

  update public.room_members
  set role = 'host'
  where room_id = p_room_id and user_id = p_new_host_id;

  update public.rooms
  set host_id = p_new_host_id
  where id = p_room_id;

  update public.room_state
  set host_id = p_new_host_id,
      state_version = state_version + 1,
      server_timestamp = now()
  where room_id = p_room_id;

  update public.watch_parties
  set host_id = p_new_host_id,
      state_version = state_version + 1,
      server_timestamp = now()
  where room_id = p_room_id;
end;
$$;

create or replace function public.update_room_playback_state(
  p_room_id uuid,
  p_track_id uuid,
  p_status text,
  p_position double precision,
  p_expected_version bigint default null
)
returns public.room_state
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_state public.room_state;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if not public.is_room_host(p_room_id, v_uid) then
    raise exception 'Only the room host can control playback';
  end if;

  if p_status not in ('playing', 'paused', 'buffering') then
    raise exception 'Invalid playback status';
  end if;

  if p_position is null or p_position < 0 then
    raise exception 'Invalid playback position';
  end if;

  update public.room_state
  set current_track_id = p_track_id,
      playback_status = p_status,
      playback_position = p_position,
      server_timestamp = now(),
      state_version = state_version + 1
  where room_id = p_room_id
    and (p_expected_version is null or state_version = p_expected_version)
  returning * into v_state;

  if v_state.room_id is null then
    raise exception 'Room state not found or version conflict';
  end if;

  return v_state;
end;
$$;

-- Restrict RPC function execution to authenticated users
revoke all on function public.generate_unique_invite_code(text) from public;
revoke all on function public.create_listening_room(text, text, boolean, text, uuid) from public;
revoke all on function public.join_room_by_invite_code(text) from public;
revoke all on function public.leave_room(uuid) from public;
revoke all on function public.promote_room_host(uuid, uuid) from public;
revoke all on function public.update_room_playback_state(uuid, uuid, text, double precision, bigint) from public;

grant execute on function public.generate_unique_invite_code(text) to authenticated;
grant execute on function public.create_listening_room(text, text, boolean, text, uuid) to authenticated;
grant execute on function public.join_room_by_invite_code(text) to authenticated;
grant execute on function public.leave_room(uuid) to authenticated;
grant execute on function public.promote_room_host(uuid, uuid) to authenticated;
grant execute on function public.update_room_playback_state(uuid, uuid, text, double precision, bigint) to authenticated;

-- ============================================================================
-- 9. ROW LEVEL SECURITY POLICIES (ALL TABLES)
-- ============================================================================

alter table public.profiles enable row level security;
alter table public.user_settings enable row level security;
alter table public.radio_stations enable row level security;
alter table public.listening_history enable row level security;
alter table public.rooms enable row level security;
alter table public.room_members enable row level security;
alter table public.room_state enable row level security;
alter table public.room_queue enable row level security;
alter table public.messages enable row level security;
alter table public.reactions enable row level security;
alter table public.dedications enable row level security;
alter table public.notifications enable row level security;
alter table public.watch_parties enable row level security;
alter table public.skip_votes enable row level security;

-- Profiles (complete INSERT + SELECT + UPDATE)
drop policy if exists "Profiles are viewable by authenticated users" on public.profiles;
create policy "Profiles are viewable by authenticated users"
  on public.profiles for select
  using (auth.role() = 'authenticated');

drop policy if exists "Users can insert own profile" on public.profiles;
create policy "Users can insert own profile"
  on public.profiles for insert
  with check (auth.uid() = id);

drop policy if exists "Users can update own profile" on public.profiles;
create policy "Users can update own profile"
  on public.profiles for update
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- User Settings (strictly owner-only)
drop policy if exists "Users can view own settings" on public.user_settings;
create policy "Users can view own settings"
  on public.user_settings for select
  using (auth.uid() = user_id);

drop policy if exists "Users can insert own settings" on public.user_settings;
create policy "Users can insert own settings"
  on public.user_settings for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users can update own settings" on public.user_settings;
create policy "Users can update own settings"
  on public.user_settings for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Radio Stations (public read)
drop policy if exists "Radio stations are viewable by everyone" on public.radio_stations;
create policy "Radio stations are viewable by everyone"
  on public.radio_stations for select
  using (is_active = true);

-- Listening History (strictly owner-only)
drop policy if exists "Users can view own listening history" on public.listening_history;
create policy "Users can view own listening history"
  on public.listening_history for select
  using (auth.uid() = user_id);

drop policy if exists "Users can insert own listening history" on public.listening_history;
create policy "Users can insert own listening history"
  on public.listening_history for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete own listening history" on public.listening_history;
create policy "Users can delete own listening history"
  on public.listening_history for delete
  using (auth.uid() = user_id);

-- Rooms (public rooms readable; private rooms strictly host or members)
drop policy if exists "Authorized users can view rooms" on public.rooms;
create policy "Authorized users can view rooms"
  on public.rooms for select
  using (
    is_public = true
    or (auth.uid() is not null and (host_id = auth.uid() or public.is_room_member(id, auth.uid())))
  );

drop policy if exists "Authenticated users can create rooms" on public.rooms;
create policy "Authenticated users can create rooms"
  on public.rooms for insert
  with check (auth.uid() = host_id);

drop policy if exists "Hosts and moderators can update rooms" on public.rooms;
create policy "Hosts and moderators can update rooms"
  on public.rooms for update
  using (public.is_room_host_or_mod(id, auth.uid()))
  with check (public.is_room_host_or_mod(id, auth.uid()));

drop policy if exists "Only host can delete room" on public.rooms;
create policy "Only host can delete room"
  on public.rooms for delete
  using (auth.uid() = host_id);

-- Room Members (non-recursive membership visibility; join via RPC or public room)
drop policy if exists "Accessible room members are viewable" on public.room_members;
create policy "Accessible room members are viewable"
  on public.room_members for select
  using (auth.uid() is not null and public.can_access_room(room_id, auth.uid()));

drop policy if exists "Users can join public rooms as listener" on public.room_members;
create policy "Users can join public rooms as listener"
  on public.room_members for insert
  with check (
    auth.uid() = user_id
    and role = 'listener'
    and exists (
      select 1 from public.rooms r
      where r.id = room_id and r.is_public = true and r.is_active = true
    )
  );

drop policy if exists "Users can leave or host can remove members" on public.room_members;
create policy "Users can leave or host can remove members"
  on public.room_members for delete
  using (auth.uid() = user_id or public.is_room_host(room_id, auth.uid()));

drop policy if exists "Only host can update member roles" on public.room_members;
create policy "Only host can update member roles"
  on public.room_members for update
  using (public.is_room_host(room_id, auth.uid()))
  with check (public.is_room_host(room_id, auth.uid()));

-- Room State (readable by room accessors; writable ONLY by host)
drop policy if exists "Room state viewable by authorized users" on public.room_state;
create policy "Room state viewable by authorized users"
  on public.room_state for select
  using (public.can_access_room(room_id, auth.uid()));

drop policy if exists "Only host can insert room state" on public.room_state;
create policy "Only host can insert room state"
  on public.room_state for insert
  with check (public.is_room_host(room_id, auth.uid()) and host_id = auth.uid());

drop policy if exists "Only host can update room state" on public.room_state;
create policy "Only host can update room state"
  on public.room_state for update
  using (public.is_room_host(room_id, auth.uid()))
  with check (public.is_room_host(room_id, auth.uid()));

-- Room Queue (readable by room accessors; host/mod manage queue)
drop policy if exists "Room queue viewable by authorized users" on public.room_queue;
create policy "Room queue viewable by authorized users"
  on public.room_queue for select
  using (public.can_access_room(room_id, auth.uid()));

drop policy if exists "Host or moderator can manage room queue" on public.room_queue;
create policy "Host or moderator can manage room queue"
  on public.room_queue for all
  using (public.is_room_host_or_mod(room_id, auth.uid()))
  with check (public.is_room_host_or_mod(room_id, auth.uid()));

-- Messages (strictly room members; private rooms inaccessible to non-members)
drop policy if exists "Room members can read room messages" on public.messages;
create policy "Room members can read room messages"
  on public.messages for select
  using (auth.uid() is not null and public.is_room_member(room_id, auth.uid()));

drop policy if exists "Room members can post messages" on public.messages;
create policy "Room members can post messages"
  on public.messages for insert
  with check (
    auth.uid() = user_id
    and public.is_room_member(room_id, auth.uid())
  );

drop policy if exists "Authors or host can delete messages" on public.messages;
create policy "Authors or host can delete messages"
  on public.messages for delete
  using (auth.uid() = user_id or public.is_room_host(room_id, auth.uid()));

-- Reactions (strictly room members)
drop policy if exists "Room members can read reactions" on public.reactions;
create policy "Room members can read reactions"
  on public.reactions for select
  using (auth.uid() is not null and public.is_room_member(room_id, auth.uid()));

drop policy if exists "Room members can insert reactions" on public.reactions;
create policy "Room members can insert reactions"
  on public.reactions for insert
  with check (
    auth.uid() = user_id
    and public.is_room_member(room_id, auth.uid())
  );

drop policy if exists "Authors can delete own reactions" on public.reactions;
create policy "Authors can delete own reactions"
  on public.reactions for delete
  using (auth.uid() = user_id);

-- Dedications (strictly room members)
drop policy if exists "Room members can read dedications" on public.dedications;
create policy "Room members can read dedications"
  on public.dedications for select
  using (auth.uid() is not null and public.is_room_member(room_id, auth.uid()));

drop policy if exists "Room members can create dedications" on public.dedications;
create policy "Room members can create dedications"
  on public.dedications for insert
  with check (
    auth.uid() = from_user_id
    and public.is_room_member(room_id, auth.uid())
  );

-- Notifications (strictly recipient user)
drop policy if exists "Users can view own notifications" on public.notifications;
create policy "Users can view own notifications"
  on public.notifications for select
  using (auth.uid() = user_id);

drop policy if exists "Users can update own notifications" on public.notifications;
create policy "Users can update own notifications"
  on public.notifications for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete own notifications" on public.notifications;
create policy "Users can delete own notifications"
  on public.notifications for delete
  using (auth.uid() = user_id);

-- Watch Parties (public or room members; host controls playback)
drop policy if exists "Authorized users can view watch parties" on public.watch_parties;
create policy "Authorized users can view watch parties"
  on public.watch_parties for select
  using (
    is_public = true
    or (auth.uid() is not null and (host_id = auth.uid() or public.is_room_member(room_id, auth.uid())))
  );

drop policy if exists "Host can create watch party" on public.watch_parties;
create policy "Host can create watch party"
  on public.watch_parties for insert
  with check (auth.uid() = host_id and public.is_room_host(room_id, auth.uid()));

drop policy if exists "Host can update watch party" on public.watch_parties;
create policy "Host can update watch party"
  on public.watch_parties for update
  using (auth.uid() = host_id)
  with check (auth.uid() = host_id);

drop policy if exists "Host can delete watch party" on public.watch_parties;
create policy "Host can delete watch party"
  on public.watch_parties for delete
  using (auth.uid() = host_id);

-- Skip Votes (strictly room members of the watch party)
drop policy if exists "Watch party members can view skip votes" on public.skip_votes;
create policy "Watch party members can view skip votes"
  on public.skip_votes for select
  using (
    exists (
      select 1 from public.watch_parties wp
      where wp.id = watch_party_id
        and public.is_room_member(wp.room_id, auth.uid())
    )
  );

drop policy if exists "Watch party members can cast own skip vote" on public.skip_votes;
create policy "Watch party members can cast own skip vote"
  on public.skip_votes for insert
  with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.watch_parties wp
      where wp.id = watch_party_id
        and public.is_room_member(wp.room_id, auth.uid())
    )
  );

drop policy if exists "Users can withdraw own skip vote" on public.skip_votes;
create policy "Users can withdraw own skip vote"
  on public.skip_votes for delete
  using (auth.uid() = user_id);

-- ============================================================================
-- 10. SUPABASE REALTIME PUBLICATION & PRIVATE CHANNEL AUTHORIZATION
-- ============================================================================

-- Add tables to supabase_realtime publication when running on Supabase
do $$
declare
  tbl text;
  realtime_tables text[] := array[
    'rooms',
    'room_members',
    'room_state',
    'room_queue',
    'messages',
    'reactions',
    'watch_parties',
    'skip_votes'
  ];
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach tbl in array realtime_tables loop
      if not exists (
        select 1
        from pg_publication_tables
        where pubname = 'supabase_realtime'
          and schemaname = 'public'
          and tablename = tbl
      ) then
        execute format('alter publication supabase_realtime add table public.%I', tbl);
      end if;
    end loop;
  end if;
end;
$$;

-- Protect private Realtime Broadcast/Presence channels (topic format: room:<uuid> or watch:<uuid>)
do $$
begin
  if exists (
    select 1
    from information_schema.tables
    where table_schema = 'realtime' and table_name = 'messages'
  ) then
    execute 'alter table realtime.messages enable row level security';

    execute 'drop policy if exists "Room members can subscribe to private room channels" on realtime.messages';
    execute $pol$
      create policy "Room members can subscribe to private room channels"
        on realtime.messages for select
        to authenticated
        using (
          (
            split_part(realtime.topic(), ':', 1) in ('room', 'watch')
            and split_part(realtime.topic(), ':', 2) ~* '^[0-9a-f-]{36}$'
            and public.is_room_member(split_part(realtime.topic(), ':', 2)::uuid, auth.uid())
          )
        )
    $pol$;

    execute 'drop policy if exists "Room members can broadcast on authorized channels" on realtime.messages';
    execute $pol$
      create policy "Room members can broadcast on authorized channels"
        on realtime.messages for insert
        to authenticated
        with check (
          (
            split_part(realtime.topic(), ':', 1) in ('room', 'watch')
            and split_part(realtime.topic(), ':', 2) ~* '^[0-9a-f-]{36}$'
            and public.is_room_member(split_part(realtime.topic(), ':', 2)::uuid, auth.uid())
          )
        )
    $pol$;
  end if;
end;
$$;
