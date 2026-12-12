-- Migration 004: Real-Time Synchronized Playback & Shared Queue Controls
-- Preserves all existing tables and data from Migrations 001–003.

-- 1. Add updated_by to room_state for auditability
alter table public.room_state
  add column if not exists updated_by uuid references auth.users(id) on delete set null;

-- 2. Allow host OR authorized moderator to update room_state via RLS
drop policy if exists "Only host can insert room state" on public.room_state;
create policy "Host or moderator can insert room state"
  on public.room_state for insert
  with check (public.is_room_host_or_mod(room_id, auth.uid()) and host_id is not null);

drop policy if exists "Only host can update room state" on public.room_state;
create policy "Host or moderator can update room state"
  on public.room_state for update
  using (public.is_room_host_or_mod(room_id, auth.uid()))
  with check (public.is_room_host_or_mod(room_id, auth.uid()));

-- 3. Server clock helper for timestamp-based drift estimation
create or replace function public.get_server_time()
returns timestamptz
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select now();
$$;

-- 4. Update playback state RPC (enforces host or moderator permission + optimistic version check)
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

  if not public.is_room_host_or_mod(p_room_id, v_uid) then
    raise exception 'Only the room host or an authorized moderator can control playback';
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
      updated_by = v_uid,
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

-- 5. Extend manage_room_queue to support add, remove, and reorder atomically
drop function if exists public.manage_room_queue(uuid, text, uuid, uuid);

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
  v_next_pos integer;
  v_idx integer;
  v_item_id uuid;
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

-- 6. Host/mod skip to next queued track atomically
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

  if not public.is_room_host_or_mod(p_room_id, v_uid) then
    raise exception 'Only the room host or an authorized moderator can skip tracks';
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

revoke all on function public.get_server_time() from public;
revoke all on function public.manage_room_queue(uuid, text, uuid, uuid, uuid[]) from public;
revoke all on function public.advance_room_queue(uuid) from public;

grant execute on function public.get_server_time() to authenticated;
grant execute on function public.manage_room_queue(uuid, text, uuid, uuid, uuid[]) to authenticated;
grant execute on function public.advance_room_queue(uuid) to authenticated;
