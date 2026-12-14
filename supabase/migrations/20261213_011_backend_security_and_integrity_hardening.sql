-- Migration 011: Complete Backend & Database Security & Integrity Hardening
-- Safe, idempotent hardening migration. Preserves all existing tables, data, and RLS.
-- Does NOT modify Supabase-managed schemas (auth.*, storage.*, realtime.messages).

-- ============================================================================
-- 1. PREVENT CROSS-USER PRIVATE ROOM MEMBERSHIP ENUMERATION VIA HELPER RPCS
-- ============================================================================

-- First update promote_room_host() so it queries room_members directly for p_new_host_id
-- instead of calling is_room_member() with a user ID other than auth.uid().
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

  if not exists (
    select 1
    from public.room_members rm
    where rm.room_id = p_room_id
      and rm.user_id = p_new_host_id
  ) then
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

-- Restrict direct PostgREST probing of arbitrary p_user_id in RLS helper predicates.
create or replace function public.is_room_member(p_room_id uuid, p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select
    p_user_id is not null
    and auth.uid() is not null
    and p_user_id = auth.uid()
    and exists (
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
        or (
          p_user_id is not null
          and auth.uid() is not null
          and p_user_id = auth.uid()
          and (
            r.host_id = p_user_id
            or exists (
              select 1
              from public.room_members rm
              where rm.room_id = r.id
                and rm.user_id = p_user_id
            )
          )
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
  select
    p_user_id is not null
    and auth.uid() is not null
    and p_user_id = auth.uid()
    and exists (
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
  select
    p_user_id is not null
    and auth.uid() is not null
    and p_user_id = auth.uid()
    and (
      exists (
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
      )
    );
$$;

-- ============================================================================
-- 2. HARDEN ROOM CAPACITY, ACTIVE ROOM CHECKS & DEDICATION RECIPIENT VALIDATION
-- ============================================================================

-- Helper checking public room availability & capacity independently of SELECT RLS on room_members
create or replace function public.room_has_capacity(p_room_id uuid)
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
      and r.is_public = true
      and r.is_active = true
      and (
        select count(*)
        from public.room_members rm
        where rm.room_id = r.id
      ) < r.max_members
  );
$$;

-- Direct REST joins to public rooms check active public status + capacity cleanly
drop policy if exists "Users can join public rooms as listener" on public.room_members;
create policy "Users can join public rooms as listener"
  on public.room_members for insert
  to authenticated
  with check (
    auth.uid() = user_id
    and role = 'listener'
    and public.room_has_capacity(room_members.room_id)
  );

-- Atomic serialization trigger on room_members AFTER INSERT so simultaneous joins
-- (via direct REST INSERT or concurrent RPC calls) cannot race past rooms.max_members.
-- Uses pg_advisory_xact_lock instead of SELECT ... FOR UPDATE on rooms to avoid upgrading
-- the FK RI_FKey_check_ins FOR KEY SHARE lock (which would deadlock on concurrent joins).
-- Runs AFTER RLS WITH CHECK so unauthorized private-room inserts fail with 42501 first.
create or replace function public.enforce_room_member_capacity()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_is_active boolean;
  v_max_members integer;
  v_member_count integer;
begin
  perform pg_advisory_xact_lock(
    hashtext('cadence.room_members_capacity'),
    hashtext(new.room_id::text)
  );

  select r.is_active, r.max_members
  into v_is_active, v_max_members
  from public.rooms r
  where r.id = new.room_id;

  if v_max_members is null or coalesce(v_is_active, false) = false then
    raise exception 'Room not found or has been closed';
  end if;

  select count(*) into v_member_count
  from public.room_members rm
  where rm.room_id = new.room_id;

  if v_member_count > v_max_members then
    raise exception 'Room is at full capacity';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_room_members_enforce_capacity on public.room_members;
create trigger trg_room_members_enforce_capacity
after insert on public.room_members
for each row execute function public.enforce_room_member_capacity();

-- Disallow posting messages, reactions, or dedications into closed rooms
drop policy if exists "Room members can post messages" on public.messages;
create policy "Room members can post messages"
  on public.messages for insert
  to authenticated
  with check (
    auth.uid() = user_id
    and public.is_room_member(messages.room_id, auth.uid())
    and exists (
      select 1
      from public.rooms r
      where r.id = messages.room_id
        and r.is_active = true
    )
  );

drop policy if exists "Room members can insert reactions" on public.reactions;
create policy "Room members can insert reactions"
  on public.reactions for insert
  to authenticated
  with check (
    auth.uid() = user_id
    and public.is_room_member(reactions.room_id, auth.uid())
    and exists (
      select 1
      from public.rooms r
      where r.id = reactions.room_id
        and r.is_active = true
    )
  );

-- Restrict dedications to active rooms AND ensure targeted recipient is a room member
drop policy if exists "Room members can create dedications" on public.dedications;
create policy "Room members can create dedications"
  on public.dedications for insert
  to authenticated
  with check (
    auth.uid() = from_user_id
    and public.is_room_member(dedications.room_id, auth.uid())
    and exists (
      select 1
      from public.rooms r
      where r.id = dedications.room_id
        and r.is_active = true
    )
    and (
      dedications.to_user_id is null
      or exists (
        select 1
        from public.room_members recipient_rm
        where recipient_rm.room_id = dedications.room_id
          and recipient_rm.user_id = dedications.to_user_id
      )
    )
  );

-- Double-check recipient room membership inside trigger before inserting notification
create or replace function public.notify_on_dedication()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_sender_name text;
  v_track_title text;
begin
  if new.to_user_id is null or new.to_user_id = new.from_user_id then
    return new;
  end if;

  if not exists (
    select 1
    from public.room_members rm
    where rm.room_id = new.room_id
      and rm.user_id = new.to_user_id
  ) then
    return new;
  end if;

  select coalesce(display_name, username, 'A listener') into v_sender_name
  from public.profiles
  where id = new.from_user_id;

  select coalesce(title, 'a track') into v_track_title
  from public.tracks
  where id = new.track_id;

  insert into public.notifications (user_id, type, title, body, metadata)
  values (
    new.to_user_id,
    'dedication',
    v_sender_name || ' dedicated "' || v_track_title || '" to you',
    coalesce(nullif(trim(new.note), ''), 'Listen together in the room!'),
    jsonb_build_object(
      'room_id', new.room_id,
      'dedication_id', new.id,
      'track_id', new.track_id,
      'from_user_id', new.from_user_id
    )
  );

  return new;
end;
$$;

-- ============================================================================
-- 3. HARDEN ROOM QUEUE ADVANCEMENT & REORDER CONSISTENCY
-- ============================================================================

create or replace function public.advance_room_queue(p_room_id uuid)
returns public.room_state
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_room_active boolean;
  v_next_item public.room_queue;
  v_state public.room_state;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if not public.is_room_member(p_room_id, v_uid) then
    raise exception 'Only active room members can skip tracks';
  end if;

  select is_active into v_room_active
  from public.rooms
  where id = p_room_id;

  if coalesce(v_room_active, false) = false then
    raise exception 'Listening room is closed or unavailable';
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
  v_distinct_count integer;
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

    select count(distinct id) into v_distinct_count
    from unnest(p_ordered_ids) as id;

    if v_distinct_count <> array_length(p_ordered_ids, 1) then
      raise exception 'Duplicate IDs in reorder payload';
    end if;

    with normalized as (
      select
        id,
        row_number() over (
          order by coalesce(array_position(p_ordered_ids, id), 2147483647) asc,
                   position asc,
                   created_at asc
        ) - 1 as new_pos
      from public.room_queue
      where room_id = p_room_id
        and status = 'queued'
    )
    update public.room_queue rq
    set position = n.new_pos
    from normalized n
    where rq.id = n.id;

  else
    raise exception 'Invalid queue action';
  end if;
end;
$$;

-- ============================================================================
-- 4. REVOKE ANON EXECUTE PRIVILEGES FROM MIGRATIONS 002–009 MUTATION RPCS
-- ============================================================================

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on function public.generate_unique_invite_code(text) from anon;
    revoke all on function public.join_public_room(uuid) from anon;
    revoke all on function public.join_room_by_invite_code(text) from anon;
    revoke all on function public.leave_room(uuid) from anon;
    revoke all on function public.promote_room_host(uuid, uuid) from anon;
    revoke all on function public.update_room_settings(uuid, text, text, boolean, integer, text) from anon;
    revoke all on function public.remove_room_member(uuid, uuid) from anon;
    revoke all on function public.close_room(uuid) from anon;
    revoke all on function public.add_playlist_track(uuid, uuid) from anon;
    revoke all on function public.remove_playlist_track(uuid, uuid) from anon;
    revoke all on function public.reorder_playlist_tracks(uuid, uuid[]) from anon;
    revoke all on function public.create_watch_party(text, text, boolean, integer) from anon;
    revoke all on function public.join_watch_party_by_code(text) from anon;
    revoke all on function public.update_watch_party_playback(uuid, text, text, double precision, bigint) from anon;
    revoke all on function public.end_watch_party(uuid) from anon;
    revoke all on function public.update_room_theme(uuid, text) from anon;
    revoke all on function public.get_server_time() from anon;
    revoke all on function public.advance_room_queue(uuid) from anon;
    revoke all on function public.manage_room_queue(uuid, text, uuid, uuid, uuid[]) from anon;
    revoke all on function public.room_has_capacity(uuid) from public;
    revoke all on function public.room_has_capacity(uuid) from anon;
  end if;
end;
$$;

grant execute on function public.promote_room_host(uuid, uuid) to authenticated;
grant execute on function public.advance_room_queue(uuid) to authenticated;
grant execute on function public.manage_room_queue(uuid, text, uuid, uuid, uuid[]) to authenticated;
grant execute on function public.room_has_capacity(uuid) to authenticated;

-- ============================================================================
-- 5. ADD MISSING FOREIGN KEY INDEXES FOR DELETE & QUERY PERFORMANCE
-- ============================================================================

create index if not exists idx_favorites_track_id
  on public.favorites (track_id);

create index if not exists idx_saved_tracks_track_id
  on public.saved_tracks (track_id);

create index if not exists idx_playlist_tracks_track_id
  on public.playlist_tracks (track_id);

create index if not exists idx_room_queue_track_id
  on public.room_queue (track_id);

create index if not exists idx_dedications_to_user_id
  on public.dedications (to_user_id)
  where to_user_id is not null;

create index if not exists idx_watch_parties_host_id
  on public.watch_parties (host_id);
