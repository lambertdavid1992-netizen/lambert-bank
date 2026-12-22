-- Pet trades can include several collected pets in one sale price.

create table if not exists public.pet_trade_items (
  trade_id text not null references public.pet_trades (id) on delete cascade,
  pet_no integer not null check (pet_no between 1 and 10),
  variation integer not null check (variation between 1 and 5),
  copies integer not null check (copies > 0),
  points numeric not null default 0,
  primary key (trade_id, pet_no, variation)
);

alter table public.pet_trade_items enable row level security;
revoke all on table public.pet_trade_items from public, anon, authenticated;
grant select on table public.pet_trade_items to authenticated;

drop policy if exists pet_trade_items_read on public.pet_trade_items;
create policy pet_trade_items_read on public.pet_trade_items
  for select to authenticated
  using (
    exists (
      select 1 from public.pet_trades t
      where t.id = trade_id
        and (
          lower(t.sender_username) = lower((select public.deez_my_username()))
          or lower(t.recipient_username) = lower((select public.deez_my_username()))
        )
    )
  );

insert into public.pet_trade_items (trade_id, pet_no, variation, copies, points)
select t.id, t.pet_no, t.variation, 1, t.points
from public.pet_trades t
where not exists (
  select 1 from public.pet_trade_items i where i.trade_id = t.id
);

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
    'variation_name', public.deez_variation_label(t.variation),
    'items', coalesce((
      select json_agg(json_build_object(
        'pet_no', i.pet_no,
        'variation', i.variation,
        'copies', i.copies,
        'points', i.points,
        'pet_name', public.deez_pet_label(i.pet_no),
        'variation_name', public.deez_variation_label(i.variation)
      ) order by i.pet_no, i.variation)
      from public.pet_trade_items i
      where i.trade_id = t.id
    ), json_build_array(json_build_object(
      'pet_no', t.pet_no,
      'variation', t.variation,
      'copies', 1,
      'points', t.points,
      'pet_name', public.deez_pet_label(t.pet_no),
      'variation_name', public.deez_variation_label(t.variation)
    )))
  )
  from public.pet_trades t
  where t.id = p_id;
$$;

create or replace function public.deez_offer_pet_trade_items(
  p_recipient text,
  p_items jsonb,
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
  item jsonb;
  v_pet integer;
  v_variation integer;
  v_copies integer;
  owned public.pet_collection%rowtype;
  share numeric;
  trade_id text;
  first_pet integer;
  first_variation integer;
  first_points numeric := 0;
  total_copies integer := 0;
  label text;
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
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) < 1 then
    raise exception 'Choose at least one collected pet to trade.';
  end if;
  if coalesce(p_cents, 0) < 1 then
    raise exception 'Enter a sale price for this trade.';
  end if;

  perform 1 from public.profiles where username = me for update;
  trade_id := 'PT-' || substr(md5(random()::text || clock_timestamp()::text), 1, 16);

  for item in select value from jsonb_array_elements(p_items)
  loop
    v_pet := coalesce((item->>'pet_no')::integer, 0);
    v_variation := coalesce((item->>'variation')::integer, 0);
    v_copies := coalesce((item->>'copies')::integer, 0);
    if v_pet < 1 or v_pet > 10 or v_variation < 1 or v_variation > 5 or v_copies < 1 then
      raise exception 'Choose a collected pet to trade.';
    end if;
    if exists (
      select 1 from public.pet_trade_items
      where trade_id = trade_id and pet_no = v_pet and variation = v_variation
    ) then
      raise exception 'Each pet and variation can be listed once in a trade.';
    end if;

    select * into owned
    from public.pet_collection
    where username = me and pet_no = v_pet and variation = v_variation
    for update;
    if not found or owned.copies < v_copies then
      raise exception 'That pet is not in collections.';
    end if;

    share := case
      when v_copies >= owned.copies then owned.points
      else owned.points * v_copies / owned.copies
    end;
    if v_copies >= owned.copies then
      delete from public.pet_collection
      where username = me and pet_no = v_pet and variation = v_variation;
    else
      update public.pet_collection
      set copies = copies - v_copies,
          points = greatest(0, points - share)
      where username = me and pet_no = v_pet and variation = v_variation;
    end if;
    update public.profiles
    set pet_care_points = greatest(0, coalesce(pet_care_points, 0) - share)
    where username = me;

    if first_pet is null then
      first_pet := v_pet;
      first_variation := v_variation;
      first_points := share;
    end if;
    total_copies := total_copies + v_copies;

    insert into public.pet_trades (id, sender_username, recipient_username, pet_no, variation, points, cents, status)
    values (trade_id, me, them, first_pet, first_variation, first_points, p_cents, 'offered')
    on conflict (id) do nothing;

    insert into public.pet_trade_items (trade_id, pet_no, variation, copies, points)
    values (trade_id, v_pet, v_variation, v_copies, share);
  end loop;

  update public.pet_trades
  set pet_no = first_pet,
      variation = first_variation,
      points = first_points
  where id = trade_id;

  label := case
    when total_copies = 1 then public.deez_pet_label(first_pet) || ' - ' || public.deez_variation_label(first_variation)
    else total_copies || ' pets'
  end;

  insert into public.messages (sender_username, recipient_username, content, is_read, reactions)
  values (
    me,
    them,
    'DEEZPETTRADE|' || trade_id || '|' || first_pet || '|' || first_variation || '|' || p_cents || '|' || label,
    false,
    '{}'
  );

  return json_build_object('trade_id', trade_id, 'recipient', them, 'state', public.deez_pet_state());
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
begin
  return public.deez_offer_pet_trade_items(
    p_recipient,
    jsonb_build_array(jsonb_build_object('pet_no', p_pet_no, 'variation', p_variation, 'copies', 1)),
    p_cents,
    p_timestamp_str
  );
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
  item public.pet_trade_items%rowtype;
  restored numeric := 0;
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
  if exists (select 1 from public.pet_trade_items where trade_id = trade.id) then
    for item in select * from public.pet_trade_items where trade_id = trade.id
    loop
      insert into public.pet_collection (username, pet_no, variation, copies, points)
      values (trade.sender_username, item.pet_no, item.variation, item.copies, item.points)
      on conflict (username, pet_no, variation) do update
        set copies = public.pet_collection.copies + excluded.copies,
            points = public.pet_collection.points + excluded.points;
      restored := restored + item.points;
    end loop;
  else
    insert into public.pet_collection (username, pet_no, variation, copies, points)
    values (trade.sender_username, trade.pet_no, trade.variation, 1, trade.points)
    on conflict (username, pet_no, variation) do update
      set copies = public.pet_collection.copies + 1,
          points = public.pet_collection.points + excluded.points;
    restored := trade.points;
  end if;
  update public.profiles
  set pet_care_points = coalesce(pet_care_points, 0) + restored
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
  item_count integer;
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
  select coalesce(sum(copies), 1) into item_count from public.pet_trade_items where trade_id = trade.id;
  label := case
    when item_count <= 1 then public.deez_pet_label(trade.pet_no) || ' - ' || public.deez_variation_label(trade.variation)
    else item_count || ' pets'
  end;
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
  item public.pet_trade_items%rowtype;
  gained numeric := 0;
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
  if exists (select 1 from public.pet_trade_items where trade_id = trade.id) then
    for item in select * from public.pet_trade_items where trade_id = trade.id
    loop
      insert into public.pet_collection (username, pet_no, variation, copies, points)
      values (me, item.pet_no, item.variation, item.copies, item.points)
      on conflict (username, pet_no, variation) do update
        set copies = public.pet_collection.copies + excluded.copies,
            points = public.pet_collection.points + excluded.points;
      gained := gained + item.points;
    end loop;
  else
    insert into public.pet_collection (username, pet_no, variation, copies, points)
    values (me, trade.pet_no, trade.variation, 1, trade.points)
    on conflict (username, pet_no, variation) do update
      set copies = public.pet_collection.copies + 1,
          points = public.pet_collection.points + excluded.points;
    gained := trade.points;
  end if;
  update public.profiles
  set pet_care_points = coalesce(pet_care_points, 0) + gained
  where username = me;
  update public.pet_trades set status = 'opened' where id = trade.id;
  return public.deez_pet_state();
end $$;

revoke all on function public.deez_pet_trade_json(text) from public, anon, authenticated;
revoke all on function public.deez_offer_pet_trade_items(text, jsonb, bigint, text) from public, anon;
revoke all on function public.deez_offer_pet_trade(text, integer, integer, bigint, text) from public, anon;
revoke all on function public.deez_cancel_pet_trade(text) from public, anon;
revoke all on function public.deez_accept_pet_trade(text, text) from public, anon;
revoke all on function public.deez_open_pet_trade(text) from public, anon;
grant execute on function public.deez_offer_pet_trade_items(text, jsonb, bigint, text) to authenticated;
grant execute on function public.deez_offer_pet_trade(text, integer, integer, bigint, text) to authenticated;
grant execute on function public.deez_cancel_pet_trade(text) to authenticated;
grant execute on function public.deez_accept_pet_trade(text, text) to authenticated;
grant execute on function public.deez_open_pet_trade(text) to authenticated;

notify pgrst, 'reload schema';
