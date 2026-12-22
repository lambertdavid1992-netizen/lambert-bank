-- Gifts are held until opened (run after gift-opened.sql). Safe to run again.
-- Sending takes the money from the sender straight away and records their debit; nobody is credited yet.
-- Opening (recipient only, once) credits the recipient, records their credit and marks the message opened.
-- Gift message: DEEZGIFT|gift id|cents|name|sender txn|recipient txn (blank until opened)[|opened]

-- Opening now happens in deez_open_gift, so the browser can no longer mark a gift opened by itself.
do $$
declare d text;
begin
  d := pg_get_functiondef('public.deez_guard_message_write()'::regprocedure);
  if position('|opened' in d) > 0 then
    d := replace(d, $r$if old.content like 'DEEZGIFT|%' and old.content not like '%|opened' and new.content = old.content || '|opened'
    and lower(coalesce(old.recipient_username, '')) = lower(coalesce(public.deez_my_username(), '')) then
    return new;
  end if;

  $r$, '');
    execute d;
  end if;
end $$;

create or replace function public.send_gift(p_recipient text, p_gift_id text, p_timestamp_str text default '')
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
  v_balance bigint;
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

  update public.profiles set balance_cents = balance_cents - v_gift.gift_cents
  where user_id = v_me.me_id
  returning balance_cents into v_balance;
  if v_balance < 0 then raise exception 'Not enough credit in your balance.'; end if;

  insert into public.transactions (id, username, date_time, title, category, type, cents_amount, balance_after_cents, recipient_name)
  values (v_s, v_me.me_name, coalesce(p_timestamp_str, ''), 'Transfer to @' || v_recipient, 'Debit', 'DEBIT', v_gift.gift_cents, v_balance, v_recipient);

  insert into public.messages (sender_username, recipient_username, content, is_read, reactions)
  values (v_me.me_name, v_recipient, 'DEEZGIFT|' || p_gift_id || '|' || v_gift.gift_cents || '|' || v_gift.gift_name || '|' || v_s || '|', false, '{}');

  return jsonb_build_object('cents', v_gift.gift_cents);
end;
$$;

create or replace function public.deez_open_gift(p_message_id text, p_timestamp_str text default '')
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_msg record;
  v_parts text[];
  v_cents bigint;
  v_r text;
  v_credit record;
begin
  select id, sender_username, recipient_username, content into v_msg
  from public.messages where id::text = p_message_id and content like 'DEEZGIFT|%'
  for update;
  if not found then raise exception 'That gift could not be found.'; end if;
  if lower(v_msg.recipient_username) is distinct from lower(coalesce(public.deez_my_username(), '')) then
    raise exception 'Only the person this gift was sent to can open it.' using errcode = '42501';
  end if;
  if v_msg.content like '%|opened' then
    return jsonb_build_object('cents', 0, 'already_opened', true);
  end if;

  v_parts := string_to_array(v_msg.content, '|');
  v_cents := v_parts[3]::bigint;

  -- Gifts sent before holding began were credited on send; opening only marks them.
  if coalesce(v_parts[6], '') <> '' then
    update public.messages set content = v_msg.content || '|opened' where id = v_msg.id;
    return jsonb_build_object('cents', 0, 'already_credited', true);
  end if;

  if v_cents > public.deez_room(v_msg.recipient_username) then
    raise exception 'Your wallet and pending balance are both full, so this gift stays wrapped until you have room.';
  end if;

  select * into v_credit from public.deez_credit_member(v_msg.recipient_username, v_cents);
  v_r := public.deez_txn_id();
  insert into public.transactions (id, username, date_time, title, category, type, cents_amount, balance_after_cents, recipient_name, to_pending_cents)
  values (v_r, v_credit.exact_username, coalesce(p_timestamp_str, ''), 'Transfer from @' || v_msg.sender_username, 'Credit', 'CREDIT', v_cents, v_credit.new_balance, v_msg.sender_username, v_credit.to_pending);

  update public.messages
  set content = array_to_string(v_parts[1:5], '|') || '|' || v_r || '|opened'
  where id = v_msg.id;

  return jsonb_build_object('cents', v_cents, 'balance', v_credit.new_balance);
end;
$$;

revoke all on function public.send_gift(text, text, text) from public, anon;
grant execute on function public.send_gift(text, text, text) to authenticated;
revoke all on function public.deez_open_gift(text, text) from public, anon;
grant execute on function public.deez_open_gift(text, text) to authenticated;

notify pgrst, 'reload schema';

select json_build_object(
  'browser_open_removed', position('|opened' in pg_get_functiondef('public.deez_guard_message_write()'::regprocedure)) = 0,
  'send_holds', position('deez_charge' in pg_get_functiondef('public.send_gift(text,text,text)'::regprocedure)) = 0,
  'open_fn', to_regprocedure('public.deez_open_gift(text,text)') is not null
)::text as result;
