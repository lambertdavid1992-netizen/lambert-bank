-- Individual pet cards with daily growth.
-- Each row of pet_acquisitions is one card. The server alone owns its birth time, growth and value;
-- clients only ever send card ids. pet_collection stays as the per-kind summary of those cards.
-- Safe to run again.

begin;

-- ---------- Rules ----------

-- The cards one merge uses.
create or replace function public.deez_pet_recipe(p_pet_no integer, p_variation integer)
returns table (pet_no integer, variation integer)
language sql immutable set search_path = '' as $$
  select p_pet_no, v from generate_series(1, 5) v where p_pet_no between 1 and 11 and p_variation = 6
  union all select p, 6 from generate_series(1, 11) p where p_pet_no = 12 and p_variation = 1
  union all select p, p_pet_no - 12 from generate_series(1, 11) p where p_pet_no between 13 and 17 and p_variation = 1
  union all select p, 1 from generate_series(13, 17) p where p_pet_no = 18 and p_variation = 1;
$$;

-- Base value and multiplier of the cards that go into a merge.
create or replace function public.deez_pet_parts_cents(p_pet_no integer, p_variation integer)
returns bigint language sql immutable set search_path = '' as $$
  select coalesce(sum(public.deez_pet_raise_cost_cents(r.pet_no, r.variation)), 0)::bigint
  from public.deez_pet_recipe(p_pet_no, p_variation) r;
$$;

create or replace function public.deez_pet_parts_points(p_pet_no integer, p_variation integer)
returns numeric language sql immutable set search_path = '' as $$
  select coalesce(sum(public.deez_pet_total(r.pet_no, r.variation)), 0)
  from public.deez_pet_recipe(p_pet_no, p_variation) r;
$$;

-- Merging is free. Raising costs exactly the value it adds.
create or replace function public.deez_pet_train_cents(p_pet_no integer, p_variation integer)
returns bigint language sql immutable set search_path = '' as $$
  select public.deez_pet_raise_cost_cents(p_pet_no, p_variation) - public.deez_pet_parts_cents(p_pet_no, p_variation);
$$;

create or replace function public.deez_pet_growth_rate(p_pet_no integer, p_variation integer)
returns numeric language sql immutable set search_path = '' as $$
  select case
    when p_pet_no in (12, 18) then 2.0
    when p_pet_no between 13 and 17 then 1.5
    when p_variation = 6 then 1.25
    else 1.0 end;
$$;

create or replace function public.deez_pet_days(p_born timestamptz)
returns integer language sql stable set search_path = '' as $$
  select greatest(0, floor(extract(epoch from (now() - p_born)) / 86400))::integer;
$$;

-- Multipliers keep 5 decimals; cents keep 3, which is 5 decimals of a dollar.
create or replace function public.deez_pet_grown(p_base numeric, p_rate numeric, p_days integer, p_places integer)
returns numeric language sql immutable set search_path = '' as $$
  select round(p_base * p_rate * p_days / 365.0, p_places);
$$;

create or replace function public.deez_pet_click_points(p_pet_no integer, p_variation integer, p_age integer)
returns numeric language sql immutable set search_path = '' as $$
  select (public.deez_pet_total(p_pet_no, p_variation) - public.deez_pet_parts_points(p_pet_no, p_variation))
    * (greatest(coalesce(p_age, 0), 0) + 1) / 1852.0;
$$;

create or replace function public.deez_pet_progress_points(p_pet_no integer, p_variation integer, p_age integer, p_clicks integer, p_ready boolean)
returns numeric language sql immutable set search_path = '' as $$
  select case when p_ready then public.deez_pet_total(p_pet_no, p_variation)
  else round(s.parts + (public.deez_pet_total(p_pet_no, p_variation) - s.parts) * (
    coalesce((select sum(public.deez_pet_care_needed(a) * 4 * (a + 1)) from generate_series(0, p_age - 1) a), 0)
    + p_clicks * (p_age + 1)
  ) / 1852.0, 5) end
  from (select public.deez_pet_parts_points(p_pet_no, p_variation) as parts) s;
$$;

do $$
declare
  d text := pg_get_functiondef('public.deez_pet_click_cents(integer,integer,integer)'::regprocedure);
begin
  if position('deez_pet_train_cents' in d) = 0 then
    d := regexp_replace(d, 'old_each := public\.deez_pet_merge_cents\(p_pet_no, p_variation\) / 200;\s*paid := old_each \* 200;',
      'paid := public.deez_pet_train_cents(p_pet_no, p_variation);');
    if position('deez_pet_train_cents' in d) = 0 then raise exception 'Could not update care prices.'; end if;
    execute d;
  end if;
  d := pg_get_functiondef('public.deez_care_pet(text,text)'::regprocedure);
  if position('p_action is null' in d) = 0 then
    execute replace(d, 'if p_action not in', 'if p_action is null or p_action not in');
  end if;
end $$;

-- ---------- Storage ----------

lock table public.pet_collection, public.pet_raises, public.pet_acquisitions, public.pet_trades in share row exclusive mode;

alter table public.pet_acquisitions
  add column if not exists born_at timestamptz,
  add column if not exists base_points numeric,
  add column if not exists base_cents bigint,
  add column if not exists growth_rate numeric,
  add column if not exists carried_points numeric not null default 0,
  add column if not exists carried_cents numeric not null default 0,
  add column if not exists synced_days integer not null default 0;

alter table public.pet_raises
  add column if not exists carried_points numeric not null default 0,
  add column if not exists carried_cents numeric not null default 0;

alter table public.pet_trade_items add column if not exists cards jsonb;

update public.pet_acquisitions set acquired_at = now() where not isfinite(acquired_at);
update public.pet_acquisitions
set born_at = acquired_at,
    base_points = public.deez_pet_total(pet_no, variation),
    base_cents = public.deez_pet_raise_cost_cents(pet_no, variation),
    growth_rate = public.deez_pet_growth_rate(pet_no, variation)
where born_at is null;

alter table public.pet_acquisitions
  alter column born_at set default now(),
  alter column born_at set not null,
  alter column base_points set not null,
  alter column base_cents set not null,
  alter column growth_rate set not null;

create index if not exists pet_acquisitions_live_idx on public.pet_acquisitions (username, pet_no, variation) where removed_at is null;
create index if not exists pet_acquisitions_trade_idx on public.pet_acquisitions (trade_id) where trade_id is not null;

create or replace function public.deez_pet_card_defaults()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.base_points := public.deez_pet_total(new.pet_no, new.variation);
  new.base_cents := public.deez_pet_raise_cost_cents(new.pet_no, new.variation);
  new.growth_rate := public.deez_pet_growth_rate(new.pet_no, new.variation);
  return new;
end $$;
drop trigger if exists pet_card_defaults on public.pet_acquisitions;
create trigger pet_card_defaults before insert on public.pet_acquisitions
for each row execute function public.deez_pet_card_defaults();

-- ---------- Card maths ----------

create or replace function public.deez_pet_card_points(c public.pet_acquisitions)
returns numeric language sql stable set search_path = '' as $$
  select c.base_points + c.carried_points + public.deez_pet_grown(c.base_points, c.growth_rate, public.deez_pet_days(c.born_at), 5);
$$;

create or replace function public.deez_pet_card_cents(c public.pet_acquisitions)
returns numeric language sql stable set search_path = '' as $$
  select c.base_cents + c.carried_cents + public.deez_pet_grown(c.base_cents, c.growth_rate, public.deez_pet_days(c.born_at), 3);
$$;

create or replace function public.deez_pet_card_json(c public.pet_acquisitions)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', c.id, 'nickname', coalesce(c.nickname, ''), 'days', d.days,
    'base_points', c.base_points, 'carried_points', c.carried_points, 'grown_points', g.p,
    'points', c.base_points + c.carried_points + g.p,
    'base_cents', c.base_cents, 'carried_cents', c.carried_cents, 'grown_cents', g.v,
    'cents', c.base_cents + c.carried_cents + g.v)
  from (select public.deez_pet_days(c.born_at) as days) d
  cross join lateral (select public.deez_pet_grown(c.base_points, c.growth_rate, d.days, 5) as p,
                             public.deez_pet_grown(c.base_cents, c.growth_rate, d.days, 3) as v) g;
$$;

-- Rebuilds the summary and the profile multiplier from the cards. Callers hold the profile lock
-- and have settled earnings first.
create or replace function public.deez_pet_sync(p_username text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  total numeric;
begin
  perform set_config('deez.pet_sync', '1', true);
  update public.pet_acquisitions set synced_days = public.deez_pet_days(born_at)
  where username = p_username and removed_at is null and synced_days <> public.deez_pet_days(born_at);

  delete from public.pet_collection c
  where c.username = p_username and not exists (
    select 1 from public.pet_acquisitions a
    where a.username = p_username and a.pet_no = c.pet_no and a.variation = c.variation and a.removed_at is null);

  insert into public.pet_collection as c (username, pet_no, variation, copies, points)
  select p_username, a.pet_no, a.variation, count(*), sum(public.deez_pet_card_points(a))
  from public.pet_acquisitions a
  where a.username = p_username and a.removed_at is null
  group by a.pet_no, a.variation
  on conflict (username, pet_no, variation) do update
    set copies = excluded.copies, points = excluded.points
    where (c.copies, c.points) is distinct from (excluded.copies, excluded.points);
  perform set_config('deez.pet_sync', '', true);

  select coalesce((select sum(points) from public.pet_collection where username = p_username), 0)
       + coalesce((select points from public.pet_raises where username = p_username), 0) into total;
  update public.profiles set pet_care_points = total
  where username = p_username and pet_care_points is distinct from total;
end $$;

create or replace function public.deez_pet_settle(p_username text)
returns void language plpgsql security definer set search_path = 'public' as $$
declare
  started timestamptz;
  bonus bigint;
  secs bigint;
  points numeric;
  pending numeric;
  checkpoint bigint;
begin
  select membership_started_at, coalesce(membership_bonus_seconds, 0),
         coalesce(pet_care_points, 0), coalesce(pet_pending_cents, 0), coalesce(pet_checkpoint_seconds, 0)
    into started, bonus, points, pending, checkpoint
  from public.profiles
  where username = p_username
  for update;
  if not found then
    raise exception 'Profile not found.';
  end if;
  secs := public.deez_membership_seconds(started, bonus);
  pending := pending + greatest(0, secs - checkpoint) * 0.2 * points;
  update public.profiles
  set pet_pending_cents = pending,
      pet_checkpoint_seconds = secs
  where username = p_username;

  if exists (select 1 from public.pet_acquisitions a
             where a.username = p_username and a.removed_at is null and a.synced_days <> public.deez_pet_days(a.born_at)) then
    perform public.deez_pet_sync(p_username);
  end if;
end $$;

create or replace function public.deez_pet_grow_all()
returns void language plpgsql security definer set search_path = '' as $$
declare
  who text;
begin
  for who in
    select distinct a.username from public.pet_acquisitions a
    where a.removed_at is null and a.synced_days <> public.deez_pet_days(a.born_at)
      and exists (select 1 from public.profiles p where p.username = a.username)
    order by 1
  loop
    perform public.deez_pet_settle(who);
  end loop;
end $$;

-- Locks the caller's profile and settles earnings.
create or replace function public.deez_pet_actor()
returns text language plpgsql security definer set search_path = '' as $$
declare
  me text;
begin
  select username into me from public.profiles where user_id = (select auth.uid()) for update;
  if me is null then
    raise exception 'Sign in to use your pets.' using errcode = '42501';
  end if;
  perform public.deez_pet_settle(me);
  return me;
end $$;

-- Every id must be a distinct card the caller holds right now.
create or replace function public.deez_pet_check_cards(p_username text, p_cards bigint[])
returns void language plpgsql security definer set search_path = '' as $$
declare
  n integer := coalesce(cardinality(p_cards), 0);
begin
  if n < 1 then raise exception 'Choose at least one pet.'; end if;
  if n > 1000 then raise exception 'Choose up to 1,000 pets at a time.'; end if;
  if (select count(distinct x) from unnest(p_cards) x) <> n then
    raise exception 'Each pet can only be chosen once.';
  end if;
  perform 1 from public.pet_acquisitions a
  where a.id = any(p_cards) and a.username = p_username and a.removed_at is null
  order by a.id for update;
  if (select count(*) from public.pet_acquisitions a
      where a.id = any(p_cards) and a.username = p_username and a.removed_at is null) <> n then
    raise exception 'That pet is no longer in your collection.';
  end if;
end $$;

-- ---------- Raising ----------

create or replace function public.deez_snap_pet_points()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  target numeric := public.deez_pet_progress_points(new.pet_no, new.variation, new.age,
    new.water + new.feed + new.play + new.train, coalesce(new.ready, false)) + new.carried_points;
begin
  if tg_op = 'INSERT' then
    new.points := target;
    return new;
  end if;
  if new.points is distinct from target then
    perform public.deez_pet_settle(new.username);
    update public.profiles
    set pet_care_points = greatest(0, coalesce(pet_care_points, 0) + (target - coalesce(new.points, 0)))
    where username = new.username;
    new.points := target;
  end if;
  return new;
end $$;
drop trigger if exists pet_raises_snap_points on public.pet_raises;
create trigger pet_raises_snap_points before insert or update on public.pet_raises
for each row execute function public.deez_snap_pet_points();

-- Value of a pet being raised: the cards inside it plus the care paid so far.
create or replace function public.deez_pet_raise_cents(r public.pet_raises)
returns numeric language plpgsql stable set search_path = '' as $$
declare
  done integer := public.deez_pet_care_clicks_before(r.age) * 4 + r.water + r.feed + r.play + r.train;
  paid numeric := 0;
  before_n integer := public.deez_pet_care_clicks_before(r.age);
  n integer;
  price bigint;
  total bigint;
begin
  if r.ready then
    return public.deez_pet_raise_cost_cents(r.pet_no, r.variation) + r.carried_cents;
  end if;
  if public.deez_pet_flat_train(r.pet_no, r.variation) then
    total := public.deez_pet_train_cents(r.pet_no, r.variation);
    return public.deez_pet_parts_cents(r.pet_no, r.variation) + r.carried_cents
      + (total / 240) * done + least(done, total % 240);
  end if;
  for n in 1..least(60, before_n + 8) loop
    price := public.deez_pet_click_cents(r.pet_no, r.variation, n);
    if n <= before_n then paid := paid + price * 4;
    else paid := paid + price * ((r.water >= n - before_n)::int + (r.feed >= n - before_n)::int
      + (r.play >= n - before_n)::int + (r.train >= n - before_n)::int);
    end if;
  end loop;
  return paid;
end $$;

-- Direct edits to pet_collection (admin scripts) still keep one card per copy.
create or replace function public.deez_track_pet_acquisition()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  owner_name text;
  v_pet integer;
  v_variation integer;
  delta integer;
begin
  if current_setting('deez.pet_sync', true) = '1' then return null; end if;
  if tg_op = 'DELETE' then
    owner_name := old.username; v_pet := old.pet_no; v_variation := old.variation; delta := -old.copies;
  else
    owner_name := new.username; v_pet := new.pet_no; v_variation := new.variation;
    delta := new.copies - case when tg_op = 'UPDATE' then old.copies else 0 end;
  end if;
  if delta < 0 then
    update public.pet_acquisitions set removed_at = clock_timestamp()
    where id in (select a.id from public.pet_acquisitions a
      where a.username = owner_name and a.pet_no = v_pet and a.variation = v_variation and a.removed_at is null
      order by a.acquired_at desc, a.id desc limit -delta);
  elsif delta > 0 then
    insert into public.pet_acquisitions (username, pet_no, variation)
    select owner_name, v_pet, v_variation from generate_series(1, delta);
  end if;
  return null;
end $$;

create or replace function public.deez_commit_pet()
returns json language plpgsql security definer set search_path = '' as $$
declare
  me text := public.deez_pet_actor();
  r public.pet_raises%rowtype;
begin
  select * into r from public.pet_raises where username = me for update;
  if not found or not r.ready then
    raise exception 'Raise this pet through Apocalyptic before collecting it.';
  end if;
  insert into public.pet_acquisitions (username, pet_no, variation, nickname, carried_points, carried_cents)
  values (me, r.pet_no, r.variation, r.nickname, r.carried_points, r.carried_cents);
  delete from public.pet_raises where username = me;
  update public.profiles set pet_rehatch_count = 0 where username = me;
  perform public.deez_pet_sync(me);
  return public.deez_pet_state();
end $$;

-- ---------- Merging ----------

create or replace function public.deez_merge_pet_cards(p_pet_no integer, p_variation integer, p_cards bigint[])
returns json language plpgsql security definer set search_path = '' as $$
declare
  me text := public.deez_pet_actor();
  r public.pet_raises%rowtype;
  needed integer;
  kept_points numeric;
  kept_cents numeric;
begin
  select count(*) into needed from public.deez_pet_recipe(p_pet_no, p_variation);
  if needed = 0 then raise exception 'Choose a pet to merge.'; end if;
  perform public.deez_pet_check_cards(me, p_cards);
  if cardinality(p_cards) <> needed or exists (
    select 1 from public.deez_pet_recipe(p_pet_no, p_variation) x
    where not exists (select 1 from public.pet_acquisitions a
      where a.id = any(p_cards) and a.pet_no = x.pet_no and a.variation = x.variation)
  ) then
    raise exception 'Choose one of every pet this merge needs.';
  end if;

  select * into r from public.pet_raises where username = me for update;
  if found then
    if public.deez_pet_flat_train(r.pet_no, r.variation) then
      raise exception 'Finish raising and collect your current merged pet first.';
    end if;
    delete from public.pet_raises where username = me;
  end if;

  select sum(public.deez_pet_card_points(a) - a.base_points), sum(public.deez_pet_card_cents(a) - a.base_cents)
    into kept_points, kept_cents
  from public.pet_acquisitions a where a.id = any(p_cards);

  update public.pet_acquisitions set removed_at = clock_timestamp(), trade_id = null where id = any(p_cards);
  insert into public.pet_raises (username, pet_no, variation, rebirth_count, luck_bonus, variation_luck, carried_points, carried_cents)
  values (me, p_pet_no, p_variation, 0, 0, array[0, 0, 0, 0, 0], kept_points, kept_cents);
  perform public.deez_pet_sync(me);
  return public.deez_pet_state();
end $$;

-- ---------- Selling ----------

create or replace function public.deez_sell_pet_cards(p_cards bigint[], p_timestamp_str text)
returns json language plpgsql security definer set search_path = '' as $$
declare
  me text := public.deez_pet_actor();
  payout bigint;
  bal bigint;
  label text;
begin
  perform public.deez_pet_check_cards(me, p_cards);
  select round(sum(public.deez_pet_card_cents(a)))::bigint,
         case when count(*) = 1 then min(public.deez_pet_label(a.pet_no) || ' - ' || public.deez_pet_variation_name(a.pet_no, a.variation))
              else count(*) || ' pets' end
    into payout, label
  from public.pet_acquisitions a where a.id = any(p_cards);
  select coalesce(balance_cents, 0) into bal from public.profiles where username = me;
  if bal > 9007199254740991 - payout then raise exception 'Your wallet cannot hold that sale.'; end if;

  update public.pet_acquisitions set removed_at = clock_timestamp(), trade_id = null where id = any(p_cards);
  update public.profiles set balance_cents = bal + payout where username = me;
  perform public.deez_pet_sync(me);

  insert into public.transactions (id, username, title, category, type, cents_amount, balance_after_cents, date_time)
  values ('TXN-PETS-' || substr(md5(random()::text || clock_timestamp()::text), 1, 12), me, 'Pet sale · ' || label,
    'Credit', 'CREDIT', payout, bal + payout,
    coalesce(nullif(left(btrim(p_timestamp_str), 60), ''), to_char(timezone('UTC', now()), 'DD Mon YYYY, HH12:MI am "UTC"')));
  return public.deez_pet_state();
end $$;

-- ---------- Trading ----------

drop trigger if exists pet_trade_items_hold_names on public.pet_trade_items;
drop trigger if exists pet_trades_settle_names on public.pet_trades;
drop function if exists public.deez_hold_trade_names();
drop function if exists public.deez_settle_trade_names();

-- Make sure every open trade from before this change holds real cards.
insert into public.pet_trade_items (trade_id, pet_no, variation, copies, points)
select t.id, t.pet_no, t.variation, 1, t.points from public.pet_trades t
where t.status in ('offered', 'accepted') and not exists (select 1 from public.pet_trade_items i where i.trade_id = t.id);

insert into public.pet_acquisitions (username, pet_no, variation, acquired_at, born_at, removed_at, trade_id, nickname)
select t.sender_username, i.pet_no, i.variation, t.created_at, t.created_at, t.created_at, t.id, i.nicknames[g]
from public.pet_trades t
join public.pet_trade_items i on i.trade_id = t.id
cross join lateral (select count(*)::int as have from public.pet_acquisitions a
  where a.trade_id = t.id and a.pet_no = i.pet_no and a.variation = i.variation and a.removed_at is not null) h
cross join lateral generate_series(h.have + 1, i.copies) g
where t.status in ('offered', 'accepted');

create or replace function public.deez_offer_pet_trade_cards(p_recipient text, p_cards bigint[], p_cents bigint, p_room_id uuid default null)
returns json language plpgsql security definer set search_path = '' as $$
declare
  me text := public.deez_pet_actor();
  them text;
  tid text := 'PT-' || substr(md5(random()::text || clock_timestamp()::text), 1, 16);
  first_card public.pet_acquisitions%rowtype;
  body text;
begin
  if p_room_id is not null then
    if not exists (select 1 from public.rooms where id = p_room_id) then
      raise exception 'That social room could not be found.';
    end if;
  else
    them := public.deez_member(p_recipient);
    if them is null then raise exception 'That member could not be found.'; end if;
    if lower(them) = lower(me) then raise exception 'You cannot trade a pet with yourself.'; end if;
  end if;
  if coalesce(p_cents, 0) < 1 or p_cents > 9007199254740991 then raise exception 'Please enter a valid amount.'; end if;
  perform public.deez_pet_check_cards(me, p_cards);

  select * into first_card from public.pet_acquisitions a where a.id = any(p_cards) order by a.pet_no, a.variation, a.id limit 1;
  insert into public.pet_trades (id, sender_username, recipient_username, room_id, pet_no, variation, points, cents, status)
  values (tid, me, them, p_room_id, first_card.pet_no, first_card.variation, public.deez_pet_card_points(first_card), p_cents, 'offered');

  insert into public.pet_trade_items (trade_id, pet_no, variation, copies, points, nicknames, cards)
  select tid, a.pet_no, a.variation, count(*), sum(public.deez_pet_card_points(a)),
    coalesce(array_agg(a.nickname order by a.born_at, a.id) filter (where a.nickname is not null), '{}'),
    jsonb_agg(public.deez_pet_card_json(a) order by a.born_at, a.id)
  from public.pet_acquisitions a where a.id = any(p_cards) group by a.pet_no, a.variation;

  update public.pet_acquisitions set removed_at = clock_timestamp(), trade_id = tid where id = any(p_cards);
  perform public.deez_pet_sync(me);

  body := 'DEEZPETTRADE|' || tid || '|' || first_card.pet_no || '|' || first_card.variation || '|' || p_cents || '|' ||
    case when cardinality(p_cards) = 1
      then public.deez_pet_label(first_card.pet_no) || ' - ' || public.deez_pet_variation_name(first_card.pet_no, first_card.variation)
      else cardinality(p_cards) || ' pets' end;
  if p_room_id is not null then
    insert into public.messages (room_id, sender_username, content, is_read, reactions) values (p_room_id, me, body, false, '{}');
  else
    insert into public.messages (sender_username, recipient_username, content, is_read, reactions) values (me, them, body, false, '{}');
  end if;
  return json_build_object('trade_id', tid, 'recipient', coalesce(them, ''), 'state', public.deez_pet_state());
end $$;

-- Hands a trade's cards to their owner. Birth time and growth travel with each card.
create or replace function public.deez_pet_release_trade(p_id text, p_to text, p_moved boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.pet_trade_items i set cards = s.cards
  from (select a.pet_no, a.variation, jsonb_agg(public.deez_pet_card_json(a) order by a.born_at, a.id) as cards
        from public.pet_acquisitions a where a.trade_id = p_id and a.removed_at is not null group by 1, 2) s
  where i.trade_id = p_id and i.pet_no = s.pet_no and i.variation = s.variation;
  update public.pet_acquisitions
  set username = p_to, removed_at = null, trade_id = null, synced_days = 0,
      acquired_at = case when p_moved then clock_timestamp() else acquired_at end
  where trade_id = p_id and removed_at is not null;
  perform public.deez_pet_sync(p_to);
end $$;

create or replace function public.deez_cancel_pet_trade(p_id text)
returns json language plpgsql security definer set search_path = '' as $$
declare
  me text;
  trade public.pet_trades%rowtype;
begin
  select username into me from public.profiles where user_id = (select auth.uid());
  if me is null then raise exception 'Sign in to cancel a pet trade.' using errcode = '42501'; end if;
  select * into trade from public.pet_trades where id = p_id for update;
  if not found then raise exception 'That pet trade could not be found.'; end if;
  if lower(trade.sender_username) <> lower(me)
     and (trade.recipient_username is null or lower(trade.recipient_username) <> lower(me)) then
    raise exception 'That pet trade is not yours.';
  end if;
  if trade.status <> 'offered' then raise exception 'That pet trade can no longer be cancelled.'; end if;
  perform public.deez_pet_settle(trade.sender_username);
  perform public.deez_pet_release_trade(trade.id, trade.sender_username, false);
  update public.pet_trades set status = 'cancelled' where id = trade.id;
  if lower(me) = lower(trade.sender_username) then return public.deez_pet_state(); end if;
  return public.deez_pet_trade_json(trade.id);
end $$;

create or replace function public.deez_open_pet_trade(p_id text)
returns json language plpgsql security definer set search_path = '' as $$
declare
  me text;
  trade public.pet_trades%rowtype;
begin
  select username into me from public.profiles where user_id = (select auth.uid());
  if me is null then raise exception 'Sign in to open a pet trade.' using errcode = '42501'; end if;
  select * into trade from public.pet_trades where id = p_id for update;
  if not found then raise exception 'That pet trade could not be found.'; end if;
  if trade.recipient_username is null or lower(trade.recipient_username) <> lower(me) then
    raise exception 'Only the person who accepted this pet can open it.';
  end if;
  if trade.status <> 'accepted' then raise exception 'Accept this pet trade before opening it.'; end if;
  perform public.deez_pet_settle(me);
  perform public.deez_pet_release_trade(trade.id, me, true);
  update public.pet_trades set status = 'opened' where id = trade.id;
  return public.deez_pet_state();
end $$;

create or replace function public.deez_pet_trade_json(p_id text)
returns json language sql stable security definer set search_path = '' as $$
  select json_build_object(
    'id', t.id, 'sender', t.sender_username, 'recipient', coalesce(t.recipient_username, ''),
    'room_id', t.room_id, 'pet_no', t.pet_no, 'variation', t.variation, 'points', t.points,
    'cents', t.cents, 'status', t.status,
    'pet_name', public.deez_pet_label(t.pet_no),
    'variation_name', public.deez_pet_variation_name(t.pet_no, t.variation),
    'items', coalesce((
      select json_agg(json_build_object(
        'pet_no', i.pet_no, 'variation', i.variation, 'copies', i.copies, 'points', i.points,
        'nicknames', to_json(i.nicknames),
        'cards', coalesce(case when t.status in ('offered', 'accepted') then (
          select jsonb_agg(public.deez_pet_card_json(a) order by a.born_at, a.id)
          from public.pet_acquisitions a
          where a.trade_id = t.id and a.removed_at is not null and a.pet_no = i.pet_no and a.variation = i.variation) end, i.cards),
        'pet_name', public.deez_pet_label(i.pet_no),
        'variation_name', public.deez_pet_variation_name(i.pet_no, i.variation)
      ) order by i.pet_no, i.variation)
      from public.pet_trade_items i where i.trade_id = t.id
    ), json_build_array(json_build_object(
      'pet_no', t.pet_no, 'variation', t.variation, 'copies', 1, 'points', t.points,
      'pet_name', public.deez_pet_label(t.pet_no),
      'variation_name', public.deez_pet_variation_name(t.pet_no, t.variation))))
  )
  from public.pet_trades t where t.id = p_id;
$$;

-- ---------- State ----------

create or replace function public.deez_pet_state()
returns json language plpgsql security definer set search_path = '' as $$
declare
  me text := public.deez_pet_actor();
  r public.pet_raises%rowtype;
  p record;
  shown_luck integer;
  worth numeric;
begin
  select pet_care_points, pet_pending_cents, pet_checkpoint_seconds, balance_cents, coalesce(pet_rehatch_count, 0) as rehatches
    into p from public.profiles where username = me;
  select * into r from public.pet_raises where username = me;
  shown_luck := coalesce(r.luck_bonus, 0);
  if r.username is not null then
    if r.variation between 1 and 5 then
      shown_luck := coalesce(r.variation_luck[r.variation], r.luck_bonus, 0);
    end if;
    worth := public.deez_pet_raise_cents(r);
  end if;
  return json_build_object(
    'care_points', p.pet_care_points, 'pending_cents', p.pet_pending_cents,
    'checkpoint_seconds', p.pet_checkpoint_seconds, 'balance_cents', p.balance_cents,
    'rehatch_count', p.rehatches,
    'raise', case when r.username is null then null else json_build_object(
      'pet_no', r.pet_no, 'variation', r.variation, 'age', r.age,
      'water', r.water, 'feed', r.feed, 'play', r.play, 'train', r.train,
      'points', r.points, 'ready', r.ready, 'rebirth_count', coalesce(r.rebirth_count, 0),
      'luck_bonus', shown_luck, 'nickname', coalesce(r.nickname, ''),
      'cents', worth, 'carried_points', r.carried_points, 'carried_cents', r.carried_cents) end,
    'collection', coalesce((
      select json_agg(json_build_object('pet_no', c.pet_no, 'variation', c.variation, 'copies', c.copies, 'points', c.points,
        'cards', coalesce(k.cards, '[]'::jsonb)) order by c.pet_no, c.variation)
      from public.pet_collection c
      left join (
        select a.pet_no, a.variation, jsonb_agg(public.deez_pet_card_json(a) order by a.acquired_at, a.id) as cards
        from public.pet_acquisitions a where a.username = me and a.removed_at is null group by 1, 2
      ) k on k.pet_no = c.pet_no and k.variation = c.variation
      where c.username = me), '[]'::json),
    'claimed', coalesce((select json_agg(pet_no order by pet_no) from public.pet_collection_claims where username = me), '[]'::json),
    'trades', coalesce((
      select json_agg(public.deez_pet_trade_json(id) order by created_at desc) from public.pet_trades
      where (lower(sender_username) = lower(me) or lower(recipient_username) = lower(me))
        and status in ('offered', 'accepted')), '[]'::json)
  );
end $$;

-- ---------- Older app versions go through the same checks ----------

create or replace function public.deez_pet_default_cards(p_username text, p_pet_no integer, p_variation integer, p_n integer, p_first bigint[] default '{}')
returns bigint[] language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(s.id), '{}') from (
    select a.id from public.pet_acquisitions a
    where a.username = p_username and a.pet_no = p_pet_no and a.variation = p_variation and a.removed_at is null
    order by (a.id = any(p_first)) desc, (a.nickname is not null), public.deez_pet_card_cents(a), a.id desc
    limit greatest(0, least(coalesce(p_n, 0), 1001))) s;
$$;

create or replace function public.deez_pet_legacy_cards(p_items jsonb)
returns bigint[] language plpgsql security definer set search_path = '' as $$
declare
  me text := public.deez_pet_actor();
  i jsonb;
  got bigint[];
  res bigint[] := '{}';
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and 100 then
    raise exception 'Choose at least one pet.';
  end if;
  for i in select value from jsonb_array_elements(p_items) loop
    got := public.deez_pet_default_cards(me, (i->>'pet_no')::int, (i->>'variation')::int, (i->>'copies')::int,
      array(select c::bigint from jsonb_array_elements_text(case when jsonb_typeof(i->'cards') = 'array' then i->'cards' else '[]' end) c where c ~ '^[0-9]{1,18}$'));
    if cardinality(got) = 0 or cardinality(got) <> (i->>'copies')::int then
      raise exception 'That pet is not in collections.';
    end if;
    res := res || got;
  end loop;
  return res;
end $$;

create or replace function public.deez_pet_legacy_merge(p_pet_no integer, p_variation integer)
returns json language plpgsql security definer set search_path = '' as $$
declare
  me text := public.deez_pet_actor();
begin
  return public.deez_merge_pet_cards(p_pet_no, p_variation, array(
    select unnest(public.deez_pet_default_cards(me, x.pet_no, x.variation, 1)) from public.deez_pet_recipe(p_pet_no, p_variation) x));
end $$;

create or replace function public.deez_merge_secret_pet(p_pet_no integer, p_timestamp_str text)
returns json language sql security definer set search_path = '' as $$ select public.deez_pet_legacy_merge(p_pet_no, 6); $$;
create or replace function public.deez_merge_row_pet(p_variation integer, p_timestamp_str text)
returns json language sql security definer set search_path = '' as $$
  select public.deez_pet_legacy_merge(case when p_variation between 1 and 5 then p_variation + 12 else 0 end, 1); $$;
create or replace function public.deez_merge_op_pet(p_timestamp_str text)
returns json language sql security definer set search_path = '' as $$ select public.deez_pet_legacy_merge(12, 1); $$;
create or replace function public.deez_merge_king_pet(p_timestamp_str text)
returns json language sql security definer set search_path = '' as $$ select public.deez_pet_legacy_merge(18, 1); $$;
create or replace function public.deez_sell_pets(p_items jsonb, p_timestamp_str text)
returns json language sql security definer set search_path = '' as $$
  select public.deez_sell_pet_cards(public.deez_pet_legacy_cards(p_items), p_timestamp_str); $$;
create or replace function public.deez_offer_pet_trade_items(p_recipient text, p_items jsonb, p_cents bigint, p_timestamp_str text, p_room_id uuid default null)
returns json language sql security definer set search_path = '' as $$
  select public.deez_offer_pet_trade_cards(p_recipient, public.deez_pet_legacy_cards(p_items), p_cents, p_room_id); $$;

drop function if exists public.deez_pet_consume_copy(text, integer, integer);

-- ---------- Access ----------

do $$
declare
  f regprocedure;
begin
  for f in select oid::regprocedure from pg_proc where pronamespace = 'public'::regnamespace and proname in (
    'deez_pet_recipe', 'deez_pet_parts_cents', 'deez_pet_parts_points', 'deez_pet_train_cents', 'deez_pet_growth_rate',
    'deez_pet_days', 'deez_pet_grown', 'deez_pet_progress_points', 'deez_pet_card_defaults', 'deez_pet_card_points',
    'deez_pet_card_cents', 'deez_pet_card_json', 'deez_pet_sync', 'deez_pet_grow_all', 'deez_pet_actor',
    'deez_pet_check_cards', 'deez_pet_raise_cents', 'deez_pet_release_trade', 'deez_pet_default_cards',
    'deez_pet_legacy_cards', 'deez_pet_legacy_merge', 'deez_sell_pet')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
end $$;
drop function if exists public.deez_sell_pet(integer, integer, boolean, text, integer);

revoke all on function public.deez_merge_pet_cards(integer, integer, bigint[]) from public, anon;
revoke all on function public.deez_sell_pet_cards(bigint[], text) from public, anon;
revoke all on function public.deez_offer_pet_trade_cards(text, bigint[], bigint, uuid) from public, anon;
grant execute on function public.deez_merge_pet_cards(integer, integer, bigint[]) to authenticated;
grant execute on function public.deez_sell_pet_cards(bigint[], text) to authenticated;
grant execute on function public.deez_offer_pet_trade_cards(text, bigint[], bigint, uuid) to authenticated;

revoke insert, update, delete, truncate on public.pet_acquisitions, public.pet_collection, public.pet_raises,
  public.pet_trades, public.pet_trade_items, public.pet_collection_claims from public, anon, authenticated;

-- Bring existing raises and cards in line.
update public.pet_raises set points = points;
select public.deez_pet_settle(u.username) from (select distinct username from public.pet_acquisitions where removed_at is null) u;
select public.deez_pet_sync(u.username) from (select distinct username from public.pet_acquisitions where removed_at is null) u;

select cron.schedule('deez-pet-growth', '*/10 * * * *', 'select public.deez_pet_grow_all()');

commit;

notify pgrst, 'reload schema';
