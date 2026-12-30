-- Row merge pets, King David, and the updated Secret / OP bonuses.
-- Secret pets are 125% of their five variations.
-- Abygail, Skye, Elysha, Timmy, and Darleya are 150% of one variation row.
-- King David and OP Brimstone are 200% of the pets they merge.

alter table public.pet_raises drop constraint if exists pet_raises_pet_no_check;
alter table public.pet_raises drop constraint if exists pet_raises_variation_check;
alter table public.pet_raises
  add constraint pet_raises_pet_no_check check (pet_no between 1 and 18);
alter table public.pet_raises
  add constraint pet_raises_variation_check check (
    (pet_no between 1 and 11 and variation between 1 and 6)
    or (pet_no between 12 and 18 and variation = 1)
  );

alter table public.pet_collection drop constraint if exists pet_collection_pet_no_check;
alter table public.pet_collection drop constraint if exists pet_collection_variation_check;
alter table public.pet_collection
  add constraint pet_collection_pet_no_check check (pet_no between 1 and 18);
alter table public.pet_collection
  add constraint pet_collection_variation_check check (
    (pet_no between 1 and 11 and variation between 1 and 6)
    or (pet_no between 12 and 18 and variation = 1)
  );

alter table public.pet_trades drop constraint if exists pet_trades_pet_no_check;
alter table public.pet_trades drop constraint if exists pet_trades_variation_check;
alter table public.pet_trades
  add constraint pet_trades_pet_no_check check (pet_no between 1 and 18);
alter table public.pet_trades
  add constraint pet_trades_variation_check check (
    (pet_no between 1 and 11 and variation between 1 and 6)
    or (pet_no between 12 and 18 and variation = 1)
  );

alter table public.pet_trade_items drop constraint if exists pet_trade_items_pet_no_check;
alter table public.pet_trade_items drop constraint if exists pet_trade_items_variation_check;
alter table public.pet_trade_items
  add constraint pet_trade_items_pet_no_check check (pet_no between 1 and 18);
alter table public.pet_trade_items
  add constraint pet_trade_items_variation_check check (
    (pet_no between 1 and 11 and variation between 1 and 6)
    or (pet_no between 12 and 18 and variation = 1)
  );

create or replace function public.deez_pet_allowed(p_pet_no integer, p_variation integer)
returns boolean
language sql
immutable
as $$
  select (p_pet_no between 1 and 11 and p_variation between 1 and 6)
      or (p_pet_no between 12 and 18 and p_variation = 1);
$$;

create or replace function public.deez_pet_flat_train(p_pet_no integer, p_variation integer)
returns boolean
language sql
immutable
as $$
  select (p_pet_no between 1 and 11 and p_variation = 6)
      or (p_pet_no between 12 and 18 and p_variation = 1);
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
    when 5 then 'Glimmer'
    when 6 then 'Scouter'
    when 7 then 'Ember'
    when 8 then 'Nimble'
    when 9 then 'Bramble'
    when 10 then 'Moko'
    when 11 then 'Luna'
    when 12 then 'OP Brimstone'
    when 13 then 'Abygail'
    when 14 then 'Skye'
    when 15 then 'Elysha'
    when 16 then 'Timmy'
    when 17 then 'Darleya'
    when 18 then 'King David'
    else 'Luna'
  end;
$$;

create or replace function public.deez_pet_variation_name(p_pet_no integer, p_variation integer)
returns text
language sql
immutable
as $$
  select case
    when p_pet_no = 12 then 'Rainbow'
    when p_pet_no = 13 then 'Nature'
    when p_pet_no = 14 then 'Aqua'
    when p_pet_no = 15 then 'Violet'
    when p_pet_no = 16 then 'Inferno'
    when p_pet_no = 17 then 'Volt'
    when p_pet_no = 18 then 'King'
    else public.deez_variation_label(p_variation)
  end;
$$;

create or replace function public.deez_pet_row_total(p_variation integer)
returns numeric
language sql
immutable
as $$
  select coalesce(sum(public.deez_pet_normal_total(pet_no, p_variation)), 0)
  from generate_series(1, 11) as pet_no;
$$;

create or replace function public.deez_pet_row_raise_cents(p_variation integer)
returns bigint
language sql
immutable
as $$
  select coalesce(sum(public.deez_pet_normal_raise_cents(pet_no, p_variation)), 0)::bigint
  from generate_series(1, 11) as pet_no;
$$;

create or replace function public.deez_pet_total(p_pet_no integer, p_variation integer)
returns numeric
language sql
immutable
as $$
  select case
    when p_pet_no = 18 and p_variation = 1 then (
      select coalesce(sum(public.deez_pet_row_total(variation) * 1.5), 0)
      from generate_series(1, 5) as variation
    ) * 2
    when p_pet_no = 12 and p_variation = 1 then (
      select coalesce(sum(public.deez_pet_kind_total(pet_no) * 1.25), 0)
      from generate_series(1, 11) as pet_no
    ) * 2
    when p_pet_no between 13 and 17 and p_variation = 1 then public.deez_pet_row_total(p_pet_no - 12) * 1.5
    when p_pet_no between 1 and 11 and p_variation = 6 then public.deez_pet_kind_total(p_pet_no) * 1.25
    else public.deez_pet_normal_total(p_pet_no, p_variation)
  end;
$$;

create or replace function public.deez_pet_merge_cents(p_pet_no integer, p_variation integer)
returns bigint
language sql
immutable
as $$
  select case
    when p_pet_no = 18 and p_variation = 1 then (
      select coalesce(sum((public.deez_pet_row_raise_cents(variation) * 3) / 2), 0)::bigint
      from generate_series(1, 5) as variation
    )
    when p_pet_no = 12 and p_variation = 1 then (
      select coalesce(sum((public.deez_pet_kind_raise_cents(pet_no) * 5) / 4), 0)::bigint
      from generate_series(1, 11) as pet_no
    )
    when p_pet_no between 13 and 17 and p_variation = 1 then (public.deez_pet_row_raise_cents(p_pet_no - 12) * 3) / 4
    when p_pet_no between 1 and 11 and p_variation = 6 then (public.deez_pet_kind_raise_cents(p_pet_no) * 5) / 8
    else 0
  end;
$$;

create or replace function public.deez_pet_raise_cost_cents(p_pet_no integer, p_variation integer)
returns bigint
language sql
immutable
as $$
  select case
    when public.deez_pet_flat_train(p_pet_no, p_variation) then public.deez_pet_merge_cents(p_pet_no, p_variation) * 2
    else public.deez_pet_normal_raise_cents(p_pet_no, p_variation)
  end;
$$;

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
  if public.deez_pet_flat_train(p_pet_no, p_variation) then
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

do $$
declare
  def text;
  fn text;
begin
  foreach fn in array array[
    'public.deez_care_pet(text,text)',
    'public.deez_rebirth_pet()',
    'public.deez_rehatch_pet(text)'
  ]
  loop
    def := pg_get_functiondef(fn::regprocedure);
    def := replace(def, '(raise_row.pet_no = 12 and raise_row.variation = 1)
      or (raise_row.pet_no between 1 and 11 and raise_row.variation = 6)', 'public.deez_pet_flat_train(raise_row.pet_no, raise_row.variation)');
    def := replace(def, 'raise_row.variation = 6 or raise_row.pet_no = 12', 'public.deez_pet_flat_train(raise_row.pet_no, raise_row.variation)');
    def := replace(def, 'Secret and OP pets can only be collected.', 'Secret, OP, and merge pets can only be collected.');
    def := replace(def, 'Secret and OP pets cannot be rehatched.', 'Secret, OP, and merge pets cannot be rehatched.');
    execute def;
  end loop;
end $$;

create or replace function public.deez_merge_row_pet(p_variation integer, p_timestamp_str text)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  me text;
  v_pet integer;
  next_pet integer;
  price bigint;
  curr_balance bigint;
  raise_row public.pet_raises%rowtype;
  txn_id text;
begin
  select username into me from public.profiles where user_id = auth.uid();
  if me is null then
    raise exception 'Sign in to merge pets.' using errcode = '42501';
  end if;
  if p_variation < 1 or p_variation > 5 then
    raise exception 'Choose a variation to merge.';
  end if;

  perform 1 from public.profiles where username = me for update;
  next_pet := 12 + p_variation;

  for v_pet in 1..11 loop
    if not exists (
      select 1 from public.pet_collection
      where username = me and pet_no = v_pet and variation = p_variation and copies > 0
    ) then
      raise exception 'You need one of every pet of that variation to merge.';
    end if;
  end loop;

  price := public.deez_pet_merge_cents(next_pet, 1);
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
    perform public.deez_pet_consume_copy(me, v_pet, p_variation);
  end loop;

  update public.profiles
  set balance_cents = curr_balance - price
  where username = me;

  insert into public.pet_raises (username, pet_no, variation, rebirth_count, luck_bonus, variation_luck)
  values (me, next_pet, 1, 0, 0, array[0, 0, 0, 0, 0]);

  txn_id := 'TXN-PETM-' || substr(md5(random()::text || clock_timestamp()::text), 1, 12);
  insert into public.transactions (id, username, title, category, type, cents_amount, balance_after_cents, date_time)
  values (
    txn_id,
    me,
    'Pet merge · ' || public.deez_pet_label(next_pet) || ' - ' || public.deez_pet_variation_name(next_pet, 1),
    'Debit',
    'DEBIT',
    price,
    curr_balance - price,
    coalesce(nullif(btrim(p_timestamp_str), ''), to_char(timezone('UTC', now()), 'DD Mon YYYY, HH12:MI am "UTC"'))
  );

  return public.deez_pet_state();
end $$;

create or replace function public.deez_merge_king_pet(p_timestamp_str text)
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

  for v_pet in 13..17 loop
    if not exists (
      select 1 from public.pet_collection
      where username = me and pet_no = v_pet and variation = 1 and copies > 0
    ) then
      raise exception 'You need one of every Abygail, Skye, Elysha, Timmy, and Darleya to merge King David.';
    end if;
  end loop;

  price := public.deez_pet_merge_cents(18, 1);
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

  for v_pet in 13..17 loop
    perform public.deez_pet_consume_copy(me, v_pet, 1);
  end loop;

  update public.profiles
  set balance_cents = curr_balance - price
  where username = me;

  insert into public.pet_raises (username, pet_no, variation, rebirth_count, luck_bonus, variation_luck)
  values (me, 18, 1, 0, 0, array[0, 0, 0, 0, 0]);

  txn_id := 'TXN-PETM-' || substr(md5(random()::text || clock_timestamp()::text), 1, 12);
  insert into public.transactions (id, username, title, category, type, cents_amount, balance_after_cents, date_time)
  values (
    txn_id,
    me,
    'Pet merge · King David - King',
    'Debit',
    'DEBIT',
    price,
    curr_balance - price,
    coalesce(nullif(btrim(p_timestamp_str), ''), to_char(timezone('UTC', now()), 'DD Mon YYYY, HH12:MI am "UTC"'))
  );

  return public.deez_pet_state();
end $$;

do $$
begin
  if exists (
    select 1
    from public.pet_collection
    where pet_no between 1 and 11
      and variation = 6
      and copies > 0
      and points = copies * public.deez_pet_kind_total(pet_no) * 1.5
  ) or exists (
    select 1
    from public.pet_raises
    where pet_no between 1 and 11
      and variation = 6
      and points > public.deez_pet_total(pet_no, variation)
  ) then
    update public.pet_collection
    set points = copies * public.deez_pet_total(pet_no, variation)
    where (pet_no between 1 and 11 and variation = 6)
       or (pet_no = 12 and variation = 1);

    update public.pet_raises
    set points = points * 5 / 6
    where (pet_no between 1 and 11 and variation = 6)
       or (pet_no = 12 and variation = 1);

    update public.pet_trade_items
    set points = points * 5 / 6
    where (pet_no between 1 and 11 and variation = 6)
       or (pet_no = 12 and variation = 1);

    update public.pet_trades t
    set points = points * 5 / 6
    where t.status in ('offered', 'accepted')
      and (
        (t.pet_no between 1 and 11 and t.variation = 6)
        or (t.pet_no = 12 and t.variation = 1)
      );

    update public.profiles p
    set pet_care_points = coalesce((
        select r.points from public.pet_raises r where r.username = p.username
      ), 0) + coalesce((
        select sum(c.points) from public.pet_collection c where c.username = p.username
      ), 0)
    where exists (select 1 from public.pet_raises r where r.username = p.username)
       or exists (select 1 from public.pet_collection c where c.username = p.username);
  end if;
end $$;

revoke all on function public.deez_pet_flat_train(integer, integer) from public, anon, authenticated;
revoke all on function public.deez_pet_row_total(integer) from public, anon, authenticated;
revoke all on function public.deez_pet_row_raise_cents(integer) from public, anon, authenticated;
revoke all on function public.deez_merge_row_pet(integer, text) from public, anon;
revoke all on function public.deez_merge_king_pet(text) from public, anon;
grant execute on function public.deez_merge_row_pet(integer, text) to authenticated;
grant execute on function public.deez_merge_king_pet(text) to authenticated;

notify pgrst, 'reload schema';

select json_build_object(
  'zumi_secret', public.deez_pet_total(1, 6),
  'zumi_secret_full', public.deez_pet_raise_cost_cents(1, 6),
  'zumi_secret_merge', public.deez_pet_merge_cents(1, 6),
  'op_total', public.deez_pet_total(12, 1),
  'op_full', public.deez_pet_raise_cost_cents(12, 1),
  'op_merge', public.deez_pet_merge_cents(12, 1),
  'abygail', public.deez_pet_total(13, 1),
  'darleya', public.deez_pet_total(17, 1),
  'timmy', public.deez_pet_total(16, 1),
  'king', public.deez_pet_total(18, 1),
  'king_full', public.deez_pet_raise_cost_cents(18, 1),
  'king_merge', public.deez_pet_merge_cents(18, 1),
  'allowed_king', public.deez_pet_allowed(18, 1),
  'care_flat', pg_get_functiondef('public.deez_care_pet(text,text)'::regprocedure) like '%deez_pet_flat_train%'
)::text as result;
