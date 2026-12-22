-- Deleting someone else's paid gallery comment refunds that comment from the author's balance.
-- The commenter deleting their own comment keeps the payment with the author.

create or replace function public.refund_photo_comment(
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
  v_gallery text;
  v_author text;
  v_profile text;
  v_cents integer := 0;
  v_paid_author text;
  v_paid_user text;
  v_author_id uuid;
  v_author_balance bigint;
  v_s text;
  v_r text;
  v_refund boolean := false;
  v_charged boolean := false;
  v_text text;
  v_chars integer := 0;
  v_emojis integer := 0;
  v_detail text := '';
begin
  select * into v_me from public.deez_me();

  select content, username into v_content, v_replier
  from public.posts
  where id::text = p_comment_id
  for update;
  if not found or coalesce(v_content, '') not like 'DEEZPHOTO|%' then
    raise exception 'That comment could not be found.';
  end if;

  v_gallery := split_part(substr(v_content, length('DEEZPHOTO|') + 1), '|', 1);
  select g.username, g.profile_username into v_author, v_profile
  from public.profile_gallery g
  where g.id::text = v_gallery;

  select e.cents, e.author_username, e.replier_username
    into v_cents, v_paid_author, v_paid_user
  from public.reply_earnings e
  where e.comment_id = p_comment_id
    and e.kind = 'photo'
  order by e.created_at desc
  limit 1;
  v_cents := coalesce(v_cents, 0);
  v_paid_author := coalesce(v_paid_author, v_author);
  v_paid_user := coalesce(v_paid_user, v_replier);

  if lower(v_me.me_name) <> lower(v_replier)
     and lower(v_me.me_name) <> lower(coalesce(v_author, ''))
     and lower(v_me.me_name) <> lower(coalesce(v_profile, ''))
     and not public.deez_is_admin() then
    raise exception 'You cannot delete this comment.';
  end if;

  -- The person who wrote the comment does not get their payment back.
  if lower(v_me.me_name) <> lower(v_replier) and v_cents > 0 and v_paid_author is not null and v_paid_user is not null then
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
    v_text := substr(substr(v_content, length('DEEZPHOTO|') + 1), length(v_gallery) + 2);
    select u.chars, u.emojis into v_chars, v_emojis from public.deez_text_units(v_text) u;
    v_detail := case
      when v_chars > 0 and v_emojis > 0 then v_chars::text || case when v_chars = 1 then ' character & ' else ' characters & ' end || v_emojis::text || case when v_emojis = 1 then ' emoji' else ' emojis' end
      when v_chars > 0 then v_chars::text || case when v_chars = 1 then ' character' else ' characters' end
      when v_emojis > 0 then v_emojis::text || case when v_emojis = 1 then ' emoji' else ' emojis' end
      else ''
    end;
    v_s := public.deez_txn_id();
    v_r := public.deez_txn_id();
    perform public.deez_charge(v_author_id, v_paid_author, v_paid_user, v_cents, coalesce(p_timestamp_str, ''), v_s, v_r);
    update public.transactions
      set title = 'Refund to @' || v_paid_user || ' · Gallery comment' || case when v_detail = '' then '' else ' · ' || v_detail end
      where id = v_s;
    update public.transactions
      set title = 'Refund from @' || v_paid_author || ' · Gallery comment' || case when v_detail = '' then '' else ' · ' || v_detail end
      where id = v_r;
    delete from public.reply_earnings where comment_id = p_comment_id and kind = 'photo';
    v_refund := true;
    v_charged := lower(v_me.me_name) = lower(v_paid_author);
  end if;

  delete from public.post_likes where post_id::text = p_comment_id;
  delete from public.posts where id::text = p_comment_id;

  return jsonb_build_object('cents', case when v_refund then v_cents else 0 end, 'refunded', v_refund, 'charged', v_charged);
end;
$$;

revoke all on function public.refund_photo_comment(text, text) from public, anon;
grant execute on function public.refund_photo_comment(text, text) to authenticated;
