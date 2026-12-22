-- Lets transfers and balances go past $21,474,836.47 (the integer limit in cents) by switching them to bigint.
-- Run this whole file once in the Supabase SQL editor (Database > SQL Editor > New query). Safe to run again.

do $$
declare
  col record;
begin
  for col in
    select table_name, column_name
    from information_schema.columns
    where table_schema = 'public'
      and data_type = 'integer'
      and (table_name, column_name) in (
        ('profiles', 'balance_cents'),
        ('transactions', 'cents_amount'),
        ('transactions', 'balance_after_cents')
      )
  loop
    execute format('alter table public.%I alter column %I type bigint', col.table_name, col.column_name);
  end loop;
end $$;

drop function if exists public.execute_secure_transfer(uuid, text, text, integer, text, text, text);

create or replace function public.execute_secure_transfer(p_sender_id uuid, p_sender_username text, p_recipient_username text, p_amount_cents bigint, p_timestamp_str text, p_sender_txn_id text, p_recip_txn_id text)
 returns bigint
 language plpgsql
 security definer
 set search_path = public
as $function$
declare
  v_new_sender_balance bigint;
  v_new_recipient_balance bigint;
  v_exact_recipient_username text;
  v_exact_sender_username text;
begin
  if p_amount_cents is null or p_amount_cents <= 0 then
    raise exception 'Enter a whole credit amount.';
  end if;
  if coalesce(auth.role(), '') <> 'service_role' and p_sender_id is distinct from auth.uid() then
    raise exception 'You can only send credit from your own account.';
  end if;

  select username into v_exact_sender_username from profiles where user_id = p_sender_id;
  if not found then
    raise exception 'Sender profile not found.';
  end if;

  update profiles set balance_cents = balance_cents - p_amount_cents
  where user_id = p_sender_id
  returning balance_cents into v_new_sender_balance;
  if v_new_sender_balance < 0 then
    raise exception 'Insufficient funds.';
  end if;

  update profiles set balance_cents = balance_cents + p_amount_cents
  where username ilike trim(p_recipient_username)
  returning balance_cents, username into v_new_recipient_balance, v_exact_recipient_username;
  if not found then
    raise exception 'Recipient username "%" not found.', p_recipient_username;
  elsif v_exact_sender_username ilike v_exact_recipient_username then
    raise exception 'You cannot send funds to your own account.';
  end if;

  insert into transactions (id, username, date_time, title, category, type, cents_amount, balance_after_cents, recipient_name)
  values (p_sender_txn_id, v_exact_sender_username, p_timestamp_str, 'Transfer to @' || v_exact_recipient_username, 'Debit', 'DEBIT', p_amount_cents, v_new_sender_balance, v_exact_recipient_username);

  insert into transactions (id, username, date_time, title, category, type, cents_amount, balance_after_cents, recipient_name)
  values (p_recip_txn_id, v_exact_recipient_username, p_timestamp_str, 'Transfer from @' || v_exact_sender_username, 'Credit', 'CREDIT', p_amount_cents, v_new_recipient_balance, v_exact_sender_username);

  return v_new_sender_balance;
end;
$function$;

notify pgrst, 'reload schema';
