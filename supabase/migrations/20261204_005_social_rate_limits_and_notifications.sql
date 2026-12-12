-- Migration 005: Social Rate Limits, Dedication Notifications & Realtime Publication
-- Preserves all existing tables, data, and policies from Migrations 001–004.

-- 1. Enforce server-side anti-spam rate limits on messages (max 5 per 5 seconds per room/user)
create or replace function public.enforce_message_rate_limit()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  recent_count integer;
begin
  if new.message_type = 'system' then
    return new;
  end if;

  select count(*) into recent_count
  from public.messages
  where room_id = new.room_id
    and user_id = new.user_id
    and message_type = 'message'
    and created_at > now() - interval '5 seconds';

  if recent_count >= 5 then
    raise exception 'Rate limit exceeded: please wait a moment before sending more messages';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_messages_rate_limit on public.messages;
create trigger trg_messages_rate_limit
before insert on public.messages
for each row execute function public.enforce_message_rate_limit();

-- 2. Enforce server-side anti-spam rate limits on reactions (max 6 per 5 seconds per room/user)
create or replace function public.enforce_reaction_rate_limit()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  recent_count integer;
begin
  select count(*) into recent_count
  from public.reactions
  where room_id = new.room_id
    and user_id = new.user_id
    and created_at > now() - interval '5 seconds';

  if recent_count >= 6 then
    raise exception 'Reaction rate limit exceeded: slow down slightly';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_reactions_rate_limit on public.reactions;
create trigger trg_reactions_rate_limit
before insert on public.reactions
for each row execute function public.enforce_reaction_rate_limit();

-- 3. Auto-create a notification for the recipient when a song dedication is inserted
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

drop trigger if exists trg_dedications_notify on public.dedications;
create trigger trg_dedications_notify
after insert on public.dedications
for each row execute function public.notify_on_dedication();

-- 4. Ensure dedications and notifications are included in supabase_realtime publication
do $$
declare
  tbl text;
  social_tables text[] := array['dedications', 'notifications'];
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach tbl in array social_tables loop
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
