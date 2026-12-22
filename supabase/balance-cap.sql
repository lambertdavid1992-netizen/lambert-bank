-- Hard wallet maximum of $90,071,992,547,409.91 (9007199254740991 cents), the largest amount the website handles to the cent.
-- Run this whole file once in the Supabase SQL editor (Database > SQL Editor > New query). Safe to run again.

alter table public.profiles drop constraint if exists profiles_balance_cap;
alter table public.profiles
  add constraint profiles_balance_cap check (balance_cents <= 9007199254740991);

create or replace function public.execute_secure_transfer(p_sender_id uuid, p_sender_username text, p_recipient_username text, p_amount_cents bigint, p_timestamp_str text, p_sender_txn_id text, p_recip_txn_id text)
 returns bigint
 language plpgsql
 security definer
 set search_path = public
as $function$
declare
  v_new_sender_balance bigint;
  v_new_recipient_balance bigint;
  v_recipient_balance bigint;
  v_exact_recipient_username text;
  v_exact_sender_username text;
begin
  if p_amount_cents is null or p_amount_cents <= 0 then
    raise exception 'Enter a whole credit amount.';
  end if;
  if p_amount_cents > 9007199254740991 then
    raise exception 'The most you can send is $90,071,992,547,409.91.';
  end if;
  if coalesce(auth.role(), '') <> 'service_role' and p_sender_id is distinct from auth.uid() then
    raise exception 'You can only send credit from your own account.';
  end if;

  select username into v_exact_sender_username from profiles where user_id = p_sender_id;
  if not found then
    raise exception 'Sender profile not found.';
  end if;

  select balance_cents, username into v_recipient_balance, v_exact_recipient_username
  from profiles where username ilike trim(p_recipient_username);
  if not found then
    raise exception 'Recipient username "%" not found.', p_recipient_username;
  elsif v_exact_sender_username ilike v_exact_recipient_username then
    raise exception 'You cannot send funds to your own account.';
  elsif v_recipient_balance + p_amount_cents > 9007199254740991 then
    raise exception 'That would take @% over the $90,071,992,547,409.91 wallet maximum.', v_exact_recipient_username;
  end if;

  update profiles set balance_cents = balance_cents - p_amount_cents
  where user_id = p_sender_id
  returning balance_cents into v_new_sender_balance;
  if v_new_sender_balance < 0 then
    raise exception 'Insufficient funds.';
  end if;

  update profiles set balance_cents = balance_cents + p_amount_cents
  where username = v_exact_recipient_username
  returning balance_cents into v_new_recipient_balance;

  insert into transactions (id, username, date_time, title, category, type, cents_amount, balance_after_cents, recipient_name)
  values (p_sender_txn_id, v_exact_sender_username, p_timestamp_str, 'Transfer to @' || v_exact_recipient_username, 'Debit', 'DEBIT', p_amount_cents, v_new_sender_balance, v_exact_recipient_username);

  insert into transactions (id, username, date_time, title, category, type, cents_amount, balance_after_cents, recipient_name)
  values (p_recip_txn_id, v_exact_recipient_username, p_timestamp_str, 'Transfer from @' || v_exact_sender_username, 'Credit', 'CREDIT', p_amount_cents, v_new_recipient_balance, v_exact_sender_username);

  return v_new_sender_balance;
end;
$function$;

notify pgrst, 'reload schema';
