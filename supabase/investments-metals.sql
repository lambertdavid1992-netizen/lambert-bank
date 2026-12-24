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

create index if not exists invest_holdings_username_idx on public.invest_holdings (username);
create index if not exists invest_alerts_username_idx on public.invest_alerts (username);

alter table public.invest_holdings enable row level security;
alter table public.invest_alerts enable row level security;

revoke all on table public.invest_holdings from public, anon, authenticated;
revoke all on table public.invest_alerts from public, anon, authenticated;
grant select on table public.invest_holdings to authenticated;
grant select on table public.invest_alerts to authenticated;
grant select, insert, update, delete on table public.invest_holdings to service_role;
grant select, insert, update, delete on table public.invest_alerts to service_role;

drop policy if exists invest_holdings_own on public.invest_holdings;
create policy invest_holdings_own on public.invest_holdings
  for select to authenticated
  using (lower(username) = lower((select public.deez_my_username())));

drop policy if exists invest_alerts_own on public.invest_alerts;
create policy invest_alerts_own on public.invest_alerts
  for select to authenticated
  using (lower(username) = lower((select public.deez_my_username())));

create or replace function public.deez_invest_account()
returns json
language plpgsql
stable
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

create or replace function public.deez_invest_trade(p_asset text, p_side text, p_ounces integer, p_stop numeric default null, p_take numeric default null, p_protect boolean default false)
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
begin
  select username into me from public.profiles where user_id = auth.uid();
  if me is null then
    raise exception 'Sign in to trade.' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtext('invest:' || me));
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
    values (me, p_asset, ounces, spend, case when p_protect then p_stop else null end, case when p_protect then p_take else null end)
    on conflict (username, asset_id) do update
      set ounces = public.invest_holdings.ounces + excluded.ounces,
          cost_cents = public.invest_holdings.cost_cents + excluded.cost_cents,
          stop_usd = case when p_protect then excluded.stop_usd else public.invest_holdings.stop_usd end,
          take_usd = case when p_protect then excluded.take_usd else public.invest_holdings.take_usd end;
    insert into public.transactions (id, username, title, category, type, cents_amount, balance_after_cents, date_time)
    values (
      'TXN-INV-' || substr(md5(random()::text || clock_timestamp()::text), 1, 12),
      me,
      'Bought ' || initcap(p_asset) || ' · ' || ounces::int || case when ounces = 1 then ' ounce' else ' ounces' end,
      'Debit',
      'DEBIT',
      spend,
      next_balance,
      to_char(timezone('UTC', now()), 'DD Mon YYYY, HH12:MI am "UTC"')
    );
  else
    if held < ounces then
      raise exception 'You do not hold enough to sell that amount.';
    end if;
    sold := ounces;
    cost_out := case when held = 0 then 0 else round(held_cost * sold / held)::bigint end;
    next_balance := balance + spend;
    update public.profiles set balance_cents = next_balance where username = me;
    update public.invest_holdings as h
    set ounces = greatest(0, h.ounces - sold),
        cost_cents = greatest(0, h.cost_cents - cost_out),
        stop_usd = case when h.ounces - sold <= 0 then null else h.stop_usd end,
        take_usd = case when h.ounces - sold <= 0 then null else h.take_usd end
    where h.username = me and h.asset_id = p_asset;
    insert into public.transactions (id, username, title, category, type, cents_amount, balance_after_cents, date_time)
    values (
      'TXN-INV-' || substr(md5(random()::text || clock_timestamp()::text), 1, 12),
      me,
      'Sold ' || initcap(p_asset) || ' · ' || sold::int || case when sold = 1 then ' ounce' else ' ounces' end,
      'Credit',
      'CREDIT',
      spend,
      next_balance,
      to_char(timezone('UTC', now()), 'DD Mon YYYY, HH12:MI am "UTC"')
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

revoke all on function public.deez_invest_trade(text, text, integer, numeric, numeric, boolean) from public, anon;
grant execute on function public.deez_invest_trade(text, text, integer, numeric, numeric, boolean) to authenticated;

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
declare
  me text;
  spot numeric;
  quoted timestamptz;
  held numeric;
begin
  select username into me from public.profiles where user_id = auth.uid();
  if me is null then
    raise exception 'Sign in to trade.' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtext('invest:' || me));
  if p_asset not in ('gold', 'silver') then
    raise exception 'Choose gold or silver, then buy or sell.';
  end if;
  select q.price_usd, q.updated_at into spot, quoted
  from public.invest_quotes q
  where q.asset_id = p_asset;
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
  select coalesce(h.ounces, 0) into held
  from public.invest_holdings h
  where h.username = me and h.asset_id = p_asset
  for update;
  if coalesce(held, 0) < 1 then
    raise exception 'Buy first, then set stop loss or take profit.';
  end if;
  update public.invest_holdings
  set stop_usd = p_stop, take_usd = p_take
  where username = me and asset_id = p_asset;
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
  row record;
  spot numeric;
  quoted timestamptz;
  held numeric;
  held_cost bigint;
  stop_level numeric;
  take_level numeric;
  balance bigint;
  spend bigint;
  reason text;
  next_balance bigint;
begin
  for row in
    select h.username, h.asset_id
    from public.invest_holdings h
    where h.ounces >= 1 and (h.stop_usd is not null or h.take_usd is not null)
  loop
    perform pg_advisory_xact_lock(hashtext('invest:' || row.username));
    select q.price_usd, q.updated_at into spot, quoted
    from public.invest_quotes q
    where q.asset_id = row.asset_id;
    if spot is null or spot <= 0 or quoted < now() - interval '3 minutes' then
      continue;
    end if;
    select h.ounces, h.cost_cents, h.stop_usd, h.take_usd
    into held, held_cost, stop_level, take_level
    from public.invest_holdings h
    where h.username = row.username and h.asset_id = row.asset_id
    for update;
    if held is null or held < 1 then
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
    spend := round(held * spot * 100)::bigint;
    if spend < 1 then
      continue;
    end if;
    select coalesce(balance_cents, 0) into balance
    from public.profiles
    where username = row.username
    for update;
    next_balance := balance + spend;
    update public.profiles set balance_cents = next_balance where username = row.username;
    update public.invest_holdings
    set ounces = 0, cost_cents = 0, stop_usd = null, take_usd = null
    where username = row.username and asset_id = row.asset_id;
    insert into public.transactions (id, username, title, category, type, cents_amount, balance_after_cents, date_time)
    values (
      'TXN-INV-' || substr(md5(random()::text || clock_timestamp()::text), 1, 12),
      row.username,
      'Sold ' || initcap(row.asset_id) || ' · ' || held::int || case when held::int = 1 then ' ounce' else ' ounces' end || ' · ' || reason,
      'Credit',
      'CREDIT',
      spend,
      next_balance,
      to_char(timezone('UTC', now()), 'DD Mon YYYY, HH12:MI am "UTC"')
    );
  end loop;
end;
$$;

revoke all on function public.deez_invest_protect(text, numeric, numeric) from public, anon;
grant execute on function public.deez_invest_protect(text, numeric, numeric) to authenticated;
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

notify pgrst, 'reload schema';
