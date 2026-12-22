-- Lets the sender remove one of their own direct messages for both people.
-- The message becomes {"t":"","f":[...],"d":1} so the chat shows who removed it.
-- Payment details ("x", and opened-file payment ids) are kept so wallet history still reads correctly.
-- Gifts and calls are payment records and cannot be removed.
-- Replies quoting the removed message have their preview replaced with DEEZREMOVED.

create or replace function public.remove_direct_message(p_message_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me record;
  v_msg public.messages;
  v_body jsonb := '{}'::jsonb;
  v_kept jsonb;
begin
  select * into v_me from public.deez_me();
  select * into v_msg from public.messages where id = p_message_id for update;
  if not found or v_msg.room_id is not null or lower(v_msg.sender_username) <> lower(v_me.me_name) then
    raise exception 'That message could not be found.';
  end if;
  if v_msg.content like 'DEEZ%' then raise exception 'Gifts and calls cannot be removed.'; end if;

  if v_msg.content like '[CHAT]%' then
    begin
      v_body := substr(v_msg.content, 7)::jsonb;
    exception when others then
      v_body := '{}'::jsonb;
    end;
    if v_body ? 'd' then return jsonb_build_object('ok', true); end if;
  end if;

  select coalesce(jsonb_agg(e - 'p' - 'u'), '[]'::jsonb) into v_kept
  from jsonb_array_elements(case when jsonb_typeof(v_body->'f') = 'array' then v_body->'f' else '[]'::jsonb end) e
  where e ? 'os';

  update public.messages
  set content = '[CHAT]' || jsonb_strip_nulls(jsonb_build_object('t', '', 'f', v_kept, 'd', 1, 'x', v_body->'x'))::text,
      reactions = '{}'
  where id = p_message_id;

  update public.messages m
  set content = '[CHAT]' || jsonb_set(substr(m.content, 7)::jsonb, '{r,t}', '"DEEZREMOVED"')::text
  where m.room_id is null
    and m.content like '[CHAT]%' and position(p_message_id::text in m.content) > 0
    and ((lower(m.sender_username) = lower(v_msg.sender_username) and lower(m.recipient_username) = lower(v_msg.recipient_username))
      or (lower(m.sender_username) = lower(v_msg.recipient_username) and lower(m.recipient_username) = lower(v_msg.sender_username)))
    and substr(m.content, 7)::jsonb #>> '{r,i}' = p_message_id::text;

  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.remove_direct_message(uuid) from public, anon;
grant execute on function public.remove_direct_message(uuid) to authenticated;
