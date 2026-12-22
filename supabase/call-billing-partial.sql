-- Lets a call use up the caller's last few cents.
-- When the balance is below a full 30-second block, the last payment covers as many whole seconds as the balance allows.
-- Paid time is now held_cents divided by the per-second rate instead of blocks * 30.

create or replace function public.deez_call_rate(p_kind text)
returns integer
language sql
immutable
as $$
  select case when p_kind = 'voice' then 1 else 2 end;
$$;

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
  v_rate integer;
  v_paid integer;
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
  v_rate := public.deez_call_rate(v_hold.kind);
  v_paid := v_hold.held_cents / v_rate;
  if v_hold.settled or v_hold.ended_at is not null then
    return jsonb_build_object('ok', false, 'ended', true, 'blocks', v_hold.blocks, 'paid_seconds', v_paid, 'held', v_hold.held_cents, 'balance', v_me.me_balance);
  end if;

  if v_paid > extract(epoch from now() - v_hold.started_at) + 2 then
    return jsonb_build_object('ok', true, 'blocks', v_hold.blocks, 'paid_seconds', v_paid, 'held', v_hold.held_cents, 'balance', v_me.me_balance);
  end if;

  -- Calls are limited to 1 hour.
  if v_paid >= 3600 then
    return jsonb_build_object('ok', false, 'limit', true, 'blocks', v_hold.blocks, 'paid_seconds', v_paid, 'held', v_hold.held_cents, 'balance', v_me.me_balance);
  end if;

  -- Voice is $0.01 per second ($0.30 per block); video is $0.02 per second ($0.60 per block).
  -- Below a full block, pay for as many whole seconds as the balance covers.
  v_block := least(30 * v_rate, (v_me.me_balance / v_rate) * v_rate)::integer;
  if v_block <= 0 then
    return jsonb_build_object('ok', false, 'blocks', v_hold.blocks, 'paid_seconds', v_paid, 'held', v_hold.held_cents, 'balance', v_me.me_balance);
  end if;

  update public.profiles set balance_cents = balance_cents - v_block where user_id = v_me.me_id returning balance_cents into v_balance;
  update public.call_holds set blocks = blocks + 1, held_cents = held_cents + v_block where call_id = p_call_id
  returning * into v_hold;

  return jsonb_build_object('ok', true, 'blocks', v_hold.blocks, 'paid_seconds', v_hold.held_cents / v_rate,
    'held', v_hold.held_cents, 'balance', v_balance, 'final', v_block < 30 * v_rate);
end;
$$;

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
    'paid_seconds', v_hold.held_cents / public.deez_call_rate(v_hold.kind),
    'elapsed', floor(extract(epoch from now() - v_hold.started_at))::integer,
    'ended', v_hold.settled or v_hold.ended_at is not null
  );
end;
$$;

-- Settlement caps billed time at the seconds actually paid for, not blocks * 30.
do $patch$
declare
  d text := pg_get_functiondef('public.deez_settle_hold(text,text)'::regprocedure);
begin
  if position('v_hold.blocks * 30,' in d) = 0 then raise exception 'deez_settle_hold has changed; patch not applied.'; end if;
  execute replace(d, 'v_hold.blocks * 30,', 'v_hold.held_cents / public.deez_call_rate(v_hold.kind),');
end;
$patch$;

revoke all on function public.call_hold(text, text) from public, anon;
revoke all on function public.call_status(text) from public, anon;
grant execute on function public.call_hold(text, text) to authenticated;
grant execute on function public.call_status(text) to authenticated;
