-- Public room replies (fee on visible text only), tighten posts wall + public message deletes.

drop function if exists public.send_chat_message(text, uuid, text, text, text);
drop function if exists public.send_chat_message(text, uuid, text, text, text, text);
drop function if exists public.send_chat_message(text, uuid, text, text, text, text, uuid, text, text);

create or replace function public.send_chat_message(
  p_username text,
  p_room_id uuid,
  p_content text,
  p_timestamp_str text,
  p_txn_id text,
  p_theme text default 'gold',
  p_reply_to uuid default null,
  p_reply_sender text default null,
  p_reply_text text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_text text := btrim(coalesce(p_content, ''));
  v_stored text;
  v_room record;
  v_user text;
  v_balance bigint;
  v_fee bigint;
  v_theme text;
  v_message_id uuid;
  v_preview text;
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

  v_stored := v_text;
  if p_reply_to is not null then
    v_preview := replace(replace(left(btrim(coalesce(p_reply_text, '')), 120), E'\n', ' '), '|', '/');
    v_stored := 'DEEZRPLY|' || p_reply_to::text || '|' || replace(coalesce(p_reply_sender, ''), '|', '') || '|' || v_preview || E'\n' || v_text;
  end if;

  insert into public.messages (room_id, sender_username, content, bubble_theme)
  values (p_room_id, v_user, v_stored, v_theme)
  returning id into v_message_id;

  return v_message_id;
end;
$$;

revoke all on function public.send_chat_message(text, uuid, text, text, text, text, uuid, text, text) from public, anon;
grant execute on function public.send_chat_message(text, uuid, text, text, text, text, uuid, text, text) to authenticated;

-- Original threads only on own wall; DEEZ* system/photo rows still allowed as author.
drop policy if exists posts_insert on public.posts;
create policy posts_insert on public.posts for insert to authenticated
  with check (
    public.deez_is_admin()
    or (
      lower(username) = lower((select public.deez_my_username()))
      and (
        content like 'DEEZ%'
        or lower(profile_username) = lower(username)
      )
    )
  );

-- Public room messages: admin-only delete. DMs still deletable by participants.
drop policy if exists messages_delete on public.messages;
create policy messages_delete on public.messages for delete to authenticated
  using (
    public.deez_is_admin()
    or (
      room_id is null
      and (
        lower(sender_username) = lower((select public.deez_my_username()))
        or lower(recipient_username) = lower((select public.deez_my_username()))
      )
    )
  );

notify pgrst, 'reload schema';
