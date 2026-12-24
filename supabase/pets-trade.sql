-- Pet rehatch, one-time collection bonuses, and paid pet trades.

alter table public.profiles
  add column if not exists pet_rehatch_count integer not null default 0;

create table if not exists public.pet_collection_claims (
  username text not null references public.profiles (username) on delete cascade,
  pet_no integer not null check (pet_no between 1 and 10),
  claimed_at timestamptz not null default now(),
  primary key (username, pet_no)
);

create table if not exists public.pet_trades (
  id text primary key,
  sender_username text not null references public.profiles (username) on delete cascade,
  recipient_username text not null references public.profiles (username) on delete cascade,
  pet_no integer not null check (pet_no between 1 and 10),
  variation integer not null check (variation between 1 and 5),
  points numeric not null default 0,
  cents bigint not null check (cents > 0),
  status text not null check (status in ('offered', 'accepted', 'opened', 'cancelled')),
  created_at timestamptz not null default now()
);

create index if not exists pet_trades_sender_idx on public.pet_trades (sender_username, status);
create index if not exists pet_trades_recipient_idx on public.pet_trades (recipient_username, status);

alter table public.pet_collection_claims enable row level security;
alter table public.pet_trades enable row level security;
alter table public.pet_trades replica identity full;

revoke all on table public.pet_collection_claims from public, anon, authenticated;
revoke all on table public.pet_trades from public, anon, authenticated;
grant select on table public.pet_collection_claims to authenticated;
grant select on table public.pet_trades to authenticated;

drop policy if exists pet_collection_claims_read on public.pet_collection_claims;
create policy pet_collection_claims_read on public.pet_collection_claims
  for select to authenticated
  using (lower(username) = lower((select public.deez_my_username())));

drop policy if exists pet_trades_read on public.pet_trades;
create policy pet_trades_read on public.pet_trades
  for select to authenticated
  using (
    lower(sender_username) = lower((select public.deez_my_username()))
    or lower(recipient_username) = lower((select public.deez_my_username()))
  );

do $$
begin
  alter publication supabase_realtime add table public.pet_trades;
exception
  when duplicate_object then null;
end $$;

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
    else 'Moko'
  end;
$$;

create or replace function public.deez_variation_label(p_variation integer)
returns text
language sql
immutable
as $$
  select case p_variation
    when 1 then 'Nature'
    when 2 then 'Aqua'
    when 3 then 'Shadow'
    when 4 then 'Inferno'
    else 'Volt'
  end;
$$;

create or replace function public.deez_pet_multiplier(p_pet_no integer, p_variation integer)
returns numeric
language sql
immutable
as $$
  select case
    when ((greatest(p_pet_no, 1) - 1) * 5 + greatest(p_variation, 1) - 1) <= 0 then 1
    else (((greatest(p_pet_no, 1) - 1) * 5 + greatest(p_variation, 1) - 1) * 3)::numeric
  end;
$$;

create or replace function public.deez_pet_rehatch_cents(p_count integer)
returns bigint
language sql
immutable
as $$
  select case coalesce(p_count, 0)
    when 0 then 1500000
    when 1 then 2500000
    when 2 then 3500000
    else null
  end;
$$;

create or replace function public.deez_pet_trade_json(p_id text)
returns json
language sql
stable
security definer
set search_path = public
as $$
  select json_build_object(
    'id', t.id,
    'sender', t.sender_username,
    'recipient', t.recipient_username,
    'pet_no', t.pet_no,
    'variation', t.variation,
    'points', t.points,
    'cents', t.cents,
    'status', t.status,
    'pet_name', public.deez_pet_label(t.pet_no),
    'variation_name', public.deez_variation_label(t.variation)
  )
  from public.pet_trades t
  where t.id = p_id;
$$;

create or replace function public.deez_pet_state()
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  me text;
  raise_row public.pet_raises%rowtype;
  profile_row record;
  shown_luck integer;
begin
  select username into me from public.profiles where user_id = auth.uid();
  if me is null then
    raise exception 'Sign in to see pets.' using errcode = '42501';
  end if;
  perform public.deez_pet_settle(me);
  select pet_care_points, pet_pending_cents, pet_checkpoint_seconds, balance_cents, coalesce(pet_rehatch_count, 0) as pet_rehatch_count
    into profile_row
  from public.profiles
  where username = me;
  select * into raise_row from public.pet_raises where username = me;
  shown_luck := coalesce(raise_row.luck_bonus, 0);
  if raise_row.username is not null and raise_row.variation between 1 and 5 then
    shown_luck := coalesce(raise_row.variation_luck[raise_row.variation], raise_row.luck_bonus, 0);
  end if;
  return json_build_object(
    'care_points', profile_row.pet_care_points,
    'pending_cents', profile_row.pet_pending_cents,
    'checkpoint_seconds', profile_row.pet_checkpoint_seconds,
    'balance_cents', profile_row.balance_cents,
    'rehatch_count', profile_row.pet_rehatch_count,
    'raise', case when raise_row.username is null then null else json_build_object(
      'pet_no', raise_row.pet_no,
      'variation', raise_row.variation,
      'age', raise_row.age,
      'water', raise_row.water,
      'feed', raise_row.feed,
      'play', raise_row.play,
      'train', raise_row.train,
      'points', raise_row.points,
      'ready', raise_row.ready,
      'rebirth_count', coalesce(raise_row.rebirth_count, 0),
      'luck_bonus', shown_luck
    ) end,
    'collection', coalesce((
      select json_agg(json_build_object(
        'pet_no', pet_no,
        'variation', variation,
        'copies', copies,
        'points', points
      ) order by pet_no, variation)
      from public.pet_collection
      where username = me
    ), '[]'::json),
    'claimed', coalesce((
      select json_agg(pet_no order by pet_no)
      from public.pet_collection_claims
      where username = me
    ), '[]'::json),
    'trades', coalesce((
      select json_agg(public.deez_pet_trade_json(id) order by created_at desc)
      from public.pet_trades
      where (lower(sender_username) = lower(me) or lower(recipient_username) = lower(me))
        and status in ('offered', 'accepted')
    ), '[]'::json)
  );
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
    raise exception 'Raise this pet through Legendary before collecting it.';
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
      rebirth_count = 0,
      luck_bonus = 0,
      variation_luck = array[0, 0, 0, 0, 0]
  where username = me;

  txn_id := 'TXN-PETR-' || substr(md5(random()::text || clock_timestamp()::text), 1, 12);
  insert into public.transactions (id, username, title, category, type, cents_amount, balance_after_cents, date_time)
  values (
    txn_id,
    me,
    'Pet rehatch · ' || public.deez_pet_label(raise_row.pet_no) || ' - ' || public.deez_variation_label(raise_row.variation),
    'Debit',
    'DEBIT',
    price,
    curr_balance - price,
    coalesce(nullif(btrim(p_timestamp_str), ''), to_char(timezone('Australia/Adelaide', now()), 'DD Mon YYYY, HH12:MI am'))
  );

  return public.deez_pet_state();
end $$;

create or replace function public.deez_claim_pet_collection(p_pet_no integer, p_timestamp_str text)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  me text;
  owned integer;
  prize bigint;
  curr_balance bigint;
  txn_id text;
begin
  select username into me from public.profiles where user_id = auth.uid();
  if me is null then
    raise exception 'Sign in to claim a collection bonus.' using errcode = '42501';
  end if;
  if p_pet_no < 1 or p_pet_no > 10 then
    raise exception 'Choose a pet collection to claim.';
  end if;
  perform 1 from public.profiles where username = me for update;
  if exists (
    select 1 from public.pet_collection_claims
    where username = me and pet_no = p_pet_no
  ) then
    raise exception 'That collection bonus was already claimed.';
  end if;
  select count(*) into owned
  from public.pet_collection
  where username = me and pet_no = p_pet_no and copies > 0;
  if owned < 5 then
    raise exception 'Collect every variation of this pet before claiming the bonus.';
  end if;

  prize := (p_pet_no * 1000000)::bigint;
  perform public.deez_pet_settle(me);
  select coalesce(balance_cents, 0) into curr_balance from public.profiles where username = me for update;
  if curr_balance > 9007199254740991 - prize then
    raise exception 'Your wallet cannot hold that bonus.';
  end if;

  insert into public.pet_collection_claims (username, pet_no) values (me, p_pet_no);
  update public.profiles
  set balance_cents = curr_balance + prize
  where username = me;

  txn_id := 'TXN-PETC-' || substr(md5(random()::text || clock_timestamp()::text), 1, 12);
  insert into public.transactions (id, username, title, category, type, cents_amount, balance_after_cents, date_time)
  values (
    txn_id,
    me,
    'Pet collection · ' || public.deez_pet_label(p_pet_no),
    'Credit',
    'CREDIT',
    prize,
    curr_balance + prize,
    coalesce(nullif(btrim(p_timestamp_str), ''), to_char(timezone('Australia/Adelaide', now()), 'DD Mon YYYY, HH12:MI am'))
  );

  return public.deez_pet_state();
end $$;

create or replace function public.deez_offer_pet_trade(
  p_recipient text,
  p_pet_no integer,
  p_variation integer,
  p_cents bigint,
  p_timestamp_str text
)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  me text;
  them text;
  owned public.pet_collection%rowtype;
  share numeric;
  trade_id text;
begin
  select username into me from public.profiles where user_id = auth.uid();
  if me is null then
    raise exception 'Sign in to trade a pet.' using errcode = '42501';
  end if;
  them := public.deez_member(p_recipient);
  if them is null then
    raise exception 'That member could not be found.';
  end if;
  if lower(them) = lower(me) then
    raise exception 'You cannot trade a pet with yourself.';
  end if;
  if p_pet_no < 1 or p_pet_no > 10 or p_variation < 1 or p_variation > 5 then
    raise exception 'Choose a collected pet to trade.';
  end if;
  if coalesce(p_cents, 0) < 1 then
    raise exception 'Enter an amount for this trade.';
  end if;

  perform 1 from public.profiles where username = me for update;
  select * into owned
  from public.pet_collection
  where username = me and pet_no = p_pet_no and variation = p_variation
  for update;
  if not found or owned.copies < 1 then
    raise exception 'That pet is not in collections.';
  end if;

  share := case when owned.copies <= 1 then owned.points else owned.points / owned.copies end;
  if owned.copies <= 1 then
    delete from public.pet_collection
    where username = me and pet_no = p_pet_no and variation = p_variation;
  else
    update public.pet_collection
    set copies = copies - 1,
        points = greatest(0, points - share)
    where username = me and pet_no = p_pet_no and variation = p_variation;
  end if;
  update public.profiles
  set pet_care_points = greatest(0, coalesce(pet_care_points, 0) - share)
  where username = me;

  trade_id := 'PT-' || substr(md5(random()::text || clock_timestamp()::text), 1, 16);
  insert into public.pet_trades (id, sender_username, recipient_username, pet_no, variation, points, cents, status)
  values (trade_id, me, them, p_pet_no, p_variation, share, p_cents, 'offered');

  insert into public.messages (sender_username, recipient_username, content, is_read, reactions)
  values (
    me,
    them,
    'DEEZPETTRADE|' || trade_id || '|' || p_pet_no || '|' || p_variation || '|' || p_cents || '|' || public.deez_pet_label(p_pet_no) || ' - ' || public.deez_variation_label(p_variation),
    false,
    '{}'
  );

  return json_build_object('trade_id', trade_id, 'recipient', them, 'state', public.deez_pet_state());
end $$;

create or replace function public.deez_cancel_pet_trade(p_id text)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  me text;
  trade public.pet_trades%rowtype;
begin
  select username into me from public.profiles where user_id = auth.uid();
  if me is null then
    raise exception 'Sign in to cancel a pet trade.' using errcode = '42501';
  end if;
  select * into trade from public.pet_trades where id = p_id for update;
  if not found then
    raise exception 'That pet trade could not be found.';
  end if;
  if lower(trade.sender_username) <> lower(me) and lower(trade.recipient_username) <> lower(me) then
    raise exception 'That pet trade is not yours.';
  end if;
  if trade.status <> 'offered' then
    raise exception 'That pet trade can no longer be cancelled.';
  end if;

  perform 1 from public.profiles where username = trade.sender_username for update;
  insert into public.pet_collection (username, pet_no, variation, copies, points)
  values (trade.sender_username, trade.pet_no, trade.variation, 1, trade.points)
  on conflict (username, pet_no, variation) do update
    set copies = public.pet_collection.copies + 1,
        points = public.pet_collection.points + excluded.points;
  update public.profiles
  set pet_care_points = coalesce(pet_care_points, 0) + trade.points
  where username = trade.sender_username;
  update public.pet_trades set status = 'cancelled' where id = trade.id;

  if lower(me) = lower(trade.sender_username) then
    return public.deez_pet_state();
  end if;
  return public.deez_pet_trade_json(trade.id);
end $$;

create or replace function public.deez_accept_pet_trade(p_id text, p_timestamp_str text)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  me text;
  trade public.pet_trades%rowtype;
  buyer_balance bigint;
  seller_balance bigint;
  buyer_txn text;
  seller_txn text;
  stamp text;
  label text;
begin
  select username into me from public.profiles where user_id = auth.uid();
  if me is null then
    raise exception 'Sign in to accept a pet trade.' using errcode = '42501';
  end if;
  select * into trade from public.pet_trades where id = p_id for update;
  if not found then
    raise exception 'That pet trade could not be found.';
  end if;
  if lower(trade.recipient_username) <> lower(me) then
    raise exception 'Only the person offered this pet can accept it.';
  end if;
  if trade.status <> 'offered' then
    raise exception 'That pet trade is no longer open.';
  end if;

  if lower(trade.sender_username) < lower(trade.recipient_username) then
    perform 1 from public.profiles where username = trade.sender_username for update;
    perform 1 from public.profiles where username = trade.recipient_username for update;
  else
    perform 1 from public.profiles where username = trade.recipient_username for update;
    perform 1 from public.profiles where username = trade.sender_username for update;
  end if;

  perform public.deez_pet_settle(trade.recipient_username);
  perform public.deez_pet_settle(trade.sender_username);
  select coalesce(balance_cents, 0) into buyer_balance from public.profiles where username = trade.recipient_username;
  select coalesce(balance_cents, 0) into seller_balance from public.profiles where username = trade.sender_username;
  if buyer_balance < trade.cents then
    raise exception 'Not enough credit in your balance.';
  end if;
  if seller_balance > 9007199254740991 - trade.cents then
    raise exception 'Their wallet cannot hold that trade.';
  end if;

  update public.profiles set balance_cents = buyer_balance - trade.cents where username = trade.recipient_username;
  update public.profiles set balance_cents = seller_balance + trade.cents where username = trade.sender_username;
  update public.pet_trades set status = 'accepted' where id = trade.id;

  stamp := coalesce(nullif(btrim(p_timestamp_str), ''), to_char(timezone('Australia/Adelaide', now()), 'DD Mon YYYY, HH12:MI am'));
  label := public.deez_pet_label(trade.pet_no) || ' - ' || public.deez_variation_label(trade.variation);
  buyer_txn := 'TXN-PETT-' || substr(md5(random()::text || clock_timestamp()::text), 1, 12);
  seller_txn := 'TXN-PETT-' || substr(md5(random()::text || clock_timestamp()::text || 's'), 1, 12);
  insert into public.transactions (id, username, title, category, type, cents_amount, balance_after_cents, date_time)
  values
    (buyer_txn, trade.recipient_username, 'Pet trade · ' || label || ' · @' || trade.sender_username, 'Debit', 'DEBIT', trade.cents, buyer_balance - trade.cents, stamp),
    (seller_txn, trade.sender_username, 'Pet trade · ' || label || ' · @' || trade.recipient_username, 'Credit', 'CREDIT', trade.cents, seller_balance + trade.cents, stamp);

  return public.deez_pet_trade_json(trade.id);
end $$;

create or replace function public.deez_open_pet_trade(p_id text)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  me text;
  trade public.pet_trades%rowtype;
begin
  select username into me from public.profiles where user_id = auth.uid();
  if me is null then
    raise exception 'Sign in to open a pet trade.' using errcode = '42501';
  end if;
  select * into trade from public.pet_trades where id = p_id for update;
  if not found then
    raise exception 'That pet trade could not be found.';
  end if;
  if lower(trade.recipient_username) <> lower(me) then
    raise exception 'Only the person who accepted this pet can open it.';
  end if;
  if trade.status <> 'accepted' then
    raise exception 'Accept this pet trade before opening it.';
  end if;

  perform 1 from public.profiles where username = me for update;
  insert into public.pet_collection (username, pet_no, variation, copies, points)
  values (me, trade.pet_no, trade.variation, 1, trade.points)
  on conflict (username, pet_no, variation) do update
    set copies = public.pet_collection.copies + 1,
        points = public.pet_collection.points + excluded.points;
  update public.profiles
  set pet_care_points = coalesce(pet_care_points, 0) + trade.points
  where username = me;
  update public.pet_trades set status = 'opened' where id = trade.id;
  return public.deez_pet_state();
end $$;

create or replace function public.deez_pet_trade(p_id text)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  me text;
  trade public.pet_trades%rowtype;
begin
  select username into me from public.profiles where user_id = auth.uid();
  if me is null then
    raise exception 'Sign in to see a pet trade.' using errcode = '42501';
  end if;
  select * into trade from public.pet_trades where id = p_id;
  if not found or (lower(trade.sender_username) <> lower(me) and lower(trade.recipient_username) <> lower(me)) then
    raise exception 'That pet trade could not be found.';
  end if;
  return public.deez_pet_trade_json(trade.id);
end $$;

-- Stock KingDavid with every pet and variation, and stack a few copies for testing.
do $$
declare
  king text;
  v_pet integer;
  v_variation integer;
  want integer;
  add_copies integer;
  unit numeric;
  old_points numeric;
  new_points numeric;
begin
  select username into king from public.profiles where lower(username) = 'kingdavid' limit 1;
  if king is null then
    return;
  end if;
  select coalesce(sum(points), 0) into old_points from public.pet_collection where username = king;
  for v_pet in 1..10 loop
    for v_variation in 1..5 loop
      want := case
        when v_pet = 1 and v_variation = 1 then 4
        when v_pet = 2 and v_variation = 2 then 3
        when v_pet = 4 and v_variation = 5 then 2
        when v_pet = 10 and v_variation = 1 then 5
        else 1
      end;
      unit := public.deez_pet_multiplier(v_pet, v_variation);
      select coalesce(c.copies, 0) into add_copies
      from public.pet_collection c
      where c.username = king and c.pet_no = v_pet and c.variation = v_variation;
      add_copies := greatest(want, coalesce(add_copies, 0));
      insert into public.pet_collection (username, pet_no, variation, copies, points)
      values (king, v_pet, v_variation, add_copies, unit * add_copies)
      on conflict (username, pet_no, variation) do update
        set copies = excluded.copies,
            points = excluded.points;
    end loop;
  end loop;
  select coalesce(sum(points), 0) into new_points from public.pet_collection where username = king;
  update public.profiles
  set pet_care_points = greatest(0, coalesce(pet_care_points, 0) + (new_points - old_points))
  where username = king;
end $$;

revoke all on function public.deez_pet_label(integer) from public, anon, authenticated;
revoke all on function public.deez_variation_label(integer) from public, anon, authenticated;
revoke all on function public.deez_pet_multiplier(integer, integer) from public, anon, authenticated;
revoke all on function public.deez_pet_rehatch_cents(integer) from public, anon, authenticated;
revoke all on function public.deez_pet_trade_json(text) from public, anon, authenticated;
revoke all on function public.deez_pet_state() from public, anon;
revoke all on function public.deez_commit_pet() from public, anon;
revoke all on function public.deez_rehatch_pet(text) from public, anon;
revoke all on function public.deez_claim_pet_collection(integer, text) from public, anon;
revoke all on function public.deez_offer_pet_trade(text, integer, integer, bigint, text) from public, anon;
revoke all on function public.deez_cancel_pet_trade(text) from public, anon;
revoke all on function public.deez_accept_pet_trade(text, text) from public, anon;
revoke all on function public.deez_open_pet_trade(text) from public, anon;
revoke all on function public.deez_pet_trade(text) from public, anon;
grant execute on function public.deez_pet_state() to authenticated;
grant execute on function public.deez_commit_pet() to authenticated;
grant execute on function public.deez_rehatch_pet(text) to authenticated;
grant execute on function public.deez_claim_pet_collection(integer, text) to authenticated;
grant execute on function public.deez_offer_pet_trade(text, integer, integer, bigint, text) to authenticated;
grant execute on function public.deez_cancel_pet_trade(text) to authenticated;
grant execute on function public.deez_accept_pet_trade(text, text) to authenticated;
grant execute on function public.deez_open_pet_trade(text) to authenticated;
grant execute on function public.deez_pet_trade(text) to authenticated;

notify pgrst, 'reload schema';
