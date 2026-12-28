-- Care clicks rise with age. A full raise still takes 240 clicks, keeps the same full cost, and still finishes at the chart multiplier.

alter table public.pet_raises drop constraint if exists pet_raises_water_check;
alter table public.pet_raises drop constraint if exists pet_raises_feed_check;
alter table public.pet_raises drop constraint if exists pet_raises_play_check;
alter table public.pet_raises drop constraint if exists pet_raises_train_check;

alter table public.pet_raises
  add constraint pet_raises_water_check check (water between 0 and 8),
  add constraint pet_raises_feed_check check (feed between 0 and 8),
  add constraint pet_raises_play_check check (play between 0 and 8),
  add constraint pet_raises_train_check check (train between 0 and 8);

create or replace function public.deez_pet_care_needed(p_age integer)
returns integer
language sql
immutable
as $$
  select (array[2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8])[greatest(1, least(12, coalesce(p_age, 0) + 1))];
$$;

create or replace function public.deez_pet_care_clicks_before(p_age integer)
returns integer
language sql
immutable
as $$
  select coalesce(sum(public.deez_pet_care_needed(age)), 0)::integer
  from generate_series(0, greatest(coalesce(p_age, 0), 0) - 1) as age;
$$;

create or replace function public.deez_pet_click_points(p_pet_no integer, p_variation integer, p_age integer)
returns numeric
language sql
immutable
as $$
  select public.deez_pet_total(p_pet_no, p_variation) * (greatest(coalesce(p_age, 0), 0) + 1) / 1852.0;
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
  needed integer;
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

  needed := public.deez_pet_care_needed(raise_row.age);
  action_count := case p_action
    when 'water' then raise_row.water
    when 'feed' then raise_row.feed
    when 'play' then raise_row.play
    else raise_row.train
  end;
  if action_count >= needed then
    raise exception 'That care is already finished for this age.';
  end if;

  click_no := case
    when (raise_row.pet_no = 12 and raise_row.variation = 1)
      or (raise_row.pet_no between 1 and 11 and raise_row.variation = 6)
      then public.deez_pet_care_clicks_before(raise_row.age) * 4 + raise_row.water + raise_row.feed + raise_row.play + raise_row.train + 1
    else public.deez_pet_care_clicks_before(raise_row.age) + action_count + 1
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
  if next_water >= needed and next_feed >= needed and next_play >= needed and next_train >= needed then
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
    coalesce(nullif(btrim(p_timestamp_str), ''), to_char(timezone('UTC', now()), 'DD Mon YYYY, HH12:MI am "UTC"'))
  );

  return public.deez_pet_state();
end $$;

update public.pet_raises
set
  age = case when age >= 11 then age else age + 1 end,
  water = case when age >= 11 then water else 0 end,
  feed = case when age >= 11 then feed else 0 end,
  play = case when age >= 11 then play else 0 end,
  train = case when age >= 11 then train else 0 end,
  ready = case when age >= 11 then true else ready end
where not ready
  and water >= public.deez_pet_care_needed(age)
  and feed >= public.deez_pet_care_needed(age)
  and play >= public.deez_pet_care_needed(age)
  and train >= public.deez_pet_care_needed(age);

revoke all on function public.deez_pet_care_needed(integer) from public, anon, authenticated;
revoke all on function public.deez_pet_care_clicks_before(integer) from public, anon, authenticated;
revoke all on function public.deez_pet_click_points(integer, integer, integer) from public, anon, authenticated;
revoke all on function public.deez_care_pet(text, text) from public, anon;
grant execute on function public.deez_care_pet(text, text) to authenticated;

notify pgrst, 'reload schema';
