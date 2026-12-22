-- Post a thread or gallery link into a public social chat.
-- The author posts free. Anyone else pays the author $0.25, added to that post's Earned.
-- Each other person who opens that room message pays the sender $0.50 once.
-- The sender opening their own room message is not charged and is not credited.
-- Opening the post's author is free, the same as a forwarded message.

create or replace function public.forward_to_room(
  p_room_id uuid,
  p_kind text,
  p_target text,
  p_timestamp_str text default '',
  p_theme text default 'gold'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me record;
  v_author text;
  v_profile text;
  v_room_name text;
  v_room_type text;
  v_path text;
  v_cents integer := 0;
  v_s text;
  v_r text;
  v_to text;
  v_from text;
  v_theme text;
  v_balance bigint;
begin
  select * into v_me from public.deez_me();

  select name, type into v_room_name, v_room_type
  from public.rooms
  where id = p_room_id;
  if v_room_name is null or v_room_type is distinct from 'public' then
    raise exception 'That chat could not be found.';
  end if;

  if p_kind = 'thread' then
    select p.username, p.profile_username into v_author, v_profile
    from public.posts p
    where p.id::text = p_target and coalesce(p.content, '') not like 'DEEZ%';
  elsif p_kind = 'photo' then
    select g.username, g.profile_username into v_author, v_profile
    from public.profile_gallery g
    where g.id::text = p_target;
  else
    raise exception 'That post could not be forwarded.';
  end if;
  if v_author is null or v_profile is null then raise exception 'That post could not be forwarded.'; end if;

  if lower(v_me.me_name) <> lower(v_author) then
    if v_me.me_balance < 25 then raise exception 'Not enough credit in your balance.'; end if;
    v_s := public.deez_txn_id();
    v_r := public.deez_txn_id();
    perform public.deez_charge(v_me.me_id, v_me.me_name, v_author, 25, coalesce(p_timestamp_str, ''), v_s, v_r);
    v_to := case when p_kind = 'photo' then 'Forwarded photo to @' else 'Forwarded thread to @' end || v_author;
    v_from := case when p_kind = 'photo' then 'Photo forwarded by @' else 'Thread forwarded by @' end || v_me.me_name;
    update public.transactions set title = v_to where id = v_s;
    update public.transactions set title = v_from where id = v_r;
    insert into public.reply_earnings (kind, target_id, comment_id, author_username, replier_username, cents)
    values (p_kind, p_target, 'share:' || v_s, v_author, v_me.me_name, 25);
    v_cents := 25;
  end if;

  select coalesce(theme, 'gold'), balance_cents into v_theme, v_balance
  from public.profiles
  where user_id = v_me.me_id;
  v_theme := public.deez_bubble_theme(coalesce(p_theme, v_theme), v_balance);

  v_path := '/user/' || v_profile || '?' || p_kind || '=' || p_target;
  insert into public.messages (room_id, sender_username, content, is_read, reactions, bubble_theme)
  values (p_room_id, v_me.me_name, v_path, false, '{}'::jsonb, v_theme);

  return jsonb_build_object('cents', v_cents, 'room', v_room_name);
end;
$$;

revoke all on function public.forward_to_room(uuid, text, text, text, text) from public, anon;
grant execute on function public.forward_to_room(uuid, text, text, text, text) to authenticated;

create or replace function public.credit_room_forward_view(p_message_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me record;
  v_sender text;
  v_content text;
  v_body text;
  v_kind text;
  v_target text;
  v_author text;
  v_forwarder text;
  v_id uuid;
  v_s text;
  v_r text;
  v_stamp text;
  v_title_to text;
  v_title_from text;
begin
  select * into v_me from public.deez_me();

  select sender_username, content into v_sender, v_content
  from public.messages
  where id = p_message_id and room_id is not null;
  if v_sender is null then return jsonb_build_object('cents', 0); end if;
  if lower(v_sender) = lower(v_me.me_name) then return jsonb_build_object('cents', 0); end if;

  v_body := v_content;
  if v_body like 'DEEZRPLY|%' and position(E'\n' in v_body) > 0 then
    v_body := substring(v_body from position(E'\n' in v_body) + 1);
  end if;
  v_kind := (regexp_match(v_body, '/user/[^/?#]+\?(thread|photo)=[A-Za-z0-9_-]+$'))[1];
  v_target := (regexp_match(v_body, '\?(?:thread|photo)=([A-Za-z0-9_-]+)$'))[1];
  if v_kind is null or v_target is null then return jsonb_build_object('cents', 0); end if;

  if v_kind = 'thread' then
    select p.username into v_author
    from public.posts p
    where p.id::text = v_target and coalesce(p.content, '') not like 'DEEZ%';
  else
    select g.username into v_author
    from public.profile_gallery g
    where g.id::text = v_target;
  end if;
  if v_author is null or lower(v_author) = lower(v_me.me_name) then
    return jsonb_build_object('cents', 0);
  end if;

  v_forwarder := public.deez_member(v_sender);
  if v_forwarder is null or lower(v_forwarder) = lower(v_me.me_name) then
    return jsonb_build_object('cents', 0);
  end if;

  insert into public.reply_earnings (kind, target_id, comment_id, author_username, replier_username, cents)
  values (v_kind, v_target, 'view:room:' || p_message_id::text || ':' || lower(v_me.me_name), v_forwarder, v_me.me_name, 50)
  on conflict (kind, target_id, comment_id) where comment_id like 'view:%'
  do nothing
  returning id into v_id;
  if v_id is null then return jsonb_build_object('cents', 0); end if;

  if v_me.me_balance < 50 then raise exception 'Not enough credit in your balance.'; end if;
  v_s := public.deez_txn_id();
  v_r := public.deez_txn_id();
  v_stamp := to_char(now() at time zone 'Australia/Adelaide', 'DD Mon YYYY, HH12:MI am');
  perform public.deez_charge(v_me.me_id, v_me.me_name, v_forwarder, 50, v_stamp, v_s, v_r);
  v_title_to := case when v_kind = 'photo' then 'Opened photo from @' else 'Opened thread from @' end || v_forwarder;
  v_title_from := case when v_kind = 'photo' then 'Photo opened by @' else 'Thread opened by @' end || v_me.me_name;
  update public.transactions set title = v_title_to where id = v_s;
  update public.transactions set title = v_title_from where id = v_r;

  return jsonb_build_object('cents', 50);
end;
$$;

revoke all on function public.credit_room_forward_view(uuid) from public, anon;
grant execute on function public.credit_room_forward_view(uuid) to authenticated;
