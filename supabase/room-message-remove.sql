-- Lets the sender, or King David, remove one public room message for everyone.
-- A sender's own removal is stored as DEEZREMOVED.
-- King David removing someone else's message is stored as DEEZREMOVED|moderator.
-- The charge for sending it is not refunded.
-- Replies quoting it keep that same marker in the preview.

create or replace function public.remove_room_message(p_message_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me record;
  v_msg public.messages;
  v_marker text;
begin
  select * into v_me from public.deez_me();
  select * into v_msg from public.messages where id = p_message_id and room_id is not null for update;
  if not found then
    raise exception 'That message could not be found.';
  end if;
  if not public.deez_is_admin() and lower(v_msg.sender_username) <> lower(v_me.me_name) then
    raise exception 'That message could not be found.';
  end if;
  if v_msg.content = 'DEEZREMOVED' or v_msg.content like 'DEEZREMOVED|%' then
    return jsonb_build_object('ok', true);
  end if;

  v_marker := case
    when public.deez_is_admin() and lower(v_msg.sender_username) <> lower(v_me.me_name) then 'DEEZREMOVED|moderator'
    else 'DEEZREMOVED'
  end;

  update public.messages
  set content = v_marker,
      reactions = '{}'
  where id = p_message_id;

  update public.messages m
  set content =
    'DEEZRPLY|' || p_message_id::text || '|' ||
    split_part(split_part(m.content, E'\n', 1), '|', 3) ||
    '|' || v_marker || E'\n' ||
    substr(m.content, position(E'\n' in m.content) + 1)
  where m.room_id = v_msg.room_id
    and m.content like 'DEEZRPLY|%'
    and split_part(split_part(m.content, E'\n', 1), '|', 2) = p_message_id::text
    and position(E'\n' in m.content) > 0;

  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.remove_room_message(uuid) from public, anon;
grant execute on function public.remove_room_message(uuid) to authenticated;
