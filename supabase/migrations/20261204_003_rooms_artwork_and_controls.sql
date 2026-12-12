-- Migration 003: Listening Rooms Artwork, Capacity, Public Join & Host Management RPCs
-- Preserves all existing tables, data, and policies from Migrations 001 & 002.

alter table public.rooms
  add column if not exists artwork_url text;

-- Replace create_listening_room with optional max_members & artwork_url parameters
drop function if exists public.create_listening_room(text, text, boolean, text, uuid);

create or replace function public.create_listening_room(
  p_name text,
  p_description text default '',
  p_is_public boolean default false,
  p_room_type text default 'audio',
  p_initial_track_id uuid default null,
  p_max_members integer default 50,
  p_artwork_url text default null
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

  v_code := public.generate_unique_invite_code(case when p_room_type = 'watch_party' then 'WCH' else 'SYN' end);

  insert into public.rooms (name, description, artwork_url, host_id, room_type, is_public, invite_code, max_members)
  values (
    trim(p_name),
    coalesce(trim(p_description), ''),
    nullif(trim(coalesce(p_artwork_url, '')), ''),
    v_uid,
    p_room_type,
    coalesce(p_is_public, false),
    v_code,
    v_limit
  )
  returning * into v_room;

  insert into public.room_members (room_id, user_id, role)
  values (v_room.id, v_uid, 'host');

  insert into public.room_state (room_id, current_track_id, playback_status, playback_position, host_id, state_version)
  values (v_room.id, p_initial_track_id, 'paused', 0, v_uid, 1);

  return v_room;
end;
$$;

-- Join a public active room safely (enforces capacity & prevents duplicate membership)
create or replace function public.join_public_room(p_room_id uuid)
returns public.rooms
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_room public.rooms;
  v_already_member boolean;
  v_member_count integer;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select * into v_room
  from public.rooms
  where id = p_room_id
    and is_active = true
  limit 1;

  if v_room.id is null then
    raise exception 'Room not found or has been closed';
  end if;

  if not v_room.is_public and not public.is_room_member(p_room_id, v_uid) then
    raise exception 'Private rooms require an invitation code';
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

-- Host-only: update room settings
create or replace function public.update_room_settings(
  p_room_id uuid,
  p_name text,
  p_description text,
  p_is_public boolean,
  p_max_members integer,
  p_artwork_url text default null
)
returns public.rooms
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_member_count integer;
  v_room public.rooms;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if not public.is_room_host(p_room_id, v_uid) then
    raise exception 'Only the room host can change room settings';
  end if;

  if p_name is null or char_length(trim(p_name)) = 0 then
    raise exception 'Room name is required';
  end if;

  if p_max_members < 2 or p_max_members > 500 then
    raise exception 'Maximum participants must be between 2 and 500';
  end if;

  select count(*) into v_member_count
  from public.room_members
  where room_id = p_room_id;

  if p_max_members < v_member_count then
    raise exception 'Participant limit cannot be lower than current member count';
  end if;

  update public.rooms
  set name = trim(p_name),
      description = coalesce(trim(p_description), ''),
      is_public = coalesce(p_is_public, is_public),
      max_members = p_max_members,
      artwork_url = nullif(trim(coalesce(p_artwork_url, '')), '')
  where id = p_room_id
  returning * into v_room;

  return v_room;
end;
$$;

-- Host-only: remove a participant
create or replace function public.remove_room_member(p_room_id uuid, p_target_user_id uuid)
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
    raise exception 'Only the room host can remove participants';
  end if;

  if p_target_user_id = v_uid then
    raise exception 'Use leave_room to exit as host';
  end if;

  delete from public.room_members
  where room_id = p_room_id and user_id = p_target_user_id;
end;
$$;

-- Host-only: close room
create or replace function public.close_room(p_room_id uuid)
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
    raise exception 'Only the room host can close the room';
  end if;

  update public.rooms
  set is_active = false
  where id = p_room_id;

  update public.room_state
  set playback_status = 'paused',
      state_version = state_version + 1,
      server_timestamp = now()
  where room_id = p_room_id;
end;
$$;

-- Host or moderator: add/remove items in room_queue
create or replace function public.manage_room_queue(
  p_room_id uuid,
  p_action text,
  p_track_id uuid default null,
  p_queue_item_id uuid default null
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_next_pos integer;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if not public.is_room_host_or_mod(p_room_id, v_uid) then
    raise exception 'Only host or moderator can manage the room queue';
  end if;

  if p_action = 'add' then
    if p_track_id is null then
      raise exception 'track_id is required';
    end if;
    select coalesce(max(position), -1) + 1 into v_next_pos
    from public.room_queue
    where room_id = p_room_id and status = 'queued';

    insert into public.room_queue (room_id, track_id, added_by, position, status)
    values (p_room_id, p_track_id, v_uid, v_next_pos, 'queued');
  elsif p_action = 'remove' then
    if p_queue_item_id is null then
      raise exception 'queue_item_id is required';
    end if;
    delete from public.room_queue
    where id = p_queue_item_id and room_id = p_room_id;
  else
    raise exception 'Invalid queue action';
  end if;
end;
$$;

revoke all on function public.create_listening_room(text, text, boolean, text, uuid, integer, text) from public;
revoke all on function public.join_public_room(uuid) from public;
revoke all on function public.update_room_settings(uuid, text, text, boolean, integer, text) from public;
revoke all on function public.remove_room_member(uuid, uuid) from public;
revoke all on function public.close_room(uuid) from public;
revoke all on function public.manage_room_queue(uuid, text, uuid, uuid) from public;

grant execute on function public.create_listening_room(text, text, boolean, text, uuid, integer, text) to authenticated;
grant execute on function public.join_public_room(uuid) to authenticated;
grant execute on function public.update_room_settings(uuid, text, text, boolean, integer, text) to authenticated;
grant execute on function public.remove_room_member(uuid, uuid) to authenticated;
grant execute on function public.close_room(uuid) to authenticated;
grant execute on function public.manage_room_queue(uuid, text, uuid, uuid) to authenticated;
