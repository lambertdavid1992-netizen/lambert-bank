-- Forwarding a comment uses the same thread or photo charge.
-- The link still opens that post, and &comment= puts that comment at the top.

drop function if exists public.forward_post(text, text, text, text);
drop function if exists public.forward_to_room(uuid, text, text, text, text);

create or replace function public.forward_post(
  p_recipient text,
  p_kind text,
  p_target text,
  p_timestamp_str text default '',
  p_comment text default ''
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
  v_recipient text;
  v_path text;
  v_cents integer := 0;
  v_s text;
  v_r text;
  v_to text;
  v_from text;
  v_comment text;
begin
  select * into v_me from public.deez_me();
  v_recipient := public.deez_member(p_recipient);
  if v_recipient is null then raise exception 'That member could not be found.'; end if;
  if lower(v_recipient) = lower(v_me.me_name) then raise exception 'Choose someone else.'; end if;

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

  v_comment := coalesce(p_comment, '');
  if v_comment !~ '^[A-Za-z0-9_-]+$' then v_comment := ''; end if;
  v_path := '/user/' || v_profile || '?' || p_kind || '=' || p_target;
  if v_comment <> '' then v_path := v_path || '&comment=' || v_comment; end if;
  insert into public.messages (sender_username, recipient_username, content, is_read, reactions)
  values (v_me.me_name, v_recipient, v_path, false, '{}');

  return jsonb_build_object('cents', v_cents);
end;
$$;

revoke all on function public.forward_post(text, text, text, text, text) from public, anon;
grant execute on function public.forward_post(text, text, text, text, text) to authenticated;

create or replace function public.forward_to_room(
  p_room_id uuid,
  p_kind text,
  p_target text,
  p_timestamp_str text default '',
  p_theme text default 'gold',
  p_comment text default ''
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
  v_comment text;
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

  v_comment := coalesce(p_comment, '');
  if v_comment !~ '^[A-Za-z0-9_-]+$' then v_comment := ''; end if;
  v_path := '/user/' || v_profile || '?' || p_kind || '=' || p_target;
  if v_comment <> '' then v_path := v_path || '&comment=' || v_comment; end if;
  insert into public.messages (room_id, sender_username, content, is_read, reactions, bubble_theme)
  values (p_room_id, v_me.me_name, v_path, false, '{}'::jsonb, v_theme);

  return jsonb_build_object('cents', v_cents, 'room', v_room_name);
end;
$$;

revoke all on function public.forward_to_room(uuid, text, text, text, text, text) from public, anon;
grant execute on function public.forward_to_room(uuid, text, text, text, text, text) to authenticated;

create or replace function public.ensure_profile_photo(p_username text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_url text;
  v_name text;
  v_id uuid;
begin
  select username, photo_url into v_name, v_url
  from public.profiles
  where lower(username) = lower(p_username);
  if v_name is null or v_url is null or btrim(v_url) = '' then
    return null;
  end if;
  perform pg_advisory_xact_lock(hashtext('ensure_profile_photo:' || lower(v_name)));

  select id into v_id
  from public.profile_gallery
  where lower(profile_username) = lower(v_name)
    and image_url = v_url
  order by created_at asc, id asc
  limit 1;
  if v_id is not null then
    return v_id;
  end if;
  begin
    insert into public.profile_gallery (profile_username, username, image_url)
    values (v_name, v_name, v_url)
    returning id into v_id;
  exception
    when unique_violation then
      select id into v_id
      from public.profile_gallery
      where lower(profile_username) = lower(v_name)
        and image_url = v_url
      order by created_at asc, id asc
      limit 1;
  end;
  return v_id;
end;
$$;

revoke all on function public.ensure_profile_photo(text) from public, anon;
grant execute on function public.ensure_profile_photo(text) to authenticated;

notify pgrst, 'reload schema';
