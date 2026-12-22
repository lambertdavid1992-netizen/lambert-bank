-- Replies to individual messages.
-- send_direct_message takes an optional p_reply_to message id. The server checks it belongs to the same chat
-- and stores {"r": {"i": id, "s": sender, "t": short preview}} in the [CHAT] body. Pricing is unchanged.

create or replace function public.deez_reply_snippet(p_content text)
returns text
language plpgsql
immutable
as $$
declare
  v_body jsonb;
begin
  if p_content like '[CHAT]%' then
    begin
      v_body := substr(p_content, 7)::jsonb;
    exception when others then
      return 'Message';
    end;
    if coalesce(btrim(v_body->>'t'), '') <> '' then return left(v_body->>'t', 120); end if;
    if jsonb_array_length(coalesce(v_body->'f', '[]'::jsonb)) > 0 then return 'Attachment'; end if;
    return 'Message';
  end if;
  if p_content like 'DEEZGIFT|%' then return 'Gift'; end if;
  if p_content like 'DEEZCALL|%' then return 'Call'; end if;
  if p_content like '[VIEW_ONCE%' then return 'Attachment'; end if;
  return left(coalesce(p_content, ''), 120);
end;
$$;

do $patch$
declare
  d text := pg_get_functiondef('public.send_direct_message(text,text,jsonb,text)'::regprocedure);
  parts text[] := array[
    'p_timestamp_str text DEFAULT ''''::text)',
    'v_id text;',
    'v_self := lower(v_me.me_name) = lower(v_recipient);',
    'if v_total = 0 and jsonb_array_length(v_stored) = 0 then',
    'v_body := jsonb_build_object(''t'', v_text, ''f'', v_stored);'
  ];
  p text;
begin
  foreach p in array parts loop
    if position(p in d) = 0 then raise exception 'send_direct_message has changed; missing: %', p; end if;
  end loop;

  d := replace(d, parts[1], 'p_timestamp_str text DEFAULT ''''::text, p_reply_to uuid DEFAULT NULL::uuid)');
  d := replace(d, parts[2], 'v_id text;
  v_reply jsonb;
  v_rmsg public.messages;');
  d := replace(d, parts[3], 'if p_reply_to is not null then
    select * into v_rmsg from public.messages m
    where m.id = p_reply_to and m.room_id is null
      and ((lower(m.sender_username) = lower(v_me.me_name) and lower(m.recipient_username) = lower(v_recipient))
        or (lower(m.sender_username) = lower(v_recipient) and lower(m.recipient_username) = lower(v_me.me_name)));
    if not found then raise exception ''The message you are replying to could not be found.''; end if;
    v_reply := jsonb_build_object(''i'', v_rmsg.id, ''s'', v_rmsg.sender_username, ''t'', public.deez_reply_snippet(v_rmsg.content));
  end if;

  v_self := lower(v_me.me_name) = lower(v_recipient);');
  d := replace(d, parts[4], 'if v_total = 0 and jsonb_array_length(v_stored) = 0 and v_reply is null then');
  d := replace(d, parts[5], 'v_body := jsonb_build_object(''t'', v_text, ''f'', v_stored)
      || case when v_reply is null then ''{}''::jsonb else jsonb_build_object(''r'', v_reply) end;');

  drop function public.send_direct_message(text, text, jsonb, text);
  execute d;
end;
$patch$;

revoke all on function public.send_direct_message(text, text, jsonb, text, uuid) from public, anon;
grant execute on function public.send_direct_message(text, text, jsonb, text, uuid) to authenticated;
