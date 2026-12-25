-- Gold and silver Investments register.
-- Run this whole file once in the Supabase SQL editor (Database > SQL Editor > New query). Safe to run again.
-- Live prices refresh once every 30 seconds for the whole site.
-- Keep 30-second chart ticks for 30 days, and daily bars for 5 years.

create table if not exists public.invest_quotes (
  asset_id text primary key,
  name text not null,
  price_usd numeric(18, 6) not null,
  source text not null default 'gold-api.com',
  quoted_at timestamptz not null,
  updated_at timestamptz not null default now(),
  constraint invest_quotes_asset_chk check (asset_id in ('gold', 'silver')),
  constraint invest_quotes_price_chk check (price_usd > 0)
);

create table if not exists public.invest_ticks (
  id bigint generated always as identity primary key,
  asset_id text not null references public.invest_quotes (asset_id),
  bucket_at timestamptz not null,
  price_usd numeric(18, 6) not null,
  constraint invest_ticks_price_chk check (price_usd > 0),
  constraint invest_ticks_bucket_uniq unique (asset_id, bucket_at)
);

create table if not exists public.invest_days (
  asset_id text not null,
  day date not null,
  open_usd numeric(18, 6) not null,
  high_usd numeric(18, 6) not null,
  low_usd numeric(18, 6) not null,
  close_usd numeric(18, 6) not null,
  primary key (asset_id, day),
  constraint invest_days_asset_chk check (asset_id in ('gold', 'silver')),
  constraint invest_days_price_chk check (open_usd > 0 and high_usd > 0 and low_usd > 0 and close_usd > 0)
);

create index if not exists invest_ticks_asset_bucket_idx
  on public.invest_ticks (asset_id, bucket_at desc);

create index if not exists invest_days_asset_day_idx
  on public.invest_days (asset_id, day desc);

alter table public.invest_quotes enable row level security;
alter table public.invest_ticks enable row level security;
alter table public.invest_days enable row level security;

revoke all on table public.invest_quotes from public, anon, authenticated;
revoke all on table public.invest_ticks from public, anon, authenticated;
revoke all on table public.invest_days from public, anon, authenticated;

grant select on table public.invest_quotes to anon, authenticated;
grant select on table public.invest_ticks to anon, authenticated;
grant select on table public.invest_days to anon, authenticated;
grant select, insert, update, delete on table public.invest_quotes to service_role;
grant select, insert, update, delete on table public.invest_ticks to service_role;
grant select, insert, update, delete on table public.invest_days to service_role;

drop policy if exists invest_quotes_read on public.invest_quotes;
create policy invest_quotes_read on public.invest_quotes
  for select to anon, authenticated
  using (true);

drop policy if exists invest_ticks_read on public.invest_ticks;
create policy invest_ticks_read on public.invest_ticks
  for select to anon, authenticated
  using (true);

drop policy if exists invest_days_read on public.invest_days;
create policy invest_days_read on public.invest_days
  for select to anon, authenticated
  using (true);

create or replace function public.deez_invest_board(p_range text default '1d')
returns json
language plpgsql
stable
security invoker
set search_path = public
as $$
declare
  chosen text := lower(coalesce(p_range, '1d'));
  from_tick timestamptz;
  from_day date;
begin
  if chosen not in ('1h', '1d', '1w', '1m', '1y') then
    chosen := '1d';
  end if;

  from_tick := case chosen
    when '1h' then now() - interval '1 hour'
    when '1d' then now() - interval '1 day'
    when '1w' then now() - interval '7 days'
    when '1m' then now() - interval '30 days'
    else now() - interval '30 days'
  end;
  from_day := case chosen
    when '1y' then (current_date - 365)
    else current_date - 30
  end;

  return json_build_object(
    'range', chosen,
    'refresh_seconds', 30,
    'updated_at', (select max(updated_at) from public.invest_quotes),
    'quotes', coalesce((
      select json_agg(json_build_object(
        'asset_id', q.asset_id,
        'name', q.name,
        'price_usd', q.price_usd,
        'quoted_at', q.quoted_at,
        'updated_at', q.updated_at
      ) order by q.asset_id)
      from public.invest_quotes q
    ), '[]'::json),
    'ticks', case
      when chosen in ('1m', '1y') then '[]'::json
      when chosen = '1w' then coalesce((
        select json_agg(json_build_object(
          'asset_id', s.asset_id,
          'at', s.bucket_at,
          'price_usd', s.price_usd
        ) order by s.bucket_at)
        from (
          select distinct on (t.asset_id, date_trunc('hour', t.bucket_at) + floor(extract(minute from t.bucket_at) / 15) * interval '15 minutes')
            t.asset_id,
            t.bucket_at,
            t.price_usd
          from public.invest_ticks t
          where t.bucket_at >= from_tick
          order by t.asset_id, date_trunc('hour', t.bucket_at) + floor(extract(minute from t.bucket_at) / 15) * interval '15 minutes', t.bucket_at desc
        ) s
      ), '[]'::json)
      else coalesce((
        select json_agg(json_build_object(
          'asset_id', t.asset_id,
          'at', t.bucket_at,
          'price_usd', t.price_usd
        ) order by t.bucket_at)
        from public.invest_ticks t
        where t.bucket_at >= from_tick
      ), '[]'::json)
    end,
    'days', case when chosen in ('1m', '1y') then coalesce((
      select json_agg(json_build_object(
        'asset_id', d.asset_id,
        'day', d.day,
        'open_usd', d.open_usd,
        'high_usd', d.high_usd,
        'low_usd', d.low_usd,
        'close_usd', d.close_usd
      ) order by d.day)
      from public.invest_days d
      where d.day >= from_day
    ), '[]'::json) else '[]'::json end
  );
end;
$$;

create or replace function public.deez_invest_needs_refresh()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select max(updated_at) from public.invest_quotes),
    'epoch'::timestamptz
  ) <= now() - interval '30 seconds'
  or (select count(*) from public.invest_quotes) < 2;
$$;

create or replace function public.deez_invest_save(
  p_gold_usd numeric,
  p_silver_usd numeric,
  p_quoted_at timestamptz default now()
)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  beat timestamptz := to_timestamp(floor(extract(epoch from now()) / 30) * 30);
  quote_time timestamptz := coalesce(p_quoted_at, now());
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'Only the server can refresh investment prices.' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(87231401);

  if not public.deez_invest_needs_refresh() then
    return public.deez_invest_board('1d');
  end if;

  if p_gold_usd is null or p_silver_usd is null
     or p_gold_usd <= 0 or p_silver_usd <= 0 then
    raise exception 'Gold and silver prices must be positive.';
  end if;

  insert into public.invest_quotes (asset_id, name, price_usd, quoted_at, updated_at)
  values
    ('gold', 'Gold', p_gold_usd, quote_time, now()),
    ('silver', 'Silver', p_silver_usd, quote_time, now())
  on conflict (asset_id) do update
    set price_usd = excluded.price_usd,
        quoted_at = excluded.quoted_at,
        updated_at = now();

  insert into public.invest_ticks (asset_id, bucket_at, price_usd)
  values
    ('gold', beat, p_gold_usd),
    ('silver', beat, p_silver_usd)
  on conflict (asset_id, bucket_at) do update
    set price_usd = excluded.price_usd;

  insert into public.invest_days (asset_id, day, open_usd, high_usd, low_usd, close_usd)
  values
    ('gold', (beat at time zone 'utc')::date, p_gold_usd, p_gold_usd, p_gold_usd, p_gold_usd),
    ('silver', (beat at time zone 'utc')::date, p_silver_usd, p_silver_usd, p_silver_usd, p_silver_usd)
  on conflict (asset_id, day) do update
    set high_usd = greatest(public.invest_days.high_usd, excluded.high_usd),
        low_usd = least(public.invest_days.low_usd, excluded.low_usd),
        close_usd = excluded.close_usd;

  delete from public.invest_ticks where bucket_at < now() - interval '30 days';
  delete from public.invest_days where day < current_date - 1826;

  return public.deez_invest_board('1d');
end;
$$;

create or replace function public.deez_invest_seed_days(p_asset_id text, p_rows jsonb)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  saved integer := 0;
  item jsonb;
  day_key date;
  open_usd numeric;
  close_usd numeric;
  high_usd numeric;
  low_usd numeric;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'Only the server can seed investment history.' using errcode = '42501';
  end if;
  if p_asset_id not in ('gold', 'silver') then
    raise exception 'Unknown investment asset.';
  end if;

  for item in select value from jsonb_array_elements(coalesce(p_rows, '[]'::jsonb))
  loop
    day_key := (item ->> 'day')::date;
    close_usd := (item ->> 'close')::numeric;
    open_usd := coalesce((item ->> 'open')::numeric, close_usd);
    high_usd := coalesce((item ->> 'high')::numeric, close_usd);
    low_usd := coalesce((item ->> 'low')::numeric, close_usd);
    if day_key is null or close_usd is null or close_usd <= 0 then
      continue;
    end if;
    insert into public.invest_days (asset_id, day, open_usd, high_usd, low_usd, close_usd)
    values (p_asset_id, day_key, open_usd, high_usd, low_usd, close_usd)
    on conflict (asset_id, day) do nothing;
    saved := saved + 1;
  end loop;

  delete from public.invest_days where day < current_date - 1826;
  return saved;
end;
$$;

revoke all on function public.deez_invest_board(text) from public;
grant execute on function public.deez_invest_board(text) to anon, authenticated, service_role;

revoke all on function public.deez_invest_needs_refresh() from public, anon, authenticated;
grant execute on function public.deez_invest_needs_refresh() to service_role;

revoke all on function public.deez_invest_save(numeric, numeric, timestamptz) from public, anon, authenticated;
grant execute on function public.deez_invest_save(numeric, numeric, timestamptz) to service_role;

revoke all on function public.deez_invest_seed_days(text, jsonb) from public, anon, authenticated;
grant execute on function public.deez_invest_seed_days(text, jsonb) to service_role;

create table if not exists public.invest_holdings (
  username text not null,
  asset_id text not null,
  ounces numeric(24, 8) not null default 0,
  cost_cents bigint not null default 0,
  stop_usd numeric(18, 6),
  take_usd numeric(18, 6),
  primary key (username, asset_id),
  constraint invest_holdings_asset_chk check (asset_id in ('gold', 'silver')),
  constraint invest_holdings_amount_chk check (ounces >= 0 and cost_cents >= 0)
);

create table if not exists public.invest_alerts (
  id bigint generated always as identity primary key,
  username text not null,
  asset_id text not null,
  direction text not null,
  price_usd numeric(18, 6) not null,
  armed boolean not null default true,
  constraint invest_alerts_asset_chk check (asset_id in ('gold', 'silver')),
  constraint invest_alerts_direction_chk check (direction in ('above', 'below')),
  constraint invest_alerts_price_chk check (price_usd > 0)
);

create table if not exists public.invest_lots (
  id bigint generated always as identity primary key,
  username text not null,
  asset_id text not null,
  ounces bigint not null default 1,
  cost_cents bigint not null,
  stop_usd numeric(18, 6),
  take_usd numeric(18, 6),
  buy_txn_id text,
  bought_at timestamptz not null default now(),
  sold_at timestamptz,
  sold_cents bigint,
  constraint invest_lots_asset_chk check (asset_id in ('gold', 'silver')),
  constraint invest_lots_ounces_chk check (ounces >= 1),
  constraint invest_lots_cost_chk check (cost_cents >= 0),
  constraint invest_lots_sold_chk check (sold_cents is null or sold_cents >= 0)
);

alter table public.invest_lots add column if not exists ounces bigint not null default 1;
alter table public.invest_lots alter column ounces type bigint;

do $$
begin
  alter table public.invest_lots add constraint invest_lots_ounces_chk check (ounces >= 1);
exception when duplicate_object then
  null;
end $$;

create index if not exists invest_holdings_username_idx on public.invest_holdings (username);
create index if not exists invest_alerts_username_idx on public.invest_alerts (username);
create index if not exists invest_lots_user_asset_idx on public.invest_lots (username, asset_id, bought_at desc, id desc);
create index if not exists invest_lots_open_idx on public.invest_lots (username, asset_id, bought_at, id) where sold_at is null;

alter table public.invest_holdings enable row level security;
alter table public.invest_alerts enable row level security;
alter table public.invest_lots enable row level security;

revoke all on table public.invest_holdings from public, anon, authenticated;
revoke all on table public.invest_alerts from public, anon, authenticated;
revoke all on table public.invest_lots from public, anon, authenticated;
grant select on table public.invest_holdings to authenticated;
grant select on table public.invest_alerts to authenticated;
grant select, insert, update, delete on table public.invest_holdings to service_role;
grant select, insert, update, delete on table public.invest_alerts to service_role;
grant select, insert, update, delete on table public.invest_lots to service_role;

drop policy if exists invest_holdings_own on public.invest_holdings;
create policy invest_holdings_own on public.invest_holdings
  for select to authenticated
  using (lower(username) = lower((select public.deez_my_username())));

drop policy if exists invest_alerts_own on public.invest_alerts;
create policy invest_alerts_own on public.invest_alerts
  for select to authenticated
  using (lower(username) = lower((select public.deez_my_username())));

create or replace function public.deez_invest_sync_lots(p_user text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  holding record;
  held bigint;
  open_ounces bigint;
  need bigint;
  remaining bigint;
begin
  if p_user is null or p_user = '' then
    return;
  end if;
  for holding in
    select h.username, h.asset_id, h.ounces, h.cost_cents, h.stop_usd, h.take_usd
    from public.invest_holdings h
    where lower(h.username) = lower(p_user)
    for update
  loop
    held := floor(coalesce(holding.ounces, 0))::bigint;
    if held < 1 then
      update public.invest_lots
      set sold_at = coalesce(sold_at, now())
      where lower(username) = lower(holding.username)
        and asset_id = holding.asset_id
        and sold_at is null;
      continue;
    end if;
    select coalesce(sum(ounces), 0)::bigint into open_ounces
    from public.invest_lots
    where lower(username) = lower(holding.username)
      and asset_id = holding.asset_id
      and sold_at is null;
    need := held - coalesce(open_ounces, 0);
    if need > 0 then
      select coalesce(holding.cost_cents, 0) - coalesce(sum(cost_cents), 0) into remaining
      from public.invest_lots
      where lower(username) = lower(holding.username)
        and asset_id = holding.asset_id
        and sold_at is null;
      if remaining < 0 then
        remaining := 0;
      end if;
      insert into public.invest_lots (username, asset_id, ounces, cost_cents, stop_usd, take_usd)
      values (holding.username, holding.asset_id, need, remaining, holding.stop_usd, holding.take_usd);
    end if;
    update public.invest_holdings
    set stop_usd = null, take_usd = null
    where username = holding.username and asset_id = holding.asset_id;
  end loop;
end;
$$;

revoke all on function public.deez_invest_sync_lots(text) from public, anon, authenticated;

create or replace function public.deez_invest_account()
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  me text;
begin
  select username into me from public.profiles where user_id = auth.uid();
  if me is null then
    raise exception 'Sign in to see investments.' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtext('invest:' || me));
  perform public.deez_invest_sync_lots(me);
  return json_build_object(
    'holdings', coalesce((
      select json_agg(json_build_object(
        'asset_id', h.asset_id,
        'ounces', h.ounces,
        'cost_cents', h.cost_cents,
        'stop_usd', h.stop_usd,
        'take_usd', h.take_usd
      ) order by h.asset_id)
      from public.invest_holdings h
      where lower(h.username) = lower(me) and h.ounces > 0
    ), '[]'::json),
    'lots', coalesce((
      select json_agg(json_build_object(
        'id', l.id,
        'asset_id', l.asset_id,
        'ounces', l.ounces,
        'cost_cents', l.cost_cents,
        'stop_usd', l.stop_usd,
        'take_usd', l.take_usd,
        'buy_txn_id', l.buy_txn_id,
        'bought_at', l.bought_at,
        'sold_at', l.sold_at,
        'sold_cents', l.sold_cents
      ) order by l.bought_at desc, l.id desc)
      from public.invest_lots l
      where lower(l.username) = lower(me)
    ), '[]'::json),
    'alerts', coalesce((
      select json_agg(json_build_object(
        'id', a.id,
        'asset_id', a.asset_id,
        'direction', a.direction,
        'price_usd', a.price_usd,
        'armed', a.armed
      ) order by a.id desc)
      from public.invest_alerts a
      where lower(a.username) = lower(me)
    ), '[]'::json)
  );
end;
$$;

drop function if exists public.deez_invest_trade(text, text, bigint);
drop function if exists public.deez_invest_trade(text, text, integer);
drop function if exists public.deez_invest_trade(text, text, integer, numeric, numeric, boolean);

create or replace function public.deez_invest_trade(p_asset text, p_side text, p_ounces bigint, p_stop numeric default null, p_take numeric default null, p_protect boolean default false)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  me text;
  spot numeric;
  quoted timestamptz;
  spend bigint;
  ounces numeric;
  held numeric;
  held_cost bigint;
  sold numeric;
  cost_out bigint;
  balance bigint;
  next_balance bigint;
  txn_id text;
  lot_take bigint;
  lot_cost_take bigint;
  need_left bigint;
  closed bigint;
  to_pending bigint;
  lot record;
begin
  select username into me from public.profiles where user_id = auth.uid();
  if me is null then
    raise exception 'Sign in to trade.' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtext('invest:' || me));
  perform public.deez_invest_sync_lots(me);
  if p_asset not in ('gold', 'silver') or p_side not in ('buy', 'sell') then
    raise exception 'Choose gold or silver, then buy or sell.';
  end if;
  if p_ounces is null or p_ounces < 1 then
    raise exception 'Buy or sell whole ounces only.';
  end if;

  select q.price_usd, q.updated_at into spot, quoted
  from public.invest_quotes q
  where q.asset_id = p_asset
  for update;

  if spot is null or spot <= 0 or quoted < now() - interval '3 minutes' then
    raise exception 'The live USD price is still refreshing. Try again in a moment.';
  end if;

  select coalesce(balance_cents, 0) into balance
  from public.profiles
  where username = me
  for update;

  select coalesce(h.ounces, 0), coalesce(h.cost_cents, 0)
  into held, held_cost
  from public.invest_holdings h
  where h.username = me and h.asset_id = p_asset
  for update;

  held := coalesce(held, 0);
  held_cost := coalesce(held_cost, 0);
  ounces := p_ounces;
  spend := round(ounces * spot * 100)::bigint;
  if spend < 1 then
    raise exception 'The live USD price is still refreshing. Try again in a moment.';
  end if;
  if p_protect then
    if p_stop is not null and (p_stop <= 0 or p_stop >= spot) then
      raise exception 'Stop loss must be below the live price.';
    end if;
    if p_take is not null and p_take <= spot then
      raise exception 'Take profit must be above the live price.';
    end if;
    if p_stop is not null and p_take is not null and p_stop >= p_take then
      raise exception 'Stop loss must be below take profit.';
    end if;
  else
    p_stop := null;
    p_take := null;
  end if;

  if p_side = 'buy' then
    if balance < spend then
      raise exception 'Not enough credit for this buy.';
    end if;
    next_balance := balance - spend;
    update public.profiles set balance_cents = next_balance where username = me;
    insert into public.invest_holdings (username, asset_id, ounces, cost_cents, stop_usd, take_usd)
    values (me, p_asset, ounces, spend, null, null)
    on conflict (username, asset_id) do update
      set ounces = public.invest_holdings.ounces + excluded.ounces,
          cost_cents = public.invest_holdings.cost_cents + excluded.cost_cents;
    txn_id := 'TXN-INV-' || substr(md5(random()::text || clock_timestamp()::text), 1, 12);
    insert into public.transactions (id, username, title, category, type, cents_amount, balance_after_cents, date_time)
    values (
      txn_id,
      me,
      'Bought ' || initcap(p_asset) || ' · ' || ounces::bigint || case when ounces = 1 then ' ounce' else ' ounces' end,
      'Debit',
      'DEBIT',
      spend,
      next_balance,
      to_char(timezone('UTC', now()), 'DD Mon YYYY, HH12:MI am "UTC"')
    );
    insert into public.invest_lots (username, asset_id, ounces, cost_cents, stop_usd, take_usd, buy_txn_id)
    values (
      me,
      p_asset,
      p_ounces,
      spend,
      case when p_protect then p_stop else null end,
      case when p_protect then p_take else null end,
      txn_id
    );
  else
    if held < ounces then
      raise exception 'You do not hold enough to sell that amount.';
    end if;
    sold := ounces;
    cost_out := 0;
    closed := 0;
    need_left := p_ounces;
    for lot in
      select l.id, l.cost_cents, l.ounces
      from public.invest_lots l
      where lower(l.username) = lower(me)
        and l.asset_id = p_asset
        and l.sold_at is null
      order by l.bought_at, l.id
      for update
    loop
      exit when need_left <= 0;
      lot_take := least(lot.ounces, need_left);
      lot_cost_take := case
        when lot_take = lot.ounces then lot.cost_cents
        else round(lot.cost_cents::numeric * lot_take / lot.ounces)::bigint
      end;
      if lot_take = lot.ounces then
        update public.invest_lots
        set sold_at = now(), sold_cents = round(lot_take * spot * 100)::bigint
        where id = lot.id;
      else
        update public.invest_lots
        set ounces = ounces - lot_take,
            cost_cents = cost_cents - lot_cost_take
        where id = lot.id;
      end if;
      cost_out := cost_out + lot_cost_take;
      closed := closed + lot_take;
      need_left := need_left - lot_take;
    end loop;
    if closed <> p_ounces then
      raise exception 'You do not hold enough to sell that amount.';
    end if;
    if coalesce(public.deez_room(me), 0) < spend then
      raise exception 'Your wallet and pending balance cannot hold this sale.';
    end if;
    select credited.new_balance into next_balance
    from public.deez_credit_member(me, spend) as credited;
    to_pending := greatest(spend - (next_balance - balance), 0);
    update public.invest_holdings as h
    set ounces = greatest(0, h.ounces - sold),
        cost_cents = greatest(0, h.cost_cents - cost_out)
    where h.username = me and h.asset_id = p_asset;
    insert into public.transactions (id, username, title, category, type, cents_amount, balance_after_cents, date_time, to_pending_cents)
    values (
      'TXN-INV-' || substr(md5(random()::text || clock_timestamp()::text), 1, 12),
      me,
      'Sold ' || initcap(p_asset) || ' · ' || sold::bigint || case when sold = 1 then ' ounce' else ' ounces' end,
      'Credit',
      'CREDIT',
      spend,
      next_balance,
      to_char(timezone('UTC', now()), 'DD Mon YYYY, HH12:MI am "UTC"'),
      to_pending
    );
  end if;

  return public.deez_invest_account();
end;
$$;

create or replace function public.deez_invest_alert(p_asset text, p_direction text, p_price numeric, p_id bigint default null)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  me text;
begin
  select username into me from public.profiles where user_id = auth.uid();
  if me is null then
    raise exception 'Sign in to set an alert.' using errcode = '42501';
  end if;
  if p_id is not null then
    update public.invest_alerts
    set armed = false
    where id = p_id and lower(username) = lower(me);
    return public.deez_invest_account();
  end if;
  if p_asset not in ('gold', 'silver') or p_direction not in ('above', 'below') or p_price is null or p_price <= 0 then
    raise exception 'Choose a metal, a direction, and a USD price.';
  end if;
  insert into public.invest_alerts (username, asset_id, direction, price_usd)
  values (me, p_asset, p_direction, p_price);
  return public.deez_invest_account();
end;
$$;

revoke all on function public.deez_invest_account() from public, anon;
grant execute on function public.deez_invest_account() to authenticated, service_role;

revoke all on function public.deez_invest_trade(text, text, bigint, numeric, numeric, boolean) from public, anon;
grant execute on function public.deez_invest_trade(text, text, bigint, numeric, numeric, boolean) to authenticated;

revoke all on function public.deez_invest_alert(text, text, numeric, bigint) from public, anon;
grant execute on function public.deez_invest_alert(text, text, numeric, bigint) to authenticated;

create table if not exists public.invest_pulls (
  request_id bigint primary key,
  asset_id text not null,
  created_at timestamptz not null default now(),
  constraint invest_pulls_asset_chk check (asset_id in ('gold', 'silver'))
);

alter table public.invest_pulls enable row level security;
revoke all on table public.invest_pulls from public, anon, authenticated;
grant select, insert, update, delete on table public.invest_pulls to service_role;

create or replace function public.deez_invest_write_quotes(p_gold_usd numeric, p_silver_usd numeric, p_quoted_at timestamptz default now())
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  beat timestamptz := to_timestamp(floor(extract(epoch from now()) / 30) * 30);
  quote_time timestamptz := coalesce(p_quoted_at, now());
begin
  if p_gold_usd is null or p_silver_usd is null or p_gold_usd <= 0 or p_silver_usd <= 0 then
    raise exception 'Gold and silver prices must be positive.';
  end if;

  perform pg_advisory_xact_lock(87231401);

  insert into public.invest_quotes (asset_id, name, price_usd, quoted_at, updated_at)
  values
    ('gold', 'Gold', p_gold_usd, quote_time, now()),
    ('silver', 'Silver', p_silver_usd, quote_time, now())
  on conflict (asset_id) do update
    set price_usd = excluded.price_usd,
        quoted_at = excluded.quoted_at,
        updated_at = now();

  insert into public.invest_ticks (asset_id, bucket_at, price_usd)
  values
    ('gold', beat, p_gold_usd),
    ('silver', beat, p_silver_usd)
  on conflict (asset_id, bucket_at) do update
    set price_usd = excluded.price_usd;

  insert into public.invest_days (asset_id, day, open_usd, high_usd, low_usd, close_usd)
  values
    ('gold', (beat at time zone 'utc')::date, p_gold_usd, p_gold_usd, p_gold_usd, p_gold_usd),
    ('silver', (beat at time zone 'utc')::date, p_silver_usd, p_silver_usd, p_silver_usd, p_silver_usd)
  on conflict (asset_id, day) do update
    set high_usd = greatest(public.invest_days.high_usd, excluded.high_usd),
        low_usd = least(public.invest_days.low_usd, excluded.low_usd),
        close_usd = excluded.close_usd;

  delete from public.invest_ticks where bucket_at < now() - interval '30 days';
  delete from public.invest_days where day < current_date - 1826;
  perform public.deez_invest_run_exits();
end;
$$;

revoke all on function public.deez_invest_write_quotes(numeric, numeric, timestamptz) from public, anon, authenticated;

create or replace function public.deez_invest_pull()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  gold_usd numeric;
  silver_usd numeric;
  quoted timestamptz := now();
  rec record;
  payload jsonb;
begin
  if not exists (select 1 from pg_namespace where nspname = 'net') then
    return;
  end if;

  for rec in
    select p.asset_id, r.status_code, r.content
    from public.invest_pulls p
    join net._http_response r on r.id = p.request_id
  loop
    if rec.status_code = 200 and rec.content is not null then
      payload := rec.content::jsonb;
      if rec.asset_id = 'gold' then
        gold_usd := (payload ->> 'price')::numeric;
        quoted := coalesce((payload ->> 'updatedAt')::timestamptz, quoted);
      elsif rec.asset_id = 'silver' then
        silver_usd := (payload ->> 'price')::numeric;
      end if;
    end if;
  end loop;

  delete from public.invest_pulls where created_at < now() - interval '10 minutes'
    or request_id in (select id from net._http_response);

  if gold_usd is null then
    select price_usd into gold_usd from public.invest_quotes where asset_id = 'gold';
  end if;
  if silver_usd is null then
    select price_usd into silver_usd from public.invest_quotes where asset_id = 'silver';
  end if;
  if gold_usd > 0 and silver_usd > 0 then
    perform public.deez_invest_write_quotes(gold_usd, silver_usd, quoted);
  end if;

  insert into public.invest_pulls (request_id, asset_id)
  values
    (net.http_get('https://api.gold-api.com/price/XAU', timeout_milliseconds := 8000), 'gold'),
    (net.http_get('https://api.gold-api.com/price/XAG', timeout_milliseconds := 8000), 'silver');
end;
$$;

revoke all on function public.deez_invest_pull() from public, anon, authenticated;

alter table public.invest_holdings add column if not exists stop_usd numeric(18, 6);
alter table public.invest_holdings add column if not exists take_usd numeric(18, 6);

create or replace function public.deez_invest_protect(p_asset text, p_stop numeric default null, p_take numeric default null)
returns json
language plpgsql
security definer
set search_path = public
as $$
begin
  raise exception 'Set stop loss and take profit on each share in History.';
end;
$$;

create or replace function public.deez_invest_protect_lot(p_lot_id bigint, p_stop numeric default null, p_take numeric default null)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  me text;
  spot numeric;
  quoted timestamptz;
  lot public.invest_lots%rowtype;
begin
  select username into me from public.profiles where user_id = auth.uid();
  if me is null then
    raise exception 'Sign in to trade.' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtext('invest:' || me));
  perform public.deez_invest_sync_lots(me);
  select * into lot
  from public.invest_lots
  where id = p_lot_id and lower(username) = lower(me) and sold_at is null
  for update;
  if lot.id is null then
    raise exception 'That share is no longer held.';
  end if;
  select q.price_usd, q.updated_at into spot, quoted
  from public.invest_quotes q
  where q.asset_id = lot.asset_id;
  if spot is null or spot <= 0 or quoted < now() - interval '3 minutes' then
    raise exception 'The live USD price is still refreshing. Try again in a moment.';
  end if;
  if p_stop is not null and (p_stop <= 0 or p_stop >= spot) then
    raise exception 'Stop loss must be below the live price.';
  end if;
  if p_take is not null and p_take <= spot then
    raise exception 'Take profit must be above the live price.';
  end if;
  if p_stop is not null and p_take is not null and p_stop >= p_take then
    raise exception 'Stop loss must be below take profit.';
  end if;
  update public.invest_lots
  set stop_usd = p_stop, take_usd = p_take
  where id = lot.id;
  return public.deez_invest_account();
end;
$$;

create or replace function public.deez_invest_sell_lot(p_lot_id bigint)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  me text;
  spot numeric;
  quoted timestamptz;
  lot public.invest_lots%rowtype;
  held numeric;
  balance bigint;
  spend bigint;
  next_balance bigint;
  to_pending bigint;
begin
  select username into me from public.profiles where user_id = auth.uid();
  if me is null then
    raise exception 'Sign in to trade.' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtext('invest:' || me));
  perform public.deez_invest_sync_lots(me);
  select * into lot
  from public.invest_lots
  where id = p_lot_id and lower(username) = lower(me) and sold_at is null
  for update;
  if lot.id is null then
    raise exception 'That share is no longer held.';
  end if;
  select q.price_usd, q.updated_at into spot, quoted
  from public.invest_quotes q
  where q.asset_id = lot.asset_id
  for update;
  if spot is null or spot <= 0 or quoted < now() - interval '3 minutes' then
    raise exception 'The live USD price is still refreshing. Try again in a moment.';
  end if;
  spend := round(lot.ounces * spot * 100)::bigint;
  if spend < 1 then
    raise exception 'The live USD price is still refreshing. Try again in a moment.';
  end if;
  select coalesce(h.ounces, 0) into held
  from public.invest_holdings h
  where h.username = me and h.asset_id = lot.asset_id
  for update;
  if coalesce(held, 0) < lot.ounces then
    raise exception 'You do not hold enough to sell that amount.';
  end if;
  select coalesce(balance_cents, 0) into balance
  from public.profiles
  where username = me
  for update;
  if coalesce(public.deez_room(me), 0) < spend then
    raise exception 'Your wallet and pending balance cannot hold this sale.';
  end if;
  select credited.new_balance into next_balance
  from public.deez_credit_member(me, spend) as credited;
  to_pending := greatest(spend - (next_balance - balance), 0);
  update public.invest_lots
  set sold_at = now(), sold_cents = spend
  where id = lot.id;
  update public.invest_holdings
  set ounces = greatest(0, ounces - lot.ounces),
      cost_cents = greatest(0, cost_cents - lot.cost_cents)
  where username = me and asset_id = lot.asset_id;
  insert into public.transactions (id, username, title, category, type, cents_amount, balance_after_cents, date_time, to_pending_cents)
  values (
    'TXN-INV-' || substr(md5(random()::text || clock_timestamp()::text), 1, 12),
    me,
    'Sold ' || initcap(lot.asset_id) || ' · ' || lot.ounces || case when lot.ounces = 1 then ' ounce' else ' ounces' end,
    'Credit',
    'CREDIT',
    spend,
    next_balance,
    to_char(timezone('UTC', now()), 'DD Mon YYYY, HH12:MI am "UTC"'),
    to_pending
  );
  return public.deez_invest_account();
end;
$$;

create or replace function public.deez_invest_run_exits()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  lot record;
  spot numeric;
  quoted timestamptz;
  held numeric;
  balance bigint;
  spend bigint;
  reason text;
  next_balance bigint;
  to_pending bigint;
  stop_level numeric;
  take_level numeric;
  lot_cost bigint;
  lot_ounces bigint;
  lot_asset text;
  lot_user text;
  lot_id bigint;
begin
  for lot in
    select l.id, l.username, l.asset_id
    from public.invest_lots l
    where l.sold_at is null and (l.stop_usd is not null or l.take_usd is not null)
    order by l.username, l.asset_id, l.id
  loop
    perform pg_advisory_xact_lock(hashtext('invest:' || lot.username));
    select q.price_usd, q.updated_at into spot, quoted
    from public.invest_quotes q
    where q.asset_id = lot.asset_id;
    if spot is null or spot <= 0 or quoted < now() - interval '3 minutes' then
      continue;
    end if;
    select l.id, l.username, l.asset_id, l.ounces, l.cost_cents, l.stop_usd, l.take_usd
    into lot_id, lot_user, lot_asset, lot_ounces, lot_cost, stop_level, take_level
    from public.invest_lots l
    where l.id = lot.id and l.sold_at is null
    for update;
    if lot_id is null then
      continue;
    end if;
    reason := null;
    if stop_level is not null and spot <= stop_level then
      reason := 'Stop loss';
    elsif take_level is not null and spot >= take_level then
      reason := 'Take profit';
    end if;
    if reason is null then
      continue;
    end if;
    spend := round(lot_ounces * spot * 100)::bigint;
    if spend < 1 then
      continue;
    end if;
    select coalesce(h.ounces, 0) into held
    from public.invest_holdings h
    where h.username = lot_user and h.asset_id = lot_asset
    for update;
    if coalesce(held, 0) < lot_ounces then
      update public.invest_lots set sold_at = now(), sold_cents = spend where id = lot_id;
      continue;
    end if;
    select coalesce(balance_cents, 0) into balance
    from public.profiles
    where username = lot_user
    for update;
    if coalesce(public.deez_room(lot_user), 0) < spend then
      continue;
    end if;
    select credited.new_balance into next_balance
    from public.deez_credit_member(lot_user, spend) as credited;
    to_pending := greatest(spend - (next_balance - balance), 0);
    update public.invest_lots
    set sold_at = now(), sold_cents = spend
    where id = lot_id;
    update public.invest_holdings
    set ounces = greatest(0, ounces - lot_ounces),
        cost_cents = greatest(0, cost_cents - lot_cost)
    where username = lot_user and asset_id = lot_asset;
    insert into public.transactions (id, username, title, category, type, cents_amount, balance_after_cents, date_time, to_pending_cents)
    values (
      'TXN-INV-' || substr(md5(random()::text || clock_timestamp()::text), 1, 12),
      lot_user,
      'Sold ' || initcap(lot_asset) || ' · ' || lot_ounces || case when lot_ounces = 1 then ' ounce' else ' ounces' end || ' · ' || reason,
      'Credit',
      'CREDIT',
      spend,
      next_balance,
      to_char(timezone('UTC', now()), 'DD Mon YYYY, HH12:MI am "UTC"'),
      to_pending
    );
  end loop;
end;
$$;

revoke all on function public.deez_invest_protect(text, numeric, numeric) from public, anon;
grant execute on function public.deez_invest_protect(text, numeric, numeric) to authenticated;
revoke all on function public.deez_invest_protect_lot(bigint, numeric, numeric) from public, anon;
grant execute on function public.deez_invest_protect_lot(bigint, numeric, numeric) to authenticated;
revoke all on function public.deez_invest_sell_lot(bigint) from public, anon;
grant execute on function public.deez_invest_sell_lot(bigint) to authenticated;
revoke all on function public.deez_invest_run_exits() from public, anon, authenticated;

do $$
begin
  create extension if not exists pg_net with schema extensions;
exception when others then
  raise notice 'pg_net unavailable: %', sqlerrm;
end $$;

do $$
begin
  create extension if not exists pg_cron with schema extensions;
exception when others then
  raise notice 'pg_cron unavailable: %', sqlerrm;
end $$;

do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'cron')
     and exists (select 1 from pg_namespace where nspname = 'net') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'deez-invest-pull';
    perform cron.schedule('deez-invest-pull', '30 seconds', 'select public.deez_invest_pull()');
    perform public.deez_invest_pull();
  end if;
exception when others then
  raise notice 'Investment price schedule unavailable: %', sqlerrm;
end $$;

do $$
declare
  grouped record;
begin
  for grouped in
    select min(id) as keep_id,
           username,
           asset_id,
           buy_txn_id,
           sum(ounces)::bigint as ounces,
           sum(cost_cents)::bigint as cost_cents
    from public.invest_lots
    where sold_at is null
      and buy_txn_id is not null
    group by username, asset_id, buy_txn_id
    having count(*) > 1
  loop
    update public.invest_lots
    set ounces = grouped.ounces,
        cost_cents = grouped.cost_cents
    where id = grouped.keep_id;
    delete from public.invest_lots
    where sold_at is null
      and buy_txn_id = grouped.buy_txn_id
      and lower(username) = lower(grouped.username)
      and asset_id = grouped.asset_id
      and id <> grouped.keep_id;
  end loop;
end $$;

do $$
declare
  name text;
begin
  for name in
    select distinct username from public.invest_holdings where ounces >= 1
  loop
    perform public.deez_invest_sync_lots(name);
  end loop;
end $$;

notify pgrst, 'reload schema';
