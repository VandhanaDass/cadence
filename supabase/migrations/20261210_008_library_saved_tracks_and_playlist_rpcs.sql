-- Cadence Music Library, Playlists & Favourites Enhancements
-- Migration 008: Adds personal saved_tracks table, hardens playlist ownership & constraints,
-- adds atomic SECURITY DEFINER RPC functions for playlist track management, and provisions
-- optional 'playlist-covers' Supabase Storage bucket.

-- ============================================================================
-- 1. PERSONAL SAVED TRACKS TABLE & OWNER-ONLY RLS
-- ============================================================================

create table if not exists public.saved_tracks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  track_id uuid not null references public.tracks(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint saved_tracks_user_track_unique unique (user_id, track_id)
);

create index if not exists idx_saved_tracks_user_created
  on public.saved_tracks (user_id, created_at desc);

alter table public.saved_tracks enable row level security;

drop policy if exists "Users can view own saved tracks" on public.saved_tracks;
create policy "Users can view own saved tracks"
  on public.saved_tracks for select
  using (auth.uid() = user_id);

drop policy if exists "Users can save own tracks" on public.saved_tracks;
create policy "Users can save own tracks"
  on public.saved_tracks for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users can remove own saved tracks" on public.saved_tracks;
create policy "Users can remove own saved tracks"
  on public.saved_tracks for delete
  using (auth.uid() = user_id);

-- ============================================================================
-- 2. PLAYLIST VALIDATION CONSTRAINTS & IMMUTABLE OWNERSHIP GUARD
-- ============================================================================

alter table public.playlists
  drop constraint if exists playlists_description_length;

alter table public.playlists
  add constraint playlists_description_length
  check (char_length(description) <= 500);

create or replace function public.guard_playlist_columns()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'UPDATE' then
    -- Prevent reassigning playlist owner or creation timestamp
    new.id := old.id;
    new.user_id := old.user_id;
    new.created_at := old.created_at;
  end if;

  new.name := trim(new.name);
  new.description := coalesce(trim(new.description), '');
  return new;
end;
$$;

drop trigger if exists trg_guard_playlist_columns on public.playlists;
create trigger trg_guard_playlist_columns
before insert or update on public.playlists
for each row execute function public.guard_playlist_columns();

-- ============================================================================
-- 3. ATOMIC PLAYLIST TRACK MANAGEMENT RPCS (OWNER-VALIDATED)
-- ============================================================================

create or replace function public.add_playlist_track(
  p_playlist_id uuid,
  p_track_id uuid
)
returns uuid[]
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_owner uuid;
  v_next_pos integer;
  v_result uuid[];
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select user_id into v_owner
  from public.playlists
  where id = p_playlist_id
  for update;

  if v_owner is null then
    raise exception 'Playlist not found';
  end if;

  if v_owner <> v_uid then
    raise exception 'Only the playlist owner can add tracks';
  end if;

  if not exists (select 1 from public.tracks where id = p_track_id) then
    raise exception 'Track not found';
  end if;

  if not exists (
    select 1 from public.playlist_tracks
    where playlist_id = p_playlist_id and track_id = p_track_id
  ) then
    select coalesce(max(position), -1) + 1 into v_next_pos
    from public.playlist_tracks
    where playlist_id = p_playlist_id;

    insert into public.playlist_tracks (playlist_id, track_id, position)
    values (p_playlist_id, p_track_id, v_next_pos);

    update public.playlists
    set updated_at = now()
    where id = p_playlist_id;
  end if;

  select coalesce(array_agg(track_id order by position asc), '{}'::uuid[])
  into v_result
  from public.playlist_tracks
  where playlist_id = p_playlist_id;

  return v_result;
end;
$$;

create or replace function public.remove_playlist_track(
  p_playlist_id uuid,
  p_track_id uuid
)
returns uuid[]
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_owner uuid;
  v_result uuid[];
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select user_id into v_owner
  from public.playlists
  where id = p_playlist_id
  for update;

  if v_owner is null then
    raise exception 'Playlist not found';
  end if;

  if v_owner <> v_uid then
    raise exception 'Only the playlist owner can remove tracks';
  end if;

  delete from public.playlist_tracks
  where playlist_id = p_playlist_id and track_id = p_track_id;

  with reindexed as (
    select id, row_number() over (order by position asc, added_at asc) - 1 as new_pos
    from public.playlist_tracks
    where playlist_id = p_playlist_id
  )
  update public.playlist_tracks pt
  set position = r.new_pos
  from reindexed r
  where pt.id = r.id;

  update public.playlists
  set updated_at = now()
  where id = p_playlist_id;

  select coalesce(array_agg(track_id order by position asc), '{}'::uuid[])
  into v_result
  from public.playlist_tracks
  where playlist_id = p_playlist_id;

  return v_result;
end;
$$;

create or replace function public.reorder_playlist_tracks(
  p_playlist_id uuid,
  p_ordered_track_ids uuid[]
)
returns uuid[]
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_owner uuid;
  v_existing_count integer;
  v_matching_count integer;
  v_result uuid[];
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select user_id into v_owner
  from public.playlists
  where id = p_playlist_id
  for update;

  if v_owner is null then
    raise exception 'Playlist not found';
  end if;

  if v_owner <> v_uid then
    raise exception 'Only the playlist owner can reorder tracks';
  end if;

  select count(*) into v_existing_count
  from public.playlist_tracks
  where playlist_id = p_playlist_id;

  if coalesce(array_length(p_ordered_track_ids, 1), 0) <> v_existing_count then
    raise exception 'Reordered track list must include all existing playlist tracks';
  end if;

  select count(distinct t_id) into v_matching_count
  from unnest(p_ordered_track_ids) as t_id
  join public.playlist_tracks pt
    on pt.playlist_id = p_playlist_id and pt.track_id = t_id;

  if v_matching_count <> v_existing_count then
    raise exception 'Invalid or duplicate tracks in reorder payload';
  end if;

  with desired as (
    select t_id as track_id, ord - 1 as new_pos
    from unnest(p_ordered_track_ids) with ordinality as x(t_id, ord)
  )
  update public.playlist_tracks pt
  set position = d.new_pos
  from desired d
  where pt.playlist_id = p_playlist_id
    and pt.track_id = d.track_id;

  update public.playlists
  set updated_at = now()
  where id = p_playlist_id;

  select coalesce(array_agg(track_id order by position asc), '{}'::uuid[])
  into v_result
  from public.playlist_tracks
  where playlist_id = p_playlist_id;

  return v_result;
end;
$$;

revoke all on function public.add_playlist_track(uuid, uuid) from public;
revoke all on function public.remove_playlist_track(uuid, uuid) from public;
revoke all on function public.reorder_playlist_tracks(uuid, uuid[]) from public;

grant execute on function public.add_playlist_track(uuid, uuid) to authenticated;
grant execute on function public.remove_playlist_track(uuid, uuid) to authenticated;
grant execute on function public.reorder_playlist_tracks(uuid, uuid[]) to authenticated;

-- ============================================================================
-- 4. OPTIONAL PLAYLIST COVERS STORAGE BUCKET & OWNER-SCOPED RLS
-- ============================================================================

do $$
begin
  if exists (
    select 1 from information_schema.tables
    where table_schema = 'storage' and table_name = 'buckets'
  ) then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values (
      'playlist-covers',
      'playlist-covers',
      true,
      2097152,
      array['image/png', 'image/jpeg', 'image/webp', 'image/gif']
    )
    on conflict (id) do update
      set public = excluded.public,
          file_size_limit = excluded.file_size_limit,
          allowed_mime_types = excluded.allowed_mime_types;
  end if;

  if exists (
    select 1 from information_schema.tables
    where table_schema = 'storage' and table_name = 'objects'
  ) then
    drop policy if exists "Playlist covers are publicly readable" on storage.objects;
    create policy "Playlist covers are publicly readable"
      on storage.objects for select
      using (bucket_id = 'playlist-covers');

    drop policy if exists "Users can upload own playlist cover" on storage.objects;
    create policy "Users can upload own playlist cover"
      on storage.objects for insert
      to authenticated
      with check (
        bucket_id = 'playlist-covers'
        and (storage.foldername(name))[1] = auth.uid()::text
      );

    drop policy if exists "Users can update own playlist cover" on storage.objects;
    create policy "Users can update own playlist cover"
      on storage.objects for update
      to authenticated
      using (
        bucket_id = 'playlist-covers'
        and (storage.foldername(name))[1] = auth.uid()::text
      )
      with check (
        bucket_id = 'playlist-covers'
        and (storage.foldername(name))[1] = auth.uid()::text
      );

    drop policy if exists "Users can delete own playlist cover" on storage.objects;
    create policy "Users can delete own playlist cover"
      on storage.objects for delete
      to authenticated
      using (
        bucket_id = 'playlist-covers'
        and (storage.foldername(name))[1] = auth.uid()::text
      );
  end if;
end;
$$;
