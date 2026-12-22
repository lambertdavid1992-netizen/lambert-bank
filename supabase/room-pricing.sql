-- Social rooms charge per character like private messages, at a rate that rises 5x per room.
-- Emojis count as four characters, the total rounds to the nearest cent (minimum $0.01),
-- and the money leaves the sender's balance without being credited to anyone.

alter table public.rooms add column if not exists char_rate_cents numeric;

insert into public.rooms (name, type, fee_cents)
select 'VIPs', 'public', 50000
where not exists (select 1 from public.rooms where name = 'VIPs');

update public.rooms set char_rate_cents = case name
  when 'Noobs' then 0.25
  when 'Commoners' then 1.25
  when 'Upperclass' then 6.25
  when 'Tycoons' then 31.25
  when 'Elites' then 156.25
  when 'Millionaires' then 781.25
  when 'Sovereigns' then 3906.25
  when 'VIPs' then 19531.25
end
where name in ('Noobs', 'Commoners', 'Upperclass', 'Tycoons', 'Elites', 'Millionaires', 'Sovereigns', 'VIPs');

-- Must match roomTextCents() in lib/socialUpgrade.ts.
create or replace function public.deez_room_text_cents(p_text text, p_rate numeric)
returns bigint
language sql
immutable
as $$
  select case when u.chars + u.emojis * 4 = 0 then 0
    else greatest(1, round((u.chars + u.emojis * 4) * coalesce(p_rate, 0.25)))::bigint end
  from public.deez_text_units(p_text) u;
$$;

create or replace function public.send_chat_message(p_username text, p_room_id uuid, p_content text, p_timestamp_str text, p_txn_id text)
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

  insert into public.messages (room_id, sender_username, content)
  values (p_room_id, v_user, v_text)
  returning id into v_message_id;

  return v_message_id;
end;
$$;

revoke all on function public.send_chat_message(text, uuid, text, text, text) from public, anon;
grant execute on function public.send_chat_message(text, uuid, text, text, text) to authenticated;
grant execute on function public.deez_room_text_cents(text, numeric) to anon, authenticated;

notify pgrst, 'reload schema';

select json_build_object(
  'rooms', (select json_agg(json_build_object('name', name, 'rate', char_rate_cents) order by char_rate_cents) from public.rooms),
  'noobs_10_chars', public.deez_room_text_cents('helloworld', 0.25),
  'noobs_6_chars', public.deez_room_text_cents('hello!', 0.25),
  'commoners_1_emoji', public.deez_room_text_cents('🔥', 1.25),
  'vips_1_char', public.deez_room_text_cents('a', 19531.25)
)::text as result;
