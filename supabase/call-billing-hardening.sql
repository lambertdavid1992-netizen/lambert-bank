-- Call billing hardening. Run after call-billing.sql.
-- The server measures every call itself; nothing the browser reports changes the price.
-- Either person can end and settle a call, and the callee can check that the caller is still paying.

alter table public.call_holds add column if not exists ended_at timestamptz;

-- Settles a call from the server clock: refunds the caller's prepaid blocks, then records one transfer for the used time.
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

-- Either person ends the call. p_seconds is ignored; the server clock decides.
create or replace function public.settle_call(
  p_callee text,
  p_call_id text,
  p_seconds integer,
  p_timestamp_str text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me record;
  v_hold public.call_holds;
begin
  select * into v_me from public.deez_me();
  if coalesce(p_call_id, '') !~ '^[A-Za-z0-9-]+$' then raise exception 'That call could not be found.'; end if;

  select * into v_hold from public.call_holds where call_id = p_call_id for update;
  if not found then return jsonb_build_object('cents', 0, 'seconds', 0); end if;
  if lower(v_me.me_name) <> lower(v_hold.caller) and lower(v_me.me_name) <> lower(v_hold.callee) then
    raise exception 'That call could not be found.';
  end if;

  update public.call_holds set ended_at = coalesce(ended_at, now()) where call_id = p_call_id;
  return public.deez_settle_hold(p_call_id, p_timestamp_str);
end;
$$;

-- Lets either person see how much of the call has been paid for, measured by the server.
create or replace function public.call_status(p_call_id text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_name text;
  v_hold public.call_holds;
begin
  select p.username into v_name from public.profiles p where p.user_id = auth.uid();
  if v_name is null then raise exception 'Sign in first.'; end if;
  select * into v_hold from public.call_holds where call_id = p_call_id;
  if not found then return jsonb_build_object('started', false); end if;
  if lower(v_name) <> lower(v_hold.caller) and lower(v_name) <> lower(v_hold.callee) then
    raise exception 'That call could not be found.';
  end if;
  return jsonb_build_object(
    'started', true,
    'paid_seconds', v_hold.blocks * 30,
    'elapsed', floor(extract(epoch from now() - v_hold.started_at))::integer,
    'ended', v_hold.settled or v_hold.ended_at is not null
  );
end;
$$;

-- Stop taking payment once either person has ended the call.
create or replace function public.call_hold(p_callee text, p_call_id text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me record;
  v_callee text := public.deez_member(p_callee);
  v_kind text;
  v_hold public.call_holds;
  v_due integer;
  v_balance bigint;
  v_block integer;
begin
  select * into v_me from public.deez_me();
  if v_callee is null or coalesce(p_call_id, '') !~ '^[A-Za-z0-9-]+$' then raise exception 'That call could not be found.'; end if;

  v_kind := public.deez_call_kind(v_me.me_name, v_callee, p_call_id);
  if v_kind is null then raise exception 'That call could not be found.'; end if;
  if not exists (
    select 1 from public.messages m
    where lower(m.sender_username) = lower(v_callee) and lower(m.recipient_username) = lower(v_me.me_name)
      and m.content = 'DEEZCALL|' || p_call_id || '|accept'
  ) then
    raise exception 'That call has not been answered.';
  end if;

  insert into public.call_holds (call_id, caller, callee, kind)
  values (p_call_id, v_me.me_name, v_callee, v_kind)
  on conflict (call_id) do nothing;

  select * into v_hold from public.call_holds where call_id = p_call_id for update;
  if lower(v_hold.caller) <> lower(v_me.me_name) then raise exception 'That call could not be found.'; end if;
  if v_hold.settled or v_hold.ended_at is not null then
    return jsonb_build_object('ok', false, 'ended', true, 'blocks', v_hold.blocks, 'held', v_hold.held_cents, 'balance', v_me.me_balance);
  end if;

  v_due := floor((extract(epoch from now() - v_hold.started_at) + 2) / 30)::integer + 1;
  if v_hold.blocks >= v_due then
    return jsonb_build_object('ok', true, 'blocks', v_hold.blocks, 'held', v_hold.held_cents, 'balance', v_me.me_balance);
  end if;

  -- Calls are limited to 1 hour (120 blocks of 30 seconds).
  if v_hold.blocks >= 120 then
    return jsonb_build_object('ok', false, 'limit', true, 'blocks', v_hold.blocks, 'held', v_hold.held_cents, 'balance', v_me.me_balance);
  end if;

  -- Voice is $0.01 per second ($0.30 per block); video is $0.02 per second ($0.60 per block).
  v_block := case when v_hold.kind = 'voice' then 30 else 60 end;
  if v_me.me_balance < v_block then
    return jsonb_build_object('ok', false, 'blocks', v_hold.blocks, 'held', v_hold.held_cents, 'balance', v_me.me_balance);
  end if;

  update public.profiles set balance_cents = balance_cents - v_block where user_id = v_me.me_id returning balance_cents into v_balance;
  update public.call_holds set blocks = blocks + 1, held_cents = held_cents + v_block where call_id = p_call_id
  returning * into v_hold;

  return jsonb_build_object('ok', true, 'blocks', v_hold.blocks, 'held', v_hold.held_cents, 'balance', v_balance);
end;
$$;

revoke all on function public.call_status(text) from public, anon;
revoke all on function public.call_hold(text, text) from public, anon;
revoke all on function public.settle_call(text, text, integer, text) from public, anon;
grant execute on function public.call_status(text) to authenticated;
grant execute on function public.call_hold(text, text) to authenticated;
grant execute on function public.settle_call(text, text, integer, text) to authenticated;
