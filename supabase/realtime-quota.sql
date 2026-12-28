-- Cut Realtime fan-out: quiet membership heartbeats, presence off posts,
-- and room messages only for people currently in that room.

create table if not exists public.member_presence (
  username text primary key,
  last_seen timestamptz not null default now()
);

alter table public.member_presence enable row level security;
revoke all on public.member_presence from public, anon;
grant select on public.member_presence to anon, authenticated;
grant insert, update on public.member_presence to authenticated;

drop policy if exists member_presence_read on public.member_presence;
create policy member_presence_read on public.member_presence
for select to anon, authenticated
using (true);

drop policy if exists member_presence_write on public.member_presence;
create policy member_presence_write on public.member_presence
for insert to authenticated
with check (
  public.deez_is_admin()
  or lower(username) = lower((select public.deez_my_username()))
);

drop policy if exists member_presence_update on public.member_presence;
create policy member_presence_update on public.member_presence
for update to authenticated
using (
  public.deez_is_admin()
  or lower(username) = lower((select public.deez_my_username()))
)
with check (
  public.deez_is_admin()
  or lower(username) = lower((select public.deez_my_username()))
);

create table if not exists public.room_presence (
  username text primary key,
  room_id uuid not null references public.rooms (id) on delete cascade,
  seen_at timestamptz not null default now()
);

create index if not exists room_presence_room_seen_idx
  on public.room_presence (room_id, seen_at desc);

alter table public.room_presence enable row level security;
revoke all on public.room_presence from public, anon;
grant select, insert, update, delete on public.room_presence to authenticated;

drop policy if exists room_presence_read on public.room_presence;
create policy room_presence_read on public.room_presence
for select to authenticated
using (
  public.deez_is_admin()
  or lower(username) = lower((select public.deez_my_username()))
);

drop policy if exists room_presence_insert on public.room_presence;
create policy room_presence_insert on public.room_presence
for insert to authenticated
with check (
  public.deez_is_admin()
  or lower(username) = lower((select public.deez_my_username()))
);

drop policy if exists room_presence_update on public.room_presence;
create policy room_presence_update on public.room_presence
for update to authenticated
using (
  public.deez_is_admin()
  or lower(username) = lower((select public.deez_my_username()))
)
with check (
  public.deez_is_admin()
  or lower(username) = lower((select public.deez_my_username()))
);

drop policy if exists room_presence_delete on public.room_presence;
create policy room_presence_delete on public.room_presence
for delete to authenticated
using (
  public.deez_is_admin()
  or lower(username) = lower((select public.deez_my_username()))
);

create or replace function public.deez_in_room(p_room uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.deez_is_admin()
    or exists (
      select 1
      from public.room_presence rp
      where rp.room_id = p_room
        and lower(rp.username) = lower(coalesce(public.deez_my_username(), ''))
        and rp.seen_at > now() - interval '3 minutes'
    );
$$;

revoke all on function public.deez_in_room(uuid) from public, anon;
grant execute on function public.deez_in_room(uuid) to authenticated;

alter table public.messages replica identity full;

drop policy if exists messages_read on public.messages;
create policy messages_read on public.messages
for select to authenticated
using (
  public.deez_is_admin()
  or lower(sender_username) = lower((select public.deez_my_username()))
  or lower(recipient_username) = lower((select public.deez_my_username()))
  or (room_id is not null and (select public.deez_in_room(room_id)))
);

drop policy if exists messages_update on public.messages;
create policy messages_update on public.messages
for update to authenticated
using (
  public.deez_is_admin()
  or lower(sender_username) = lower((select public.deez_my_username()))
  or lower(recipient_username) = lower((select public.deez_my_username()))
  or (room_id is not null and (select public.deez_in_room(room_id)))
)
with check (
  public.deez_is_admin()
  or lower(sender_username) = lower((select public.deez_my_username()))
  or lower(recipient_username) = lower((select public.deez_my_username()))
  or (room_id is not null and (select public.deez_in_room(room_id)))
);

create or replace function public.record_session_heartbeat(target_username text, session_token text)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  curr_accumulated bigint;
  started timestamptz;
  bonus bigint;
  created timestamptz;
  stored bigint;
  active_token text;
begin /* deez-guard */ if not public.deez_is_admin() and lower(coalesce(target_username, '')) is distinct from lower(coalesce(public.deez_my_username(), '')) then raise exception 'You can only do this for your own account.' using errcode = '42501'; end if;
  select membership_started_at, coalesce(membership_bonus_seconds, 0), created_at, coalesce(accumulated_session_seconds, 0), active_session_id
    into started, bonus, created, stored, active_token
  from profiles
  where username = target_username
  for update;
  if not found then return 0; end if;

  if started is null then
    started := coalesce(created, now());
    bonus := greatest(bonus, stored - greatest(0, extract(epoch from (now() - started))::bigint));
    update profiles
    set membership_started_at = started,
        membership_bonus_seconds = bonus
    where username = target_username;
  end if;

  curr_accumulated := public.deez_membership_seconds(started, bonus);

  -- Claim a cleared session once. After that the clock is membership time, so the
  -- 30-second heartbeat no longer rewrites the profile row.
  if active_token is null then
    update profiles
    set active_session_id = session_token,
        session_start_timestamp = coalesce(session_start_timestamp, now())
    where username = target_username
      and active_session_id is null;
  end if;

  return curr_accumulated;
end $$;

revoke all on function public.record_session_heartbeat(text, text) from public, anon;
grant execute on function public.record_session_heartbeat(text, text) to authenticated;

notify pgrst, 'reload schema';

select json_build_object(
  'heartbeat_quiet', pg_get_functiondef('public.record_session_heartbeat(text,text)'::regprocedure) not like '%last_heartbeat_timestamp = now()%',
  'member_presence', to_regclass('public.member_presence') is not null,
  'room_presence', to_regclass('public.room_presence') is not null,
  'messages_room_guard', (select qual from pg_policies where tablename = 'messages' and policyname = 'messages_read') like '%deez_in_room%'
) as result;
