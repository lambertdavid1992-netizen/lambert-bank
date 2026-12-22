-- Pay-to-open attachments. Run after server-pricing.sql.
-- Sending an attachment costs half its price, paid to the receiver.
-- Opening it costs the full price, paid by the receiver to the sender.
-- Full prices: video $2.50, photo $0.50, voice note $0.50, document or audio $0.10.
-- New files live in the private chat-files bucket; the receiver can only download a file after paying for it.

insert into storage.buckets (id, name, public)
values ('chat-files', 'chat-files', false)
on conflict (id) do update set public = false;

create table if not exists public.chat_file_access (
  path text primary key,
  message_id uuid not null,
  user_id uuid not null,
  cents integer not null,
  opened_at timestamptz not null default now()
);

alter table public.chat_file_access enable row level security;
revoke all on public.chat_file_access from public, anon, authenticated;

-- Full price to open a file. Sending costs half of this.
create or replace function public.deez_file_open_cents(p_kind text)
returns integer
language sql
immutable
as $$
  select case p_kind when 'video' then 250 when 'image' then 50 when 'voice' then 50 else 10 end;
$$;

-- The receiver may read a file for 15 minutes after paying to open it.
create or replace function public.deez_can_read_chat_file(p_path text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.chat_file_access a
    where a.path = p_path and a.user_id = auth.uid() and a.opened_at > now() - interval '15 minutes'
  );
$$;

revoke all on function public.deez_can_read_chat_file(text) from public, anon;
grant execute on function public.deez_can_read_chat_file(text) to authenticated;

drop policy if exists "chat files upload own folder" on storage.objects;
create policy "chat files upload own folder" on storage.objects
for insert to authenticated
with check (
  bucket_id = 'chat-files'
  and (storage.foldername(name))[1] = 'chat-view-once'
  and (storage.foldername(name))[2] = auth.uid()::text
);

drop policy if exists "chat files read sender or paid receiver" on storage.objects;
create policy "chat files read sender or paid receiver" on storage.objects
for select to authenticated
using (
  bucket_id = 'chat-files'
  and (owner_id = auth.uid()::text or public.deez_can_read_chat_file(name))
);

drop policy if exists "chat files delete sender receiver or admin" on storage.objects;
create policy "chat files delete sender receiver or admin" on storage.objects
for delete to authenticated
using (
  bucket_id = 'chat-files'
  and (
    owner_id = auth.uid()::text
    or public.deez_can_read_chat_file(name)
    or lower(coalesce(auth.jwt() ->> 'email', '')) = 'admin@admin.com'
  )
);

create or replace function public.send_direct_message(
  p_recipient text,
  p_text text,
  p_files jsonb default '[]'::jsonb,
  p_timestamp_str text default ''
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

  if v_total = 0 and jsonb_array_length(v_stored) = 0 then
    v_content := v_text;
  else
    v_body := jsonb_build_object('t', v_text, 'f', v_stored);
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

-- The receiver pays the full price to the sender, then may download the file for 15 minutes.
-- The message is marked opened straight away, so each file can only be bought once.
create or replace function public.open_chat_file(
  p_message_id uuid,
  p_path text,
  p_timestamp_str text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me record;
  v_msg public.messages;
  v_body jsonb;
  v_files jsonb;
  v_file jsonb;
  v_index integer := -1;
  v_kind text;
  v_cents integer;
  v_s text;
  v_r text;
  i integer;
begin
  select * into v_me from public.deez_me();
  select * into v_msg from public.messages where id = p_message_id for update;
  if not found or lower(v_msg.recipient_username) <> lower(v_me.me_name) or lower(v_msg.sender_username) = lower(v_me.me_name)
    or v_msg.content not like '[CHAT]%' then
    raise exception 'That file could not be found.';
  end if;

  if exists (select 1 from public.chat_file_access a where a.path = p_path and a.user_id = v_me.me_id) then
    return jsonb_build_object('cents', 0, 'path', p_path);
  end if;

  v_body := substr(v_msg.content, 7)::jsonb;
  v_files := coalesce(v_body->'f', '[]'::jsonb);
  for i in 0 .. jsonb_array_length(v_files) - 1 loop
    if v_files->i->>'p' = p_path then
      v_index := i;
      v_file := v_files->i;
    end if;
  end loop;
  if v_index < 0 or v_file ? 'o' then raise exception 'That file has already been opened.'; end if;

  v_kind := public.deez_file_kind(v_file->>'n', v_file->>'m', coalesce(v_file->>'v', '') = '1');
  v_cents := public.deez_file_open_cents(v_kind);
  if v_me.me_balance < v_cents then raise exception 'Not enough credit in your balance to open this file.'; end if;

  v_s := public.deez_txn_id();
  v_r := public.deez_txn_id();
  perform public.deez_charge(v_me.me_id, v_me.me_name, v_msg.sender_username, v_cents, coalesce(p_timestamp_str, ''), v_s, v_r);

  insert into public.chat_file_access (path, message_id, user_id, cents) values (p_path, p_message_id, v_me.me_id, v_cents);

  v_file := (v_file - 'p') || jsonb_build_object('o', v_me.me_name, 'oc', v_cents, 'os', v_s, 'or', v_r);
  v_files := jsonb_set(v_files, array[v_index::text], v_file);
  update public.messages
  set content = '[CHAT]' || jsonb_set(v_body, '{f}', v_files)::text, is_read = true
  where id = p_message_id;

  return jsonb_build_object('cents', v_cents, 'path', p_path);
end;
$$;

revoke all on function public.send_direct_message(text, text, jsonb, text) from public, anon;
revoke all on function public.open_chat_file(uuid, text, text) from public, anon;
grant execute on function public.send_direct_message(text, text, jsonb, text) to authenticated;
grant execute on function public.open_chat_file(uuid, text, text) to authenticated;
