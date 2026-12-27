-- Luna is pet 11. OP Brimstone moves from pet 11 to pet 12.
-- Existing OP raises, collections, and trades move with Brimstone.

do $$
declare
  rec record;
begin
  for rec in
    select c.conrelid::regclass as tbl, c.conname
    from pg_constraint c
    where c.conrelid in (
      'public.pet_raises'::regclass,
      'public.pet_collection'::regclass,
      'public.pet_trades'::regclass,
      'public.pet_trade_items'::regclass,
      'public.pet_collection_claims'::regclass
    )
      and c.contype = 'c'
      and (
        pg_get_constraintdef(c.oid) ilike '%pet_no%'
        or pg_get_constraintdef(c.oid) ilike '%variation%'
      )
  loop
    execute format('alter table %s drop constraint %I', rec.tbl, rec.conname);
  end loop;
end $$;

do $$
begin
  if public.deez_pet_label(11) is distinct from 'Luna' then
    update public.pet_raises set pet_no = 12 where pet_no = 11;
    update public.pet_collection set pet_no = 12 where pet_no = 11;
    update public.pet_trades set pet_no = 12 where pet_no = 11;
    update public.pet_trade_items set pet_no = 12 where pet_no = 11;
  end if;
end $$;

alter table public.pet_raises
  add constraint pet_raises_pet_no_check check (pet_no between 1 and 12);
alter table public.pet_raises
  add constraint pet_raises_variation_check check (
    (pet_no between 1 and 11 and variation between 1 and 6)
    or (pet_no = 12 and variation = 1)
  );

alter table public.pet_collection
  add constraint pet_collection_pet_no_check check (pet_no between 1 and 12);
alter table public.pet_collection
  add constraint pet_collection_variation_check check (
    (pet_no between 1 and 11 and variation between 1 and 6)
    or (pet_no = 12 and variation = 1)
  );

alter table public.pet_trades
  add constraint pet_trades_pet_no_check check (pet_no between 1 and 12);
alter table public.pet_trades
  add constraint pet_trades_variation_check check (
    (pet_no between 1 and 11 and variation between 1 and 6)
    or (pet_no = 12 and variation = 1)
  );

alter table public.pet_trade_items
  add constraint pet_trade_items_pet_no_check check (pet_no between 1 and 12);
alter table public.pet_trade_items
  add constraint pet_trade_items_variation_check check (
    (pet_no between 1 and 11 and variation between 1 and 6)
    or (pet_no = 12 and variation = 1)
  );

alter table public.pet_collection_claims
  add constraint pet_collection_claims_pet_no_check check (pet_no between 1 and 11);

create or replace function public.deez_pet_allowed(p_pet_no integer, p_variation integer)
returns boolean
language sql
immutable
as $$
  select (p_pet_no between 1 and 11 and p_variation between 1 and 6)
      or (p_pet_no = 12 and p_variation = 1);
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
    else public.deez_variation_label(p_variation)
  end;
$$;

create or replace function public.deez_pet_normal_total(p_pet_no integer, p_variation integer)
returns numeric
language sql
immutable
as $$
  select case
    when p_pet_no = 11 and p_variation = 1 then 200
    when p_pet_no = 11 and p_variation = 2 then 220
    when p_pet_no = 11 and p_variation = 3 then 240
    when p_pet_no = 11 and p_variation = 4 then 260
    when p_pet_no = 11 and p_variation = 5 then 300
    when ((greatest(p_pet_no, 1) - 1) * 5 + (greatest(least(p_variation, 5), 1) - 1)) <= 0 then 1
    else ((greatest(p_pet_no, 1) - 1) * 5 + (greatest(least(p_variation, 5), 1) - 1)) * 3
  end::numeric;
$$;

create or replace function public.deez_pet_all_total()
returns numeric
language sql
immutable
as $$
  select coalesce(sum(public.deez_pet_kind_total(pet_no)), 0)
  from generate_series(1, 11) as pet_no;
$$;

create or replace function public.deez_pet_total(p_pet_no integer, p_variation integer)
returns numeric
language sql
immutable
as $$
  select case
    when p_pet_no = 12 and p_variation = 1 then public.deez_pet_all_total() * 2
    when p_pet_no between 1 and 11 and p_variation = 6 then public.deez_pet_kind_total(p_pet_no) * 1.5
    else public.deez_pet_normal_total(p_pet_no, p_variation)
  end;
$$;

create or replace function public.deez_pet_all_raise_cents()
returns bigint
language sql
immutable
as $$
  select coalesce(sum(public.deez_pet_kind_raise_cents(pet_no)), 0)::bigint
  from generate_series(1, 11) as pet_no;
$$;

create or replace function public.deez_pet_merge_cents(p_pet_no integer, p_variation integer)
returns bigint
language sql
immutable
as $$
  select case
    when p_pet_no = 12 and p_variation = 1 then public.deez_pet_all_raise_cents()
    when p_pet_no between 1 and 11 and p_variation = 6 then public.deez_pet_kind_raise_cents(p_pet_no) / 2
    else 0
  end;
$$;

create or replace function public.deez_pet_raise_cost_cents(p_pet_no integer, p_variation integer)
returns bigint
language sql
immutable
as $$
  select case
    when p_pet_no = 12 and p_variation = 1 then public.deez_pet_merge_cents(12, 1) * 2
    when p_pet_no between 1 and 11 and p_variation = 6 then public.deez_pet_merge_cents(p_pet_no, 6) * 2
    else public.deez_pet_normal_raise_cents(p_pet_no, p_variation)
  end;
$$;

create or replace function public.deez_pet_roll_pet()
returns integer
language sql
volatile
as $$
  select public.deez_pet_weighted_roll(array[1599, 1400, 1300, 1200, 1100, 1000, 800, 700, 500, 400, 1]);
$$;

create or replace function public.deez_pet_rebirth_weights(p_pet_no integer, p_variation integer, p_luck integer)
returns numeric[]
language plpgsql
immutable
as $$
declare
  weights numeric[];
  luck numeric := greatest(coalesce(p_luck, 0), 0);
  next_index integer;
  current_index integer;
  prev_index integer;
  half numeric;
  from_prev numeric;
  from_curr numeric;
  short numeric;
begin
  weights := case p_variation
    when 1 then array[50, 34, 10, 4, 2, 0]::numeric[]
    when 2 then array[28, 36, 22, 10, 4, 0]::numeric[]
    when 3 then array[16, 28, 24, 22, 10, 0]::numeric[]
    when 4 then array[10, 16, 28, 24, 22, 0]::numeric[]
    else case when p_pet_no >= 11 then array[6, 10, 16, 28, 40, 0]::numeric[] else array[6, 10, 16, 28, 30, 10]::numeric[] end
  end;
  next_index := case
    when p_variation < 5 then p_variation + 1
    when p_pet_no < 11 then 6
    else 0
  end;
  if luck <= 0 or next_index = 0 then
    return weights;
  end if;
  current_index := greatest(p_variation, 1);
  if p_variation <= 1 then
    luck := least(luck, weights[current_index]);
    weights[current_index] := weights[current_index] - luck;
    weights[next_index] := weights[next_index] + luck;
    return weights;
  end if;
  prev_index := current_index - 1;
  half := luck / 2.0;
  from_prev := least(half, weights[prev_index]);
  from_curr := least(half, weights[current_index]);
  short := luck - from_prev - from_curr;
  if short > 0 then
    from_prev := from_prev + least(short, weights[prev_index] - from_prev);
    short := luck - from_prev - from_curr;
    from_curr := from_curr + least(short, weights[current_index] - from_curr);
  end if;
  weights[prev_index] := weights[prev_index] - from_prev;
  weights[current_index] := weights[current_index] - from_curr;
  weights[next_index] := weights[next_index] + from_prev + from_curr;
  return weights;
end $$;

do $$
declare
  def text;
  fn text;
begin
  foreach fn in array array[
    'public.deez_pet_click_cents(integer,integer,integer)',
    'public.deez_care_pet(text,text)',
    'public.deez_rebirth_pet()',
    'public.deez_rehatch_pet(text)',
    'public.deez_merge_secret_pet(integer,text)',
    'public.deez_claim_pet_collection(integer,text)',
    'public.deez_sell_pet(integer,integer,boolean,text,integer)'
  ]
  loop
    if to_regprocedure(fn) is null then
      continue;
    end if;
    def := pg_get_functiondef(fn::regprocedure);
    def := replace(def, 'p_pet_no = 11 and p_variation = 1', 'p_pet_no = 12 and p_variation = 1');
    def := replace(def, 'raise_row.pet_no = 11 and raise_row.variation = 1', 'raise_row.pet_no = 12 and raise_row.variation = 1');
    def := replace(def, 'raise_row.pet_no = 11', 'raise_row.pet_no = 12');
    def := replace(def, 'p_pet_no between 1 and 10 and p_variation = 6', 'p_pet_no between 1 and 11 and p_variation = 6');
    def := replace(def, 'raise_row.pet_no between 1 and 10 and raise_row.variation = 6', 'raise_row.pet_no between 1 and 11 and raise_row.variation = 6');
    def := replace(def, 'raise_row.pet_no < 10', 'raise_row.pet_no < 11');
    def := replace(def, 'p_pet_no > 10', 'p_pet_no > 11');
    def := replace(def, 'p_pet_no < 1 or p_pet_no > 10 or p_variation < 1 or p_variation > 5', 'not public.deez_pet_allowed(p_pet_no, p_variation)');
    def := replace(def, 'prize := (p_pet_no * 1000000)::bigint;', 'prize := case when p_pet_no = 11 then 20000000 else (p_pet_no * 1000000)::bigint end;');
    execute def;
  end loop;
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

  for v_pet in 1..11 loop
    if not exists (
      select 1 from public.pet_collection
      where username = me and pet_no = v_pet and variation = 3 and copies > 0
    ) then
      raise exception 'You need one of every Violet pet to merge OP Brimstone.';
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
    perform public.deez_pet_consume_copy(me, v_pet, 3);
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

select json_build_object(
  'luna_label', public.deez_pet_label(11),
  'op_label', public.deez_pet_label(12),
  'luna_nature', public.deez_pet_total(11, 1),
  'luna_volt', public.deez_pet_total(11, 5),
  'luna_secret', public.deez_pet_total(11, 6),
  'luna_nature_raise', public.deez_pet_raise_cost_cents(11, 1),
  'luna_volt_raise', public.deez_pet_raise_cost_cents(11, 5),
  'op_allowed', public.deez_pet_allowed(12, 1),
  'luna_secret_allowed', public.deez_pet_allowed(11, 6),
  'luna_nature_allowed', public.deez_pet_allowed(11, 1),
  'op_merge', public.deez_pet_merge_cents(12, 1)
)::text as result;
