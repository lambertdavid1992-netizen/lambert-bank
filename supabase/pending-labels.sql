-- Records how much of each incoming credit went to the pending balance (run after pending-overflow.sql). Safe to run again.

alter table public.transactions add column if not exists to_pending_cents bigint not null default 0;

drop function if exists public.deez_credit_member(text, bigint);

-- Credits a member: wallet first up to the maximum, the rest to pending. Callers check deez_room first.
create function public.deez_credit_member(p_username text, p_cents bigint, out new_balance bigint, out exact_username text, out to_pending bigint)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_balance bigint;
begin
  select balance_cents, username into v_balance, exact_username
  from public.profiles where username ilike trim(p_username) for update;
  if not found then
    return;
  end if;
  to_pending := p_cents - least(p_cents, greatest(9007199254740991 - v_balance, 0));
  update public.profiles
  set balance_cents = balance_cents + (p_cents - to_pending),
      pending_claimed_cents = coalesce(pending_claimed_cents, 0) - to_pending
  where username = exact_username
  returning balance_cents into new_balance;
end;
$$;

revoke all on function public.deez_credit_member(text, bigint) from public, anon, authenticated;

create or replace function public.execute_secure_transfer(p_sender_id uuid, p_sender_username text, p_recipient_username text, p_amount_cents bigint, p_timestamp_str text, p_sender_txn_id text, p_recip_txn_id text)
 returns bigint
 language plpgsql
 security definer
 set search_path = public
as $function$
declare
  v_new_sender_balance bigint;
  v_credit record;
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

  select username into v_exact_recipient_username from profiles where username ilike trim(p_recipient_username);
  if not found then
    raise exception 'Recipient username "%" not found.', p_recipient_username;
  elsif v_exact_sender_username ilike v_exact_recipient_username then
    raise exception 'You cannot send funds to your own account.';
  elsif p_amount_cents > public.deez_room(v_exact_recipient_username) then
    raise exception '@%''s wallet and pending balance are both full, so they can''t receive that much.', v_exact_recipient_username;
  end if;

  update profiles set balance_cents = balance_cents - p_amount_cents
  where user_id = p_sender_id
  returning balance_cents into v_new_sender_balance;
  if v_new_sender_balance < 0 then
    raise exception 'Insufficient funds.';
  end if;

  select * into v_credit from public.deez_credit_member(v_exact_recipient_username, p_amount_cents);

  insert into transactions (id, username, date_time, title, category, type, cents_amount, balance_after_cents, recipient_name)
  values (p_sender_txn_id, v_exact_sender_username, p_timestamp_str, 'Transfer to @' || v_exact_recipient_username, 'Debit', 'DEBIT', p_amount_cents, v_new_sender_balance, v_exact_recipient_username);

  insert into transactions (id, username, date_time, title, category, type, cents_amount, balance_after_cents, recipient_name, to_pending_cents)
  values (p_recip_txn_id, v_exact_recipient_username, p_timestamp_str, 'Transfer from @' || v_exact_sender_username, 'Credit', 'CREDIT', p_amount_cents, v_credit.new_balance, v_exact_sender_username, v_credit.to_pending);

  return v_new_sender_balance;
end;
$function$;

create or replace function public.deez_settle_hold(p_call_id text, p_stamp text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_hold public.call_holds;
  v_seconds integer;
  v_cents integer;
  v_caller_id uuid;
  v_caller_balance bigint;
  v_credit record;
  v_s text;
  v_r text;
begin
  select * into v_hold from public.call_holds where call_id = p_call_id for update;
  if not found then return jsonb_build_object('cents', 0, 'seconds', 0); end if;
  if v_hold.settled then return jsonb_build_object('cents', 0, 'seconds', 0, 'settled', true); end if;

  v_seconds := least(
    v_hold.blocks * 30,
    greatest(0, ceil(extract(epoch from coalesce(v_hold.ended_at, now()) - v_hold.started_at))::integer)
  );
  v_cents := least(v_seconds * case when v_hold.kind = 'voice' then 1 else 2 end, v_hold.held_cents);
  v_cents := least(v_cents::bigint, coalesce(public.deez_room(v_hold.callee), v_cents))::integer;

  select p.user_id into v_caller_id from public.profiles p where lower(p.username) = lower(v_hold.caller) for update;
  update public.profiles set balance_cents = balance_cents + v_hold.held_cents - v_cents
  where user_id = v_caller_id
  returning balance_cents into v_caller_balance;
  update public.call_holds set settled = true, ended_at = coalesce(ended_at, now()) where call_id = p_call_id;

  if v_cents <= 0 then
    return jsonb_build_object('cents', 0, 'seconds', v_seconds, 'refund', v_hold.held_cents);
  end if;

  select * into v_credit from public.deez_credit_member(v_hold.callee, v_cents);

  v_s := public.deez_txn_id();
  v_r := public.deez_txn_id();
  insert into public.transactions (id, username, date_time, title, category, type, cents_amount, balance_after_cents, recipient_name)
  values (v_s, v_hold.caller, coalesce(p_stamp, ''), 'Transfer to @' || v_hold.callee, 'Debit', 'DEBIT', v_cents, v_caller_balance, v_hold.callee);
  insert into public.transactions (id, username, date_time, title, category, type, cents_amount, balance_after_cents, recipient_name, to_pending_cents)
  values (v_r, v_hold.callee, coalesce(p_stamp, ''), 'Transfer from @' || v_hold.caller, 'Credit', 'CREDIT', v_cents, v_credit.new_balance, v_hold.caller, v_credit.to_pending);

  insert into public.messages (sender_username, recipient_username, content, is_read, reactions)
  values (v_hold.caller, v_hold.callee,
    'DEEZCALL|' || p_call_id || '|end|' || v_hold.kind || '|' || v_seconds || '|' || v_cents || '|' || v_s || '|' || v_r,
    true, '{}');

  return jsonb_build_object('cents', v_cents, 'seconds', v_seconds, 'refund', v_hold.held_cents - v_cents);
end;
$$;

revoke all on function public.deez_settle_hold(text, text) from public, anon, authenticated;

notify pgrst, 'reload schema';
