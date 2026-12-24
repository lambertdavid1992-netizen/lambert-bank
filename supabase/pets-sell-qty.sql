drop function if exists public.deez_sell_pet(integer, integer, boolean, text);
drop function if exists public.deez_sell_pet(integer, integer, boolean, text, integer);

create or replace function public.deez_sell_pet(p_pet_no integer, p_variation integer, p_sell_all boolean, p_timestamp_str text, p_copies integer default null)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  me text;
  owned public.pet_collection%rowtype;
  sold integer;
  payout bigint;
  lost numeric;
  curr_balance bigint;
  pet_name text;
  variation_name text;
  txn_id text;
begin
  select username into me from public.profiles where user_id = auth.uid();
  if me is null then
    raise exception 'Sign in to sell a pet.' using errcode = '42501';
  end if;
  if p_pet_no < 1 or p_pet_no > 10 or p_variation < 1 or p_variation > 5 then
    raise exception 'Choose a collected pet to sell.';
  end if;

  perform 1 from public.profiles where username = me for update;
  select * into owned
  from public.pet_collection
  where username = me and pet_no = p_pet_no and variation = p_variation
  for update;
  if not found then
    raise exception 'That pet is not in collections.';
  end if;

  if p_copies is not null then
    if p_copies < 1 or p_copies > owned.copies then
      raise exception 'Choose how many of that pet to sell.';
    end if;
    sold := p_copies;
  else
    sold := case when coalesce(p_sell_all, false) then owned.copies else 1 end;
  end if;
  payout := public.deez_pet_raise_cost_cents(p_pet_no, p_variation) * sold;
  lost := case
    when sold >= owned.copies then owned.points
    else owned.points * sold / owned.copies
  end;

  perform public.deez_pet_settle(me);
  select coalesce(balance_cents, 0) into curr_balance
  from public.profiles
  where username = me
  for update;

  if curr_balance > 9007199254740991 - payout then
    raise exception 'Your wallet cannot hold that sale.';
  end if;

  update public.profiles
  set balance_cents = curr_balance + payout,
      pet_care_points = greatest(0, coalesce(pet_care_points, 0) - lost)
  where username = me;

  if sold >= owned.copies then
    delete from public.pet_collection
    where username = me and pet_no = p_pet_no and variation = p_variation;
  else
    update public.pet_collection
    set copies = copies - sold,
        points = greatest(0, points - lost)
    where username = me and pet_no = p_pet_no and variation = p_variation;
  end if;

  pet_name := case p_pet_no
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
  variation_name := case p_variation
    when 1 then 'Nature'
    when 2 then 'Aqua'
    when 3 then 'Shadow'
    when 4 then 'Inferno'
    else 'Volt'
  end;

  txn_id := 'TXN-PETS-' || substr(md5(random()::text || clock_timestamp()::text), 1, 12);
  insert into public.transactions (id, username, title, category, type, cents_amount, balance_after_cents, date_time)
  values (
    txn_id,
    me,
    'Pet sale · ' || pet_name || ' - ' || variation_name || case when sold > 1 then ' · x' || sold else '' end,
    'Credit',
    'CREDIT',
    payout,
    curr_balance + payout,
    coalesce(nullif(btrim(p_timestamp_str), ''), to_char(timezone('Australia/Adelaide', now()), 'DD Mon YYYY, HH12:MI am'))
  );

  return public.deez_pet_state();
end $$;

revoke all on function public.deez_sell_pet(integer, integer, boolean, text, integer) from public, anon;
grant execute on function public.deez_sell_pet(integer, integer, boolean, text, integer) to authenticated;

notify pgrst, 'reload schema';

select json_build_object(
  'sell_fn', to_regprocedure('public.deez_sell_pet(integer,integer,boolean,text,integer)') is not null
)::text as result;
