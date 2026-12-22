-- Server-side pricing for direct messages, attachments, gifts and calls.
-- Run this whole file once in the Supabase SQL editor (Database > SQL Editor > New query).
-- Text costs $0.0025 per character (spaces included) and $0.01 per emoji, rounded to the nearest cent, minimum $0.01.

-- Same as before, plus: only the signed-in owner can send from an account, and only positive amounts.
DROP FUNCTION IF EXISTS public.execute_secure_transfer(uuid, text, text, integer, text, text, text);
CREATE OR REPLACE FUNCTION public.execute_secure_transfer(p_sender_id uuid, p_sender_username text, p_recipient_username text, p_amount_cents bigint, p_timestamp_str text, p_sender_txn_id text, p_recip_txn_id text)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = public
AS $function$
DECLARE
  v_new_sender_balance BIGINT;
  v_new_recipient_balance BIGINT;
  v_exact_recipient_username TEXT;
  v_exact_sender_username TEXT;
BEGIN
  IF p_amount_cents IS NULL OR p_amount_cents <= 0 THEN
    RAISE EXCEPTION 'Enter a whole credit amount.';
  END IF;
  IF coalesce(auth.role(), '') <> 'service_role' AND p_sender_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'You can only send credit from your own account.';
  END IF;

  SELECT username INTO v_exact_sender_username FROM profiles WHERE user_id = p_sender_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sender profile not found.';
  END IF;

  UPDATE profiles SET balance_cents = balance_cents - p_amount_cents
  WHERE user_id = p_sender_id
  RETURNING balance_cents INTO v_new_sender_balance;
  IF v_new_sender_balance < 0 THEN
    RAISE EXCEPTION 'Insufficient funds.';
  END IF;

  UPDATE profiles SET balance_cents = balance_cents + p_amount_cents
  WHERE username ILIKE TRIM(p_recipient_username)
  RETURNING balance_cents, username INTO v_new_recipient_balance, v_exact_recipient_username;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Recipient username "%" not found.', p_recipient_username;
  ELSIF v_exact_sender_username ILIKE v_exact_recipient_username THEN
    RAISE EXCEPTION 'You cannot send funds to your own account.';
  END IF;

  INSERT INTO transactions (id, username, date_time, title, category, type, cents_amount, balance_after_cents, recipient_name)
  VALUES (p_sender_txn_id, v_exact_sender_username, p_timestamp_str, 'Transfer to @' || v_exact_recipient_username, 'Debit', 'DEBIT', p_amount_cents, v_new_sender_balance, v_exact_recipient_username);

  INSERT INTO transactions (id, username, date_time, title, category, type, cents_amount, balance_after_cents, recipient_name)
  VALUES (p_recip_txn_id, v_exact_recipient_username, p_timestamp_str, 'Transfer from @' || v_exact_sender_username, 'Credit', 'CREDIT', p_amount_cents, v_new_recipient_balance, v_exact_sender_username);

  RETURN v_new_sender_balance;
END;
$function$;

create or replace function public.deez_txn_id()
returns text
language sql
volatile
as $$
  select 'TXN-' || right((extract(epoch from clock_timestamp()) * 1000)::bigint::text, 6)
    || '-' || (1000 + floor(random() * 9000))::int::text;
$$;

-- Must match messageTextUnits() in lib/socialUpgrade.ts. Skin tones, joined emoji and flags count as one emoji.
create or replace function public.deez_text_units(p_text text, out chars integer, out emojis integer)
language plpgsql
immutable
as $$
declare
  pict constant text := '\U0001F000-\U0001F1E5\U0001F200-\U0001F3FA\U0001F400-\U0001FAFF\u2600-\u27BF\u2B05-\u2B07\u2B1B\u2B1C\u2B50\u2B55\u231A\u231B\u23E9-\u23F3\u23F8-\u23FA\u2934\u2935\u3030\u303D\u3297\u3299\u203C\u2049\u2139\u2194-\u2199\u21A9\u21AA\u2328\u23CF\u24C2\u25AA\u25AB\u25B6\u25C0\u25FB-\u25FE';
  t text := replace(coalesce(p_text, ''), chr(8288), '');
  flag_letters integer;
begin
  t := regexp_replace(t, '[\uFE0E\uFE0F\u20E3\U0001F3FB-\U0001F3FF\U000E0020-\U000E007F]', '', 'g');
  t := regexp_replace(t, '\u200D[' || pict || ']', '', 'g');
  t := regexp_replace(t, '\u200D', '', 'g');
  emojis := char_length(t) - char_length(regexp_replace(t, '[' || pict || ']', '', 'g'));
  flag_letters := char_length(t) - char_length(regexp_replace(t, '[\U0001F1E6-\U0001F1FF]', '', 'g'));
  chars := char_length(regexp_replace(regexp_replace(t, '[' || pict || ']', '', 'g'), '[\U0001F1E6-\U0001F1FF]', '', 'g'));
  emojis := emojis + ceil(flag_letters / 2.0)::integer;
end;
$$;

-- $0.0025 per character and $0.01 per emoji, rounded to the nearest cent (halves up), minimum $0.01 for any text.
-- A forwarded gallery photo is a flat $0.25, the same as sending a photo in a message.
create or replace function public.deez_text_cents(p_text text)
returns integer
language sql
immutable
as $$
  select case
    when coalesce(p_text, '') ~ '^/user/[^/?#]+\?photo=[A-Za-z0-9_-]+$' then 25
    when u.chars + u.emojis * 4 = 0 then 0
    else greatest(1, round((u.chars + u.emojis * 4) / 4.0)::integer)
  end
  from public.deez_text_units(p_text) u;
$$;

-- Mirrors fileKind() in app/(dashboard)/messages/page.tsx so the price matches how the file is shown.
create or replace function public.deez_file_kind(p_name text, p_mime text, p_voice boolean)
returns text
language plpgsql
immutable
as $$
declare
  v_mime text := lower(coalesce(p_mime, ''));
  v_ext text := lower(coalesce(substring(coalesce(p_name, '') from '\.([^.]+)$'), ''));
begin
  if p_voice then return 'voice'; end if;
  if v_mime like 'audio/%' then return 'audio'; end if;
  if v_mime like 'image/%' then return 'image'; end if;
  if v_mime like 'video/%' then return 'video'; end if;
  if v_ext in ('jpg', 'jpeg', 'png', 'gif', 'webp', 'heic', 'heif', 'bmp') then return 'image'; end if;
  if v_ext in ('mp4', 'mov', 'webm', 'm4v', 'mkv', 'avi') then return 'video'; end if;
  if v_ext in ('mp3', 'm4a', 'wav', 'ogg', 'oga', 'opus', 'aac') then return 'audio'; end if;
  return 'file';
end;
$$;

-- Keep in sync with GIFTS in lib/socialUpgrade.ts.
create or replace function public.deez_gift(p_id text, out gift_name text, out gift_cents integer)
language sql
immutable
as $$
  select g.name, g.cents
  from (values
    ('wink', 'Wink', 25), ('sun', 'Sun', 50), ('kiss', 'Kiss', 75), ('rose', 'Rose', 100),
    ('heart', 'Heart', 150), ('star', 'Star', 200), ('coffee', 'Coffee', 250), ('fire', 'Fire', 300),
    ('cake', 'Cake', 400), ('cat', 'Cat', 500), ('chocolate', 'Chocolate', 600),
    ('sausagedog', 'Doggy', 700), ('cookie', 'Cookie', 800),
    ('icecream', 'Ice Cream', 1000), ('donut', 'Donut', 1200), ('pizza', 'Pizza', 1500),
    ('rooster', 'Rooster', 2000), ('teddy', 'Teddy', 2500), ('balloon', 'Balloon', 3000), ('bouquet', 'Bouquet', 4000),
    ('perfume', 'Perfume', 5000), ('champagne', 'Champagne', 7500), ('watch', 'Watch', 10000), ('headphones', 'Headphones', 15000),
    ('crown', 'Crown', 20000), ('diamond', 'Diamond', 25000), ('ring', 'Ring', 30000), ('lipstick', 'Lipstick', 40000),
    ('heels', 'Heels', 50000), ('guitar', 'Guitar', 75000), ('lonewolf', 'Lone Wolf', 100000),
    ('camera', 'Camera', 125000), ('bicycle', 'Bicycle', 150000), ('motorcycle', 'Motorcycle', 200000), ('car', 'Car', 250000),
    ('sportscar', 'Sports Car', 300000), ('yacht', 'Yacht', 350000), ('helicopter', 'Helicopter', 400000), ('jet', 'Jet', 450000),
    ('rocket', 'Rocket', 500000), ('island', 'Island', 550000), ('castle', 'Castle', 600000), ('palace', 'Palace', 650000),
    ('trophy', 'Trophy', 700000), ('gold', 'Gold', 750000), ('treasure', 'Treasure', 800000), ('lion', 'Lion', 850000),
    ('unicorn', 'Unicorn', 900000), ('dragon', 'Dragon', 950000), ('galaxy', 'Galaxy', 975000), ('planet', 'Planet', 1000000),
    ('comet', 'Comet', 1500000), ('fortune', 'Fortune', 2000000),
    ('nuke', 'Nuke', 10000000), ('supernova', 'Supernova', 50000000), ('bodybag', 'Bodybag', 100000000),
    ('elon', 'Elon', 1000000000)
  ) as g(id, name, cents)
  where g.id = p_id;
$$;

-- Moves credit with the existing transfer function. Literals let Postgres match its parameter types.
create or replace function public.deez_charge(
  p_sender_id uuid,
  p_sender text,
  p_recipient text,
  p_cents integer,
  p_stamp text,
  p_sender_txn text,
  p_recip_txn text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  execute format(
    'select public.execute_secure_transfer(p_sender_id => %L, p_sender_username => %L, p_recipient_username => %L, p_amount_cents => %L, p_timestamp_str => %L, p_sender_txn_id => %L, p_recip_txn_id => %L)',
    p_sender_id, p_sender, p_recipient, p_cents, p_stamp, p_sender_txn, p_recip_txn
  );
end;
$$;

revoke all on function public.deez_charge(uuid, text, text, integer, text, text, text) from public, anon, authenticated;

create or replace function public.deez_me(out me_id uuid, out me_name text, out me_balance bigint)
language plpgsql
security definer
set search_path = public
as $$
begin
  me_id := auth.uid();
  if me_id is null then raise exception 'Sign in first.'; end if;
  select p.username, p.balance_cents into me_name, me_balance from public.profiles p where p.user_id = me_id for update;
  if me_name is null then raise exception 'Your profile could not be found.'; end if;
end;
$$;

revoke all on function public.deez_me() from public, anon, authenticated;

create or replace function public.deez_member(p_username text)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select p.username from public.profiles p where lower(p.username) = lower(btrim(coalesce(p_username, ''))) limit 1;
$$;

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
    if jsonb_typeof(v_file) <> 'object'
      or coalesce(v_file->>'u', '') not like '%/storage/v1/object/public/gallery/chat-view-once/%'
      or char_length(coalesce(v_file->>'n', '')) > 255
      or char_length(coalesce(v_file->>'m', '')) > 255 then
      raise exception 'Attachments are not valid.';
    end if;
    v_kind := public.deez_file_kind(v_file->>'n', v_file->>'m', coalesce(v_file->>'v', '') = '1');
    v_price := case v_kind when 'video' then 250 when 'image' then 50 when 'voice' then 50 else 10 end;
    v_file_cents := v_file_cents + v_price;
    v_stored := v_stored || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
      'n', coalesce(nullif(v_file->>'n', ''), 'file'),
      'm', coalesce(nullif(v_file->>'m', ''), 'application/octet-stream'),
      'b', greatest(0, coalesce((v_file->>'b')::bigint, 0)),
      'u', v_file->>'u',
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

create or replace function public.send_gift(
  p_recipient text,
  p_gift_id text,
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
  v_gift record;
  v_s text := public.deez_txn_id();
  v_r text := public.deez_txn_id();
begin
  select * into v_me from public.deez_me();
  if v_recipient is null then raise exception 'That member could not be found.'; end if;
  if lower(v_recipient) = lower(v_me.me_name) then raise exception 'You cannot send a gift to yourself.'; end if;
  select * into v_gift from public.deez_gift(p_gift_id);
  if v_gift.gift_cents is null then raise exception 'That gift is not available.'; end if;
  if v_me.me_balance < v_gift.gift_cents then raise exception 'Not enough credit in your balance.'; end if;

  perform public.deez_charge(v_me.me_id, v_me.me_name, v_recipient, v_gift.gift_cents, coalesce(p_timestamp_str, ''), v_s, v_r);

  insert into public.messages (sender_username, recipient_username, content, is_read, reactions)
  values (v_me.me_name, v_recipient, 'DEEZGIFT|' || p_gift_id || '|' || v_gift.gift_cents || '|' || v_gift.gift_name || '|' || v_s || '|' || v_r, false, '{}');

  return jsonb_build_object('cents', v_gift.gift_cents);
end;
$$;

-- The caller pays. Seconds are capped by the time since the callee accepted, and each call is billed once.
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
  v_kind text;
  v_accepted timestamptz;
  v_seconds integer;
  v_cents integer;
  v_s text;
  v_r text;
begin
  select * into v_me from public.deez_me();
  if v_callee is null or coalesce(p_call_id, '') !~ '^[A-Za-z0-9-]+$' then raise exception 'That call could not be found.'; end if;

  select coalesce(nullif(split_part(m.content, '|', 4), ''), 'video') into v_kind
  from public.messages m
  where lower(m.sender_username) = lower(v_me.me_name) and lower(m.recipient_username) = lower(v_callee)
    and m.content like 'DEEZCALL|' || p_call_id || '|request%'
  limit 1;
  if v_kind is null then raise exception 'That call could not be found.'; end if;

  select min(m.created_at) into v_accepted
  from public.messages m
  where lower(m.sender_username) = lower(v_callee) and lower(m.recipient_username) = lower(v_me.me_name)
    and m.content = 'DEEZCALL|' || p_call_id || '|accept';
  if v_accepted is null then return jsonb_build_object('cents', 0, 'seconds', 0); end if;

  if exists (select 1 from public.messages m where m.content like 'DEEZCALL|' || p_call_id || '|end|%') then
    return jsonb_build_object('cents', 0, 'seconds', 0, 'settled', true);
  end if;

  v_seconds := least(greatest(coalesce(p_seconds, 0), 0), ceil(extract(epoch from now() - v_accepted))::integer + 5);
  v_cents := least(v_seconds * case when v_kind = 'voice' then 1 else 2 end, greatest(v_me.me_balance, 0)::integer);
  if v_seconds <= 0 or v_cents <= 0 then return jsonb_build_object('cents', 0, 'seconds', v_seconds); end if;

  v_s := public.deez_txn_id();
  v_r := public.deez_txn_id();
  perform public.deez_charge(v_me.me_id, v_me.me_name, v_callee, v_cents, coalesce(p_timestamp_str, ''), v_s, v_r);

  insert into public.messages (sender_username, recipient_username, content, is_read, reactions)
  values (v_me.me_name, v_callee,
    'DEEZCALL|' || p_call_id || '|end|' || case when v_kind = 'voice' then 'voice' else 'video' end || '|' || v_seconds || '|' || v_cents || '|' || v_s || '|' || v_r,
    true, '{}');

  return jsonb_build_object('cents', v_cents, 'seconds', v_seconds);
end;
$$;

revoke all on function public.send_direct_message(text, text, jsonb, text) from public, anon;
revoke all on function public.send_gift(text, text, text) from public, anon;
revoke all on function public.settle_call(text, text, integer, text) from public, anon;
grant execute on function public.send_direct_message(text, text, jsonb, text) to authenticated;
grant execute on function public.send_gift(text, text, text) to authenticated;
grant execute on function public.settle_call(text, text, integer, text) to authenticated;

-- Blocks paid content written straight from the browser. Server functions run as the owner and pass through.
create or replace function public.deez_guard_message_write()
returns trigger
language plpgsql
as $$
declare
  o jsonb;
  n jsonb;
  i integer;
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.room_id is not null then return new; end if;
    if new.content ~ '^DEEZCALL\|[A-Za-z0-9-]+\|(request|accept|decline|missed|busy|cancel)(\|(voice|video))?$' then return new; end if;
    if lower(coalesce(new.recipient_username, '')) = 'kingdavid' and new.content like 'Report @%' and char_length(new.content) <= 2000 then
      return new;
    end if;
    raise exception 'Messages must be sent through the paid send.' using errcode = '42501';
  end if;

  if new.sender_username is distinct from old.sender_username
    or new.recipient_username is distinct from old.recipient_username
    or new.room_id is distinct from old.room_id then
    raise exception 'Message details cannot be changed.' using errcode = '42501';
  end if;
  if new.content is not distinct from old.content then
    return new;
  end if;

  if old.content ~ '^\[VIEW_ONCE_(IMAGE|FILE)\]:' and new.content like '[VIEW_ONCE_OPENED]:%' and char_length(new.content) <= 600 then
    return new;
  end if;

  if old.content like '[CHAT]%' and new.content like '[CHAT]%' then
    begin
      o := substr(old.content, 7)::jsonb;
      n := substr(new.content, 7)::jsonb;
    exception when others then
      raise exception 'Message content cannot be changed.' using errcode = '42501';
    end;
    if (n - 'f') = (o - 'f')
      and jsonb_typeof(coalesce(o->'f', '[]'::jsonb)) = 'array'
      and jsonb_typeof(coalesce(n->'f', '[]'::jsonb)) = 'array'
      and jsonb_array_length(coalesce(n->'f', '[]'::jsonb)) = jsonb_array_length(coalesce(o->'f', '[]'::jsonb)) then
      for i in 0 .. jsonb_array_length(coalesce(o->'f', '[]'::jsonb)) - 1 loop
        if ((n->'f'->i) - 'u' - 'o') <> ((o->'f'->i) - 'u' - 'o')
          or ((n->'f'->i) ? 'u' and (n->'f'->i->'u') is distinct from (o->'f'->i->'u')) then
          raise exception 'Message content cannot be changed.' using errcode = '42501';
        end if;
      end loop;
      return new;
    end if;
  end if;

  raise exception 'Message content cannot be changed.' using errcode = '42501';
end;
$$;

drop trigger if exists deez_guard_message_write on public.messages;
create trigger deez_guard_message_write
before insert or update on public.messages
for each row execute function public.deez_guard_message_write();
