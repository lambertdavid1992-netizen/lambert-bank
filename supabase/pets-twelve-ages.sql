-- Twelve ages: Hatchling, Newborn, then the old ages, ending at Apocalyptic.
-- Each age still takes 5 clicks of each care. Full raise cost and finished multiplier stay the same.

do $$
declare
  con text;
  already boolean;
begin
  select exists(select 1 from public.pet_raises where age > 9) into already;
  for con in
    select c.conname
    from pg_constraint c
    where c.conrelid = 'public.pet_raises'::regclass
      and pg_get_constraintdef(c.oid) ilike '%age%'
  loop
    execute format('alter table public.pet_raises drop constraint %I', con);
  end loop;

  if not already then
    update public.pet_raises
    set age = age + 1
    where age between 1 and 9;
    update public.pet_raises
    set age = 11
    where ready and age = 10;
  end if;

  alter table public.pet_raises
    add constraint pet_raises_age_check check (age between 0 and 11);
end $$;

create or replace function public.deez_pet_click_cents(p_pet_no integer, p_variation integer, p_click_no integer)
returns bigint
language plpgsql
immutable
as $$
declare
  slot integer;
  step integer;
  old_prices bigint[] := array[]::bigint[];
  sampled numeric[] := array[]::numeric[];
  prices bigint[] := array[]::bigint[];
  target bigint := 0;
  sampled_sum numeric := 0;
  i integer;
  t numeric;
  left_i integer;
  mix numeric;
  diff bigint;
  cursor_i integer;
  floor_price bigint;
  ceiling_price bigint;
  old_each bigint;
  paid bigint;
  base bigint;
  extra integer;
  click_index integer;
begin
  if (p_pet_no = 11 and p_variation = 1) or (p_pet_no between 1 and 10 and p_variation = 6) then
    old_each := public.deez_pet_merge_cents(p_pet_no, p_variation) / 200;
    paid := old_each * 200;
    base := paid / 240;
    extra := paid % 240;
    click_index := greatest(0, least(239, p_click_no - 1));
    if click_index < extra then
      return base + 1;
    end if;
    return base;
  end if;

  slot := (greatest(p_pet_no, 1) - 1) * 5 + greatest(1, least(5, p_variation));
  step := greatest(1, least(60, p_click_no));
  for i in 1..50 loop
    old_prices[i] := slot * (255 + (i - 1) * 10);
    target := target + old_prices[i];
  end loop;
  for i in 0..59 loop
    t := (i::numeric / 59) * 49;
    left_i := floor(t)::integer;
    mix := t - left_i;
    sampled[i + 1] := old_prices[left_i + 1] * (1 - mix) + old_prices[least(50, left_i + 2)] * mix;
    sampled_sum := sampled_sum + sampled[i + 1];
  end loop;
  for i in 1..60 loop
    prices[i] := greatest(1, round(sampled[i] * target / sampled_sum)::bigint);
  end loop;
  for i in 2..60 loop
    prices[i] := greatest(prices[i], prices[i - 1]);
  end loop;
  diff := target - (select coalesce(sum(price), 0) from unnest(prices) as price);
  cursor_i := 60;
  while diff <> 0 and cursor_i >= 1 loop
    floor_price := case when cursor_i = 1 then 1 else prices[cursor_i - 1] end;
    ceiling_price := case when cursor_i = 60 then prices[cursor_i] + abs(diff) + 1 else prices[cursor_i + 1] end;
    if diff > 0 and prices[cursor_i] < ceiling_price then
      prices[cursor_i] := prices[cursor_i] + 1;
      diff := diff - 1;
    elsif diff < 0 and prices[cursor_i] > floor_price then
      prices[cursor_i] := prices[cursor_i] - 1;
      diff := diff + 1;
    else
      cursor_i := cursor_i - 1;
    end if;
  end loop;
  return prices[step];
end $$;

create or replace function public.deez_pet_click_points(p_pet_no integer, p_variation integer, p_age integer)
returns numeric
language sql
immutable
as $$
  select public.deez_pet_total(p_pet_no, p_variation) * (p_age + 1) / 1560.0;
$$;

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
  click_no integer;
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

  click_no := case
    when (raise_row.pet_no = 11 and raise_row.variation = 1)
      or (raise_row.pet_no between 1 and 10 and raise_row.variation = 6)
      then raise_row.age * 20 + raise_row.water + raise_row.feed + raise_row.play + raise_row.train + 1
    else raise_row.age * 5 + action_count + 1
  end;
  price := public.deez_pet_click_cents(raise_row.pet_no, raise_row.variation, click_no);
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
    if raise_row.age >= 11 then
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
    when 1 then 'Newborn'
    when 2 then 'Infant'
    when 3 then 'Juvenile'
    when 4 then 'Adolescent'
    when 5 then 'Young'
    when 6 then 'Adult'
    when 7 then 'Elder'
    when 8 then 'Ancient'
    when 9 then 'Archaic'
    when 10 then 'Legendary'
    else 'Apocalyptic'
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
    raise exception 'Raise this pet through Apocalyptic before rebirth.';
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

  next_luck := current_luck + 1;
  if next_pet <> raise_row.pet_no then
    luck_arr := array[0, 0, 0, 0, 0];
  end if;
  if next_variation between 1 and 5 then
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
    raise exception 'Raise this pet through Apocalyptic before collecting it.';
  end if;

  insert into public.pet_collection (username, pet_no, variation, copies, points)
  values (me, raise_row.pet_no, raise_row.variation, 1, raise_row.points)
  on conflict (username, pet_no, variation) do update
    set copies = public.pet_collection.copies + 1,
        points = public.pet_collection.points + excluded.points;

  delete from public.pet_raises where username = me;
  update public.profiles
  set pet_rehatch_count = 0
  where username = me;
  return public.deez_pet_state();
end $$;

revoke all on function public.deez_pet_click_cents(integer, integer, integer) from public, anon, authenticated;
revoke all on function public.deez_pet_click_points(integer, integer, integer) from public, anon, authenticated;
revoke all on function public.deez_care_pet(text, text) from public, anon;
revoke all on function public.deez_rebirth_pet() from public, anon;
revoke all on function public.deez_commit_pet() from public, anon;
grant execute on function public.deez_care_pet(text, text) to authenticated;
grant execute on function public.deez_rebirth_pet() to authenticated;
grant execute on function public.deez_commit_pet() to authenticated;
