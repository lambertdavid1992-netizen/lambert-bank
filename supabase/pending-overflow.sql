-- Overflow to pending balance (run after balance-cap.sql and cap-overflow.sql). Safe to run again.
-- Money arriving after a wallet reaches $90,071,992,547,409.91 goes to the member's pending balance,
-- which has the same maximum. Claiming moves only what fits into the wallet.
-- Pending = time earnings - pending_claimed_cents, so overflow is added by lowering pending_claimed_cents.

create or replace function public.deez_pending_cents(p_seconds bigint, p_claimed bigint)
returns bigint
language sql
immutable
as $$
  select round(greatest(0, (coalesce(p_seconds, 0) * 0.2) * (1.00 + floor(coalesce(p_seconds, 0) / 86400) * 0.1) - coalesce(p_claimed, 0)))::bigint;
$$;

-- How much more a member can receive across wallet and pending.
create or replace function public.deez_room(p_username text)
returns bigint
language sql
stable
security definer
set search_path = public
as $$
  select greatest(9007199254740991 - balance_cents, 0)
       + greatest(9007199254740991 - public.deez_pending_cents(accumulated_session_seconds, pending_claimed_cents), 0)
  from public.profiles where username ilike trim(p_username);
$$;

-- Credits a member: wallet first up to the maximum, the rest to pending. Callers check deez_room first.
create or replace function public.deez_credit_member(p_username text, p_cents bigint, out new_balance bigint, out exact_username text)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_balance bigint;
  v_to_wallet bigint;
begin
  select balance_cents, username into v_balance, exact_username
  from public.profiles where username ilike trim(p_username) for update;
  if not found then
    return;
  end if;
  v_to_wallet := least(p_cents, greatest(9007199254740991 - v_balance, 0));
  update public.profiles
  set balance_cents = balance_cents + v_to_wallet,
      pending_claimed_cents = coalesce(pending_claimed_cents, 0) - (p_cents - v_to_wallet)
  where username = exact_username
  returning balance_cents into new_balance;
end;
$$;

revoke all on function public.deez_room(text) from public, anon, authenticated;
revoke all on function public.deez_credit_member(text, bigint) from public, anon, authenticated;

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

  select new_balance into v_new_recipient_balance from public.deez_credit_member(v_exact_recipient_username, p_amount_cents);

  insert into transactions (id, username, date_time, title, category, type, cents_amount, balance_after_cents, recipient_name)
  values (p_sender_txn_id, v_exact_sender_username, p_timestamp_str, 'Transfer to @' || v_exact_recipient_username, 'Debit', 'DEBIT', p_amount_cents, v_new_sender_balance, v_exact_recipient_username);

  insert into transactions (id, username, date_time, title, category, type, cents_amount, balance_after_cents, recipient_name)
  values (p_recip_txn_id, v_exact_recipient_username, p_timestamp_str, 'Transfer from @' || v_exact_sender_username, 'Credit', 'CREDIT', p_amount_cents, v_new_recipient_balance, v_exact_sender_username);

  return v_new_sender_balance;
end;
$function$;

-- Messages, file opens and calls: the sender pays in full unless wallet and pending are both full,
-- in which case they pay only what still fits (often nothing).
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
  v_cents bigint;
begin
  v_cents := least(p_cents::bigint, coalesce(public.deez_room(p_recipient), p_cents));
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
  v_s text := public.deez_txn_id();
  v_r text := public.deez_txn_id();
begin
  select * into v_me from public.deez_me();
  if v_recipient is null then raise exception 'That member could not be found.'; end if;
  if lower(v_recipient) = lower(v_me.me_name) then raise exception 'You cannot send a gift to yourself.'; end if;
  select * into v_gift from public.deez_gift(p_gift_id);
  if v_gift.gift_cents is null then raise exception 'That gift is not available.'; end if;
  if v_me.me_balance < v_gift.gift_cents then raise exception 'Not enough credit in your balance.'; end if;
  if v_gift.gift_cents > public.deez_room(v_recipient) then
    raise exception '@%''s wallet and pending balance are both full, so they can''t receive gifts right now.', v_recipient;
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
  v_cents := least(v_cents::bigint, coalesce(public.deez_room(v_hold.callee), v_cents))::integer;

  select p.user_id into v_caller_id from public.profiles p where lower(p.username) = lower(v_hold.caller) for update;
  update public.profiles set balance_cents = balance_cents + v_hold.held_cents - v_cents
  where user_id = v_caller_id
  returning balance_cents into v_caller_balance;
  update public.call_holds set settled = true, ended_at = coalesce(ended_at, now()) where call_id = p_call_id;

  if v_cents <= 0 then
    return jsonb_build_object('cents', 0, 'seconds', v_seconds, 'refund', v_hold.held_cents);
  end if;

  select new_balance into v_callee_balance from public.deez_credit_member(v_hold.callee, v_cents);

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

-- Same as the live version, but only claims what fits under the wallet maximum; the rest stays pending.
CREATE OR REPLACE FUNCTION public.claim_pending_balance(p_user_id uuid, p_username text, p_timestamp_str text, p_txn_id text, p_client_seconds bigint)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
DECLARE
    db_accumulated BIGINT;
    last_hb TIMESTAMPTZ;
    max_allowed_client_seconds BIGINT;
    effective_seconds BIGINT;
    total_earned NUMERIC;
    already_claimed NUMERIC;
    unclaimed_cents BIGINT;
    claim_cents BIGINT;
    curr_balance BIGINT;
    current_multiplier NUMERIC;
    total_days INT;
    v_caller_username TEXT;
BEGIN
    SELECT username INTO v_caller_username
    FROM profiles
    WHERE user_id = auth.uid();

    IF v_caller_username IS NULL OR v_caller_username <> p_username THEN
        RAISE EXCEPTION 'Unauthorized: You can only claim your own balance.';
    END IF;

    SELECT COALESCE(accumulated_session_seconds, 0), COALESCE(balance_cents, 0), COALESCE(pending_claimed_cents, 0), last_heartbeat_timestamp
    INTO db_accumulated, curr_balance, already_claimed, last_hb
    FROM profiles
    WHERE username = p_username AND user_id = p_user_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Profile not found.';
    END IF;

    IF last_hb IS NOT NULL THEN
        max_allowed_client_seconds := db_accumulated + GREATEST(0, EXTRACT(EPOCH FROM (NOW() - last_hb))::BIGINT) + 10;
    ELSE
        max_allowed_client_seconds := db_accumulated + 10;
    END IF;

    IF p_client_seconds > max_allowed_client_seconds THEN
        effective_seconds := max_allowed_client_seconds;
    ELSE
        effective_seconds := GREATEST(db_accumulated, p_client_seconds);
    END IF;

    total_days := FLOOR(effective_seconds / 86400)::INT;
    current_multiplier := 1.00 + (total_days * 0.1);

    total_earned := (effective_seconds * 0.2) * current_multiplier;
    unclaimed_cents := ROUND(GREATEST(0, total_earned - already_claimed))::BIGINT;

    IF unclaimed_cents < 3 THEN
        RAISE EXCEPTION 'Minimum transfer amount is $0.03';
    END IF;

    claim_cents := LEAST(unclaimed_cents, GREATEST(9007199254740991 - curr_balance, 0));
    IF claim_cents < 3 THEN
        RAISE EXCEPTION 'Your wallet is at the $90,071,992,547,409.91 maximum. Your pending balance stays safe until you have room.';
    END IF;

    UPDATE profiles
    SET accumulated_session_seconds = effective_seconds,
        accumulated_days = total_days,
        last_heartbeat_timestamp = NOW(),
        balance_cents = curr_balance + claim_cents,
        pending_claimed_cents = already_claimed + claim_cents
    WHERE username = p_username;

    INSERT INTO transactions (id, username, title, category, type, cents_amount, balance_after_cents, date_time)
    VALUES (
        p_txn_id,
        p_username,
        'Pending Balance Transfer',
        'Credit',
        'CREDIT',
        claim_cents,
        curr_balance + claim_cents,
        p_timestamp_str
    );

    RETURN curr_balance + claim_cents;
END;
$function$;

notify pgrst, 'reload schema';
