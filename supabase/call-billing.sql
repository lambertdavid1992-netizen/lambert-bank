-- Prepaid call billing. Voice and video cost $0.02 per second.
-- The caller prepays $0.60 for each 30-second block. If a block cannot be paid, the call is cut.
-- When the call ends, unused time is refunded and one transfer to the callee is recorded for the whole call.
-- Run this whole file once in the Supabase SQL editor after server-pricing.sql.

create table if not exists public.call_holds (
  call_id text primary key,
  caller text not null,
  callee text not null,
  kind text not null,
  started_at timestamptz not null default now(),
  blocks integer not null default 0,
  held_cents integer not null default 0,
  settled boolean not null default false
);

alter table public.call_holds enable row level security;
revoke all on public.call_holds from public, anon, authenticated;

create or replace function public.deez_call_kind(p_caller text, p_callee text, p_call_id text)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select case when split_part(m.content, '|', 4) = 'voice' then 'voice' else 'video' end
  from public.messages m
  where lower(m.sender_username) = lower(p_caller) and lower(m.recipient_username) = lower(p_callee)
    and m.content like 'DEEZCALL|' || p_call_id || '|request%'
  limit 1;
$$;

revoke all on function public.deez_call_kind(text, text, text) from public, anon, authenticated;

-- Called by the caller when the call connects and at every 30-second boundary.
-- Takes $0.60 for the next block once it is due. Returns ok = false when the block cannot be paid.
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
  if v_hold.settled then
    return jsonb_build_object('ok', false, 'ended', true, 'blocks', v_hold.blocks, 'held', v_hold.held_cents, 'balance', v_me.me_balance);
  end if;

  v_due := floor((extract(epoch from now() - v_hold.started_at) + 2) / 30)::integer + 1;
  if v_hold.blocks >= v_due then
    return jsonb_build_object('ok', true, 'blocks', v_hold.blocks, 'held', v_hold.held_cents, 'balance', v_me.me_balance);
  end if;

  if v_me.me_balance < 60 then
    return jsonb_build_object('ok', false, 'blocks', v_hold.blocks, 'held', v_hold.held_cents, 'balance', v_me.me_balance);
  end if;

  update public.profiles set balance_cents = balance_cents - 60 where user_id = v_me.me_id returning balance_cents into v_balance;
  update public.call_holds set blocks = blocks + 1, held_cents = held_cents + 60 where call_id = p_call_id
  returning * into v_hold;

  return jsonb_build_object('ok', true, 'blocks', v_hold.blocks, 'held', v_hold.held_cents, 'balance', v_balance);
end;
$$;

-- The caller settles once when the call ends. Seconds are capped by the paid blocks and by the time since the call started.
-- Every prepaid cent is returned, then the used time is transferred to the callee as one transaction.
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
  v_callee text := public.deez_member(p_callee);
  v_hold public.call_holds;
  v_seconds integer;
  v_cents integer;
  v_s text;
  v_r text;
begin
  select * into v_me from public.deez_me();
  if v_callee is null or coalesce(p_call_id, '') !~ '^[A-Za-z0-9-]+$' then raise exception 'That call could not be found.'; end if;

  select * into v_hold from public.call_holds where call_id = p_call_id for update;
  if not found or lower(v_hold.caller) <> lower(v_me.me_name) or lower(v_hold.callee) <> lower(v_callee) then
    return jsonb_build_object('cents', 0, 'seconds', 0);
  end if;
  if v_hold.settled then
    return jsonb_build_object('cents', 0, 'seconds', 0, 'settled', true);
  end if;

  v_seconds := least(
    greatest(coalesce(p_seconds, 0), 0),
    v_hold.blocks * 30,
    ceil(extract(epoch from now() - v_hold.started_at))::integer + 5
  );
  v_cents := least(v_seconds * 2, v_hold.held_cents);

  update public.profiles set balance_cents = balance_cents + v_hold.held_cents where user_id = v_me.me_id;
  update public.call_holds set settled = true where call_id = p_call_id;

  if v_cents <= 0 then
    return jsonb_build_object('cents', 0, 'seconds', v_seconds, 'refund', v_hold.held_cents);
  end if;

  v_s := public.deez_txn_id();
  v_r := public.deez_txn_id();
  perform public.deez_charge(v_me.me_id, v_me.me_name, v_callee, v_cents, coalesce(p_timestamp_str, ''), v_s, v_r);

  insert into public.messages (sender_username, recipient_username, content, is_read, reactions)
  values (v_me.me_name, v_callee,
    'DEEZCALL|' || p_call_id || '|end|' || v_hold.kind || '|' || v_seconds || '|' || v_cents || '|' || v_s || '|' || v_r,
    true, '{}');

  return jsonb_build_object('cents', v_cents, 'seconds', v_seconds, 'refund', v_hold.held_cents - v_cents);
end;
$$;

revoke all on function public.call_hold(text, text) from public, anon;
revoke all on function public.settle_call(text, text, integer, text) from public, anon;
grant execute on function public.call_hold(text, text) to authenticated;
grant execute on function public.settle_call(text, text, integer, text) to authenticated;
