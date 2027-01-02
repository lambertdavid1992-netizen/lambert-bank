-- Set bonuses (101 Ultimate, 102 Mystery, 103 every card) and card order saved to the account.
-- Safe to run again.

begin;

alter table public.pet_collection_claims drop constraint if exists pet_collection_claims_pet_no_check;
alter table public.pet_collection_claims add constraint pet_collection_claims_pet_no_check
  check (pet_no between 1 and 11 or pet_no between 101 and 103);

create or replace function public.deez_claim_pet_collection(p_pet_no integer, p_timestamp_str text)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  me text;
  owned integer;
  needed integer;
  prize bigint;
  label text;
  curr_balance bigint;
  txn_id text;
begin
  select username into me from public.profiles where user_id = (select auth.uid());
  if me is null then
    raise exception 'Sign in to claim a collection bonus.' using errcode = '42501';
  end if;
  if p_pet_no is null or not (p_pet_no between 1 and 11 or p_pet_no between 101 and 103) then
    raise exception 'Choose a pet collection to claim.';
  end if;
  perform 1 from public.profiles where username = me for update;
  if exists (
    select 1 from public.pet_collection_claims
    where username = me and pet_no = p_pet_no
  ) then
    raise exception 'That collection bonus was already claimed.';
  end if;

  if p_pet_no = 101 then
    needed := 11; prize := 80000000; label := 'Ultimate set';
    select count(*) into owned from public.pet_collection where username = me and copies > 0 and pet_no <= 11 and variation = 6;
  elsif p_pet_no = 102 then
    needed := 5; prize := 100000000; label := 'Mystery set';
    select count(*) into owned from public.pet_collection where username = me and copies > 0 and pet_no between 13 and 17;
  elsif p_pet_no = 103 then
    needed := 73; prize := 600000000; label := 'All cards set';
    select count(*) into owned from public.pet_collection where username = me and copies > 0;
  else
    needed := 5; prize := (p_pet_no * 1000000)::bigint; label := public.deez_pet_label(p_pet_no);
    select count(*) into owned from public.pet_collection where username = me and copies > 0 and pet_no = p_pet_no and variation between 1 and 5;
    if owned < needed then
      raise exception 'Collect every variation of this pet before claiming the bonus.';
    end if;
  end if;
  if owned < needed then
    raise exception 'Hold every card in this set to claim the bonus.';
  end if;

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
    'Pet collection · ' || label,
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

create table if not exists public.pet_deck_orders (
  username text primary key references public.profiles (username) on delete cascade on update cascade,
  card_order text[] not null default '{}',
  updated_at timestamptz not null default now()
);
alter table public.pet_deck_orders enable row level security;
revoke all on table public.pet_deck_orders from public, anon, authenticated;

create or replace function public.deez_pet_deck_order()
returns json
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me text;
begin
  select username into me from public.profiles where user_id = (select auth.uid());
  if me is null then
    raise exception 'Sign in to see your pets.' using errcode = '42501';
  end if;
  return (select to_json(card_order) from public.pet_deck_orders where username = me);
end $$;

create or replace function public.deez_save_pet_deck_order(p_order text[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me text;
begin
  select username into me from public.profiles where user_id = (select auth.uid());
  if me is null then
    raise exception 'Sign in to arrange your pets.' using errcode = '42501';
  end if;
  if p_order is null or cardinality(p_order) > 5000
     or exists (select 1 from unnest(p_order) c where c is null or c !~ '^[0-9]{1,2}:[0-9]:[0-9]{1,5}$') then
    raise exception 'That card order is not valid.';
  end if;
  insert into public.pet_deck_orders (username, card_order) values (me, p_order)
  on conflict (username) do update set card_order = excluded.card_order, updated_at = now();
end $$;

revoke all on function public.deez_pet_deck_order() from public, anon;
revoke all on function public.deez_save_pet_deck_order(text[]) from public, anon;
grant execute on function public.deez_pet_deck_order() to authenticated;
grant execute on function public.deez_save_pet_deck_order(text[]) to authenticated;

do $$
declare
  d text := pg_get_functiondef((select oid from pg_proc where proname = 'deez_admin_reset' and pronamespace = 'public'::regnamespace));
begin
  if position('pet_deck_orders' in d) = 0 then
    d := replace(d, 'delete from public.pet_merge_unlocks where true;',
      'delete from public.pet_merge_unlocks where true; delete from public.pet_deck_orders where true;');
    d := replace(d, 'delete from public.pet_merge_unlocks where lower(username) = t;',
      'delete from public.pet_merge_unlocks where lower(username) = t; delete from public.pet_deck_orders where lower(username) = t;');
    execute d;
  end if;
end $$;

commit;

notify pgrst, 'reload schema';
