-- Removing a comment keeps the bubble. KingDavid never refunds.
-- The author refunds and the amount is shown struck through. A person removing their own comment does not.

alter table public.reply_earnings
  add column if not exists removed_role text,
  add column if not exists removed_refunded boolean not null default false;

create or replace function public.remove_reply(
  p_comment_id text,
  p_timestamp_str text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me record;
  v_content text;
  v_replier text;
  v_target text;
  v_gallery text;
  v_parent text;
  v_author text;
  v_profile text;
  v_kind text;
  v_cents integer := 0;
  v_paid_author text;
  v_paid_user text;
  v_author_id uuid;
  v_author_balance bigint;
  v_role text;
  v_refund boolean := false;
  v_charged boolean := false;
  v_text text;
  v_chars integer := 0;
  v_emojis integer := 0;
  v_detail text := '';
  v_label text;
  v_s text;
  v_r text;
  v_marker text;
begin
  select * into v_me from public.deez_me();

  select content, username, post_id::text into v_content, v_replier, v_target
  from public.post_comments
  where id::text = p_comment_id
  for update;

  if found then
    v_kind := 'thread';
    if coalesce(v_content, '') like '%DEEZREMOVED|%' then
      raise exception 'That comment is already removed.';
    end if;
    select p.username, p.profile_username into v_author, v_profile
    from public.posts p
    where p.id::text = v_target;
  else
    select content, username, profile_username into v_content, v_replier, v_profile
    from public.posts
    where id::text = p_comment_id
      and (content like 'DEEZPHOTO|%' or content like 'DEEZPHOTOREPLY|%')
    for update;
    if not found then
      raise exception 'That comment could not be found.';
    end if;
    if v_content like '%DEEZREMOVED|%' then
      raise exception 'That comment is already removed.';
    end if;
    v_kind := 'photo';
    if v_content like 'DEEZPHOTOREPLY|%' then
      v_gallery := split_part(substr(v_content, length('DEEZPHOTOREPLY|') + 1), '|', 1);
      v_parent := split_part(substr(v_content, length('DEEZPHOTOREPLY|') + 1), '|', 2);
    else
      v_gallery := split_part(substr(v_content, length('DEEZPHOTO|') + 1), '|', 1);
      v_parent := null;
    end if;
    v_target := v_gallery;
    select g.username into v_author
    from public.profile_gallery g
    where g.id::text = v_gallery;
  end if;

  if lower(v_me.me_name) <> lower(v_replier)
     and lower(v_me.me_name) <> lower(coalesce(v_author, ''))
     and lower(v_me.me_name) <> lower(coalesce(v_profile, ''))
     and not public.deez_is_admin() then
    raise exception 'You cannot delete this comment.';
  end if;

  select e.cents, e.author_username, e.replier_username
    into v_cents, v_paid_author, v_paid_user
  from public.reply_earnings e
  where e.comment_id = p_comment_id
    and e.kind = v_kind
  order by e.created_at desc
  limit 1;
  v_cents := coalesce(v_cents, 0);
  v_paid_author := coalesce(v_paid_author, v_author);
  v_paid_user := coalesce(v_paid_user, v_replier);

  if lower(v_me.me_name) = lower(v_replier)
     and lower(v_me.me_name) is distinct from lower(coalesce(v_author, ''))
     and lower(v_me.me_name) is distinct from lower(coalesce(v_profile, '')) then
    v_role := 'user';
    v_refund := false;
  elsif public.deez_is_admin() and lower(v_me.me_name) <> lower(v_replier) then
    v_role := 'moderator';
    v_refund := false;
  elsif lower(v_me.me_name) = lower(coalesce(v_author, ''))
     or lower(v_me.me_name) = lower(coalesce(v_profile, '')) then
    v_role := 'author';
    v_refund := v_cents > 0 and not public.deez_is_admin();
  else
    raise exception 'You cannot delete this comment.';
  end if;

  if v_refund then
    select p.user_id, p.balance_cents into v_author_id, v_author_balance
    from public.profiles p
    where lower(p.username) = lower(v_paid_author)
    for update;
    if v_author_id is null then
      raise exception 'The author profile could not be found.';
    end if;
    if coalesce(v_author_balance, 0) < v_cents then
      raise exception 'Not enough credit to refund this comment.';
    end if;
    if v_kind = 'photo' and v_parent is not null then
      v_text := substr(substr(v_content, length('DEEZPHOTOREPLY|') + 1), length(v_gallery) + length(v_parent) + 3);
    elsif v_kind = 'photo' then
      v_text := substr(substr(v_content, length('DEEZPHOTO|') + 1), length(v_gallery) + 2);
    else
      v_text := v_content;
    end if;
    select u.chars, u.emojis into v_chars, v_emojis from public.deez_text_units(v_text) u;
    v_detail := case
      when v_chars > 0 and v_emojis > 0 then v_chars::text || case when v_chars = 1 then ' character & ' else ' characters & ' end || v_emojis::text || case when v_emojis = 1 then ' emoji' else ' emojis' end
      when v_chars > 0 then v_chars::text || case when v_chars = 1 then ' character' else ' characters' end
      when v_emojis > 0 then v_emojis::text || case when v_emojis = 1 then ' emoji' else ' emojis' end
      else ''
    end;
    v_label := case when v_kind = 'photo' then 'Gallery comment' else 'Thread comment' end;
    v_s := public.deez_txn_id();
    v_r := public.deez_txn_id();
    perform public.deez_charge(v_author_id, v_paid_author, v_paid_user, v_cents, coalesce(p_timestamp_str, ''), v_s, v_r);
    update public.transactions
      set title = 'Refund to @' || v_paid_user || ' · ' || v_label || case when v_detail = '' then '' else ' · ' || v_detail end
      where id = v_s;
    update public.transactions
      set title = 'Refund from @' || v_paid_author || ' · ' || v_label || case when v_detail = '' then '' else ' · ' || v_detail end
      where id = v_r;
    v_charged := lower(v_me.me_name) = lower(v_paid_author);
  end if;

  v_marker := 'DEEZREMOVED|' || v_role || '|' || v_cents::text || '|' || case when v_refund then '1' else '0' end;
  if v_kind = 'thread' then
    update public.post_comments set content = v_marker where id::text = p_comment_id;
  elsif v_parent is not null then
    update public.posts
      set content = 'DEEZPHOTOREPLY|' || v_gallery || '|' || v_parent || '|' || v_marker
      where id::text = p_comment_id;
  else
    update public.posts
      set content = 'DEEZPHOTO|' || v_gallery || '|' || v_marker
      where id::text = p_comment_id;
  end if;

  update public.reply_earnings
    set removed_role = v_role,
        removed_refunded = v_refund
    where comment_id = p_comment_id
      and kind = v_kind;

  return jsonb_build_object('cents', case when v_refund then v_cents else 0 end, 'refunded', v_refund, 'charged', v_charged);
end;
$$;

revoke all on function public.remove_reply(text, text) from public, anon;
grant execute on function public.remove_reply(text, text) to authenticated;

create or replace function public.refund_photo_comment(
  p_comment_id text,
  p_timestamp_str text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  return public.remove_reply(p_comment_id, p_timestamp_str);
end;
$$;

-- A refunded donation stays on the post, with its reactions, and leaves Earned.
create or replace function public.refund_donation(
  p_donation_id uuid,
  p_timestamp_str text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me record;
  v_kind text;
  v_cents integer;
  v_author text;
  v_donor text;
  v_place text;
  v_removed text;
  v_s text;
  v_r text;
begin
  select * into v_me from public.deez_me();

  select e.kind, e.cents, e.author_username, e.replier_username, e.removed_role
    into v_kind, v_cents, v_author, v_donor, v_removed
  from public.reply_earnings e
  where e.id = p_donation_id
    and e.comment_id like 'donate:%'
  for update;
  if v_author is null or v_donor is null or coalesce(v_cents, 0) < 1 then
    raise exception 'That donation could not be found.';
  end if;
  if v_removed is not null then
    raise exception 'That donation is already removed.';
  end if;
  if lower(v_me.me_name) <> lower(v_author) then
    raise exception 'Only the author can refund this donation.';
  end if;
  if coalesce(v_me.me_balance, 0) < v_cents then
    raise exception 'Not enough credit to refund this donation.';
  end if;

  v_place := case when v_kind = 'photo' then 'Gallery donation' else 'Thread donation' end;
  v_s := public.deez_txn_id();
  v_r := public.deez_txn_id();
  perform public.deez_charge(v_me.me_id, v_me.me_name, v_donor, v_cents, coalesce(p_timestamp_str, ''), v_s, v_r);
  update public.transactions set title = 'Refund to @' || v_donor || ' · ' || v_place where id = v_s;
  update public.transactions set title = 'Refund from @' || v_author || ' · ' || v_place where id = v_r;
  update public.reply_earnings
    set removed_role = 'author',
        removed_refunded = true
    where id = p_donation_id;

  return jsonb_build_object('cents', v_cents, 'refunded', true, 'charged', true);
end;
$$;

notify pgrst, 'reload schema';
