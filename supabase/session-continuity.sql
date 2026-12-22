-- Keep time counting across refreshes, full page loads and tab switches.
-- start_session used to move last_heartbeat_timestamp to now without banking the time since the last heartbeat,
-- so every reload threw away up to 30 seconds. It now banks that gap when it is short enough to be the same visit.
-- record_session_heartbeat also takes over a session that an admin reset cleared, so time keeps saving afterwards.

create or replace function public.start_session(target_username text, session_token text)
returns bigint language plpgsql security definer set search_path = public as $$
declare
  curr_seconds bigint;
  last_hb timestamptz;
  gap bigint;
begin /* deez-guard */ if not public.deez_is_admin() and lower(coalesce(target_username, '')) is distinct from lower(coalesce(public.deez_my_username(), '')) then raise exception 'You can only do this for your own account.' using errcode = '42501'; end if;
  select coalesce(accumulated_session_seconds, 0), last_heartbeat_timestamp into curr_seconds, last_hb
  from profiles where username = target_username
  for update;
  if not found then return 0; end if;

  gap := coalesce(extract(epoch from (now() - last_hb))::bigint, 0);
  if gap between 1 and 120 then
    curr_seconds := curr_seconds + gap;
  end if;

  update profiles
  set accumulated_session_seconds = curr_seconds,
      accumulated_days = floor(curr_seconds / 86400)::integer,
      active_session_id = session_token,
      session_start_timestamp = now(),
      last_heartbeat_timestamp = now()
  where username = target_username;

  return curr_seconds;
end $$;

create or replace function public.record_session_heartbeat(target_username text, session_token text)
returns bigint language plpgsql security definer set search_path = public as $$
declare
  elapsed_secs bigint;
  curr_accumulated bigint;
  last_hb timestamptz;
begin /* deez-guard */ if not public.deez_is_admin() and lower(coalesce(target_username, '')) is distinct from lower(coalesce(public.deez_my_username(), '')) then raise exception 'You can only do this for your own account.' using errcode = '42501'; end if;
  select accumulated_session_seconds, last_heartbeat_timestamp into curr_accumulated, last_hb
  from profiles
  where username = target_username and active_session_id = session_token;

  if not found then
    update profiles
    set active_session_id = session_token, session_start_timestamp = now(), last_heartbeat_timestamp = now()
    where username = target_username and active_session_id is null;
    select coalesce(accumulated_session_seconds, 0) into curr_accumulated from profiles where username = target_username;
    return curr_accumulated;
  end if;

  elapsed_secs := extract(epoch from (now() - coalesce(last_hb, now())))::bigint;
  if elapsed_secs > 120 then
    elapsed_secs := 30;
  end if;

  curr_accumulated := coalesce(curr_accumulated, 0) + greatest(0, elapsed_secs);

  update profiles
  set accumulated_session_seconds = curr_accumulated,
      accumulated_days = floor(curr_accumulated / 86400)::integer,
      last_heartbeat_timestamp = now()
  where username = target_username;

  return curr_accumulated;
end $$;

select json_build_object(
  'start_banks_gap', pg_get_functiondef('public.start_session(text,text)'::regprocedure) like '%gap between 1 and 120%',
  'beat_takes_over', pg_get_functiondef('public.record_session_heartbeat(text,text)'::regprocedure) like '%active_session_id is null%'
)::text as result;
