-- Merge can replace the pet currently being raised.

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
  raise_row public.pet_raises%rowtype;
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

  select * into raise_row from public.pet_raises where username = me for update;
  if found then
    update public.profiles
    set pet_care_points = greatest(0, coalesce(pet_care_points, 0) - coalesce(raise_row.points, 0))
    where username = me;
    delete from public.pet_raises where username = me;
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
  price bigint;
  curr_balance bigint;
  raise_row public.pet_raises%rowtype;
  txn_id text;
begin
  select username into me from public.profiles where user_id = auth.uid();
  if me is null then
    raise exception 'Sign in to merge pets.' using errcode = '42501';
  end if;

  perform 1 from public.profiles where username = me for update;

  for v_pet in 1..10 loop
    if not exists (
      select 1 from public.pet_collection
      where username = me and pet_no = v_pet and variation = 3 and copies > 0
    ) then
      raise exception 'You need one of every Shadow pet to merge the OP pet.';
    end if;
  end loop;

  price := public.deez_pet_merge_cents(11, 1);
  perform public.deez_pet_settle(me);
  select coalesce(balance_cents, 0) into curr_balance from public.profiles where username = me for update;
  if curr_balance < price then
    raise exception 'Not enough credit in your balance.';
  end if;

  select * into raise_row from public.pet_raises where username = me for update;
  if found then
    update public.profiles
    set pet_care_points = greatest(0, coalesce(pet_care_points, 0) - coalesce(raise_row.points, 0))
    where username = me;
    delete from public.pet_raises where username = me;
  end if;

  for v_pet in 1..10 loop
    perform public.deez_pet_consume_copy(me, v_pet, 3);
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

revoke all on function public.deez_merge_secret_pet(integer, text) from public, anon;
revoke all on function public.deez_merge_op_pet(text) from public, anon;
grant execute on function public.deez_merge_secret_pet(integer, text) to authenticated;
grant execute on function public.deez_merge_op_pet(text) to authenticated;

notify pgrst, 'reload schema';

select json_build_object(
  'secret_allows_raise', pg_get_functiondef('public.deez_merge_secret_pet(integer,text)'::regprocedure) not like '%Collect the pet you are raising before merging%',
  'op_allows_raise', pg_get_functiondef('public.deez_merge_op_pet(text)'::regprocedure) not like '%Collect the pet you are raising before merging%',
  'secret_wipes_raise', pg_get_functiondef('public.deez_merge_secret_pet(integer,text)'::regprocedure) like '%delete from public.pet_raises where username = me%',
  'secret_needs_five_variations', pg_get_functiondef('public.deez_merge_secret_pet(integer,text)'::regprocedure) like '%for v_variation in 1..5 loop%',
  'op_needs_shadow', pg_get_functiondef('public.deez_merge_op_pet(text)'::regprocedure) like '%variation = 3%',
  'op_label', public.deez_pet_label(5)
)::text as result;
