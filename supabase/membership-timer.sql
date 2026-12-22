-- Membership timer. The clock starts once, then wall time keeps going while signed out.
-- Existing totals are kept: the start is placed so today's clock matches the time already counted.
-- A reset moves the start to now, so a wiped account does not inherit its old age.

alter table public.profiles
  add column if not exists membership_started_at timestamptz,
  add column if not exists membership_bonus_seconds bigint not null default 0;

create or replace function public.deez_membership_seconds(p_started timestamptz, p_bonus bigint)
returns bigint
language sql
stable
set search_path = public
as $$
  select least(
    17280000000::bigint,
    greatest(
      0::bigint,
      extract(epoch from (now() - coalesce(p_started, now())))::bigint + coalesce(p_bonus, 0)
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
    new.membership_started_at := now();
    new.membership_bonus_seconds := 0;
    return new;
  end if;
  if new.membership_started_at is distinct from old.membership_started_at
     or new.membership_bonus_seconds is distinct from old.membership_bonus_seconds then
    raise exception 'Balances, time and usernames can only be changed by the server.' using errcode = '42501';
  end if;
  return new;
end $$;

drop trigger if exists deez_guard_membership on public.profiles;
create trigger deez_guard_membership before insert or update on public.profiles
  for each row execute function public.deez_guard_membership();

update public.profiles
set membership_started_at = now() - (greatest(0, coalesce(accumulated_session_seconds, 0)) * interval '1 second')
where membership_started_at is null;

update public.profiles
set membership_bonus_seconds = greatest(
  membership_bonus_seconds,
  coalesce(accumulated_session_seconds, 0) - public.deez_membership_seconds(membership_started_at, 0)
)
where membership_started_at is not null;

update public.profiles
set accumulated_session_seconds = public.deez_membership_seconds(membership_started_at, membership_bonus_seconds),
    accumulated_days = floor(public.deez_membership_seconds(membership_started_at, membership_bonus_seconds) / 86400)::integer
where membership_started_at is not null;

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
begin /* deez-guard */ if not public.deez_is_admin() and lower(coalesce(target_username, '')) is distinct from lower(coalesce(public.deez_my_username(), '')) then raise exception 'You can only do this for your own account.' using errcode = '42501'; end if;
  select coalesce(accumulated_session_seconds, 0), membership_started_at, coalesce(membership_bonus_seconds, 0), created_at
    into curr_seconds, started, bonus, created
  from profiles where username = target_username
  for update;
  if not found then return 0; end if;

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
begin /* deez-guard */ if not public.deez_is_admin() and lower(coalesce(target_username, '')) is distinct from lower(coalesce(public.deez_my_username(), '')) then raise exception 'You can only do this for your own account.' using errcode = '42501'; end if;
  select membership_started_at, coalesce(membership_bonus_seconds, 0), created_at, coalesce(accumulated_session_seconds, 0)
    into started, bonus, created, stored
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

create or replace function public.admin_add_session_time(
  target_username text,
  days_to_add bigint default 0,
  hours_to_add bigint default 0,
  minutes_to_add bigint default 0,
  seconds_to_add bigint default 0
) returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  extra bigint;
  started timestamptz;
  bonus bigint;
  total bigint;
begin /* deez-guard */ if not public.deez_is_admin() then raise exception 'Only the administrator can do this.' using errcode = '42501'; end if;
  extra := coalesce(days_to_add, 0) * 86400
    + coalesce(hours_to_add, 0) * 3600
    + coalesce(minutes_to_add, 0) * 60
    + coalesce(seconds_to_add, 0);

  update profiles
  set membership_started_at = coalesce(membership_started_at, created_at, now()),
      membership_bonus_seconds = coalesce(membership_bonus_seconds, 0) + extra
  where lower(username) = lower(btrim(target_username))
  returning membership_started_at, membership_bonus_seconds into started, bonus;

  if not found then
    raise exception 'No profile called "%".', target_username;
  end if;

  total := public.deez_membership_seconds(started, bonus);
  update profiles
  set accumulated_session_seconds = total,
      accumulated_days = floor(total / 86400)::integer,
      last_heartbeat_timestamp = now()
  where lower(username) = lower(btrim(target_username));
  return total;
end $$;

create or replace function public.claim_pending_balance(p_user_id uuid, p_username text, p_timestamp_str text, p_txn_id text, p_client_seconds bigint)
returns bigint
language plpgsql
security definer
set search_path = public
as $function$
declare
    db_accumulated bigint;
    effective_seconds bigint;
    total_earned numeric;
    already_claimed numeric;
    unclaimed_cents bigint;
    claim_cents bigint;
    curr_balance bigint;
    current_multiplier numeric;
    total_days int;
    v_caller_username text;
    started timestamptz;
    bonus bigint;
begin
    select username into v_caller_username
    from profiles
    where user_id = auth.uid();

    if v_caller_username is null or v_caller_username <> p_username then
        raise exception 'Unauthorized: You can only claim your own balance.';
    end if;

    select coalesce(accumulated_session_seconds, 0), coalesce(balance_cents, 0), coalesce(pending_claimed_cents, 0),
           membership_started_at, coalesce(membership_bonus_seconds, 0)
    into db_accumulated, curr_balance, already_claimed, started, bonus
    from profiles
    where username = p_username and user_id = p_user_id
    for update;

    if not found then
        raise exception 'Profile not found.';
    end if;

    effective_seconds := public.deez_membership_seconds(started, bonus);
    if effective_seconds < db_accumulated then
        effective_seconds := db_accumulated;
    end if;

    total_days := floor(effective_seconds / 86400)::int;
    current_multiplier := 1.00 + (total_days * 0.1);

    total_earned := (effective_seconds * 0.2) * current_multiplier;
    unclaimed_cents := round(greatest(0, total_earned - already_claimed))::bigint;

    if unclaimed_cents < 3 then
        raise exception 'Minimum transfer amount is $0.03';
    end if;

    claim_cents := least(unclaimed_cents, greatest(9007199254740991 - curr_balance, 0));
    if claim_cents < 3 then
        raise exception 'Your wallet is at the $90,071,992,547,409.91 maximum. Your pending balance stays safe until you have room.';
    end if;

    update profiles
    set accumulated_session_seconds = effective_seconds,
        accumulated_days = total_days,
        last_heartbeat_timestamp = now(),
        balance_cents = curr_balance + claim_cents,
        pending_claimed_cents = already_claimed + claim_cents
    where username = p_username;

    insert into transactions (id, username, title, category, type, cents_amount, balance_after_cents, date_time)
    values (
        p_txn_id,
        p_username,
        'Pending Balance Transfer',
        'Credit',
        'CREDIT',
        claim_cents,
        curr_balance + claim_cents,
        p_timestamp_str
    );

    return curr_balance + claim_cents;
end;
$function$;

notify pgrst, 'reload schema';
