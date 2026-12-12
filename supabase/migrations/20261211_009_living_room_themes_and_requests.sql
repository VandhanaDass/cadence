-- Cadence Living Rooms Experience
-- Migration 009: Adds persisted Living Room atmosphere theme_id on public.rooms
-- and secure host/moderator RPC public.update_room_theme().

alter table public.rooms
  add column if not exists theme_id text not null default 'late-night';

alter table public.rooms
  drop constraint if exists rooms_theme_id_check;

alter table public.rooms
  add constraint rooms_theme_id_check
  check (theme_id in ('late-night', 'road-trip', 'study', 'throwback', 'chill'));

create or replace function public.update_room_theme(
  p_room_id uuid,
  p_theme_id text
)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_theme text := lower(trim(coalesce(p_theme_id, '')));
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if v_theme not in ('late-night', 'road-trip', 'study', 'throwback', 'chill') then
    raise exception 'Unsupported Living Room theme';
  end if;

  if not public.is_room_host_or_mod(p_room_id, v_uid) then
    raise exception 'Only the room host or moderator can change the Living Room theme';
  end if;

  update public.rooms
  set
    theme_id = v_theme,
    updated_at = now()
  where id = p_room_id
    and is_active = true;

  if not found then
    raise exception 'Active room not found';
  end if;

  return v_theme;
end;
$$;

revoke all on function public.update_room_theme(uuid, text) from public;
grant execute on function public.update_room_theme(uuid, text) to authenticated;
