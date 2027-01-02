-- Pet growth in 30-second steps, and collections paged on the server.
-- Run after pets-card-growth.sql. Safe to run again.
--
-- Nothing is written on a timer. Each profile keeps one running total (pet_growth_rate), and earnings
-- are worked out in a single formula whenever the player acts.

begin;

-- Close out earnings under the old daily rule before switching.
do $$
begin
  if exists (select 1 from cron.job where jobname = 'deez-pet-growth') then
    perform cron.unschedule('deez-pet-growth');
    perform public.deez_pet_settle(u.username) from (select distinct username from public.pet_collection) u;
  end if;
end $$;
drop function if exists public.deez_pet_grow_all();

-- ---------- Storage ----------

alter table public.profiles add column if not exists pet_growth_rate numeric not null default 0;
comment on column public.profiles.pet_growth_rate is 'Multiplier points gained per year by all collected cards.';

alter table public.pet_acquisitions
  add column if not exists deck_pos numeric,
  add column if not exists unseen boolean not null default false;

-- Lower positions come first, so new cards land in front.
create or replace function public.deez_pet_front_pos(p_at timestamptz, p_id bigint)
returns numeric language sql immutable set search_path = '' as $$
  select -round(extract(epoch from p_at), 6) - p_id * 0.000000000001;
$$;

update public.pet_acquisitions set deck_pos = public.deez_pet_front_pos(acquired_at, id) where deck_pos is null;

-- Carry over the order players saved before.
with saved as (
  select d.username, c.key, c.n from public.pet_deck_orders d cross join lateral unnest(d.card_order) with ordinality c(key, n)
), cards as (
  select a.id, a.username, a.pet_no || ':' || a.variation || ':' ||
    (row_number() over (partition by a.username, a.pet_no, a.variation order by a.acquired_at, a.id) - 1) as key
  from public.pet_acquisitions a where a.removed_at is null and a.username in (select username from public.pet_deck_orders)
)
update public.pet_acquisitions a set deck_pos = -1000000000 + s.n
from cards c join saved s on s.username = c.username and s.key = c.key where a.id = c.id;
delete from public.pet_deck_orders;

alter table public.pet_acquisitions alter column deck_pos set not null;
create index if not exists pet_acquisitions_deck_idx on public.pet_acquisitions (username, deck_pos, id) where removed_at is null;
create index if not exists pet_acquisitions_named_idx on public.pet_acquisitions (username) where removed_at is null and nickname is not null;
create index if not exists pet_acquisitions_unseen_idx on public.pet_acquisitions (username) where removed_at is null and unseen;

create or replace function public.deez_pet_card_defaults()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.base_points := public.deez_pet_total(new.pet_no, new.variation);
  new.base_cents := public.deez_pet_raise_cost_cents(new.pet_no, new.variation);
  new.growth_rate := public.deez_pet_growth_rate(new.pet_no, new.variation);
  new.deck_pos := public.deez_pet_front_pos(coalesce(new.acquired_at, now()), new.id);
  return new;
end $$;

-- ---------- Growth ----------

-- Every card steps up on the same 30-second beat. A year is 1,051,200 steps.
create or replace function public.deez_pet_tick(p_at timestamptz)
returns bigint language sql immutable set search_path = '' as $$
  select extract(epoch from p_at)::bigint / 30;
$$;

create or replace function public.deez_pet_ticks(p_born timestamptz)
returns bigint language sql stable set search_path = '' as $$
  select greatest(0, public.deez_pet_tick(now()) - public.deez_pet_tick(p_born));
$$;

create or replace function public.deez_pet_grown(p_base numeric, p_rate numeric, p_ticks bigint, p_places integer)
returns numeric language sql immutable set search_path = '' as $$
  select round(p_base * p_rate * p_ticks / 1051200.0, p_places);
$$;

create or replace function public.deez_pet_card_points(c public.pet_acquisitions)
returns numeric language sql stable set search_path = '' as $$
  select c.base_points + c.carried_points + public.deez_pet_grown(c.base_points, c.growth_rate, public.deez_pet_ticks(c.born_at), 5);
$$;

create or replace function public.deez_pet_card_cents(c public.pet_acquisitions)
returns numeric language sql stable set search_path = '' as $$
  select c.base_cents + c.carried_cents + public.deez_pet_grown(c.base_cents, c.growth_rate, public.deez_pet_ticks(c.born_at), 3);
$$;

drop function if exists public.deez_pet_grown(numeric, numeric, integer, integer);

create or replace function public.deez_pet_card_json(c public.pet_acquisitions)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', c.id, 'pet_no', c.pet_no, 'variation', c.variation, 'nickname', coalesce(c.nickname, ''),
    'days', public.deez_pet_days(c.born_at), 'born', extract(epoch from c.born_at)::bigint, 'rate', c.growth_rate,
    'unseen', c.unseen,
    'base_points', c.base_points, 'carried_points', c.carried_points, 'grown_points', g.p,
    'points', c.base_points + c.carried_points + g.p,
    'base_cents', c.base_cents, 'carried_cents', c.carried_cents, 'grown_cents', g.v,
    'cents', c.base_cents + c.carried_cents + g.v)
  from (select public.deez_pet_ticks(c.born_at) as t) d
  cross join lateral (select public.deez_pet_grown(c.base_points, c.growth_rate, d.t, 5) as p,
                             public.deez_pet_grown(c.base_cents, c.growth_rate, d.t, 3) as v) g;
$$;

-- The same maths written inline below keeps bulk queries fast, because Postgres cannot inline these helpers.

-- Sum over [0, t) seconds of floor(s / 30).
create or replace function public.deez_pet_step_sum(t numeric)
returns numeric language sql immutable set search_path = '' as $$
  select 15 * k * (k - 1) + k * (t - 30 * k) from (select floor(t / 30) as k) s;
$$;

-- Points gained since the checkpoint. Matches petGrownSince in lib/petGrowth.ts.
create or replace function public.deez_pet_live_gain(p_rate numeric, p_from bigint, p_to bigint)
returns numeric language sql immutable set search_path = '' as $$
  select coalesce(p_rate, 0) * greatest(0, floor(p_to / 30.0) - floor(p_from / 30.0)) / 1051200.0;
$$;

-- Cents earned between two checkpoints, counting every 30-second step. Matches petEarnedSince.
create or replace function public.deez_pet_earned(p_points numeric, p_rate numeric, p_from bigint, p_to bigint)
returns numeric language sql immutable set search_path = '' as $$
  select case when p_to <= p_from then 0 else 0.2 * (
    (p_to - p_from) * coalesce(p_points, 0)
    + coalesce(p_rate, 0) / 1051200.0
      * (public.deez_pet_step_sum(p_to) - public.deez_pet_step_sum(p_from) - floor(p_from / 30.0) * (p_to - p_from))
  ) end;
$$;

create or replace function public.deez_pet_settle(p_username text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  p record;
  secs bigint;
begin
  select membership_started_at, coalesce(membership_bonus_seconds, 0) as bonus, coalesce(pet_care_points, 0) as points,
         coalesce(pet_pending_cents, 0) as pending, coalesce(pet_checkpoint_seconds, 0) as checkpoint, pet_growth_rate as rate
    into p from public.profiles where username = p_username for update;
  if not found then raise exception 'Profile not found.'; end if;
  secs := public.deez_membership_seconds(p.membership_started_at, p.bonus);
  update public.profiles
  set pet_pending_cents = p.pending + public.deez_pet_earned(p.points, p.rate, p.checkpoint, secs),
      pet_care_points = p.points + public.deez_pet_live_gain(p.rate, p.checkpoint, secs),
      pet_checkpoint_seconds = secs
  where username = p_username;
end $$;

create or replace function public.deez_pet_sync(p_username text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  total numeric;
  rate numeric;
begin
  perform set_config('deez.pet_sync', '1', true);
  delete from public.pet_collection c
  where c.username = p_username and not exists (
    select 1 from public.pet_acquisitions a
    where a.username = p_username and a.pet_no = c.pet_no and a.variation = c.variation and a.removed_at is null);

  insert into public.pet_collection as c (username, pet_no, variation, copies, points)
  select p_username, a.pet_no, a.variation, count(*), sum((a.base_points + a.carried_points + round(a.base_points * a.growth_rate * greatest(0, (extract(epoch from now())::bigint / 30) - (extract(epoch from a.born_at)::bigint / 30)) / 1051200.0, 5)))
  from public.pet_acquisitions a
  where a.username = p_username and a.removed_at is null
  group by a.pet_no, a.variation
  on conflict (username, pet_no, variation) do update
    set copies = excluded.copies, points = excluded.points
    where (c.copies, c.points) is distinct from (excluded.copies, excluded.points);
  perform set_config('deez.pet_sync', '', true);

  select coalesce((select sum(points) from public.pet_collection where username = p_username), 0)
       + coalesce((select points from public.pet_raises where username = p_username), 0) into total;
  select coalesce(sum(a.base_points * a.growth_rate), 0) into rate
  from public.pet_acquisitions a where a.username = p_username and a.removed_at is null;
  update public.profiles set pet_care_points = total, pet_growth_rate = rate
  where username = p_username and (pet_care_points, pet_growth_rate) is distinct from (total, rate);
end $$;

-- Direct edits to pet_collection (admin scripts) keep cards and the growth total in step.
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
  if delta <> 0 then
    update public.profiles set pet_growth_rate = (select coalesce(sum(a.base_points * a.growth_rate), 0)
      from public.pet_acquisitions a where a.username = owner_name and a.removed_at is null)
    where username = owner_name;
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
  insert into public.pet_acquisitions (username, pet_no, variation, nickname, carried_points, carried_cents, unseen)
  values (me, r.pet_no, r.variation, r.nickname, r.carried_points, r.carried_cents, true);
  delete from public.pet_raises where username = me;
  update public.profiles set pet_rehatch_count = 0 where username = me;
  perform public.deez_pet_sync(me);
  return public.deez_pet_state();
end $$;

create or replace function public.deez_pet_release_trade(p_id text, p_to text, p_moved boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.pet_trade_items i set cards = s.cards
  from (select a.pet_no, a.variation, jsonb_agg(public.deez_pet_card_json(a) order by a.born_at, a.id) as cards
        from public.pet_acquisitions a where a.trade_id = p_id and a.removed_at is not null group by 1, 2) s
  where i.trade_id = p_id and i.pet_no = s.pet_no and i.variation = s.variation;
  update public.pet_acquisitions a
  set username = p_to, removed_at = null, trade_id = null,
      acquired_at = case when p_moved then clock_timestamp() else a.acquired_at end,
      deck_pos = case when p_moved then public.deez_pet_front_pos(clock_timestamp(), a.id) else a.deck_pos end,
      unseen = a.unseen and not p_moved
  where a.trade_id = p_id and a.removed_at is not null;
  perform public.deez_pet_sync(p_to);
end $$;

-- Hook existing functions into the same maths.
do $$
declare
  d text;
  n text;
begin
  d := pg_get_functiondef('public.claim_pending_balance(uuid,text,text,text,bigint)'::regprocedure);
  if position('deez_pet_settle' in d) = 0 then
    n := regexp_replace(d, '(select coalesce\(accumulated_session_seconds, 0\))', 'perform public.deez_pet_settle(p_username); \1');
    if n = d then raise exception 'Could not update claim_pending_balance.'; end if;
    execute n;
  end if;

  d := pg_get_functiondef('public.deez_guard_profile_write()'::regprocedure);
  if position('pet_growth_rate' in d) = 0 then
    n := replace(d, 'new.pet_checkpoint_seconds := 0;', 'new.pet_checkpoint_seconds := 0; new.pet_growth_rate := 0;');
    n := replace(n, 'new.pet_checkpoint_seconds)', 'new.pet_checkpoint_seconds, new.pet_growth_rate)');
    n := replace(n, 'old.pet_checkpoint_seconds)', 'old.pet_checkpoint_seconds, old.pet_growth_rate)');
    if (length(n) - length(replace(n, 'pet_growth_rate', ''))) / 15 <> 3 then raise exception 'Could not update the profile guard.'; end if;
    execute n;
  end if;

  d := pg_get_functiondef('public.deez_leaderboards(integer)'::regprocedure);
  if position('deez_pet_live_gain' in d) = 0 then
    n := replace(d, 'coalesce(pet_care_points, 0) as pet_care_points',
      'coalesce(pet_care_points, 0) + public.deez_pet_live_gain(pet_growth_rate, coalesce(pet_checkpoint_seconds, 0), public.deez_membership_seconds(membership_started_at, membership_bonus_seconds)) as pet_care_points');
    if n = d then raise exception 'Could not update deez_leaderboards.'; end if;
    execute n;
  end if;

  -- Time an admin adds is paid at the current rate.
  d := pg_get_functiondef('public.admin_add_session_time(text,bigint,bigint,bigint,bigint)'::regprocedure);
  if position('deez_pet_settle' in d) = 0 then
    n := regexp_replace(d, '(update profiles\s+set membership_started_at)',
      'perform public.deez_pet_settle(username) from profiles where lower(username) = lower(btrim(target_username)); \1');
    n := regexp_replace(n, '(update profiles\s+set accumulated_session_seconds = total,)',
      '\1 pet_pending_cents = coalesce(pet_pending_cents, 0) + greatest(0, total - coalesce(pet_checkpoint_seconds, 0)) * 0.2 * coalesce(pet_care_points, 0), pet_checkpoint_seconds = total,');
    if position('deez_pet_settle' in n) = 0 or position('pet_pending_cents' in n) = 0 then raise exception 'Could not update admin_add_session_time.'; end if;
    execute n;
  end if;
end $$;

-- ---------- Trades ----------

-- A trade's cards in display order. Open trades grow live; closed ones keep their snapshot.
create or replace function public.deez_pet_trade_cards_all(p_id text)
returns table (n bigint, pet_no integer, variation integer, card jsonb, live public.pet_acquisitions)
language sql stable security definer set search_path = '' as $$
  select row_number() over (order by a.pet_no, a.variation, a.born_at, a.id), a.pet_no, a.variation, null::jsonb, a
  from public.pet_trades t join public.pet_acquisitions a on a.trade_id = t.id and a.removed_at is not null
  where t.id = p_id and t.status in ('offered', 'accepted')
  union all
  select row_number() over (order by i.pet_no, i.variation, e.o), i.pet_no, i.variation,
    e.c || jsonb_build_object('pet_no', i.pet_no, 'variation', i.variation, 'born', 0), null::public.pet_acquisitions
  from public.pet_trades t join public.pet_trade_items i on i.trade_id = t.id
  cross join lateral jsonb_array_elements(i.cards) with ordinality e(c, o)
  where t.id = p_id and t.status not in ('offered', 'accepted') and i.cards is not null;
$$;

create or replace function public.deez_pet_trade_slice(p_id text, p_offset integer, p_limit integer)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(coalesce(s.card, public.deez_pet_card_json(s.live)) order by s.n), '[]'::jsonb)
  from public.deez_pet_trade_cards_all(p_id) s where s.n > p_offset and s.n <= p_offset + p_limit;
$$;

-- Carries the first six cards and the totals. The rest load page by page.
create or replace function public.deez_pet_trade_json(p_id text)
returns json language sql stable security definer set search_path = '' as $$
  with firsts as (select c from jsonb_array_elements(public.deez_pet_trade_slice(p_id, 0, 6)) c)
  select json_build_object(
    'id', t.id, 'sender', t.sender_username, 'recipient', coalesce(t.recipient_username, ''),
    'room_id', t.room_id, 'pet_no', t.pet_no, 'variation', t.variation, 'points', t.points,
    'cents', t.cents, 'status', t.status, 'now', extract(epoch from now())::bigint,
    'pet_name', public.deez_pet_label(t.pet_no),
    'variation_name', public.deez_pet_variation_name(t.pet_no, t.variation),
    'items', coalesce((
      select json_agg(json_build_object(
        'pet_no', i.pet_no, 'variation', i.variation, 'copies', i.copies, 'points', i.points,
        'nicknames', to_json(i.nicknames[1:6]),
        'cards', coalesce((select jsonb_agg(f.c) from firsts f
          where (f.c->>'pet_no')::int = i.pet_no and (f.c->>'variation')::int = i.variation), '[]'::jsonb),
        'tracked', i.cards is not null or t.status in ('offered', 'accepted'),
        'cents', case when t.status in ('offered', 'accepted') then (
            select sum(public.deez_pet_card_cents(a)) from public.pet_acquisitions a
            where a.trade_id = t.id and a.removed_at is not null and a.pet_no = i.pet_no and a.variation = i.variation)
          else (select sum((e->>'cents')::numeric) from jsonb_array_elements(i.cards) e) end,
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

create or replace function public.deez_pet_trade_cards(p_id text, p_offset integer, p_limit integer default 40)
returns json language plpgsql stable security definer set search_path = '' as $$
declare
  me text;
begin
  select username into me from public.profiles where user_id = (select auth.uid());
  if me is null or not exists (select 1 from public.pet_trades t where t.id = p_id and (
      lower(t.sender_username) = lower(me) or lower(t.recipient_username) = lower(me) or t.room_id is not null)) then
    raise exception 'That pet trade could not be found.';
  end if;
  return json_build_object('now', extract(epoch from now())::bigint,
    'cards', public.deez_pet_trade_slice(p_id, greatest(0, coalesce(p_offset, 0)), least(100, greatest(1, coalesce(p_limit, 40)))));
end $$;

-- ---------- State ----------

-- Summary only. Cards come from deez_pet_cards.
create or replace function public.deez_pet_state()
returns json language plpgsql security definer set search_path = '' as $$
declare
  me text := public.deez_pet_actor();
  r public.pet_raises%rowtype;
  p record;
  shown_luck integer;
  worth numeric;
begin
  select pet_care_points, pet_pending_cents, pet_checkpoint_seconds, pet_growth_rate, balance_cents, coalesce(pet_rehatch_count, 0) as rehatches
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
    'checkpoint_seconds', p.pet_checkpoint_seconds, 'growth_rate', p.pet_growth_rate, 'now', extract(epoch from now())::bigint,
    'balance_cents', p.balance_cents, 'rehatch_count', p.rehatches,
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
      -- Names only, for app versions from before paging. Can be removed once those are gone.
      left join (
        select a.pet_no, a.variation, jsonb_agg(jsonb_build_object('id', a.id, 'nickname', coalesce(a.nickname, '')) order by a.acquired_at, a.id) as cards
        from public.pet_acquisitions a
        where a.username = me and a.removed_at is null and (a.pet_no, a.variation) in (
          select n.pet_no, n.variation from public.pet_acquisitions n
          join public.pet_collection m on m.username = n.username and m.pet_no = n.pet_no and m.variation = n.variation
          where n.username = me and n.removed_at is null and n.nickname is not null and m.copies <= 50)
        group by 1, 2
      ) k on k.pet_no = c.pet_no and k.variation = c.variation
      where c.username = me), '[]'::json),
    'claimed', coalesce((select json_agg(pet_no order by pet_no) from public.pet_collection_claims where username = me), '[]'::json),
    'trades', coalesce((
      select json_agg(public.deez_pet_trade_json(id) order by created_at desc) from public.pet_trades
      where (lower(sender_username) = lower(me) or lower(recipient_username) = lower(me))
        and status in ('offered', 'accepted')), '[]'::json)
  );
end $$;

-- ---------- Paged cards ----------

create or replace function public.deez_pet_viewer()
returns text language plpgsql stable security definer set search_path = '' as $$
declare
  me text;
begin
  select username into me from public.profiles where user_id = (select auth.uid());
  if me is null then raise exception 'Sign in to see your pets.' using errcode = '42501'; end if;
  return me;
end $$;

-- The caller's cards matching a filter. Kinds are pet_no * 10 + variation.
-- p_kinds limits the kinds; p_search matches nicknames by prefix or any kind in p_match.
create or replace function public.deez_pet_find(p_username text, p_kinds integer[], p_search text, p_match integer[], p_ids bigint[])
returns setof public.pet_acquisitions language sql stable as $$
  select a.* from public.pet_acquisitions a
  where a.username = p_username and a.removed_at is null
    and (p_ids is null or a.id = any(p_ids))
    and (p_kinds is null or a.pet_no * 10 + a.variation = any(p_kinds))
    and (coalesce(p_search, '') = '' or a.pet_no * 10 + a.variation = any(coalesce(p_match, '{}'))
         or starts_with(lower(coalesce(a.nickname, '')), lower(p_search)));
$$;

create or replace function public.deez_pet_check_filter(p_kinds integer[], p_search text, p_match integer[], p_ids bigint[])
returns void language plpgsql immutable set search_path = '' as $$
begin
  if coalesce(cardinality(p_kinds), 0) > 100 or coalesce(cardinality(p_match), 0) > 100
     or coalesce(cardinality(p_ids), 0) > 1000 or length(coalesce(p_search, '')) > 40 then
    raise exception 'That search is too long.';
  end if;
end $$;

-- One page of the caller's cards.
create or replace function public.deez_pet_cards(
  p_offset integer default 0, p_limit integer default 75, p_sort text default 'deck',
  p_kinds integer[] default null, p_search text default '', p_match integer[] default null, p_ids bigint[] default null)
returns json language plpgsql stable security definer set search_path = '' as $$
declare
  me text := public.deez_pet_viewer();
  lim integer := least(100, greatest(1, coalesce(p_limit, 75)));
  off integer := greatest(0, coalesce(p_offset, 0));
  total bigint;
  page jsonb;
begin
  perform public.deez_pet_check_filter(p_kinds, p_search, p_match, p_ids);
  if p_sort = 'deck' and p_kinds is null and p_ids is null and coalesce(p_search, '') = '' then
    -- The usual view reads straight off the index.
    select coalesce(sum(copies), 0) into total from public.pet_collection where username = me;
    off := least(off, greatest(0, ((total - 1) / lim) * lim)::integer);
    select coalesce(jsonb_agg(public.deez_pet_card_json(s.a) order by (s.a).deck_pos, (s.a).id), '[]') into page
    from (select a from public.pet_acquisitions a where a.username = me and a.removed_at is null
          order by a.deck_pos, a.id offset off limit lim) s;
  else
    select count(*) into total from public.deez_pet_find(me, p_kinds, p_search, p_match, p_ids);
    if p_sort = 'deck' then off := least(off, greatest(0, ((total - 1) / lim) * lim)::integer); end if;
    select coalesce(jsonb_agg(public.deez_pet_card_json(s.a) order by s.n), '[]') into page
    from (
      select a, row_number() over (order by
        case when p_sort = 'deck' then a.deck_pos end,
        case when p_sort = 'spare' then (a.nickname is not null) end,
        case when p_sort = 'pet' then a.pet_no * 10 + a.variation end,
        case when p_sort in ('pet', 'high') then -(a.base_cents + a.carried_cents + round(a.base_cents * a.growth_rate * greatest(0, (extract(epoch from now())::bigint / 30) - (extract(epoch from a.born_at)::bigint / 30)) / 1051200.0, 3)) end,
        case when p_sort in ('low', 'spare') then (a.base_cents + a.carried_cents + round(a.base_cents * a.growth_rate * greatest(0, (extract(epoch from now())::bigint / 30) - (extract(epoch from a.born_at)::bigint / 30)) / 1051200.0, 3)) end,
        case when p_sort = 'old' then a.born_at end,
        case when p_sort = 'new' then -extract(epoch from a.born_at) end,
        case when p_sort in ('new', 'spare') then -a.id else a.id end) as n
      from public.deez_pet_find(me, p_kinds, p_search, p_match, p_ids) a
      order by n offset off limit lim) s;
  end if;
  return json_build_object('now', extract(epoch from now())::bigint, 'total', total, 'offset', off, 'cards', page);
end $$;

-- Bulk selection for selling and trading: everything shown, or every spare copy.
-- Returns compact rows [id, kind, cents, points] up to the 1,000 card limit.
create or replace function public.deez_pet_pick(
  p_mode text, p_kinds integer[] default null, p_search text default '', p_match integer[] default null, p_have bigint[] default '{}')
returns json language plpgsql stable security definer set search_path = '' as $$
declare
  me text := public.deez_pet_viewer();
  have bigint[] := coalesce(p_have, '{}');
  room integer := greatest(0, 1000 - coalesce(cardinality(p_have), 0));
  found_n bigint;
  picks jsonb;
begin
  perform public.deez_pet_check_filter(p_kinds, p_search, p_match, have);
  if p_mode is null or p_mode not in ('all', 'spares') then raise exception 'Choose how to select pets.'; end if;
  with keep as (
    select distinct on (a.pet_no, a.variation) a.id from public.pet_acquisitions a
    where p_mode = 'spares' and a.username = me and a.removed_at is null
      and (p_kinds is null or a.pet_no * 10 + a.variation = any(p_kinds))
    order by a.pet_no, a.variation, (a.nickname is not null) desc, (a.base_cents + a.carried_cents + round(a.base_cents * a.growth_rate * greatest(0, (extract(epoch from now())::bigint / 30) - (extract(epoch from a.born_at)::bigint / 30)) / 1051200.0, 3)) desc, a.id
  ), hits as materialized (
    select a.id, a.pet_no * 10 + a.variation as kind, (a.base_cents + a.carried_cents + round(a.base_cents * a.growth_rate * greatest(0, (extract(epoch from now())::bigint / 30) - (extract(epoch from a.born_at)::bigint / 30)) / 1051200.0, 3)) as cents, (a.base_points + a.carried_points + round(a.base_points * a.growth_rate * greatest(0, (extract(epoch from now())::bigint / 30) - (extract(epoch from a.born_at)::bigint / 30)) / 1051200.0, 5)) as points
    from public.deez_pet_find(me, p_kinds, p_search, p_match, null) a
    where not exists (select 1 from unnest(have) x where x = a.id) and not exists (select 1 from keep k where k.id = a.id)
  )
  select (select count(*) from hits),
    coalesce((select jsonb_agg(jsonb_build_array(h.id, h.kind, h.cents, h.points)) from (select * from hits order by cents, id desc limit room) h), '[]')
  into found_n, picks;
  return json_build_object('now', extract(epoch from now())::bigint, 'picks', picks, 'capped', found_n > room);
end $$;

-- The default card for each ingredient of a merge.
create or replace function public.deez_pet_merge_defaults(p_pet_no integer, p_variation integer)
returns json language plpgsql stable security definer set search_path = '' as $$
declare
  me text := public.deez_pet_viewer();
begin
  return json_build_object('now', extract(epoch from now())::bigint, 'cards', coalesce((
    select jsonb_agg(public.deez_pet_card_json(a) order by a.pet_no, a.variation)
    from public.deez_pet_recipe(p_pet_no, p_variation) x
    join public.pet_acquisitions a on a.id = (public.deez_pet_default_cards(me, x.pet_no, x.variation, 1))[1]), '[]'));
end $$;

create or replace function public.deez_pet_default_cards(p_username text, p_pet_no integer, p_variation integer, p_n integer, p_first bigint[] default '{}')
returns bigint[] language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(s.id), '{}') from (
    select a.id from public.pet_acquisitions a
    where a.username = p_username and a.pet_no = p_pet_no and a.variation = p_variation and a.removed_at is null
    order by (a.id = any(p_first)) desc, (a.nickname is not null), (a.base_cents + a.carried_cents + round(a.base_cents * a.growth_rate * greatest(0, (extract(epoch from now())::bigint / 30) - (extract(epoch from a.born_at)::bigint / 30)) / 1051200.0, 3)), a.id desc
    limit greatest(0, least(coalesce(p_n, 0), 1001))) s;
$$;

-- ---------- Deck order ----------

create or replace function public.deez_pet_reveal(p_id bigint)
returns void language sql security definer set search_path = '' as $$
  update public.pet_acquisitions set unseen = false
  where id = p_id and username = public.deez_pet_viewer() and removed_at is null and unseen;
$$;

-- Moves one card beside another, swaps the two, or sends it to the end.
create or replace function public.deez_pet_move(p_id bigint, p_target bigint, p_mode text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  me text := public.deez_pet_viewer();
  src numeric;
  dst numeric;
  near numeric;
begin
  perform 1 from public.profiles where username = me for update;
  if p_mode is null or p_mode not in ('swap', 'before', 'after', 'end') or p_id = p_target then
    raise exception 'That move is not valid.';
  end if;
  select deck_pos into src from public.pet_acquisitions where id = p_id and username = me and removed_at is null;
  if not found then raise exception 'That pet is no longer in your collection.'; end if;
  if p_mode = 'end' then
    select max(deck_pos) + 1 into dst from public.pet_acquisitions where username = me and removed_at is null;
    update public.pet_acquisitions set deck_pos = dst where id = p_id;
    return;
  end if;
  select deck_pos into dst from public.pet_acquisitions where id = p_target and username = me and removed_at is null;
  if not found then raise exception 'That pet is no longer in your collection.'; end if;
  if p_mode = 'swap' then
    update public.pet_acquisitions set deck_pos = case when id = p_id then dst else src end where id in (p_id, p_target);
    return;
  end if;
  if p_mode = 'before' then
    select max(deck_pos) into near from public.pet_acquisitions
    where username = me and removed_at is null and deck_pos < dst and id <> p_id;
    near := coalesce(near, dst - 2);
  else
    select min(deck_pos) into near from public.pet_acquisitions
    where username = me and removed_at is null and deck_pos > dst and id <> p_id;
    near := coalesce(near, dst + 2);
  end if;
  update public.pet_acquisitions set deck_pos = (dst + near) / 2 where id = p_id;
end $$;

-- Sorts the whole collection once. Face-down cards stay in front.
create or replace function public.deez_pet_sort(p_sort text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  me text := public.deez_pet_viewer();
  pet_odds integer[] := array[15, 14, 13, 12, 11, 10, 8, 7, 5, 4, 1];
  look_odds integer[] := array[34, 26, 18, 14, 8];
begin
  perform 1 from public.profiles where username = me for update;
  if p_sort is null or p_sort not in ('rank', 'colour', 'cost-desc', 'rare-desc', 'reset') then
    raise exception 'Choose how to sort your pets.';
  end if;
  with c as (
    select a.id, a.unseen, a.deck_pos, a.acquired_at,
      (case when a.pet_no = 12 then 175 else a.pet_no * 10 end) * 10 + a.variation as rank,
      case when a.pet_no = 12 then 7 when a.pet_no = 18 then 8 when a.pet_no > 12 then a.pet_no - 12 else a.variation end as colour,
      case when a.pet_no = 18 then 4 when a.pet_no = 12 then 3 when a.pet_no > 12 then 2 when a.variation = 6 then 1 else 0 end as tier,
      case when a.pet_no <= 11 and a.variation <= 5 then pet_odds[a.pet_no] * look_odds[a.variation] end as odds,
      case when p_sort in ('cost-desc', 'rare-desc') then (a.base_cents + a.carried_cents + round(a.base_cents * a.growth_rate * greatest(0, (extract(epoch from now())::bigint / 30) - (extract(epoch from a.born_at)::bigint / 30)) / 1051200.0, 3)) end as cents
    from public.pet_acquisitions a where a.username = me and a.removed_at is null
  ), o as (
    select id, row_number() over (order by
      unseen desc,
      case when unseen then deck_pos end,
      case when p_sort = 'reset' then -extract(epoch from acquired_at) end,
      case when p_sort = 'colour' then colour end,
      case when p_sort = 'cost-desc' then -cents end,
      case when p_sort = 'rare-desc' then -tier end,
      case when p_sort = 'rare-desc' then coalesce(odds, -cents) end,
      case when p_sort in ('cost-desc', 'rare-desc') then -rank when p_sort <> 'reset' then rank end,
      case when p_sort = 'reset' then -id else id end) as n
    from c
  )
  update public.pet_acquisitions a set deck_pos = -1000000000 + o.n from o where a.id = o.id;
end $$;

-- ---------- Access ----------

do $$
declare
  f record;
begin
  for f in select oid::regprocedure as sig, proname from pg_proc where pronamespace = 'public'::regnamespace and proname in (
    'deez_pet_front_pos', 'deez_pet_tick', 'deez_pet_ticks', 'deez_pet_grown', 'deez_pet_step_sum', 'deez_pet_live_gain',
    'deez_pet_earned', 'deez_pet_trade_cards_all', 'deez_pet_trade_slice', 'deez_pet_viewer', 'deez_pet_find',
    'deez_pet_check_filter', 'deez_pet_trade_cards', 'deez_pet_cards', 'deez_pet_pick', 'deez_pet_merge_defaults',
    'deez_pet_reveal', 'deez_pet_move', 'deez_pet_sort')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    if f.proname in ('deez_pet_trade_cards', 'deez_pet_cards', 'deez_pet_pick', 'deez_pet_merge_defaults',
                     'deez_pet_reveal', 'deez_pet_move', 'deez_pet_sort') then
      execute format('grant execute on function %s to authenticated', f.sig);
    end if;
  end loop;
end $$;

alter table public.pet_acquisitions drop column if exists synced_days;

select public.deez_pet_settle(u.username) from (select distinct username from public.pet_collection) u;
select public.deez_pet_sync(u.username) from (select distinct username from public.pet_collection) u;

commit;

notify pgrst, 'reload schema';
