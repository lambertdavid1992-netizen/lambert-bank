-- Secret pets, the OP pet, and merge hatching.

alter table public.pet_raises drop constraint if exists pet_raises_pet_no_check;
alter table public.pet_raises drop constraint if exists pet_raises_variation_check;
alter table public.pet_raises
  add constraint pet_raises_pet_no_check check (pet_no between 1 and 11);
alter table public.pet_raises
  add constraint pet_raises_variation_check check (
    (pet_no between 1 and 10 and variation between 1 and 6)
    or (pet_no = 11 and variation = 1)
  );

alter table public.pet_collection drop constraint if exists pet_collection_pet_no_check;
alter table public.pet_collection drop constraint if exists pet_collection_variation_check;
alter table public.pet_collection
  add constraint pet_collection_pet_no_check check (pet_no between 1 and 11);
alter table public.pet_collection
  add constraint pet_collection_variation_check check (
    (pet_no between 1 and 10 and variation between 1 and 6)
    or (pet_no = 11 and variation = 1)
  );

alter table public.pet_trades drop constraint if exists pet_trades_pet_no_check;
alter table public.pet_trades drop constraint if exists pet_trades_variation_check;
alter table public.pet_trades
  add constraint pet_trades_pet_no_check check (pet_no between 1 and 11);
alter table public.pet_trades
  add constraint pet_trades_variation_check check (
    (pet_no between 1 and 10 and variation between 1 and 6)
    or (pet_no = 11 and variation = 1)
  );

alter table public.pet_trade_items drop constraint if exists pet_trade_items_pet_no_check;
alter table public.pet_trade_items drop constraint if exists pet_trade_items_variation_check;
alter table public.pet_trade_items
  add constraint pet_trade_items_pet_no_check check (pet_no between 1 and 11);
alter table public.pet_trade_items
  add constraint pet_trade_items_variation_check check (
    (pet_no between 1 and 10 and variation between 1 and 6)
    or (pet_no = 11 and variation = 1)
  );

create or replace function public.deez_pet_allowed(p_pet_no integer, p_variation integer)
returns boolean
language sql
immutable
as $$
  select (p_pet_no between 1 and 10 and p_variation between 1 and 6)
      or (p_pet_no = 11 and p_variation = 1);
$$;

create or replace function public.deez_pet_label(p_pet_no integer)
returns text
language sql
immutable
as $$
  select case p_pet_no
    when 1 then 'Zumi'
    when 2 then 'Pinka'
    when 3 then 'Iron Claw'
    when 4 then 'Venomax'
    when 5 then 'Vesper'
    when 6 then 'Scouter'
    when 7 then 'Ember'
    when 8 then 'Nimble'
    when 9 then 'Bramble'
    when 10 then 'Moko'
    when 11 then 'OP'
    else 'Moko'
  end;
$$;

create or replace function public.deez_variation_label(p_variation integer)
returns text
language sql
immutable
as $$
  select case p_variation
    when 1 then 'Nature'
    when 2 then 'Aqua'
    when 3 then 'Shadow'
    when 4 then 'Inferno'
    when 5 then 'Volt'
    when 6 then 'Secret'
    else 'Volt'
  end;
$$;

create or replace function public.deez_pet_variation_name(p_pet_no integer, p_variation integer)
returns text
language sql
immutable
as $$
  select case
    when p_pet_no = 11 then 'Rainbow'
    else public.deez_variation_label(p_variation)
  end;
$$;

create or replace function public.deez_pet_normal_total(p_pet_no integer, p_variation integer)
returns numeric
language sql
immutable
as $$
  select case
    when ((greatest(p_pet_no, 1) - 1) * 5 + (greatest(least(p_variation, 5), 1) - 1)) <= 0 then 1
    else ((greatest(p_pet_no, 1) - 1) * 5 + (greatest(least(p_variation, 5), 1) - 1)) * 3
  end::numeric;
$$;

create or replace function public.deez_pet_kind_total(p_pet_no integer)
returns numeric
language sql
immutable
as $$
  select coalesce(sum(public.deez_pet_normal_total(p_pet_no, variation)), 0)
  from generate_series(1, 5) as variation;
$$;

create or replace function public.deez_pet_all_total()
returns numeric
language sql
immutable
as $$
  select coalesce(sum(public.deez_pet_kind_total(pet_no)), 0)
  from generate_series(1, 10) as pet_no;
$$;

create or replace function public.deez_pet_total(p_pet_no integer, p_variation integer)
returns numeric
language sql
immutable
as $$
  select case
    when p_pet_no = 11 and p_variation = 1 then public.deez_pet_all_total() * 2
    when p_pet_no between 1 and 10 and p_variation = 6 then public.deez_pet_kind_total(p_pet_no) * 1.5
    else public.deez_pet_normal_total(p_pet_no, p_variation)
  end;
$$;

create or replace function public.deez_pet_multiplier(p_pet_no integer, p_variation integer)
returns numeric
language sql
immutable
as $$
  select public.deez_pet_total(p_pet_no, p_variation);
$$;

create or replace function public.deez_pet_normal_raise_cents(p_pet_no integer, p_variation integer)
returns bigint
language sql
immutable
as $$
  select (((greatest(p_pet_no, 1) - 1) * 5 + greatest(1, least(5, p_variation))) * 100000)::bigint;
$$;

create or replace function public.deez_pet_kind_raise_cents(p_pet_no integer)
returns bigint
language sql
immutable
as $$
  select coalesce(sum(public.deez_pet_normal_raise_cents(p_pet_no, variation)), 0)::bigint
  from generate_series(1, 5) as variation;
$$;

create or replace function public.deez_pet_all_raise_cents()
returns bigint
language sql
immutable
as $$
  select coalesce(sum(public.deez_pet_kind_raise_cents(pet_no)), 0)::bigint
  from generate_series(1, 10) as pet_no;
$$;

create or replace function public.deez_pet_merge_cents(p_pet_no integer, p_variation integer)
returns bigint
language sql
immutable
as $$
  select case
    when p_pet_no = 11 and p_variation = 1 then public.deez_pet_all_raise_cents()
    when p_pet_no between 1 and 10 and p_variation = 6 then public.deez_pet_kind_raise_cents(p_pet_no) / 2
    else 0
  end;
$$;

create or replace function public.deez_pet_raise_cost_cents(p_pet_no integer, p_variation integer)
returns bigint
language sql
immutable
as $$
  select case
    when p_pet_no = 11 and p_variation = 1 then public.deez_pet_merge_cents(11, 1) * 2
    when p_pet_no between 1 and 10 and p_variation = 6 then public.deez_pet_merge_cents(p_pet_no, 6) * 2
    else public.deez_pet_normal_raise_cents(p_pet_no, p_variation)
  end;
$$;

create or replace function public.deez_pet_click_cents(p_pet_no integer, p_variation integer, p_click_no integer)
returns bigint
language sql
immutable
as $$
  select case
    when p_pet_no = 11 and p_variation = 1 then public.deez_pet_merge_cents(11, 1) / 200
    when p_pet_no between 1 and 10 and p_variation = 6 then public.deez_pet_merge_cents(p_pet_no, 6) / 200
    else (
      ((greatest(p_pet_no, 1) - 1) * 5 + greatest(1, least(5, p_variation)))
      * (255 + (greatest(1, least(50, p_click_no)) - 1) * 10)
    )::bigint
  end;
$$;

create or replace function public.deez_pet_click_points(p_pet_no integer, p_variation integer, p_age integer)
returns numeric
language sql
immutable
as $$
  select public.deez_pet_total(p_pet_no, p_variation) * (p_age + 1) / 1100.0;
$$;

create or replace function public.deez_pet_consume_copy(p_username text, p_pet_no integer, p_variation integer)
returns numeric
language plpgsql
security definer
set search_path = public
as $$
declare
  owned public.pet_collection%rowtype;
  share numeric;
begin
  select * into owned
  from public.pet_collection
  where username = p_username and pet_no = p_pet_no and variation = p_variation
  for update;
  if not found or owned.copies < 1 then
    raise exception 'You need one of every required pet to merge.';
  end if;
  share := case
    when owned.copies <= 1 then owned.points
    else owned.points / owned.copies
  end;
  if owned.copies <= 1 then
    delete from public.pet_collection
    where username = p_username and pet_no = p_pet_no and variation = p_variation;
  else
    update public.pet_collection
    set copies = copies - 1,
        points = greatest(0, points - share)
    where username = p_username and pet_no = p_pet_no and variation = p_variation;
  end if;
  update public.profiles
  set pet_care_points = greatest(0, coalesce(pet_care_points, 0) - share)
  where username = p_username;
  return share;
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
    'Pet care · ' || care_name || ' · ' || public.deez_pet_label(raise_row.pet_no) || ' - ' || public.deez_pet_variation_name(raise_row.pet_no, raise_row.variation) || ' · ' || age_name,
    'Debit',
    'DEBIT',
    price,
    curr_balance - price,
    coalesce(nullif(btrim(p_timestamp_str), ''), to_char(timezone('Australia/Adelaide', now()), 'DD Mon YYYY, HH12:MI am'))
  );

  return public.deez_pet_state();
end $$;

create or replace function public.deez_sell_pet(p_pet_no integer, p_variation integer, p_sell_all boolean, p_timestamp_str text, p_copies integer default null)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  me text;
  owned public.pet_collection%rowtype;
  sold integer;
  payout bigint;
  lost numeric;
  curr_balance bigint;
  txn_id text;
begin
  select username into me from public.profiles where user_id = auth.uid();
  if me is null then
    raise exception 'Sign in to sell a pet.' using errcode = '42501';
  end if;
  if not public.deez_pet_allowed(p_pet_no, p_variation) then
    raise exception 'Choose a collected pet to sell.';
  end if;

  perform 1 from public.profiles where username = me for update;
  select * into owned
  from public.pet_collection
  where username = me and pet_no = p_pet_no and variation = p_variation
  for update;
  if not found then
    raise exception 'That pet is not in collections.';
  end if;

  if p_copies is not null then
    if p_copies < 1 or p_copies > owned.copies then
      raise exception 'Choose how many of that pet to sell.';
    end if;
    sold := p_copies;
  else
    sold := case when coalesce(p_sell_all, false) then owned.copies else 1 end;
  end if;
  payout := public.deez_pet_raise_cost_cents(p_pet_no, p_variation) * sold;
  lost := case
    when sold >= owned.copies then owned.points
    else owned.points * sold / owned.copies
  end;

  perform public.deez_pet_settle(me);
  select coalesce(balance_cents, 0) into curr_balance
  from public.profiles
  where username = me
  for update;

  if curr_balance > 9007199254740991 - payout then
    raise exception 'Your wallet cannot hold that sale.';
  end if;

  update public.profiles
  set balance_cents = curr_balance + payout,
      pet_care_points = greatest(0, coalesce(pet_care_points, 0) - lost)
  where username = me;

  if sold >= owned.copies then
    delete from public.pet_collection
    where username = me and pet_no = p_pet_no and variation = p_variation;
  else
    update public.pet_collection
    set copies = copies - sold,
        points = greatest(0, points - lost)
    where username = me and pet_no = p_pet_no and variation = p_variation;
  end if;

  txn_id := 'TXN-PETS-' || substr(md5(random()::text || clock_timestamp()::text), 1, 12);
  insert into public.transactions (id, username, title, category, type, cents_amount, balance_after_cents, date_time)
  values (
    txn_id,
    me,
    'Pet sale · ' || public.deez_pet_label(p_pet_no) || ' - ' || public.deez_pet_variation_name(p_pet_no, p_variation) || case when sold > 1 then ' · x' || sold else '' end,
    'Credit',
    'CREDIT',
    payout,
    curr_balance + payout,
    coalesce(nullif(btrim(p_timestamp_str), ''), to_char(timezone('Australia/Adelaide', now()), 'DD Mon YYYY, HH12:MI am'))
  );

  return public.deez_pet_state();
end $$;

create or replace function public.deez_rebirth_pet()
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  me text;
  raise_row public.pet_raises%rowtype;
  rolled integer;
  next_pet integer;
  next_variation integer;
  luck_arr integer[];
  current_luck integer;
  next_luck integer;
begin
  select username into me from public.profiles where user_id = auth.uid();
  if me is null then
    raise exception 'Sign in to rebirth a pet.' using errcode = '42501';
  end if;
  perform 1 from public.profiles where username = me for update;
  select * into raise_row from public.pet_raises where username = me for update;
  if not found then
    raise exception 'Hatch a pet before rebirth.';
  end if;
  if raise_row.variation = 6 or raise_row.pet_no = 11 then
    raise exception 'Secret and OP pets can only be collected.';
  end if;
  if not raise_row.ready then
    raise exception 'Raise this pet through Legendary before rebirth.';
  end if;

  perform public.deez_pet_settle(me);
  update public.profiles
  set pet_care_points = greatest(0, coalesce(pet_care_points, 0) - coalesce(raise_row.points, 0))
  where username = me;

  luck_arr := coalesce(raise_row.variation_luck, array[0, 0, 0, 0, 0]);
  if coalesce(array_length(luck_arr, 1), 0) <> 5 then
    luck_arr := array[0, 0, 0, 0, 0];
  end if;
  current_luck := coalesce(luck_arr[raise_row.variation], raise_row.luck_bonus, 0);

  rolled := public.deez_pet_roll_rebirth(raise_row.pet_no, raise_row.variation, current_luck);
  next_pet := raise_row.pet_no;
  next_variation := rolled;
  if rolled = 6 and raise_row.pet_no < 10 then
    next_pet := raise_row.pet_no + 1;
    next_variation := 1;
  elsif rolled < 1 or rolled > 5 then
    next_variation := raise_row.variation;
  end if;

  if next_pet <> raise_row.pet_no or next_variation > raise_row.variation then
    if next_pet <> raise_row.pet_no then
      luck_arr := array[0, 0, 0, 0, 0];
    else
      luck_arr[raise_row.variation] := current_luck + 1;
      luck_arr[next_variation] := 0;
    end if;
    next_luck := 0;
  elsif next_variation < raise_row.variation then
    next_luck := coalesce(raise_row.rebirth_count, 0) + 1;
    luck_arr[next_variation] := next_luck;
  else
    next_luck := current_luck + 1;
    luck_arr[next_variation] := next_luck;
  end if;

  update public.pet_raises
  set pet_no = next_pet,
      variation = next_variation,
      age = 0,
      water = 0,
      feed = 0,
      play = 0,
      train = 0,
      points = 0,
      ready = false,
      rebirth_count = coalesce(rebirth_count, 0) + 1,
      luck_bonus = next_luck,
      variation_luck = luck_arr
  where username = me;

  return public.deez_pet_state();
end $$;

create or replace function public.deez_rehatch_pet(p_timestamp_str text)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  me text;
  raise_row public.pet_raises%rowtype;
  used integer;
  price bigint;
  curr_balance bigint;
  next_pet integer;
  next_variation integer;
  txn_id text;
begin
  select username into me from public.profiles where user_id = auth.uid();
  if me is null then
    raise exception 'Sign in to rehatch a pet.' using errcode = '42501';
  end if;
  perform 1 from public.profiles where username = me for update;
  select coalesce(pet_rehatch_count, 0) into used from public.profiles where username = me;
  price := public.deez_pet_rehatch_cents(used);
  if price is null then
    raise exception 'You have used all 3 rehatches. Raise this pet fully and collect it to rehatch again.';
  end if;
  select * into raise_row from public.pet_raises where username = me for update;
  if not found then
    raise exception 'Hatch a pet before rehatching one.';
  end if;
  if raise_row.variation = 6 or raise_row.pet_no = 11 then
    raise exception 'Secret and OP pets cannot be rehatched.';
  end if;

  perform public.deez_pet_settle(me);
  select coalesce(balance_cents, 0) into curr_balance from public.profiles where username = me for update;
  if curr_balance < price then
    raise exception 'Not enough credit in your balance.';
  end if;

  update public.profiles
  set balance_cents = curr_balance - price,
      pet_care_points = greatest(0, coalesce(pet_care_points, 0) - coalesce(raise_row.points, 0)),
      pet_rehatch_count = used + 1
  where username = me;

  next_pet := public.deez_pet_roll_pet();
  next_variation := public.deez_pet_roll_variation();
  update public.pet_raises
  set pet_no = next_pet,
      variation = next_variation,
      age = 0,
      water = 0,
      feed = 0,
      play = 0,
      train = 0,
      points = 0,
      ready = false,
      rebirth_count = 0,
      luck_bonus = 0,
      variation_luck = array[0, 0, 0, 0, 0]
  where username = me;

  txn_id := 'TXN-PETR-' || substr(md5(random()::text || clock_timestamp()::text), 1, 12);
  insert into public.transactions (id, username, title, category, type, cents_amount, balance_after_cents, date_time)
  values (
    txn_id,
    me,
    'Pet rehatch · ' || public.deez_pet_label(raise_row.pet_no) || ' - ' || public.deez_pet_variation_name(raise_row.pet_no, raise_row.variation),
    'Debit',
    'DEBIT',
    price,
    curr_balance - price,
    coalesce(nullif(btrim(p_timestamp_str), ''), to_char(timezone('Australia/Adelaide', now()), 'DD Mon YYYY, HH12:MI am'))
  );

  return public.deez_pet_state();
end $$;

create or replace function public.deez_merge_secret_pet(p_pet_no integer, p_timestamp_str text)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  me text;
  v_variation integer;
  price bigint;
  curr_balance bigint;
  txn_id text;
begin
  select username into me from public.profiles where user_id = auth.uid();
  if me is null then
    raise exception 'Sign in to merge pets.' using errcode = '42501';
  end if;
  if p_pet_no < 1 or p_pet_no > 10 then
    raise exception 'Choose a pet to merge.';
  end if;

  perform 1 from public.profiles where username = me for update;
  if exists (select 1 from public.pet_raises where username = me) then
    raise exception 'Collect the pet you are raising before merging.';
  end if;

  for v_variation in 1..5 loop
    if not exists (
      select 1 from public.pet_collection
      where username = me and pet_no = p_pet_no and variation = v_variation and copies > 0
    ) then
      raise exception 'You need one of every variation of that pet to merge.';
    end if;
  end loop;

  price := public.deez_pet_merge_cents(p_pet_no, 6);
  perform public.deez_pet_settle(me);
  select coalesce(balance_cents, 0) into curr_balance from public.profiles where username = me for update;
  if curr_balance < price then
    raise exception 'Not enough credit in your balance.';
  end if;

  for v_variation in 1..5 loop
    perform public.deez_pet_consume_copy(me, p_pet_no, v_variation);
  end loop;

  update public.profiles
  set balance_cents = curr_balance - price
  where username = me;

  insert into public.pet_raises (username, pet_no, variation, rebirth_count, luck_bonus, variation_luck)
  values (me, p_pet_no, 6, 0, 0, array[0, 0, 0, 0, 0]);

  txn_id := 'TXN-PETM-' || substr(md5(random()::text || clock_timestamp()::text), 1, 12);
  insert into public.transactions (id, username, title, category, type, cents_amount, balance_after_cents, date_time)
  values (
    txn_id,
    me,
    'Pet merge · ' || public.deez_pet_label(p_pet_no) || ' - Secret',
    'Debit',
    'DEBIT',
    price,
    curr_balance - price,
    coalesce(nullif(btrim(p_timestamp_str), ''), to_char(timezone('Australia/Adelaide', now()), 'DD Mon YYYY, HH12:MI am'))
  );

  return public.deez_pet_state();
end $$;

create or replace function public.deez_merge_op_pet(p_timestamp_str text)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  me text;
  v_pet integer;
  v_variation integer;
  price bigint;
  curr_balance bigint;
  txn_id text;
begin
  select username into me from public.profiles where user_id = auth.uid();
  if me is null then
    raise exception 'Sign in to merge pets.' using errcode = '42501';
  end if;

  perform 1 from public.profiles where username = me for update;
  if exists (select 1 from public.pet_raises where username = me) then
    raise exception 'Collect the pet you are raising before merging.';
  end if;

  for v_pet in 1..10 loop
    for v_variation in 1..5 loop
      if not exists (
        select 1 from public.pet_collection
        where username = me and pet_no = v_pet and variation = v_variation and copies > 0
      ) then
        raise exception 'You need one of every normal pet and variation to merge the OP pet.';
      end if;
    end loop;
  end loop;

  price := public.deez_pet_merge_cents(11, 1);
  perform public.deez_pet_settle(me);
  select coalesce(balance_cents, 0) into curr_balance from public.profiles where username = me for update;
  if curr_balance < price then
    raise exception 'Not enough credit in your balance.';
  end if;

  for v_pet in 1..10 loop
    for v_variation in 1..5 loop
      perform public.deez_pet_consume_copy(me, v_pet, v_variation);
    end loop;
  end loop;

  update public.profiles
  set balance_cents = curr_balance - price
  where username = me;

  insert into public.pet_raises (username, pet_no, variation, rebirth_count, luck_bonus, variation_luck)
  values (me, 11, 1, 0, 0, array[0, 0, 0, 0, 0]);

  txn_id := 'TXN-PETM-' || substr(md5(random()::text || clock_timestamp()::text), 1, 12);
  insert into public.transactions (id, username, title, category, type, cents_amount, balance_after_cents, date_time)
  values (
    txn_id,
    me,
    'Pet merge · OP - Rainbow',
    'Debit',
    'DEBIT',
    price,
    curr_balance - price,
    coalesce(nullif(btrim(p_timestamp_str), ''), to_char(timezone('Australia/Adelaide', now()), 'DD Mon YYYY, HH12:MI am'))
  );

  return public.deez_pet_state();
end $$;

create or replace function public.deez_pet_trade_json(p_id text)
returns json
language sql
stable
security definer
set search_path = public
as $$
  select json_build_object(
    'id', t.id,
    'sender', t.sender_username,
    'recipient', coalesce(t.recipient_username, ''),
    'room_id', t.room_id,
    'pet_no', t.pet_no,
    'variation', t.variation,
    'points', t.points,
    'cents', t.cents,
    'status', t.status,
    'pet_name', public.deez_pet_label(t.pet_no),
    'variation_name', public.deez_pet_variation_name(t.pet_no, t.variation),
    'items', coalesce((
      select json_agg(json_build_object(
        'pet_no', i.pet_no,
        'variation', i.variation,
        'copies', i.copies,
        'points', i.points,
        'pet_name', public.deez_pet_label(i.pet_no),
        'variation_name', public.deez_pet_variation_name(i.pet_no, i.variation)
      ) order by i.pet_no, i.variation)
      from public.pet_trade_items i
      where i.trade_id = t.id
    ), json_build_array(json_build_object(
      'pet_no', t.pet_no,
      'variation', t.variation,
      'copies', 1,
      'points', t.points,
      'pet_name', public.deez_pet_label(t.pet_no),
      'variation_name', public.deez_pet_variation_name(t.pet_no, t.variation)
    )))
  )
  from public.pet_trades t
  where t.id = p_id;
$$;

create or replace function public.deez_offer_pet_trade_items(
  p_recipient text,
  p_items jsonb,
  p_cents bigint,
  p_timestamp_str text,
  p_room_id uuid default null
)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  me text;
  them text;
  item jsonb;
  v_pet integer;
  v_variation integer;
  v_copies integer;
  owned public.pet_collection%rowtype;
  share numeric;
  v_trade_id text;
  first_pet integer;
  first_variation integer;
  first_points numeric := 0;
  total_copies integer := 0;
  label text;
begin
  select username into me from public.profiles where user_id = auth.uid();
  if me is null then
    raise exception 'Sign in to trade a pet.' using errcode = '42501';
  end if;
  if p_room_id is not null then
    if not exists (select 1 from public.rooms where id = p_room_id) then
      raise exception 'That social room could not be found.';
    end if;
    them := null;
  else
    them := public.deez_member(p_recipient);
    if them is null then
      raise exception 'That member could not be found.';
    end if;
    if lower(them) = lower(me) then
      raise exception 'You cannot trade a pet with yourself.';
    end if;
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) < 1 then
    raise exception 'Choose at least one collected pet to trade.';
  end if;
  if coalesce(p_cents, 0) < 1 then
    raise exception 'Please enter a valid amount.';
  end if;

  perform 1 from public.profiles where username = me for update;
  v_trade_id := 'PT-' || substr(md5(random()::text || clock_timestamp()::text), 1, 16);

  for item in select value from jsonb_array_elements(p_items)
  loop
    v_pet := coalesce((item->>'pet_no')::integer, 0);
    v_variation := coalesce((item->>'variation')::integer, 0);
    v_copies := coalesce((item->>'copies')::integer, 0);
    if not public.deez_pet_allowed(v_pet, v_variation) or v_copies < 1 then
      raise exception 'Choose a collected pet to trade.';
    end if;
    if exists (
      select 1 from public.pet_trade_items i
      where i.trade_id = v_trade_id and i.pet_no = v_pet and i.variation = v_variation
    ) then
      raise exception 'Each pet and variation can be listed once in a trade.';
    end if;

    select * into owned
    from public.pet_collection
    where username = me and pet_no = v_pet and variation = v_variation
    for update;
    if not found or owned.copies < v_copies then
      raise exception 'That pet is not in collections.';
    end if;

    share := case
      when v_copies >= owned.copies then owned.points
      else owned.points * v_copies / owned.copies
    end;
    if v_copies >= owned.copies then
      delete from public.pet_collection
      where username = me and pet_no = v_pet and variation = v_variation;
    else
      update public.pet_collection
      set copies = copies - v_copies,
          points = greatest(0, points - share)
      where username = me and pet_no = v_pet and variation = v_variation;
    end if;
    update public.profiles
    set pet_care_points = greatest(0, coalesce(pet_care_points, 0) - share)
    where username = me;

    if first_pet is null then
      first_pet := v_pet;
      first_variation := v_variation;
      first_points := share;
    end if;
    total_copies := total_copies + v_copies;

    insert into public.pet_trades (id, sender_username, recipient_username, room_id, pet_no, variation, points, cents, status)
    values (v_trade_id, me, them, p_room_id, first_pet, first_variation, first_points, p_cents, 'offered')
    on conflict (id) do nothing;

    insert into public.pet_trade_items (trade_id, pet_no, variation, copies, points)
    values (v_trade_id, v_pet, v_variation, v_copies, share);
  end loop;

  update public.pet_trades
  set pet_no = first_pet,
      variation = first_variation,
      points = first_points
  where id = v_trade_id;

  label := case
    when total_copies = 1 then public.deez_pet_label(first_pet) || ' - ' || public.deez_pet_variation_name(first_pet, first_variation)
    else total_copies || ' pets'
  end;

  if p_room_id is not null then
    insert into public.messages (room_id, sender_username, content, is_read, reactions)
    values (
      p_room_id,
      me,
      'DEEZPETTRADE|' || v_trade_id || '|' || first_pet || '|' || first_variation || '|' || p_cents || '|' || label,
      false,
      '{}'
    );
  else
    insert into public.messages (sender_username, recipient_username, content, is_read, reactions)
    values (
      me,
      them,
      'DEEZPETTRADE|' || v_trade_id || '|' || first_pet || '|' || first_variation || '|' || p_cents || '|' || label,
      false,
      '{}'
    );
  end if;

  return json_build_object('trade_id', v_trade_id, 'recipient', coalesce(them, ''), 'state', public.deez_pet_state());
end $$;

revoke all on function public.deez_pet_allowed(integer, integer) from public, anon, authenticated;
revoke all on function public.deez_pet_variation_name(integer, integer) from public, anon, authenticated;
revoke all on function public.deez_pet_normal_total(integer, integer) from public, anon, authenticated;
revoke all on function public.deez_pet_kind_total(integer) from public, anon, authenticated;
revoke all on function public.deez_pet_all_total() from public, anon, authenticated;
revoke all on function public.deez_pet_normal_raise_cents(integer, integer) from public, anon, authenticated;
revoke all on function public.deez_pet_kind_raise_cents(integer) from public, anon, authenticated;
revoke all on function public.deez_pet_all_raise_cents() from public, anon, authenticated;
revoke all on function public.deez_pet_merge_cents(integer, integer) from public, anon, authenticated;
revoke all on function public.deez_pet_consume_copy(text, integer, integer) from public, anon, authenticated;
revoke all on function public.deez_pet_click_cents(integer, integer, integer) from public, anon, authenticated;
revoke all on function public.deez_pet_raise_cost_cents(integer, integer) from public, anon, authenticated;
revoke all on function public.deez_pet_click_points(integer, integer, integer) from public, anon, authenticated;
revoke all on function public.deez_pet_total(integer, integer) from public, anon, authenticated;
revoke all on function public.deez_care_pet(text, text) from public, anon;
revoke all on function public.deez_sell_pet(integer, integer, boolean, text, integer) from public, anon;
revoke all on function public.deez_rebirth_pet() from public, anon;
revoke all on function public.deez_rehatch_pet(text) from public, anon;
revoke all on function public.deez_merge_secret_pet(integer, text) from public, anon;
revoke all on function public.deez_merge_op_pet(text) from public, anon;
revoke all on function public.deez_pet_trade_json(text) from public, anon, authenticated;
revoke all on function public.deez_offer_pet_trade_items(text, jsonb, bigint, text, uuid) from public, anon;
grant execute on function public.deez_care_pet(text, text) to authenticated;
grant execute on function public.deez_sell_pet(integer, integer, boolean, text, integer) to authenticated;
grant execute on function public.deez_rebirth_pet() to authenticated;
grant execute on function public.deez_rehatch_pet(text) to authenticated;
grant execute on function public.deez_merge_secret_pet(integer, text) to authenticated;
grant execute on function public.deez_merge_op_pet(text) to authenticated;
grant execute on function public.deez_offer_pet_trade_items(text, jsonb, bigint, text, uuid) to authenticated;

notify pgrst, 'reload schema';

select json_build_object(
  'zumi_secret', public.deez_pet_total(1, 6),
  'moko_secret', public.deez_pet_total(10, 6),
  'op_total', public.deez_pet_total(11, 1),
  'zumi_merge', public.deez_pet_merge_cents(1, 6),
  'pinka_merge', public.deez_pet_merge_cents(2, 6),
  'op_merge', public.deez_pet_merge_cents(11, 1),
  'zumi_secret_click', public.deez_pet_click_cents(1, 6, 1),
  'zumi_secret_sell', public.deez_pet_raise_cost_cents(1, 6),
  'op_sell', public.deez_pet_raise_cost_cents(11, 1),
  'secret_fn', to_regprocedure('public.deez_merge_secret_pet(integer,text)') is not null,
  'op_fn', to_regprocedure('public.deez_merge_op_pet(text)') is not null
)::text as result;
