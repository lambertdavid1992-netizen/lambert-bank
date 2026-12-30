-- Luna collection bonus follows the same $10,000 per pet number ladder.
-- Luna is pet 11, so the claim pays $110,000.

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
  if p_pet_no < 1 or p_pet_no > 11 then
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
    coalesce(nullif(btrim(p_timestamp_str), ''), to_char(timezone('UTC', now()), 'DD Mon YYYY, HH12:MI am "UTC"'))
  );

  return public.deez_pet_state();
end $$;

revoke all on function public.deez_claim_pet_collection(integer, text) from public, anon;
grant execute on function public.deez_claim_pet_collection(integer, text) to authenticated;

notify pgrst, 'reload schema';

select (11 * 1000000)::bigint as luna_claim_cents;
