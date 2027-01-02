-- rebirth_count now totals every rehatch in this raise, earned or bought.
-- pet_rehatch_count still limits bought rehatches to 3. Run once.

begin;

update public.pet_raises r
set rebirth_count = coalesce(r.rebirth_count, 0) + p.pet_rehatch_count
from public.profiles p
where p.username = r.username
  and coalesce(p.pet_rehatch_count, 0) > 0
  and not public.deez_pet_flat_train(r.pet_no, r.variation);

CREATE OR REPLACE FUNCTION public.deez_rehatch_pet(p_timestamp_str text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
  if public.deez_pet_flat_train(raise_row.pet_no, raise_row.variation) then
    raise exception 'Secret, OP, and merge pets cannot be rehatched.';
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
      rebirth_count = coalesce(rebirth_count, 0) + 1,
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
    coalesce(nullif(btrim(p_timestamp_str), ''), to_char(timezone('UTC', now()), 'DD Mon YYYY, HH12:MI am "UTC"'))
  );

  return public.deez_pet_state();
end $function$;

CREATE OR REPLACE FUNCTION public.deez_rebirth_pet()
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
    raise exception 'Sign in to rehatch a pet.' using errcode = '42501';
  end if;
  perform 1 from public.profiles where username = me for update;
  select * into raise_row from public.pet_raises where username = me for update;
  if not found then
    raise exception 'Hatch a pet before rehatching.';
  end if;
  if public.deez_pet_flat_train(raise_row.pet_no, raise_row.variation) then
    raise exception 'Secret, OP, and merge pets can only be collected.';
  end if;
  if not raise_row.ready then
    raise exception 'Raise this pet through Apocalyptic before rehatching.';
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
  if rolled = 6 and raise_row.pet_no < 11 then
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
end $function$;

commit;
