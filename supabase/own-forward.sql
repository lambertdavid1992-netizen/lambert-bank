-- An author forwarding their own thread or photo loses $0.25.
-- That amount is destroyed: it is not paid to the person who receives the message.
-- A different member opening that forward pays the author $0.50 once.
-- The author opening their own forward does not add to Earned.

create unique index if not exists reply_earnings_one_view
  on public.reply_earnings (kind, target_id, comment_id)
  where comment_id like 'view:%';

create or replace function public.share_own_post(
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
  v_balance bigint;
  v_label text;
  v_path text;
begin
  select * into v_me from public.deez_me();
  v_recipient := public.deez_member(p_recipient);
  if v_recipient is null then raise exception 'That member could not be found.'; end if;
  if lower(v_recipient) = lower(v_me.me_name) then raise exception 'Choose someone else.'; end if;

  if p_kind = 'thread' then
    select p.username, p.profile_username into v_author, v_profile
    from public.posts p
    where p.id::text = p_target and coalesce(p.content, '') not like 'DEEZ%';
    v_label := 'Forwarded your thread';
  elsif p_kind = 'photo' then
    select g.username, g.profile_username into v_author, v_profile
    from public.profile_gallery g
    where g.id::text = p_target;
    v_label := 'Forwarded your photo';
  else
    raise exception 'That post could not be forwarded.';
  end if;
  if v_author is null or lower(v_author) <> lower(v_me.me_name) then
    raise exception 'Only the author can send this.';
  end if;

  if v_me.me_balance < 25 then raise exception 'Not enough credit in your balance.'; end if;
  update public.profiles
    set balance_cents = balance_cents - 25
    where user_id = v_me.me_id
    returning balance_cents into v_balance;

  insert into public.transactions (id, username, recipient_name, date_time, title, category, type, cents_amount, balance_after_cents)
  values (public.deez_txn_id(), v_me.me_name, null, coalesce(p_timestamp_str, ''), v_label, 'Debit', 'DEBIT', 25, v_balance);

  v_path := '/user/' || v_profile || '?' || p_kind || '=' || p_target;
  insert into public.messages (sender_username, recipient_username, content, is_read, reactions)
  values (v_me.me_name, v_recipient, v_path, false, '{}');

  return jsonb_build_object('cents', 25);
end;
$$;

revoke all on function public.share_own_post(text, text, text, text) from public, anon;
grant execute on function public.share_own_post(text, text, text, text) to authenticated;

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
  v_id uuid;
  v_s text;
  v_r text;
  v_stamp text;
  v_title_to text;
  v_title_from text;
begin
  select * into v_me from public.deez_me();
  if p_kind = 'thread' then
    select p.username into v_author from public.posts p where p.id::text = p_target and coalesce(p.content, '') not like 'DEEZ%';
  elsif p_kind = 'photo' then
    select g.username into v_author from public.profile_gallery g where g.id::text = p_target;
  else
    return jsonb_build_object('cents', 0);
  end if;
  if v_author is null or lower(v_author) = lower(v_me.me_name) then
    return jsonb_build_object('cents', 0);
  end if;

  insert into public.reply_earnings (kind, target_id, comment_id, author_username, replier_username, cents)
  values (p_kind, p_target, 'view:' || lower(v_me.me_name), v_author, v_me.me_name, 50)
  on conflict (kind, target_id, comment_id) where comment_id like 'view:%'
  do nothing
  returning id into v_id;
  if v_id is null then
    return jsonb_build_object('cents', 0);
  end if;

  if v_me.me_balance < 50 then
    raise exception 'Not enough credit in your balance.';
  end if;
  v_s := public.deez_txn_id();
  v_r := public.deez_txn_id();
  v_stamp := to_char(now() at time zone 'Australia/Adelaide', 'DD Mon YYYY, HH12:MI am');
  perform public.deez_charge(v_me.me_id, v_me.me_name, v_author, 50, v_stamp, v_s, v_r);
  v_title_to := case when p_kind = 'photo' then 'Viewed photo by @' else 'Viewed thread by @' end || v_author;
  v_title_from := case when p_kind = 'photo' then 'Photo view from @' else 'Thread view from @' end || v_me.me_name;
  update public.transactions set title = v_title_to where id = v_s;
  update public.transactions set title = v_title_from where id = v_r;

  return jsonb_build_object('cents', 50);
end;
$$;

revoke all on function public.credit_forward_view(text, text) from public, anon;
grant execute on function public.credit_forward_view(text, text) to authenticated;

notify pgrst, 'reload schema';
