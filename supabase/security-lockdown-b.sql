-- Security lockdown, stage B. Run after the site reads private details from profile_private.

insert into public.profile_private (profile_id, user_id, email, mobile_phone, pin, address)
select id, user_id, email, mobile_phone, pin, address from public.profiles
where email is not null or mobile_phone is not null or pin is not null or address is not null
on conflict (profile_id) do update set
  user_id = coalesce(excluded.user_id, profile_private.user_id),
  email = coalesce(excluded.email, profile_private.email),
  mobile_phone = coalesce(excluded.mobile_phone, profile_private.mobile_phone),
  pin = coalesce(excluded.pin, profile_private.pin),
  address = coalesce(excluded.address, profile_private.address);

create or replace function public.deez_guard_profile_write() returns trigger language plpgsql as $$
declare parts text[]; n integer;
begin
  if new.address is not null then
    parts := array_remove(regexp_split_to_array(btrim(new.address), '\s*,\s*'), '');
    n := coalesce(array_length(parts, 1), 0);
    if n > 0 then
      new.city := case when n >= 3 then parts[n - 2] else parts[1] end;
      new.country := parts[n];
    end if;
  end if;
  new.address := null;
  new.email := null;
  new.mobile_phone := null;
  new.pin := null;
  if current_user not in ('authenticated', 'anon') or public.deez_is_admin() then return new; end if;
  if tg_op = 'INSERT' then
    new.balance_cents := 0;
    new.pending_claimed_cents := 0;
    new.accumulated_session_seconds := 0;
    new.accumulated_days := 0;
    new.active_session_seconds := 0;
    new.last_claim_date := null;
    new.last_heartbeat_timestamp := null;
    return new;
  end if;
  if (new.balance_cents, new.pending_claimed_cents, new.accumulated_session_seconds, new.accumulated_days,
      new.active_session_seconds, new.last_claim_date, new.last_heartbeat_timestamp, new.username)
     is distinct from
     (old.balance_cents, old.pending_claimed_cents, old.accumulated_session_seconds, old.accumulated_days,
      old.active_session_seconds, old.last_claim_date, old.last_heartbeat_timestamp, old.username)
     or (old.user_id is not null and new.user_id is distinct from old.user_id) then
    raise exception 'Balances, time and usernames can only be changed by the server.' using errcode = '42501';
  end if;
  return new;
end $$;

update public.profiles set address = null, email = null, mobile_phone = null, pin = null
where address is not null or email is not null or mobile_phone is not null or pin is not null;

update public.profile_private pp set email = u.email
from auth.users u where u.id = pp.user_id and pp.email is null;

create or replace function public.deez_login_email(p_username text) returns text
language sql stable security definer set search_path = public as $$
  select coalesce(pp.email, u.email::text)
  from public.profiles p
  left join public.profile_private pp on pp.profile_id = p.id
  left join auth.users u on u.id = p.user_id
  where lower(p.username) = lower(btrim(coalesce(p_username, ''))) limit 1
$$;

select json_build_object(
  'profiles', (select count(*) from public.profiles),
  'without_private', (select count(*) from public.profiles p where not exists (select 1 from public.profile_private pp where pp.profile_id = p.id)),
  'private_with_email', (select count(*) from public.profile_private where email is not null),
  'hashed_pins', (select count(*) from public.profile_private where pin ~ '^\$2'),
  'public_private_left', (select count(*) from public.profiles where address is not null or email is not null or mobile_phone is not null or pin is not null),
  'with_city', (select count(*) from public.profiles where city is not null)
)::text as result;
