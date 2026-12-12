-- Migration 006: Watch Party Synchronization, RPCs & Moderator Permissions
-- Preserves all existing tables, data, and policies from Migrations 001–005.

-- 1. Add updated_by and is_active to watch_parties
alter table public.watch_parties
  add column if not exists updated_by uuid references auth.users(id) on delete set null,
  add column if not exists is_active boolean not null default true;

create index if not exists idx_watch_parties_active_public
  on public.watch_parties (is_public, is_active, created_at desc)
  where is_public = true and is_active = true;

-- 2. Allow host OR authorized moderator to update watch_parties playback state
drop policy if exists "Host can update watch party" on public.watch_parties;
create policy "Host or moderator can update watch party"
  on public.watch_parties for update
  using (public.is_room_host_or_mod(room_id, auth.uid()))
  with check (public.is_room_host_or_mod(room_id, auth.uid()));

-- 3. Create Watch Party atomically (creates backing room + host member + watch_party)
create or replace function public.create_watch_party(
  p_title text,
  p_youtube_video_id text,
  p_is_public boolean default false,
  p_max_members integer default 50
)
returns public.watch_parties
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_code text;
  v_room public.rooms;
  v_party public.watch_parties;
  v_limit integer := coalesce(p_max_members, 50);
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if p_title is null or char_length(trim(p_title)) = 0 then
    raise exception 'Watch party title is required';
  end if;

  if p_youtube_video_id is null or p_youtube_video_id !~ '^[A-Za-z0-9_-]{11}$' then
    raise exception 'Invalid YouTube video ID';
  end if;

  if v_limit < 2 or v_limit > 500 then
    raise exception 'Maximum participants must be between 2 and 500';
  end if;

  v_code := public.generate_unique_invite_code('WCH');

  insert into public.rooms (name, description, host_id, room_type, is_public, invite_code, max_members)
  values (trim(p_title), 'Synchronized YouTube Watch Party', v_uid, 'watch_party', coalesce(p_is_public, false), v_code, v_limit)
  returning * into v_room;

  insert into public.room_members (room_id, user_id, role)
  values (v_room.id, v_uid, 'host');

  insert into public.watch_parties (
    room_id,
    host_id,
    title,
    youtube_video_id,
    invite_code,
    is_public,
    playback_status,
    playback_position,
    updated_by,
    state_version
  )
  values (
    v_room.id,
    v_uid,
    trim(p_title),
    p_youtube_video_id,
    v_code,
    coalesce(p_is_public, false),
    'paused',
    0,
    v_uid,
    1
  )
  returning * into v_party;

  return v_party;
end;
$$;

-- 4. Join Watch Party by invite code (enforces capacity & prevents duplicate membership)
create or replace function public.join_watch_party_by_code(p_invite_code text)
returns public.watch_parties
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_code text := upper(trim(coalesce(p_invite_code, '')));
  v_party public.watch_parties;
  v_room public.rooms;
  v_already boolean;
  v_count integer;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if v_code = '' then
    raise exception 'Invite code is required';
  end if;

  select * into v_party
  from public.watch_parties
  where invite_code = v_code
    and is_active = true
  limit 1;

  if v_party.id is null then
    raise exception 'Invalid or ended watch party invite code';
  end if;

  select * into v_room
  from public.rooms
  where id = v_party.room_id and is_active = true;

  if v_room.id is null then
    raise exception 'Watch party room is closed';
  end if;

  select exists (
    select 1 from public.room_members
    where room_id = v_party.room_id and user_id = v_uid
  ) into v_already;

  if not v_already then
    select count(*) into v_count
    from public.room_members
    where room_id = v_party.room_id;

    if v_count >= v_room.max_members then
      raise exception 'Watch party is at full capacity';
    end if;

    insert into public.room_members (room_id, user_id, role)
    values (v_party.room_id, v_uid, case when v_party.host_id = v_uid then 'host' else 'listener' end);

    insert into public.messages (room_id, user_id, content, message_type)
    values (v_party.room_id, v_uid, 'Joined the watch party.', 'system');
  end if;

  return v_party;
end;
$$;

-- 5. Host/moderator video playback update RPC with optimistic version check
create or replace function public.update_watch_party_playback(
  p_party_id uuid,
  p_youtube_video_id text,
  p_status text,
  p_position double precision,
  p_expected_version bigint default null
)
returns public.watch_parties
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_existing public.watch_parties;
  v_updated public.watch_parties;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select * into v_existing
  from public.watch_parties
  where id = p_party_id and is_active = true;

  if v_existing.id is null then
    raise exception 'Watch party not found or ended';
  end if;

  if not public.is_room_host_or_mod(v_existing.room_id, v_uid) then
    raise exception 'Only the host or an authorized moderator can control watch party video';
  end if;

  if p_youtube_video_id is null or p_youtube_video_id !~ '^[A-Za-z0-9_-]{11}$' then
    raise exception 'Invalid YouTube video ID';
  end if;

  if p_status not in ('playing', 'paused', 'buffering') then
    raise exception 'Invalid playback status';
  end if;

  if p_position is null or p_position < 0 then
    raise exception 'Invalid playback position';
  end if;

  update public.watch_parties
  set youtube_video_id = p_youtube_video_id,
      playback_status = p_status,
      playback_position = p_position,
      server_timestamp = now(),
      updated_by = v_uid,
      state_version = state_version + 1
  where id = p_party_id
    and (p_expected_version is null or state_version = p_expected_version)
  returning * into v_updated;

  if v_updated.id is null then
    raise exception 'Version conflict updating watch party playback';
  end if;

  return v_updated;
end;
$$;

-- 6. End Watch Party (Host or moderator)
create or replace function public.end_watch_party(p_party_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_existing public.watch_parties;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select * into v_existing
  from public.watch_parties
  where id = p_party_id;

  if v_existing.id is null then
    raise exception 'Watch party not found';
  end if;

  if not public.is_room_host_or_mod(v_existing.room_id, v_uid) then
    raise exception 'Only the host or an authorized moderator can end the watch party';
  end if;

  update public.watch_parties
  set is_active = false,
      playback_status = 'paused',
      updated_by = v_uid,
      state_version = state_version + 1,
      server_timestamp = now()
  where id = p_party_id;

  update public.rooms
  set is_active = false
  where id = v_existing.room_id;
end;
$$;

revoke all on function public.create_watch_party(text, text, boolean, integer) from public;
revoke all on function public.join_watch_party_by_code(text) from public;
revoke all on function public.update_watch_party_playback(uuid, text, text, double precision, bigint) from public;
revoke all on function public.end_watch_party(uuid) from public;

grant execute on function public.create_watch_party(text, text, boolean, integer) to authenticated;
grant execute on function public.join_watch_party_by_code(text) to authenticated;
grant execute on function public.update_watch_party_playback(uuid, text, text, double precision, bigint) to authenticated;
grant execute on function public.end_watch_party(uuid) to authenticated;
