-- Pet care transactions name the care action, pet, variation, and age.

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

revoke all on function public.deez_care_pet(text, text) from public, anon;
grant execute on function public.deez_care_pet(text, text) to authenticated;

notify pgrst, 'reload schema';

select json_build_object(
  'care_fn', to_regprocedure('public.deez_care_pet(text,text)') is not null
)::text as result;
