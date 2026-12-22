-- The membership clock starts after the 5-page profile details form, not at account creation.

alter table public.profiles
  add column if not exists membership_clock_begun boolean not null default true;

update public.profiles
set membership_clock_begun = false
where coalesce(membership_clock_begun, true)
  and (
    nullif(btrim(coalesce(first_name, '')), '') is null
    or nullif(btrim(coalesce(last_name, '')), '') is null
    or nullif(btrim(coalesce(dob::text, '')), '') is null
    or nullif(btrim(coalesce(religion, '')), '') is null
    or nullif(btrim(coalesce(city, '')), '') is null
    or nullif(btrim(coalesce(country, '')), '') is null
    or nullif(btrim(coalesce(employment_status, '')), '') is null
    or nullif(btrim(coalesce(photo_url, '')), '') is null
  )
  and lower(username) <> 'kingdavid';

create or replace function public.deez_profile_details_ready(p_username text)
returns boolean
language sql
stable
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where username = p_username
      and (
        lower(username) = 'kingdavid'
        or (
          nullif(btrim(coalesce(first_name, '')), '') is not null
          and nullif(btrim(coalesce(last_name, '')), '') is not null
          and nullif(btrim(coalesce(dob::text, '')), '') is not null
          and nullif(btrim(coalesce(religion, '')), '') is not null
          and nullif(btrim(coalesce(city, '')), '') is not null
          and nullif(btrim(coalesce(country, '')), '') is not null
          and nullif(btrim(coalesce(employment_status, '')), '') is not null
          and nullif(btrim(coalesce(photo_url, '')), '') is not null
        )
      )
  );
$$;

create or replace function public.deez_guard_membership() returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_user not in ('authenticated', 'anon') or public.deez_is_admin() then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.membership_started_at := null;
    new.membership_bonus_seconds := 0;
    new.membership_clock_begun := false;
    return new;
  end if;
  if new.membership_started_at is distinct from old.membership_started_at
     or new.membership_bonus_seconds is distinct from old.membership_bonus_seconds
     or new.membership_clock_begun is distinct from old.membership_clock_begun then
    raise exception 'Balances, time and usernames can only be changed by the server.' using errcode = '42501';
  end if;
  return new;
end $$;

create or replace function public.deez_begin_membership()
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  me text;
  begun boolean;
  started timestamptz;
  bonus bigint;
  total bigint;
begin
  select username into me from public.profiles where user_id = auth.uid();
  if me is null then
    raise exception 'Sign in to start membership time.' using errcode = '42501';
  end if;
  if not public.deez_profile_details_ready(me) then
    raise exception 'Finish your profile details first.';
  end if;
  select coalesce(membership_clock_begun, false), membership_started_at, coalesce(membership_bonus_seconds, 0)
    into begun, started, bonus
  from public.profiles
  where username = me
  for update;
  if begun and started is not null then
    return public.deez_membership_seconds(started, bonus);
  end if;
  started := now();
  bonus := 0;
  update public.profiles
  set membership_clock_begun = true,
      membership_started_at = started,
      membership_bonus_seconds = bonus,
      accumulated_session_seconds = 0,
      accumulated_days = 0
  where username = me;
  total := public.deez_membership_seconds(started, bonus);
  return total;
end $$;

create or replace function public.start_session(target_username text, session_token text)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  curr_seconds bigint;
  started timestamptz;
  bonus bigint;
  created timestamptz;
  begun boolean;
begin /* deez-guard */ if not public.deez_is_admin() and lower(coalesce(target_username, '')) is distinct from lower(coalesce(public.deez_my_username(), '')) then raise exception 'You can only do this for your own account.' using errcode = '42501'; end if;
  select coalesce(accumulated_session_seconds, 0), membership_started_at, coalesce(membership_bonus_seconds, 0), created_at, coalesce(membership_clock_begun, true)
    into curr_seconds, started, bonus, created, begun
  from profiles where username = target_username
  for update;
  if not found then return 0; end if;

  if not begun or not public.deez_profile_details_ready(target_username) then
    return 0;
  end if;

  if started is null then
    started := coalesce(created, now());
    bonus := greatest(bonus, curr_seconds - greatest(0, extract(epoch from (now() - started))::bigint));
  end if;

  curr_seconds := public.deez_membership_seconds(started, bonus);

  update profiles
  set membership_started_at = started,
      membership_bonus_seconds = bonus,
      accumulated_session_seconds = curr_seconds,
      accumulated_days = floor(curr_seconds / 86400)::integer,
      active_session_id = session_token,
      session_start_timestamp = coalesce(session_start_timestamp, now()),
      last_heartbeat_timestamp = now()
  where username = target_username;

  return curr_seconds;
end $$;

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
  begun boolean;
begin /* deez-guard */ if not public.deez_is_admin() and lower(coalesce(target_username, '')) is distinct from lower(coalesce(public.deez_my_username(), '')) then raise exception 'You can only do this for your own account.' using errcode = '42501'; end if;
  select membership_started_at, coalesce(membership_bonus_seconds, 0), created_at, coalesce(accumulated_session_seconds, 0), coalesce(membership_clock_begun, true)
    into started, bonus, created, stored, begun
  from profiles
  where username = target_username
  for update;
  if not found then return 0; end if;

  if not begun or not public.deez_profile_details_ready(target_username) then
    return 0;
  end if;

  if started is null then
    started := coalesce(created, now());
    bonus := greatest(bonus, stored - greatest(0, extract(epoch from (now() - started))::bigint));
    update profiles
    set membership_started_at = started,
        membership_bonus_seconds = bonus
    where username = target_username;
  end if;

  curr_accumulated := public.deez_membership_seconds(started, bonus);

  update profiles
  set active_session_id = session_token,
      session_start_timestamp = coalesce(session_start_timestamp, now())
  where username = target_username
    and (active_session_id is null or active_session_id = session_token);

  update profiles
  set accumulated_session_seconds = curr_accumulated,
      accumulated_days = floor(curr_accumulated / 86400)::integer,
      last_heartbeat_timestamp = now()
  where username = target_username
    and active_session_id = session_token;

  return curr_accumulated;
end $$;

revoke all on function public.deez_profile_details_ready(text) from public, anon, authenticated;
revoke all on function public.deez_begin_membership() from public, anon;
grant execute on function public.deez_begin_membership() to authenticated;
grant execute on function public.start_session(text, text) to authenticated;
grant execute on function public.record_session_heartbeat(text, text) to authenticated;

notify pgrst, 'reload schema';

select json_build_object(
  'clock_begun', exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'profiles' and column_name = 'membership_clock_begun'
  ),
  'begin_fn', to_regprocedure('public.deez_begin_membership()') is not null
)::text as result;
