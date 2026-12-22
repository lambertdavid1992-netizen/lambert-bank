create unique index if not exists reply_earnings_one_view
  on public.reply_earnings (kind, target_id, comment_id)
  where comment_id like 'view:%';

-- Forwarding your own post is free. Opening that link pays you $0.50 once.
-- Forwarding someone else's post costs $0.25, paid to the author and added to that post's Earned.
-- Opening that link pays the forwarder $0.50 once. The message stays available to open again.

create or replace function public.forward_post(
  p_recipient text,
  p_kind text,
  p_target text,
  p_timestamp_str text default ''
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

  v_path := '/user/' || v_profile || '?' || p_kind || '=' || p_target;
  insert into public.messages (sender_username, recipient_username, content, is_read, reactions)
  values (v_me.me_name, v_recipient, v_path, false, '{}');

  return jsonb_build_object('cents', v_cents);
end;
$$;

revoke all on function public.forward_post(text, text, text, text) from public, anon;
grant execute on function public.forward_post(text, text, text, text) to authenticated;

create or replace function public.credit_forward_view(
  p_kind text,
  p_target text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me record;
  v_author text;
  v_forwarder text;
  v_id uuid;
  v_s text;
  v_r text;
  v_stamp text;
  v_title_to text;
  v_title_from text;
  v_needle text;
begin
  select * into v_me from public.deez_me();
  if p_kind = 'thread' then
    select p.username into v_author from public.posts p where p.id::text = p_target and coalesce(p.content, '') not like 'DEEZ%';
  elsif p_kind = 'photo' then
    select g.username into v_author from public.profile_gallery g where g.id::text = p_target;
  else
    return jsonb_build_object('cents', 0);
  end if;
  -- Opening your own post never charges you or pays you, even when someone else forwarded it.
  if v_author is null or lower(v_author) = lower(v_me.me_name) then return jsonb_build_object('cents', 0); end if;
  v_needle := '?' || p_kind || '=' || p_target;

  select m.sender_username into v_forwarder
  from public.messages m
  where lower(m.recipient_username) = lower(v_me.me_name)
    and position(v_needle in m.content) > 0
    and lower(m.sender_username) <> lower(v_me.me_name)
  order by m.created_at desc
  limit 1;
  if v_forwarder is null or lower(v_forwarder) = lower(v_me.me_name) then return jsonb_build_object('cents', 0); end if;

  insert into public.reply_earnings (kind, target_id, comment_id, author_username, replier_username, cents)
  values (p_kind, p_target, 'view:' || lower(v_me.me_name), v_forwarder, v_me.me_name, 50)
  on conflict (kind, target_id, comment_id) where comment_id like 'view:%'
  do nothing
  returning id into v_id;
  if v_id is null then return jsonb_build_object('cents', 0); end if;
  if v_me.me_balance < 50 then raise exception 'Not enough credit in your balance.'; end if;

  v_s := public.deez_txn_id();
  v_r := public.deez_txn_id();
  v_stamp := to_char(now() at time zone 'Australia/Adelaide', 'DD Mon YYYY, HH12:MI am');
  perform public.deez_charge(v_me.me_id, v_me.me_name, v_forwarder, 50, v_stamp, v_s, v_r);
  v_title_to := case when p_kind = 'photo' then 'Opened photo from @' else 'Opened thread from @' end || v_forwarder;
  v_title_from := case when p_kind = 'photo' then 'Photo opened by @' else 'Thread opened by @' end || v_me.me_name;
  update public.transactions set title = v_title_to where id = v_s;
  update public.transactions set title = v_title_from where id = v_r;

  return jsonb_build_object('cents', 50);
end;
$$;

revoke all on function public.credit_forward_view(text, text) from public, anon;
grant execute on function public.credit_forward_view(text, text) to authenticated;
