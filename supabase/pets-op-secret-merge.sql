-- OP Brimstone merges one of every Secret pet.
-- Its full cost is every Secret pet cost added together.
-- Its multiplier is every Secret pet multiplier added together, then doubled.

create or replace function public.deez_pet_merge_cents(p_pet_no integer, p_variation integer)
returns bigint
language sql
immutable
as $$
  select case
    when p_pet_no = 12 and p_variation = 1 then (
      select coalesce(sum(public.deez_pet_kind_raise_cents(pet_no)), 0)::bigint
      from generate_series(1, 11) as pet_no
    ) / 2
    when p_pet_no between 1 and 11 and p_variation = 6 then public.deez_pet_kind_raise_cents(p_pet_no) / 2
    else 0
  end;
$$;

create or replace function public.deez_pet_total(p_pet_no integer, p_variation integer)
returns numeric
language sql
immutable
as $$
  select case
    when p_pet_no = 12 and p_variation = 1 then (
      select coalesce(sum(public.deez_pet_kind_total(pet_no) * 1.5), 0)
      from generate_series(1, 11) as pet_no
    ) * 2
    when p_pet_no between 1 and 11 and p_variation = 6 then public.deez_pet_kind_total(p_pet_no) * 1.5
    else public.deez_pet_normal_total(p_pet_no, p_variation)
  end;
$$;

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

  for v_pet in 1..11 loop
    if not exists (
      select 1 from public.pet_collection
      where username = me and pet_no = v_pet and variation = 6 and copies > 0
    ) then
      raise exception 'You need one of every Secret pet to merge OP Brimstone.';
    end if;
  end loop;

  price := public.deez_pet_merge_cents(12, 1);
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

  for v_pet in 1..11 loop
    perform public.deez_pet_consume_copy(me, v_pet, 6);
  end loop;

  update public.profiles
  set balance_cents = curr_balance - price
  where username = me;

  insert into public.pet_raises (username, pet_no, variation, rebirth_count, luck_bonus, variation_luck)
  values (me, 12, 1, 0, 0, array[0, 0, 0, 0, 0]);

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
    coalesce(nullif(btrim(p_timestamp_str), ''), to_char(timezone('UTC', now()), 'DD Mon YYYY, HH12:MI am "UTC"'))
  );

  return public.deez_pet_state();
end $$;

revoke all on function public.deez_merge_op_pet(text) from public, anon;
grant execute on function public.deez_merge_op_pet(text) to authenticated;

notify pgrst, 'reload schema';
