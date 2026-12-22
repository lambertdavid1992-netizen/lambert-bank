-- First-message fee ($0.50) must survive chat wipes. Message history alone was resetting it.

create table if not exists public.message_first_contact (
  sender text not null,
  recipient text not null,
  created_at timestamptz not null default now(),
  primary key (sender, recipient)
);

alter table public.message_first_contact enable row level security;

drop policy if exists message_first_contact_read on public.message_first_contact;
create policy message_first_contact_read on public.message_first_contact for select to authenticated
  using (
    public.deez_is_admin()
    or lower(sender) = lower((select public.deez_my_username()))
    or lower(recipient) = lower((select public.deez_my_username()))
  );

-- Seed from existing chat history so current conversations don't get re-billed.
insert into public.message_first_contact (sender, recipient)
select distinct lower(m.sender_username), lower(m.recipient_username)
from public.messages m
where m.room_id is null
  and m.recipient_username is not null
  and m.content not like 'DEEZCALL|%'
  and m.content not like 'Report @%'
on conflict do nothing;

create or replace function public.send_direct_message(
  p_recipient text,
  p_text text,
  p_files jsonb default '[]'::jsonb,
  p_timestamp_str text default ''::text,
  p_reply_to uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me record;
  v_recipient text := public.deez_member(p_recipient);
  v_text text := coalesce(p_text, '');
  v_files jsonb := coalesce(p_files, '[]'::jsonb);
  v_stored jsonb := '[]'::jsonb;
  v_items jsonb := '[]'::jsonb;
  v_file jsonb;
  v_kind text;
  v_path text;
  v_full integer;
  v_price integer;
  v_file_cents integer := 0;
  v_chars integer;
  v_units record;
  v_text_cents integer;
  v_fee integer := 0;
  v_total integer;
  v_self boolean;
  v_body jsonb;
  v_content text;
  v_s text;
  v_r text;
  v_id text;
  v_reply jsonb;
  v_rmsg public.messages;
begin
  select * into v_me from public.deez_me();
  if v_recipient is null then raise exception 'That member could not be found.'; end if;
  if jsonb_typeof(v_files) <> 'array' then raise exception 'Attachments are not valid.'; end if;
  if jsonb_array_length(v_files) > 10 then raise exception 'You can add up to 10 files in one message.'; end if;
  v_chars := char_length(v_text);
  if v_chars > 25000 then raise exception 'A message can have up to 25,000 characters.'; end if;
  if v_chars = 0 and jsonb_array_length(v_files) = 0 then raise exception 'Message is empty.'; end if;

  for v_file in select value from jsonb_array_elements(v_files) loop
    v_path := coalesce(v_file->>'p', '');
    if jsonb_typeof(v_file) <> 'object'
      or v_path !~ ('^chat-view-once/' || v_me.me_id::text || '/[A-Za-z0-9._-]+$')
      or not exists (select 1 from storage.objects o where o.bucket_id = 'chat-files' and o.name = v_path)
      or char_length(coalesce(v_file->>'n', '')) > 255
      or char_length(coalesce(v_file->>'m', '')) > 255 then
      raise exception 'Attachments are not valid.';
    end if;
    v_kind := public.deez_file_kind(v_file->>'n', v_file->>'m', coalesce(v_file->>'v', '') = '1');
    v_full := public.deez_file_open_cents(v_kind);
    v_price := v_full / 2;
    v_file_cents := v_file_cents + v_price;
    v_stored := v_stored || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
      'n', coalesce(nullif(v_file->>'n', ''), 'file'),
      'm', coalesce(nullif(v_file->>'m', ''), 'application/octet-stream'),
      'b', greatest(0, coalesce((v_file->>'b')::bigint, 0)),
      'p', v_path,
      'c', v_full,
      'v', case when v_kind = 'voice' then 1 end
    )));
    v_items := v_items || jsonb_build_array(jsonb_build_object(
      'k', case when v_kind = 'audio' then 'file' else v_kind end,
      'n', coalesce(nullif(v_file->>'n', ''), 'file'),
      'c', v_price
    ));
  end loop;

  if p_reply_to is not null then
    select * into v_rmsg from public.messages m
    where m.id = p_reply_to and m.room_id is null
      and ((lower(m.sender_username) = lower(v_me.me_name) and lower(m.recipient_username) = lower(v_recipient))
        or (lower(m.sender_username) = lower(v_recipient) and lower(m.recipient_username) = lower(v_me.me_name)));
    if not found then raise exception 'The message you are replying to could not be found.'; end if;
    v_reply := jsonb_build_object('i', v_rmsg.id, 's', v_rmsg.sender_username, 't', public.deez_reply_snippet(v_rmsg.content));
  end if;

  v_self := lower(v_me.me_name) = lower(v_recipient);
  v_text_cents := public.deez_text_cents(v_text);
  select * into v_units from public.deez_text_units(v_text);

  v_total := case when v_self then 0 else v_text_cents + v_file_cents end;

  if v_total > 0 then
    if v_me.me_balance < v_total then raise exception 'Not enough credit in your balance.'; end if;
    v_s := public.deez_txn_id();
    v_r := public.deez_txn_id();
    perform public.deez_charge(v_me.me_id, v_me.me_name, v_recipient, v_total, coalesce(p_timestamp_str, ''), v_s, v_r);
  end if;

  if v_total = 0 and jsonb_array_length(v_stored) = 0 and v_reply is null then
    v_content := v_text;
  else
    v_body := jsonb_build_object('t', v_text, 'f', v_stored)
      || case when v_reply is null then '{}'::jsonb else jsonb_build_object('r', v_reply) end;
    if v_total > 0 then
      v_body := v_body || jsonb_build_object('x', jsonb_strip_nulls(jsonb_build_object(
        's', v_s, 'r', v_r, 'n', v_units.chars, 'e', nullif(v_units.emojis, 0), 'tc', v_text_cents, 'c', v_total,
        'p', nullif(v_fee, 0), 'i', v_items
      )));
    end if;
    v_content := '[CHAT]' || v_body::text;
  end if;

  insert into public.messages (sender_username, recipient_username, content, is_read, reactions)
  values (v_me.me_name, v_recipient, v_content, false, '{}')
  returning id::text into v_id;

  return jsonb_build_object('cents', v_total, 'id', v_id);
end;
$$;

revoke all on function public.send_direct_message(text, text, jsonb, text, uuid) from public, anon;
grant execute on function public.send_direct_message(text, text, jsonb, text, uuid) to authenticated;

notify pgrst, 'reload schema';
