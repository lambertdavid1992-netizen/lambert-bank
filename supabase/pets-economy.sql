-- Pet care economy.
-- Care clicks spend wallet money, add multiplier points, and those points
-- raise pending earnings only from the click onward. Membership days still
-- use the existing whole-clock multiplier.

alter table public.profiles
  add column if not exists pet_care_points numeric not null default 0,
  add column if not exists pet_pending_cents numeric not null default 0,
  add column if not exists pet_checkpoint_seconds bigint not null default 0;

update public.profiles
set pet_checkpoint_seconds = public.deez_membership_seconds(membership_started_at, membership_bonus_seconds)
where pet_care_points = 0
  and pet_pending_cents = 0
  and pet_checkpoint_seconds = 0
  and membership_started_at is not null;

create table if not exists public.pet_raises (
  username text primary key references public.profiles (username) on delete cascade,
  pet_no integer not null check (pet_no between 1 and 10),
  variation integer not null check (variation between 1 and 5),
  age integer not null default 0 check (age between 0 and 9),
  water integer not null default 0 check (water between 0 and 5),
  feed integer not null default 0 check (feed between 0 and 5),
  play integer not null default 0 check (play between 0 and 5),
  train integer not null default 0 check (train between 0 and 5),
  points numeric not null default 0,
  ready boolean not null default false,
  rebirth_count integer not null default 0
);

create table if not exists public.pet_collection (
  username text not null references public.profiles (username) on delete cascade,
  pet_no integer not null check (pet_no between 1 and 10),
  variation integer not null check (variation between 1 and 5),
  copies integer not null check (copies > 0),
  points numeric not null default 0,
  primary key (username, pet_no, variation)
);

alter table public.pet_raises enable row level security;
alter table public.pet_collection enable row level security;

revoke all on table public.pet_raises from public, anon, authenticated;
revoke all on table public.pet_collection from public, anon, authenticated;
grant select on table public.pet_raises to authenticated;
grant select on table public.pet_collection to authenticated;

drop policy if exists pet_raises_read on public.pet_raises;
create policy pet_raises_read on public.pet_raises
  for select to authenticated
  using (lower(username) = lower((select public.deez_my_username())));

drop policy if exists pet_collection_read on public.pet_collection;
create policy pet_collection_read on public.pet_collection
  for select to authenticated
  using (lower(username) = lower((select public.deez_my_username())));

create or replace function public.deez_pet_total(p_pet_no integer, p_variation integer)
returns numeric
language sql
immutable
as $$
  select case
    when ((greatest(p_pet_no, 1) - 1) * 5 + (greatest(p_variation, 1) - 1)) <= 0 then 1
    else ((greatest(p_pet_no, 1) - 1) * 5 + (greatest(p_variation, 1) - 1)) * 3
  end::numeric;
$$;

create or replace function public.deez_pet_click_points(p_pet_no integer, p_variation integer, p_age integer)
returns numeric
language sql
immutable
as $$
  select public.deez_pet_total(p_pet_no, p_variation) * (p_age + 1) / 1100.0;
$$;

create or replace function public.deez_pet_click_cents(p_pet_no integer, p_variation integer, p_click_no integer)
returns bigint
language sql
immutable
as $$
  select (
    ((greatest(p_pet_no, 1) - 1) * 5 + greatest(1, least(5, p_variation)))
    * (255 + (greatest(1, least(50, p_click_no)) - 1) * 10)
  )::bigint;
$$;

create or replace function public.deez_guard_profile_write()
returns trigger
language plpgsql
as $$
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
    new.pet_care_points := 0;
    new.pet_pending_cents := 0;
    new.pet_checkpoint_seconds := 0;
    return new;
  end if;
  if (new.balance_cents, new.pending_claimed_cents, new.accumulated_session_seconds, new.accumulated_days,
      new.active_session_seconds, new.last_claim_date, new.last_heartbeat_timestamp, new.username,
      new.pet_care_points, new.pet_pending_cents, new.pet_checkpoint_seconds)
     is distinct from
     (old.balance_cents, old.pending_claimed_cents, old.accumulated_session_seconds, old.accumulated_days,
      old.active_session_seconds, old.last_claim_date, old.last_heartbeat_timestamp, old.username,
      old.pet_care_points, old.pet_pending_cents, old.pet_checkpoint_seconds)
     or (old.user_id is not null and new.user_id is distinct from old.user_id) then
    raise exception 'Balances, time and usernames can only be changed by the server.' using errcode = '42501';
  end if;
  return new;
end $$;

create or replace function public.deez_pet_settle(p_username text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  started timestamptz;
  bonus bigint;
  secs bigint;
  points numeric;
  pending numeric;
  checkpoint bigint;
begin
  select membership_started_at, coalesce(membership_bonus_seconds, 0),
         coalesce(pet_care_points, 0), coalesce(pet_pending_cents, 0), coalesce(pet_checkpoint_seconds, 0)
    into started, bonus, points, pending, checkpoint
  from public.profiles
  where username = p_username
  for update;
  if not found then
    raise exception 'Profile not found.';
  end if;
  secs := public.deez_membership_seconds(started, bonus);
  pending := pending + greatest(0, secs - checkpoint) * 0.2 * points;
  update public.profiles
  set pet_pending_cents = pending,
      pet_checkpoint_seconds = secs
  where username = p_username;
end $$;

create or replace function public.deez_pet_state()
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  me text;
  raise_row public.pet_raises%rowtype;
  profile_row record;
begin
  select username into me from public.profiles where user_id = auth.uid();
  if me is null then
    raise exception 'Sign in to see pets.' using errcode = '42501';
  end if;
  perform public.deez_pet_settle(me);
  select pet_care_points, pet_pending_cents, pet_checkpoint_seconds, balance_cents
    into profile_row
  from public.profiles
  where username = me;
  select * into raise_row from public.pet_raises where username = me;
  return json_build_object(
    'care_points', profile_row.pet_care_points,
    'pending_cents', profile_row.pet_pending_cents,
    'checkpoint_seconds', profile_row.pet_checkpoint_seconds,
    'balance_cents', profile_row.balance_cents,
    'raise', case when raise_row.username is null then null else json_build_object(
      'pet_no', raise_row.pet_no,
      'variation', raise_row.variation,
      'age', raise_row.age,
      'water', raise_row.water,
      'feed', raise_row.feed,
      'play', raise_row.play,
      'train', raise_row.train,
      'points', raise_row.points,
      'ready', raise_row.ready,
      'rebirth_count', coalesce(raise_row.rebirth_count, 0)
    ) end,
    'collection', coalesce((
      select json_agg(json_build_object(
        'pet_no', pet_no,
        'variation', variation,
        'copies', copies,
        'points', points
      ) order by pet_no, variation)
      from public.pet_collection
      where username = me
    ), '[]'::json)
  );
end $$;

create or replace function public.deez_pet_weighted_roll(p_weights integer[])
returns integer
language plpgsql
volatile
as $$
declare
  roll integer;
  seen integer := 0;
  total integer := 0;
  i integer;
begin
  for i in 1..coalesce(array_length(p_weights, 1), 0) loop
    total := total + greatest(p_weights[i], 0);
  end loop;
  if total <= 0 then
    return 1;
  end if;
  roll := floor(random() * total)::integer;
  for i in 1..array_length(p_weights, 1) loop
    seen := seen + greatest(p_weights[i], 0);
    if roll < seen then
      return i;
    end if;
  end loop;
  return array_length(p_weights, 1);
end $$;

create or replace function public.deez_pet_roll_pet()
returns integer
language sql
volatile
as $$
  select public.deez_pet_weighted_roll(array[16, 14, 13, 12, 11, 10, 8, 7, 5, 4]);
$$;

create or replace function public.deez_pet_roll_variation()
returns integer
language sql
volatile
as $$
  select public.deez_pet_weighted_roll(array[34, 26, 18, 14, 8]);
$$;

create or replace function public.deez_hatch_pet()
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  me text;
  pet_no integer;
  variation integer;
begin
  select username into me from public.profiles where user_id = auth.uid();
  if me is null then
    raise exception 'Sign in to hatch a pet.' using errcode = '42501';
  end if;
  perform 1 from public.profiles where username = me for update;
  if exists (select 1 from public.pet_raises where username = me) then
    raise exception 'Finish and collect the pet you are raising first.';
  end if;
  pet_no := public.deez_pet_roll_pet();
  variation := public.deez_pet_roll_variation();
  insert into public.pet_raises (username, pet_no, variation)
  values (me, pet_no, variation);
  return public.deez_pet_state();
end $$;

create or replace function public.deez_care_pet(p_action text, p_timestamp_str text)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  me text;
  raise_row public.pet_raises%rowtype;
  action_count integer;
  price bigint;
  add_points numeric;
  curr_balance bigint;
  next_age integer;
  next_water integer;
  next_feed integer;
  next_play integer;
  next_train integer;
  next_ready boolean;
  txn_id text;
  care_name text;
  pet_name text;
  variation_name text;
  age_name text;
begin
  select username into me from public.profiles where user_id = auth.uid();
  if me is null then
    raise exception 'Sign in to care for a pet.' using errcode = '42501';
  end if;
  if p_action not in ('water', 'feed', 'play', 'train') then
    raise exception 'Choose water, feed, play, or train.';
  end if;

  select coalesce(balance_cents, 0) into curr_balance
  from public.profiles
  where username = me
  for update;

  select * into raise_row from public.pet_raises where username = me for update;
  if not found then
    raise exception 'Hatch a pet before caring for one.';
  end if;
  if raise_row.ready then
    raise exception 'This pet is ready for collections.';
  end if;

  action_count := case p_action
    when 'water' then raise_row.water
    when 'feed' then raise_row.feed
    when 'play' then raise_row.play
    else raise_row.train
  end;
  if action_count >= 5 then
    raise exception 'That care is already finished for this age.';
  end if;

  price := public.deez_pet_click_cents(
    raise_row.pet_no,
    raise_row.variation,
    raise_row.age * 5 + action_count + 1
  );
  if curr_balance < price then
    raise exception 'Not enough credit for this care click.';
  end if;

  perform public.deez_pet_settle(me);
  add_points := public.deez_pet_click_points(raise_row.pet_no, raise_row.variation, raise_row.age);

  next_water := raise_row.water + case when p_action = 'water' then 1 else 0 end;
  next_feed := raise_row.feed + case when p_action = 'feed' then 1 else 0 end;
  next_play := raise_row.play + case when p_action = 'play' then 1 else 0 end;
  next_train := raise_row.train + case when p_action = 'train' then 1 else 0 end;
  next_age := raise_row.age;
  next_ready := false;
  if next_water >= 5 and next_feed >= 5 and next_play >= 5 and next_train >= 5 then
    if raise_row.age >= 9 then
      next_ready := true;
    else
      next_age := raise_row.age + 1;
      next_water := 0;
      next_feed := 0;
      next_play := 0;
      next_train := 0;
    end if;
  end if;

  update public.profiles
  set balance_cents = curr_balance - price,
      pet_care_points = coalesce(pet_care_points, 0) + add_points
  where username = me;

  update public.pet_raises
  set age = next_age,
      water = next_water,
      feed = next_feed,
      play = next_play,
      train = next_train,
      points = points + add_points,
      ready = next_ready
  where username = me;

  care_name := case p_action
    when 'water' then 'Water'
    when 'feed' then 'Feed'
    when 'play' then 'Play'
    else 'Train'
  end;
  pet_name := case raise_row.pet_no
    when 1 then 'Zumi'
    when 2 then 'Pinka'
    when 3 then 'Iron Claw'
    when 4 then 'Venomax'
    when 5 then 'Glimmer'
    when 6 then 'Scouter'
    when 7 then 'Ember'
    when 8 then 'Nimble'
    when 9 then 'Bramble'
    else 'Moko'
  end;
  variation_name := case raise_row.variation
    when 1 then 'Nature'
    when 2 then 'Aqua'
    when 3 then 'Shadow'
    when 4 then 'Inferno'
    else 'Volt'
  end;
  age_name := case raise_row.age
    when 0 then 'Hatchling'
    when 1 then 'Infant'
    when 2 then 'Juvenile'
    when 3 then 'Adolescent'
    when 4 then 'Young'
    when 5 then 'Adult'
    when 6 then 'Elder'
    when 7 then 'Ancient'
    when 8 then 'Archaic'
    else 'Legendary'
  end;

  txn_id := 'TXN-PET-' || substr(md5(random()::text || clock_timestamp()::text), 1, 12);
  insert into public.transactions (id, username, title, category, type, cents_amount, balance_after_cents, date_time)
  values (
    txn_id,
    me,
    'Pet care · ' || care_name || ' · ' || pet_name || ' - ' || variation_name || ' · ' || age_name,
    'Debit',
    'DEBIT',
    price,
    curr_balance - price,
    coalesce(nullif(btrim(p_timestamp_str), ''), to_char(timezone('Australia/Adelaide', now()), 'DD Mon YYYY, HH12:MI am'))
  );

  return public.deez_pet_state();
end $$;

create or replace function public.deez_commit_pet()
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  me text;
  raise_row public.pet_raises%rowtype;
begin
  select username into me from public.profiles where user_id = auth.uid();
  if me is null then
    raise exception 'Sign in to collect a pet.' using errcode = '42501';
  end if;
  perform 1 from public.profiles where username = me for update;
  select * into raise_row from public.pet_raises where username = me for update;
  if not found or not raise_row.ready then
    raise exception 'Raise this pet through Legendary before collecting it.';
  end if;

  insert into public.pet_collection (username, pet_no, variation, copies, points)
  values (me, raise_row.pet_no, raise_row.variation, 1, raise_row.points)
  on conflict (username, pet_no, variation) do update
    set copies = public.pet_collection.copies + 1,
        points = public.pet_collection.points + excluded.points;

  delete from public.pet_raises where username = me;
  return public.deez_pet_state();
end $$;

create or replace function public.claim_pending_balance(p_user_id uuid, p_username text, p_timestamp_str text, p_txn_id text, p_client_seconds bigint)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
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
    care_points numeric;
    pet_pending numeric;
    pet_checkpoint bigint;
begin
    select username into v_caller_username
    from profiles
    where user_id = auth.uid();

    if v_caller_username is null or v_caller_username <> p_username then
        raise exception 'Unauthorized: You can only claim your own balance.';
    end if;

    select coalesce(accumulated_session_seconds, 0), coalesce(balance_cents, 0), coalesce(pending_claimed_cents, 0),
           membership_started_at, coalesce(membership_bonus_seconds, 0),
           coalesce(pet_care_points, 0), coalesce(pet_pending_cents, 0), coalesce(pet_checkpoint_seconds, 0)
    into db_accumulated, curr_balance, already_claimed, started, bonus, care_points, pet_pending, pet_checkpoint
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

    total_earned := (effective_seconds * 0.2) * current_multiplier
      + pet_pending
      + greatest(0, effective_seconds - pet_checkpoint) * 0.2 * care_points;
    unclaimed_cents := round(greatest(0, total_earned - already_claimed))::bigint;

    if unclaimed_cents < 3 then
        raise exception 'Minimum transfer amount is $0.03';
    end if;

    claim_cents := least(unclaimed_cents, greatest(9007199254740991 - curr_balance, 0));
    if claim_cents < 3 then
        raise exception 'Your wallet is at the $90,071,992,547,409.91 maximum. Your pending balance stays safe until you have room.';
    end if;

    pet_pending := pet_pending + greatest(0, effective_seconds - pet_checkpoint) * 0.2 * care_points;

    update profiles
    set accumulated_session_seconds = effective_seconds,
        accumulated_days = total_days,
        last_heartbeat_timestamp = now(),
        balance_cents = curr_balance + claim_cents,
        pending_claimed_cents = already_claimed + claim_cents,
        pet_pending_cents = pet_pending,
        pet_checkpoint_seconds = effective_seconds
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
end $$;

create or replace function public.deez_leaderboards(p_limit integer default 25)
returns json
language sql
stable
security definer
set search_path = public
as $$
  with people as (
    select id, username, lower(username) as name, photo_url, gender, balance_cents,
      public.deez_membership_seconds(membership_started_at, membership_bonus_seconds) as accumulated_session_seconds,
      coalesce(pet_care_points, 0) as pet_care_points
    from public.profiles
    where username is not null
  ),
  gifted as (
    select lower(recipient_username) as name, sum(split_part(content, '|', 3)::bigint) as v
    from public.messages
    where content like 'DEEZGIFT|%' and split_part(content, '|', 3) ~ '^[0-9]{1,12}$' and split_part(content, '|', 6) <> ''
    group by 1
  ),
  viewed as (
    select name, count(*)::bigint as v from (
      select lower(profile_username) as name,
             lower(username) as viewer,
             coalesce(nullif(split_part(content, '|', 3), ''), to_char(timezone('Australia/Adelaide', created_at), 'YYYY-MM-DD')) as day
      from public.posts
      where content like 'DEEZVIEW|%' and lower(username) <> lower(profile_username)
      group by 1, 2, 3
    ) days
    group by name
  ),
  friended as (
    select name, count(distinct other) as v from (
      select lower(sender_username) as name, lower(receiver_username) as other
      from public.friendships
      where status = 'accepted'
        and lower(sender_username) <> lower(receiver_username)
        and exists (select 1 from public.profiles p where lower(p.username) = lower(receiver_username))
      union all
      select lower(receiver_username), lower(sender_username)
      from public.friendships
      where status = 'accepted'
        and lower(sender_username) <> lower(receiver_username)
        and exists (select 1 from public.profiles p where lower(p.username) = lower(sender_username))
    ) pairs
    group by name
  ),
  talked as (
    select name, sum(v) as v from (
      select lower(sender_username) as name, public.deez_message_chars(content) as v
      from public.messages
      where sender_username is not null
      union all
      select lower(username), char_length(regexp_replace(content, '^DEEZPHOTO\|[^|]*\|', ''))
      from public.posts
      where content like 'DEEZPHOTO|%'
        and content not like '%DEEZREMOVED|%'
        and username is not null
      union all
      select lower(username), char_length(regexp_replace(content, '^DEEZPHOTOREPLY\|[^|]*\|[^|]*\|', ''))
      from public.posts
      where content like 'DEEZPHOTOREPLY|%'
        and content not like '%DEEZREMOVED|%'
        and username is not null
      union all
      select lower(username), char_length(content)
      from public.post_comments
      where username is not null
        and coalesce(content, '') <> ''
        and content not like 'DEEZ%'
        and content not like '%DEEZREMOVED|%'
    ) bits
    where v > 0
    group by name
  ),
  petted as (
    select lower(username) as name, sum(copies)::numeric as v
    from public.pet_collection
    group by 1
  ),
  scores as (
    select 'richest' as board, p.name, coalesce(p.balance_cents, 0)::numeric as v from people p
    union all select 'time', p.name, coalesce(p.accumulated_session_seconds, 0)::numeric from people p
    union all select 'gifted', p.name, coalesce(g.v, 0)::numeric from people p left join gifted g using (name)
    union all select 'popular', p.name, coalesce(w.v, 0)::numeric from people p left join viewed w using (name)
    union all select 'friends', p.name, coalesce(f.v, 0)::numeric from people p left join friended f using (name)
    union all select 'talkative', p.name, coalesce(t.v, 0)::numeric from people p left join talked t using (name)
    union all select 'pets', p.name, coalesce(c.v, 0)::numeric from people p left join petted c using (name)
    union all select 'multiplier', p.name, coalesce(p.pet_care_points, 0)::numeric from people p
  ),
  ranked as (
    select s.board, s.v, p.username, p.photo_url, p.gender, p.balance_cents,
      rank() over (partition by s.board order by s.v desc) as place,
      row_number() over (partition by s.board order by s.v desc, p.username) as n
    from scores s join people p using (name)
    where s.v > 0
  )
  select json_build_object(
    'updated_at', now(),
    'boards', coalesce((
      select json_object_agg(board, rows) from (
        select board, json_agg(json_build_object(
          'place', place, 'username', username, 'photo_url', photo_url,
          'gender', gender, 'balance_cents', balance_cents, 'value', v
        ) order by n) as rows
        from ranked where n <= greatest(1, least(coalesce(p_limit, 25), 100))
        group by board
      ) b
    ), '{}'::json)
  )
$$;

do $$
declare
  d text;
begin
  d := pg_get_functiondef('public.deez_admin_reset(text)'::regprocedure);
  if position('pet_raises' in d) = 0 then
    d := replace(
      d,
      'delete from public.call_holds where true; delete from public.chat_file_access where true;',
      'delete from public.call_holds where true; delete from public.chat_file_access where true;' || chr(10) ||
      '    delete from public.pet_raises where true; delete from public.pet_collection where true;'
    );
    d := replace(
      d,
      'membership_started_at = now(), membership_bonus_seconds = 0' || chr(10) || '    where true;',
      'membership_started_at = now(), membership_bonus_seconds = 0,' || chr(10) ||
      '      pet_care_points = 0, pet_pending_cents = 0, pet_checkpoint_seconds = 0' || chr(10) ||
      '    where true;'
    );
    d := replace(
      d,
      'delete from public.call_holds where lower(caller) = t or lower(callee) = t;',
      'delete from public.call_holds where lower(caller) = t or lower(callee) = t;' || chr(10) ||
      '    delete from public.pet_raises where lower(username) = t;' || chr(10) ||
      '    delete from public.pet_collection where lower(username) = t;'
    );
    d := replace(
      d,
      'membership_started_at = now(), membership_bonus_seconds = 0' || chr(10) || '    where id = who.id;',
      'membership_started_at = now(), membership_bonus_seconds = 0,' || chr(10) ||
      '      pet_care_points = 0, pet_pending_cents = 0, pet_checkpoint_seconds = 0' || chr(10) ||
      '    where id = who.id;'
    );
    execute d;
  end if;

  d := pg_get_functiondef('public.deez_delete_own_account()'::regprocedure);
  if position('pet_raises' in d) = 0 then
    d := replace(
      d,
      'delete from public.profile_private where user_id = who.user_id or profile_id = who.id;',
      'delete from public.pet_raises where lower(username) = t;' || chr(10) ||
      '  delete from public.pet_collection where lower(username) = t;' || chr(10) ||
      '  delete from public.profile_private where user_id = who.user_id or profile_id = who.id;'
    );
    execute d;
  end if;
end $$;

revoke all on function public.deez_pet_total(integer, integer) from public, anon, authenticated;
revoke all on function public.deez_pet_click_points(integer, integer, integer) from public, anon, authenticated;
revoke all on function public.deez_pet_click_cents(integer, integer, integer) from public, anon, authenticated;
revoke all on function public.deez_pet_settle(text) from public, anon, authenticated;
revoke all on function public.deez_pet_state() from public, anon;
revoke all on function public.deez_hatch_pet() from public, anon;
revoke all on function public.deez_care_pet(text, text) from public, anon;
revoke all on function public.deez_commit_pet() from public, anon;
grant execute on function public.deez_pet_state() to authenticated;
grant execute on function public.deez_hatch_pet() to authenticated;
grant execute on function public.deez_care_pet(text, text) to authenticated;
grant execute on function public.deez_commit_pet() to authenticated;
revoke all on function public.deez_leaderboards(integer) from public;
grant execute on function public.deez_leaderboards(integer) to anon, authenticated;
revoke all on function public.claim_pending_balance(uuid, text, text, text, bigint) from public, anon;
grant execute on function public.claim_pending_balance(uuid, text, text, text, bigint) to authenticated;

notify pgrst, 'reload schema';

select json_build_object(
  'care_columns', (
    select count(*) from information_schema.columns
    where table_schema = 'public' and table_name = 'profiles'
      and column_name in ('pet_care_points', 'pet_pending_cents', 'pet_checkpoint_seconds')
  ),
  'raises', to_regclass('public.pet_raises') is not null,
  'collection', to_regclass('public.pet_collection') is not null,
  'zumi_nature_hatchling_click', public.deez_pet_click_points(1, 1, 0),
  'moko_volt_legendary_click', public.deez_pet_click_points(10, 5, 9),
  'hatchling_price', public.deez_pet_click_cents(1, 1, 1),
  'legendary_price', public.deez_pet_click_cents(1, 1, 50)
)::text as result;
