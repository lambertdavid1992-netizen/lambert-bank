-- Wallet maximum follow-up (run after balance-cap.sql). Safe to run again.
-- Messages, file opens and calls to a member at the $90,071,992,547,409.91 maximum still go through:
-- the sender pays only what the recipient's wallet can still take, so nothing is charged into thin air.
-- Gifts are money, so like transfers they are refused with a clear message.

create or replace function public.deez_charge(
  p_sender_id uuid,
  p_sender text,
  p_recipient text,
  p_cents integer,
  p_stamp text,
  p_sender_txn text,
  p_recip_txn text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_room bigint;
  v_cents bigint;
begin
  select 9007199254740991 - balance_cents into v_room
  from public.profiles where username ilike trim(p_recipient);
  v_cents := least(p_cents::bigint, greatest(coalesce(v_room, p_cents), 0));
  if v_cents <= 0 then
    return;
  end if;
  execute format(
    'select public.execute_secure_transfer(p_sender_id => %L, p_sender_username => %L, p_recipient_username => %L, p_amount_cents => %L, p_timestamp_str => %L, p_sender_txn_id => %L, p_recip_txn_id => %L)',
    p_sender_id, p_sender, p_recipient, v_cents, p_stamp, p_sender_txn, p_recip_txn
  );
end;
$$;

revoke all on function public.deez_charge(uuid, text, text, integer, text, text, text) from public, anon, authenticated;

create or replace function public.send_gift(
  p_recipient text,
  p_gift_id text,
  p_timestamp_str text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me record;
  v_recipient text := public.deez_member(p_recipient);
  v_gift record;
  v_recipient_balance bigint;
  v_s text := public.deez_txn_id();
  v_r text := public.deez_txn_id();
begin
  select * into v_me from public.deez_me();
  if v_recipient is null then raise exception 'That member could not be found.'; end if;
  if lower(v_recipient) = lower(v_me.me_name) then raise exception 'You cannot send a gift to yourself.'; end if;
  select * into v_gift from public.deez_gift(p_gift_id);
  if v_gift.gift_cents is null then raise exception 'That gift is not available.'; end if;
  if v_me.me_balance < v_gift.gift_cents then raise exception 'Not enough credit in your balance.'; end if;
  select balance_cents into v_recipient_balance from public.profiles where username = v_recipient;
  if v_recipient_balance + v_gift.gift_cents > 9007199254740991 then
    raise exception 'That would take @% over the $90,071,992,547,409.91 wallet maximum.', v_recipient;
  end if;

  perform public.deez_charge(v_me.me_id, v_me.me_name, v_recipient, v_gift.gift_cents, coalesce(p_timestamp_str, ''), v_s, v_r);

  insert into public.messages (sender_username, recipient_username, content, is_read, reactions)
  values (v_me.me_name, v_recipient, 'DEEZGIFT|' || p_gift_id || '|' || v_gift.gift_cents || '|' || v_gift.gift_name || '|' || v_s || '|' || v_r, false, '{}');

  return jsonb_build_object('cents', v_gift.gift_cents);
end;
$$;

revoke all on function public.send_gift(text, text, text) from public, anon;
grant execute on function public.send_gift(text, text, text) to authenticated;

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
  v_room bigint;
  v_caller_id uuid;
  v_caller_balance bigint;
  v_callee_balance bigint;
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
  select 9007199254740991 - balance_cents into v_room from public.profiles where lower(username) = lower(v_hold.callee);
  v_cents := least(v_cents::bigint, greatest(coalesce(v_room, v_cents), 0))::integer;

  select p.user_id into v_caller_id from public.profiles p where lower(p.username) = lower(v_hold.caller) for update;
  update public.profiles set balance_cents = balance_cents + v_hold.held_cents - v_cents
  where user_id = v_caller_id
  returning balance_cents into v_caller_balance;
  update public.call_holds set settled = true, ended_at = coalesce(ended_at, now()) where call_id = p_call_id;

  if v_cents <= 0 then
    return jsonb_build_object('cents', 0, 'seconds', v_seconds, 'refund', v_hold.held_cents);
  end if;

  update public.profiles set balance_cents = balance_cents + v_cents
  where lower(username) = lower(v_hold.callee)
  returning balance_cents into v_callee_balance;

  v_s := public.deez_txn_id();
  v_r := public.deez_txn_id();
  insert into public.transactions (id, username, date_time, title, category, type, cents_amount, balance_after_cents, recipient_name)
  values (v_s, v_hold.caller, coalesce(p_stamp, ''), 'Transfer to @' || v_hold.callee, 'Debit', 'DEBIT', v_cents, v_caller_balance, v_hold.callee);
  insert into public.transactions (id, username, date_time, title, category, type, cents_amount, balance_after_cents, recipient_name)
  values (v_r, v_hold.callee, coalesce(p_stamp, ''), 'Transfer from @' || v_hold.caller, 'Credit', 'CREDIT', v_cents, v_callee_balance, v_hold.caller);

  insert into public.messages (sender_username, recipient_username, content, is_read, reactions)
  values (v_hold.caller, v_hold.callee,
    'DEEZCALL|' || p_call_id || '|end|' || v_hold.kind || '|' || v_seconds || '|' || v_cents || '|' || v_s || '|' || v_r,
    true, '{}');

  return jsonb_build_object('cents', v_cents, 'seconds', v_seconds, 'refund', v_hold.held_cents - v_cents);
end;
$$;

revoke all on function public.deez_settle_hold(text, text) from public, anon, authenticated;

notify pgrst, 'reload schema';
