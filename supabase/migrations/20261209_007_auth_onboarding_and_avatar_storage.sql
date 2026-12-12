-- Cadence Authentication, Onboarding & Avatar Storage Migration
-- Migration 007: Enhances profiles/user_settings for onboarding & privacy preferences,
-- hardens username uniqueness & protected profile column guards, and configures the
-- Supabase Storage 'avatars' bucket with owner-scoped RLS policies.

-- ============================================================================
-- 1. EXTEND PROFILES & USER SETTINGS FOR ONBOARDING & PRIVACY
-- ============================================================================

alter table public.profiles
  add column if not exists onboarding_completed boolean not null default false,
  add column if not exists favorite_genres text[] not null default '{}';

alter table public.profiles
  drop constraint if exists profiles_username_format;

alter table public.profiles
  add constraint profiles_username_format
  check (username is null or username ~ '^[a-z0-9._-]{3,32}$');

create unique index if not exists idx_profiles_username_lower
  on public.profiles (lower(username))
  where username is not null;

alter table public.user_settings
  add column if not exists allow_friend_requests boolean not null default true,
  add column if not exists allow_room_invites boolean not null default true,
  add column if not exists theme_mode text not null default 'dark';

alter table public.user_settings
  drop constraint if exists user_settings_theme_mode_check;

alter table public.user_settings
  add constraint user_settings_theme_mode_check
  check (theme_mode in ('dark', 'light', 'system'));

-- ============================================================================
-- 2. PREVENT PROTECTED COLUMN MUTATION & NORMALIZE USERNAMES ON PROFILES
-- ============================================================================

create or replace function public.guard_profile_columns()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'UPDATE' then
    -- Prevent authenticated users from mutating immutable identity timestamps
    new.id := old.id;
    new.created_at := old.created_at;
  end if;

  if new.username is not null then
    new.username := lower(trim(new.username));
  end if;

  if new.display_name is not null then
    new.display_name := trim(new.display_name);
  end if;

  return new;
end;
$$;

drop trigger if exists trg_guard_profile_columns on public.profiles;
create trigger trg_guard_profile_columns
before insert or update on public.profiles
for each row execute function public.guard_profile_columns();

-- ============================================================================
-- 3. HARDENED SIGN-UP PROFILE PROVISIONING TRIGGER
-- ============================================================================

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  requested_username text;
  candidate_username text;
  fallback_base text;
  suffix_attempt integer := 0;
begin
  fallback_base := 'user_' || substr(replace(new.id::text, '-', ''), 1, 10);

  requested_username := regexp_replace(
    lower(coalesce(new.raw_user_meta_data->>'username', '')),
    '[^a-z0-9._-]',
    '',
    'g'
  );

  if char_length(requested_username) < 3 then
    requested_username := fallback_base;
  elsif char_length(requested_username) > 32 then
    requested_username := substr(requested_username, 1, 32);
  end if;

  candidate_username := requested_username;

  -- Ensure unique username even if concurrent signups choose the same handle
  loop
    if not exists (
      select 1 from public.profiles p where lower(p.username) = lower(candidate_username)
    ) then
      exit;
    end if;

    suffix_attempt := suffix_attempt + 1;
    if suffix_attempt > 5 then
      candidate_username := fallback_base || '_' || substr(md5(random()::text), 1, 4);
      exit;
    end if;

    candidate_username :=
      substr(requested_username, 1, 26) || '_' || substr(md5(random()::text), 1, 5);
  end loop;

  insert into public.profiles (
    id,
    username,
    display_name,
    avatar_url,
    onboarding_completed
  )
  values (
    new.id,
    candidate_username,
    coalesce(
      nullif(trim(new.raw_user_meta_data->>'display_name'), ''),
      split_part(coalesce(new.email, 'Listener'), '@', 1)
    ),
    new.raw_user_meta_data->>'avatar_url',
    false
  )
  on conflict (id) do nothing;

  insert into public.user_settings (user_id)
  values (new.id)
  on conflict (user_id) do nothing;

  return new;
end;
$$;

-- Secure username availability lookup RPC (returns boolean only; never exposes emails)
create or replace function public.is_username_available(p_username text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select
    case
      when p_username is null or lower(trim(p_username)) !~ '^[a-z0-9._-]{3,32}$' then false
      else not exists (
        select 1
        from public.profiles p
        where lower(p.username) = lower(trim(p_username))
          and (auth.uid() is null or p.id <> auth.uid())
      )
    end;
$$;

revoke all on function public.is_username_available(text) from public;
grant execute on function public.is_username_available(text) to anon, authenticated;

-- ============================================================================
-- 4. SUPABASE STORAGE BUCKET & OWNER-SCOPED RLS FOR PROFILE AVATARS
-- ============================================================================

do $$
begin
  if exists (
    select 1
    from information_schema.tables
    where table_schema = 'storage' and table_name = 'buckets'
  ) then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values (
      'avatars',
      'avatars',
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
    select 1
    from information_schema.tables
    where table_schema = 'storage' and table_name = 'objects'
  ) then
    drop policy if exists "Avatar images are publicly readable" on storage.objects;
    create policy "Avatar images are publicly readable"
      on storage.objects for select
      using (bucket_id = 'avatars');

    drop policy if exists "Users can upload own avatar" on storage.objects;
    create policy "Users can upload own avatar"
      on storage.objects for insert
      to authenticated
      with check (
        bucket_id = 'avatars'
        and (storage.foldername(name))[1] = auth.uid()::text
      );

    drop policy if exists "Users can update own avatar" on storage.objects;
    create policy "Users can update own avatar"
      on storage.objects for update
      to authenticated
      using (
        bucket_id = 'avatars'
        and (storage.foldername(name))[1] = auth.uid()::text
      )
      with check (
        bucket_id = 'avatars'
        and (storage.foldername(name))[1] = auth.uid()::text
      );

    drop policy if exists "Users can delete own avatar" on storage.objects;
    create policy "Users can delete own avatar"
      on storage.objects for delete
      to authenticated
      using (
        bucket_id = 'avatars'
        and (storage.foldername(name))[1] = auth.uid()::text
      );
  end if;
end;
$$;
