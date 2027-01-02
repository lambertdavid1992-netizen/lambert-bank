-- Custom pet names: editable while raising, permanent once collected, and kept through trades.
-- Needs pets-acquired-order.sql. Safe to run again.

begin;

alter table public.pet_raises add column if not exists nickname text check (char_length(nickname) between 1 and 16);
alter table public.pet_acquisitions add column if not exists nickname text check (char_length(nickname) between 1 and 16);
alter table public.pet_acquisitions add column if not exists trade_id text;
alter table public.pet_trade_items add column if not exists nicknames text[] not null default '{}';

create index if not exists pet_acquisitions_trade_idx on public.pet_acquisitions (trade_id) where trade_id is not null;

-- Names the pet being raised. Collected pets have no rename path.
create or replace function public.deez_name_pet(p_name text)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  me text;
  clean text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
begin
  select username into me from public.profiles where user_id = (select auth.uid());
  if me is null then
    raise exception 'Sign in to name a pet.' using errcode = '42501';
  end if;
  if char_length(clean) > 16 then
    raise exception 'Pet names can be up to 16 characters.';
  end if;
  if clean <> '' and clean !~ '^[A-Za-z0-9 .]+$' then
    raise exception 'Use only letters, numbers, spaces and full stops in a pet name.';
  end if;
  perform 1 from public.profiles where username = me for update;
  update public.pet_raises set nickname = nullif(clean, '') where username = me;
  if not found then
    raise exception 'Pets can only be named while they are being raised.';
  end if;
  return public.deez_pet_state();
end $$;

revoke all on function public.deez_name_pet(text) from public, anon;
grant execute on function public.deez_name_pet(text) to authenticated;

-- A paid rehatch rolls a new pet, so it starts without a name.
create or replace function public.deez_clear_rehatch_name()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  ctx text;
begin
  if old.nickname is not null then
    get diagnostics ctx = pg_context;
    if ctx like '%deez_rehatch_pet(%' then
      new.nickname := null;
    end if;
  end if;
  return new;
end $$;

revoke all on function public.deez_clear_rehatch_name() from public, anon, authenticated;
drop trigger if exists pet_raises_clear_rehatch_name on public.pet_raises;
create trigger pet_raises_clear_rehatch_name
before update of pet_no on public.pet_raises
for each row execute function public.deez_clear_rehatch_name();

create or replace function public.deez_track_pet_acquisition()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner_name text;
  v_pet integer;
  v_variation integer;
  delta integer;
  ctx text;
  picked bigint[] := '{}';
  given text;
begin
  if tg_op = 'DELETE' then
    owner_name := old.username; v_pet := old.pet_no; v_variation := old.variation;
    delta := -old.copies;
  else
    owner_name := new.username; v_pet := new.pet_no; v_variation := new.variation;
    delta := new.copies - case when tg_op = 'UPDATE' then old.copies else 0 end;
  end if;
  if delta = 0 then
    return null;
  end if;
  get diagnostics ctx = pg_context;

  if delta < 0 then
    -- Chosen copies go first, then unnamed copies, newest first.
    select coalesce(array_agg(c.value::bigint), '{}') into picked
    from jsonb_array_elements(coalesce(nullif(current_setting('deez.pet_pick', true), ''), '[]')::jsonb) i
    cross join lateral jsonb_array_elements_text(
      case when jsonb_typeof(i->'cards') = 'array' then i->'cards' else '[]'::jsonb end) c
    where (i->>'pet_no')::integer = v_pet and (i->>'variation')::integer = v_variation
      and c.value ~ '^[0-9]{1,18}$';

    -- Keep removed copies so a cancelled trade offer can give back their original time.
    update public.pet_acquisitions
    set removed_at = clock_timestamp(),
        trade_id = case when ctx like '%deez_offer_pet_trade_items(%' then 'pending' end
    where id in (
      select a.id from public.pet_acquisitions a
      where a.username = owner_name and a.pet_no = v_pet and a.variation = v_variation and a.removed_at is null
      order by (a.id = any(picked)) desc, (a.nickname is not null), a.acquired_at desc, a.id desc
      limit -delta
    );
  elsif ctx like '%deez_cancel_pet_trade(%' then
    -- deez_settle_trade_names gives the copies back once the trade is marked cancelled.
    return null;
  else
    if ctx like '%deez_commit_pet(%' then
      select r.nickname into given from public.pet_raises r where r.username = owner_name;
    end if;
    insert into public.pet_acquisitions (username, pet_no, variation, nickname)
    select owner_name, v_pet, v_variation, given from generate_series(1, delta);
  end if;
  return null;
end $$;

revoke all on function public.deez_track_pet_acquisition() from public, anon, authenticated;

-- Ties the copies just taken for an offer to that trade.
create or replace function public.deez_hold_trade_names()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  sender text;
begin
  select t.sender_username into sender from public.pet_trades t where t.id = new.trade_id;
  with held as (
    update public.pet_acquisitions a set trade_id = new.trade_id
    where a.trade_id = 'pending' and a.username = sender and a.pet_no = new.pet_no and a.variation = new.variation
    returning a.nickname, a.acquired_at, a.id
  )
  select coalesce(array_agg(h.nickname order by h.acquired_at, h.id) filter (where h.nickname is not null), '{}')
  into new.nicknames from held h;
  return new;
end $$;

revoke all on function public.deez_hold_trade_names() from public, anon, authenticated;
drop trigger if exists pet_trade_items_hold_names on public.pet_trade_items;
create trigger pet_trade_items_hold_names
before insert on public.pet_trade_items
for each row execute function public.deez_hold_trade_names();

create or replace function public.deez_settle_trade_names()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  item record;
  restored integer;
  receiver text;
begin
  select p.username into receiver from public.profiles p where lower(p.username) = lower(new.recipient_username);
  for item in
    select i.pet_no, i.variation, i.copies, i.nicknames from public.pet_trade_items i where i.trade_id = new.id
    union all
    select new.pet_no, new.variation, 1, '{}'::text[]
    where not exists (select 1 from public.pet_trade_items i where i.trade_id = new.id)
  loop
    if new.status = 'cancelled' then
      update public.pet_acquisitions a set removed_at = null, trade_id = null
      where a.trade_id = new.id and a.pet_no = item.pet_no and a.variation = item.variation;
      get diagnostics restored = row_count;
      if restored < item.copies then
        -- Offers made before names existed.
        update public.pet_acquisitions set removed_at = null
        where id in (
          select a.id from public.pet_acquisitions a
          where a.username = new.sender_username and a.pet_no = item.pet_no and a.variation = item.variation
            and a.removed_at is not null and a.trade_id is null and a.nickname is null
          order by a.removed_at desc, a.acquired_at desc, a.id desc
          limit item.copies - restored
        );
        get diagnostics restored = row_count;
        insert into public.pet_acquisitions (username, pet_no, variation)
        select new.sender_username, item.pet_no, item.variation
        from generate_series(1, item.copies - restored);
      end if;
    elsif cardinality(item.nicknames) > 0 then
      update public.pet_acquisitions a set nickname = item.nicknames[f.n]
      from (
        select x.id, row_number() over (order by x.id) as n
        from (
          select b.id from public.pet_acquisitions b
          where b.username = receiver and b.pet_no = item.pet_no and b.variation = item.variation and b.removed_at is null
          order by b.id desc limit item.copies
        ) x
      ) f
      where a.id = f.id;
    end if;
  end loop;
  return null;
end $$;

revoke all on function public.deez_settle_trade_names() from public, anon, authenticated;
drop trigger if exists pet_trades_settle_names on public.pet_trades;
create trigger pet_trades_settle_names
after update of status on public.pet_trades
for each row when (old.status is distinct from new.status and new.status in ('cancelled', 'opened'))
execute function public.deez_settle_trade_names();

-- Adds names to the existing pet functions in place, leaving the rest of each untouched.
do $patch$
declare
  def text;
  next_def text;
  fn regprocedure;
begin
  def := pg_get_functiondef('public.deez_pet_state()'::regprocedure);
  if def not like '%nickname%' then
    next_def := replace(def, $q$'luck_bonus', shown_luck$q$, $q$'luck_bonus', shown_luck, 'nickname', coalesce(raise_row.nickname, '')$q$);
    next_def := regexp_replace(next_def, $q$'points', points(\s*\)\s*order by pet_no, variation\)\s*from public\.pet_collection)(\s*where username = me)$q$,
      $q$'points', points, 'cards', coalesce((select json_agg(json_build_object('id', a.id, 'nickname', coalesce(a.nickname, '')) order by a.acquired_at, a.id) from public.pet_acquisitions a where a.username = me and a.pet_no = c.pet_no and a.variation = c.variation and a.removed_at is null), '[]'::json)\1 c\2$q$);
    if next_def not like '%raise_row.nickname%' or next_def not like '%a.nickname%' then
      raise exception 'deez_pet_state has changed shape';
    end if;
    execute next_def;
  end if;

  def := pg_get_functiondef('public.deez_pet_trade_json(text)'::regprocedure);
  if def not like '%nicknames%' then
    next_def := replace(def, $q$'points', i.points,$q$, $q$'points', i.points, 'nicknames', to_json(i.nicknames),$q$);
    if next_def = def then raise exception 'deez_pet_trade_json has changed shape'; end if;
    execute next_def;
  end if;

  foreach fn in array array[
    'public.deez_sell_pets(jsonb, text)'::regprocedure,
    'public.deez_offer_pet_trade_items(text, jsonb, bigint, text, uuid)'::regprocedure
  ] loop
    def := pg_get_functiondef(fn);
    if def not like '%deez.pet_pick%' then
      next_def := replace(def, 'for item in select value from jsonb_array_elements(p_items)',
        $q$perform set_config('deez.pet_pick', p_items::text, true);
  for item in select value from jsonb_array_elements(p_items)$q$);
      next_def := replace(next_def, 'end loop;', $q$end loop;
  perform set_config('deez.pet_pick', '', true);$q$);
      if next_def not like '%deez.pet_pick'', p_items%' or next_def not like '%deez.pet_pick'', ''''%' then
        raise exception '% has changed shape', fn;
      end if;
      execute next_def;
    end if;
  end loop;
end $patch$;

commit;

notify pgrst, 'reload schema';
