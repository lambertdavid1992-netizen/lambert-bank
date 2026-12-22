-- Luck also applies to the 3 rehatches. Stay or drop: luck + 1%. Upgrade: luck clears.

create or replace function public.deez_pet_rehatch_variation_weights(p_luck integer)
returns numeric[]
language plpgsql
immutable
as $$
declare
  weights numeric[] := array[34, 26, 18, 14, 8]::numeric[];
  luck integer := greatest(coalesce(p_luck, 0), 0);
  i integer;
  take numeric;
begin
  if luck <= 0 then
    return weights;
  end if;
  for i in 1..4 loop
    exit when luck <= 0;
    take := least(luck, weights[i]);
    weights[i] := weights[i] - take;
    weights[5] := weights[5] + take;
    luck := luck - take;
  end loop;
  return weights;
end $$;

create or replace function public.deez_pet_roll_rehatch_variation(p_luck integer default 0)
returns integer
language sql
volatile
as $$
  select public.deez_pet_weighted_roll_numeric(public.deez_pet_rehatch_variation_weights(p_luck));
$$;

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
  luck_arr integer[];
  current_luck integer;
  next_luck integer;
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

  luck_arr := coalesce(raise_row.variation_luck, array[0, 0, 0, 0, 0]);
  if coalesce(array_length(luck_arr, 1), 0) <> 5 then
    luck_arr := array[0, 0, 0, 0, 0];
  end if;
  current_luck := coalesce(luck_arr[raise_row.variation], raise_row.luck_bonus, 0);

  next_pet := public.deez_pet_roll_pet();
  next_variation := public.deez_pet_roll_rehatch_variation(current_luck);

  if next_variation > raise_row.variation then
    next_luck := 0;
    luck_arr := array[0, 0, 0, 0, 0];
  else
    next_luck := current_luck + 1;
    luck_arr := array[0, 0, 0, 0, 0];
    if next_variation between 1 and 5 then
      luck_arr[next_variation] := next_luck;
    end if;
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
      rebirth_count = 0,
      luck_bonus = next_luck,
      variation_luck = luck_arr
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

revoke all on function public.deez_pet_rehatch_variation_weights(integer) from public, anon, authenticated;
revoke all on function public.deez_pet_roll_rehatch_variation(integer) from public, anon, authenticated;
revoke all on function public.deez_rehatch_pet(text) from public, anon;
grant execute on function public.deez_rehatch_pet(text) to authenticated;

notify pgrst, 'reload schema';

select json_build_object(
  'rehatch_fn', to_regprocedure('public.deez_rehatch_pet(text)') is not null,
  'luck_zero_nature', (public.deez_pet_rehatch_variation_weights(0))[1],
  'luck_five_nature', (public.deez_pet_rehatch_variation_weights(5))[1],
  'luck_five_volt', (public.deez_pet_rehatch_variation_weights(5))[5]
)::text as result;
