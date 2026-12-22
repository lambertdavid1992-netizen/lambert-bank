-- Social room bubbles keep the site theme the sender was using when they sent the message.
-- Only real site themes the sender has unlocked are saved; anything else is saved as the Original (gold) theme.
-- Messages sent before this change have no theme and keep the standard bubble.

alter table public.messages add column if not exists bubble_theme text;

-- Must match SITE_THEMES in lib/theme.ts and MONEY_RANKS in lib/moneyRanks.ts.
create or replace function public.deez_bubble_theme(p_theme text, p_balance bigint)
returns text
language sql
immutable
as $$
  select case
    when t.min_cents is null then 'gold'
    when coalesce(p_balance, 0) >= t.min_cents then t.id
    else 'gold'
  end
  from (select lower(btrim(coalesce(p_theme, 'gold'))) as wanted) w
  left join (values
    ('gold', 0::bigint),
    ('rosanite', 1::bigint),
    ('onyx', 100::bigint),
    ('amethyst', 1000::bigint),
    ('topaz', 10000::bigint),
    ('opal', 100000::bigint),
    ('sapphire', 1000000::bigint),
    ('emerald', 10000000::bigint),
    ('ruby', 100000000::bigint),
    ('tanzanite', 1000000000::bigint),
    ('diamond', 10000000000::bigint),
    ('jade', 100000000000::bigint)
  ) as t(id, min_cents) on t.id = w.wanted;
$$;

drop function if exists public.send_chat_message(text, uuid, text, text, text);

create or replace function public.send_chat_message(p_username text, p_room_id uuid, p_content text, p_timestamp_str text, p_txn_id text, p_theme text default 'gold')
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_text text := btrim(coalesce(p_content, ''));
  v_room record;
  v_user text;
  v_balance bigint;
  v_fee bigint;
  v_theme text;
  v_message_id uuid;
begin /* deez-guard */ if not public.deez_is_admin() and lower(coalesce(p_username, '')) is distinct from lower(coalesce(public.deez_my_username(), '')) then raise exception 'You can only do this for your own account.' using errcode = '42501'; end if;
  if v_text = '' then raise exception 'Type a message first.'; end if;
  if char_length(v_text) > 25000 then raise exception 'Messages can be up to 25,000 characters.'; end if;

  select name, char_rate_cents into v_room from public.rooms where id = p_room_id;
  if not found then raise exception 'Room not found.'; end if;

  select username, balance_cents into v_user, v_balance
  from public.profiles where lower(username) = lower(p_username)
  for update;
  if not found then raise exception 'Profile not found.'; end if;

  v_theme := public.deez_bubble_theme(p_theme, v_balance);

  v_fee := public.deez_room_text_cents(v_text, v_room.char_rate_cents);
  if v_balance < v_fee then
    raise exception 'Not enough credit in your balance. That message costs $% in %.', to_char(v_fee / 100.0, 'FM999,999,999,999,990.00'), v_room.name;
  end if;

  update public.profiles set balance_cents = balance_cents - v_fee
  where username = v_user
  returning balance_cents into v_balance;

  insert into public.transactions (id, username, recipient_name, date_time, title, category, type, cents_amount, balance_after_cents)
  values (
    case when p_txn_id like 'TXN-%' then p_txn_id else public.deez_txn_id() end,
    v_user, null, coalesce(p_timestamp_str, ''), 'Room message in #' || v_room.name, 'Debit', 'DEBIT', v_fee, v_balance
  );

  insert into public.messages (room_id, sender_username, content, bubble_theme)
  values (p_room_id, v_user, v_text, v_theme)
  returning id into v_message_id;

  return v_message_id;
end;
$$;

revoke all on function public.send_chat_message(text, uuid, text, text, text, text) from public, anon;
grant execute on function public.send_chat_message(text, uuid, text, text, text, text) to authenticated;
grant execute on function public.deez_bubble_theme(text, bigint) to authenticated;

notify pgrst, 'reload schema';

select json_build_object(
  'ruby_rich', public.deez_bubble_theme('ruby', 100000000),
  'ruby_poor', public.deez_bubble_theme('ruby', 99999999),
  'fake', public.deez_bubble_theme('hacker', 999999999999),
  'null', public.deez_bubble_theme(null, 5),
  'rosanite_1c', public.deez_bubble_theme('Rosanite', 1),
  'signature', (select string_agg(p.oid::regprocedure::text, ', ') from pg_proc p where p.proname = 'send_chat_message')
)::text as result;
