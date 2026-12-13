-- Cadence Social Listening Rooms, YouTube Sync & Collaborative Playback
-- Migration 010:
--   1. Extends public.tracks with optional YouTube video metadata + secure upsert_youtube_track() RPC
--   2. Persists Living Room theme/mood during create_listening_room()
--   3. Adds join_room_by_identifier() supporting Room UUID (public/member) or invite code (public/private)
--   4. Enables deterministic server-ordered collaborative playback & queue controls for all room members
--      including 'play_next' queue action and added_by attribution

-- ============================================================================
-- 1. YOUTUBE TRACK METADATA SUPPORT ON public.tracks
-- ============================================================================

alter table public.tracks
  add column if not exists provider text not null default 'html5';

alter table public.tracks
  drop constraint if exists tracks_provider_check;

alter table public.tracks
  add constraint tracks_provider_check
  check (provider in ('html5', 'youtube'));

alter table public.tracks
  add column if not exists youtube_video_id text;

alter table public.tracks
  add column if not exists embeddable boolean not null default true;

create unique index if not exists idx_tracks_youtube_video_id
  on public.tracks (youtube_video_id)
  where youtube_video_id is not null;

create or replace function public.upsert_youtube_track(
  p_video_id text,
  p_title text,
  p_artist_name text,
  p_duration_seconds integer default 180,
  p_artwork_url text default null,
  p_genre text default 'YouTube Music',
  p_embeddable boolean default true
)
returns public.tracks
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_video_id text := trim(coalesce(p_video_id, ''));
  v_title text := left(coalesce(nullif(trim(p_title), ''), 'YouTube Track'), 200);
  v_artist text := left(coalesce(nullif(trim(p_artist_name), ''), 'YouTube Channel'), 160);
  v_genre text := left(coalesce(nullif(trim(p_genre), ''), 'YouTube Music'), 80);
  v_duration integer := greatest(1, coalesce(p_duration_seconds, 180));
  v_artwork text := nullif(trim(coalesce(p_artwork_url, '')), '');
  v_watch_url text;
  v_track public.tracks;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if v_video_id !~ '^[A-Za-z0-9_-]{6,32}$' then
    raise exception 'Invalid YouTube video ID';
  end if;

  v_watch_url := 'https://www.youtube.com/watch?v=' || v_video_id;
  if v_artwork is null then
    v_artwork := 'https://i.ytimg.com/vi/' || v_video_id || '/hqdefault.jpg';
  end if;

  insert into public.tracks (
    title,
    artist_name,
    genre,
    duration_seconds,
    artwork_url,
    audio_url,
    source_info,
    provider,
    youtube_video_id,
    embeddable
  )
  values (
    v_title,
    v_artist,
    v_genre,
    v_duration,
    v_artwork,
    v_watch_url,
    'Official YouTube IFrame Player',
    'youtube',
    v_video_id,
    coalesce(p_embeddable, true)
  )
  on conflict (youtube_video_id) where youtube_video_id is not null
  do update set
    title = excluded.title,
    artist_name = excluded.artist_name,
    genre = excluded.genre,
    duration_seconds = excluded.duration_seconds,
    artwork_url = coalesce(excluded.artwork_url, public.tracks.artwork_url),
    audio_url = excluded.audio_url,
    embeddable = excluded.embeddable,
    updated_at = now()
  returning * into v_track;

  return v_track;
end;
$$;

-- ============================================================================
-- 2. ROOM CREATION WITH PERSISTED THEME/MOOD
-- ============================================================================

drop function if exists public.create_listening_room(text, text, boolean, text, uuid);
drop function if exists public.create_listening_room(text, text, boolean, text, uuid, integer, text);

create or replace function public.create_listening_room(
  p_name text,
  p_description text default '',
  p_is_public boolean default false,
  p_room_type text default 'audio',
  p_initial_track_id uuid default null,
  p_max_members integer default 50,
  p_artwork_url text default null,
  p_theme_id text default 'late-night'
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
  v_limit integer := coalesce(p_max_members, 50);
  v_theme text := lower(trim(coalesce(p_theme_id, 'late-night')));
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

  if v_limit < 2 or v_limit > 500 then
    raise exception 'Maximum participants must be between 2 and 500';
  end if;

  if v_theme not in ('late-night', 'road-trip', 'study', 'throwback', 'chill') then
    v_theme := 'late-night';
  end if;

  v_code := public.generate_unique_invite_code(case when p_room_type = 'watch_party' then 'WCH' else 'SYN' end);

  insert into public.rooms (name, description, artwork_url, host_id, room_type, is_public, invite_code, max_members, theme_id)
  values (
    trim(p_name),
    coalesce(trim(p_description), ''),
    nullif(trim(coalesce(p_artwork_url, '')), ''),
    v_uid,
    p_room_type,
    coalesce(p_is_public, false),
    v_code,
    v_limit,
    v_theme
  )
  returning * into v_room;

  insert into public.room_members (room_id, user_id, role)
  values (v_room.id, v_uid, 'host');

  insert into public.room_state (room_id, current_track_id, playback_status, playback_position, host_id, updated_by, state_version)
  values (v_room.id, p_initial_track_id, 'paused', 0, v_uid, v_uid, 1);

  return v_room;
end;
$$;

-- ============================================================================
-- 3. JOIN BY ROOM UUID (PUBLIC / MEMBER) OR INVITATION CODE (PUBLIC / PRIVATE)
-- ============================================================================

create or replace function public.join_room_by_identifier(p_identifier text)
returns public.rooms
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_raw text := trim(coalesce(p_identifier, ''));
  v_room public.rooms;
  v_already_member boolean;
  v_member_count integer;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if v_raw = '' then
    raise exception 'Room ID or invitation code is required';
  end if;

  if v_raw ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    select * into v_room
    from public.rooms
    where id = v_raw::uuid
      and is_active = true
    limit 1
    for update;

    if v_room.id is null then
      raise exception 'Room not found or has been closed';
    end if;

    if not v_room.is_public and v_room.host_id <> v_uid and not public.is_room_member(v_room.id, v_uid) then
      raise exception 'Private rooms require an invitation code or invitation link';
    end if;
  else
    select * into v_room
    from public.rooms
    where invite_code = upper(v_raw)
      and is_active = true
    limit 1
    for update;

    if v_room.id is null then
      raise exception 'Invalid or inactive invite code';
    end if;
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

-- ============================================================================
-- 4. COLLABORATIVE ROOM PLAYBACK & QUEUE RLS + DETERMINISTIC SERVER ORDERING
-- ============================================================================

drop policy if exists "Host or moderator can insert room state" on public.room_state;
drop policy if exists "Room members can insert room state" on public.room_state;
create policy "Room members can insert room state"
  on public.room_state for insert
  to authenticated
  with check (
    public.is_room_member(room_id, auth.uid())
    and exists (
      select 1 from public.rooms r
      where r.id = room_id
        and r.is_active = true
        and r.host_id = host_id
    )
  );

drop policy if exists "Host or moderator can update room state" on public.room_state;
drop policy if exists "Room members can update room state" on public.room_state;
create policy "Room members can update room state"
  on public.room_state for update
  to authenticated
  using (public.is_room_member(room_id, auth.uid()))
  with check (
    public.is_room_member(room_id, auth.uid())
    and exists (
      select 1 from public.rooms r
      where r.id = room_id
        and r.is_active = true
        and r.host_id = host_id
    )
  );

drop policy if exists "Host or moderator can manage room queue" on public.room_queue;
drop policy if exists "Room members can manage room queue" on public.room_queue;
drop policy if exists "Room members can insert queue items" on public.room_queue;
create policy "Room members can insert queue items"
  on public.room_queue for insert
  to authenticated
  with check (
    public.is_room_member(room_id, auth.uid())
    and (added_by is null or added_by = auth.uid())
    and exists (
      select 1 from public.rooms r
      where r.id = room_id and r.is_active = true
    )
  );

drop policy if exists "Room members can update queue items" on public.room_queue;
create policy "Room members can update queue items"
  on public.room_queue for update
  to authenticated
  using (public.is_room_member(room_id, auth.uid()))
  with check (
    public.is_room_member(room_id, auth.uid())
    and exists (
      select 1 from public.rooms r
      where r.id = room_id and r.is_active = true
    )
  );

drop policy if exists "Room members can delete queue items" on public.room_queue;
create policy "Room members can delete queue items"
  on public.room_queue for delete
  to authenticated
  using (
    public.is_room_member(room_id, auth.uid())
    and exists (
      select 1 from public.rooms r
      where r.id = room_id and r.is_active = true
    )
  );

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
  v_room_active boolean;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if not public.is_room_member(p_room_id, v_uid) then
    raise exception 'Only active room members can control shared playback';
  end if;

  select is_active into v_room_active
  from public.rooms
  where id = p_room_id;

  if coalesce(v_room_active, false) = false then
    raise exception 'Listening room is closed or unavailable';
  end if;

  if p_status not in ('playing', 'paused', 'buffering') then
    raise exception 'Invalid playback status';
  end if;

  if p_position is null or p_position < 0 then
    raise exception 'Invalid playback position';
  end if;

  -- Serialize simultaneous participant updates deterministically via row lock
  select * into v_state
  from public.room_state
  where room_id = p_room_id
  for update;

  if v_state.room_id is null then
    raise exception 'Room state not found';
  end if;

  if p_expected_version is not null and v_state.state_version <> p_expected_version then
    raise exception 'Room state version conflict';
  end if;

  update public.room_state
  set current_track_id = p_track_id,
      playback_status = p_status,
      playback_position = p_position,
      server_timestamp = now(),
      updated_by = v_uid,
      state_version = state_version + 1
  where room_id = p_room_id
  returning * into v_state;

  return v_state;
end;
$$;

create or replace function public.manage_room_queue(
  p_room_id uuid,
  p_action text,
  p_track_id uuid default null,
  p_queue_item_id uuid default null,
  p_ordered_ids uuid[] default null
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_room_active boolean;
  v_next_pos integer;
  v_idx integer;
  v_item_id uuid;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if not public.is_room_member(p_room_id, v_uid) then
    raise exception 'Only active room members can manage the room queue';
  end if;

  select is_active into v_room_active
  from public.rooms
  where id = p_room_id;

  if coalesce(v_room_active, false) = false then
    raise exception 'Listening room is closed or unavailable';
  end if;

  -- Lock parent room row to serialize concurrent queue mutations deterministically
  perform 1 from public.rooms where id = p_room_id for update;

  if p_action = 'add' then
    if p_track_id is null then
      raise exception 'track_id is required';
    end if;
    select coalesce(max(position), -1) + 1 into v_next_pos
    from public.room_queue
    where room_id = p_room_id and status = 'queued';

    insert into public.room_queue (room_id, track_id, added_by, position, status)
    values (p_room_id, p_track_id, v_uid, v_next_pos, 'queued');

  elsif p_action = 'play_next' then
    if p_queue_item_id is not null then
      update public.room_queue
      set position = position + 1
      where room_id = p_room_id
        and status = 'queued'
        and id <> p_queue_item_id;

      update public.room_queue
      set position = 0
      where id = p_queue_item_id
        and room_id = p_room_id
        and status = 'queued';
    elsif p_track_id is not null then
      update public.room_queue
      set position = position + 1
      where room_id = p_room_id
        and status = 'queued';

      insert into public.room_queue (room_id, track_id, added_by, position, status)
      values (p_room_id, p_track_id, v_uid, 0, 'queued');
    else
      raise exception 'queue_item_id or track_id is required for play_next';
    end if;

    with normalized as (
      select id, row_number() over (order by position asc, created_at asc) - 1 as new_pos
      from public.room_queue
      where room_id = p_room_id and status = 'queued'
    )
    update public.room_queue rq
    set position = n.new_pos
    from normalized n
    where rq.id = n.id;

  elsif p_action = 'remove' then
    if p_queue_item_id is null then
      raise exception 'queue_item_id is required';
    end if;
    delete from public.room_queue
    where id = p_queue_item_id and room_id = p_room_id;

    with normalized as (
      select id, row_number() over (order by position asc, created_at asc) - 1 as new_pos
      from public.room_queue
      where room_id = p_room_id and status = 'queued'
    )
    update public.room_queue rq
    set position = n.new_pos
    from normalized n
    where rq.id = n.id;

  elsif p_action = 'reorder' then
    if p_ordered_ids is null or array_length(p_ordered_ids, 1) is null then
      raise exception 'ordered_ids array is required for reorder';
    end if;
    v_idx := 0;
    foreach v_item_id in array p_ordered_ids loop
      update public.room_queue
      set position = v_idx
      where id = v_item_id and room_id = p_room_id and status = 'queued';
      v_idx := v_idx + 1;
    end loop;

  else
    raise exception 'Invalid queue action';
  end if;
end;
$$;

create or replace function public.advance_room_queue(p_room_id uuid)
returns public.room_state
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_next_item public.room_queue;
  v_state public.room_state;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if not public.is_room_member(p_room_id, v_uid) then
    raise exception 'Only active room members can skip tracks';
  end if;

  select * into v_state
  from public.room_state
  where room_id = p_room_id
  for update;

  if v_state.room_id is null then
    raise exception 'Room state not found';
  end if;

  select * into v_next_item
  from public.room_queue
  where room_id = p_room_id and status = 'queued'
  order by position asc, created_at asc
  limit 1;

  if v_next_item.id is null then
    raise exception 'No upcoming tracks in room queue';
  end if;

  update public.room_queue
  set status = 'played'
  where id = v_next_item.id;

  update public.room_state
  set current_track_id = v_next_item.track_id,
      playback_status = 'playing',
      playback_position = 0,
      server_timestamp = now(),
      updated_by = v_uid,
      state_version = state_version + 1
  where room_id = p_room_id
  returning * into v_state;

  return v_state;
end;
$$;

-- ============================================================================
-- 5. RPC EXECUTE PRIVILEGES (AUTHENTICATED ONLY)
-- ============================================================================

revoke all on function public.upsert_youtube_track(text, text, text, integer, text, text, boolean) from public;
revoke all on function public.create_listening_room(text, text, boolean, text, uuid, integer, text, text) from public;
revoke all on function public.join_room_by_identifier(text) from public;
revoke all on function public.update_room_playback_state(uuid, uuid, text, double precision, bigint) from public;
revoke all on function public.manage_room_queue(uuid, text, uuid, uuid, uuid[]) from public;
revoke all on function public.advance_room_queue(uuid) from public;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on function public.upsert_youtube_track(text, text, text, integer, text, text, boolean) from anon;
    revoke all on function public.create_listening_room(text, text, boolean, text, uuid, integer, text, text) from anon;
    revoke all on function public.join_room_by_identifier(text) from anon;
    revoke all on function public.update_room_playback_state(uuid, uuid, text, double precision, bigint) from anon;
    revoke all on function public.manage_room_queue(uuid, text, uuid, uuid, uuid[]) from anon;
    revoke all on function public.advance_room_queue(uuid) from anon;
  end if;
end;
$$;

grant execute on function public.upsert_youtube_track(text, text, text, integer, text, text, boolean) to authenticated;
grant execute on function public.create_listening_room(text, text, boolean, text, uuid, integer, text, text) to authenticated;
grant execute on function public.join_room_by_identifier(text) to authenticated;
grant execute on function public.update_room_playback_state(uuid, uuid, text, double precision, bigint) to authenticated;
grant execute on function public.manage_room_queue(uuid, text, uuid, uuid, uuid[]) to authenticated;
grant execute on function public.advance_room_queue(uuid) to authenticated;
