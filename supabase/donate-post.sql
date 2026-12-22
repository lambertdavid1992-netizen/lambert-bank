-- A donation from a gallery or thread menu is paid to that post's author
-- and added to the post's Earned.

create or replace function public.donate_post(
  p_kind text,
  p_target text,
  p_cents integer,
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
  v_place text;
  v_s text;
  v_r text;
begin
  if p_cents is null or p_cents < 1 or p_cents > 2000000000 then
    raise exception 'Enter at least $0.01.';
  end if;
  select * into v_me from public.deez_me();

  if p_kind = 'thread' then
    select p.username into v_author
    from public.posts p
    where p.id::text = p_target and coalesce(p.content, '') not like 'DEEZ%';
    v_place := 'Thread';
  elsif p_kind = 'photo' then
    select g.username into v_author
    from public.profile_gallery g
    where g.id::text = p_target;
    v_place := 'Gallery photo';
  else
    raise exception 'That post could not be found.';
  end if;
  if v_author is null then raise exception 'That post could not be found.'; end if;
  v_author := public.deez_member(v_author);
  if v_author is null then raise exception 'The author profile could not be found.'; end if;
  if lower(v_me.me_name) = lower(v_author) then
    raise exception 'You cannot donate to your own post.';
  end if;
  if v_me.me_balance < p_cents then
    raise exception 'Not enough credit in your balance.';
  end if;

  v_s := public.deez_txn_id();
  v_r := public.deez_txn_id();
  perform public.deez_charge(v_me.me_id, v_me.me_name, v_author, p_cents, coalesce(p_timestamp_str, ''), v_s, v_r);
  update public.transactions set title = 'Donated to @' || v_author || ' · ' || v_place where id = v_s;
  update public.transactions set title = 'Donation from @' || v_me.me_name || ' · ' || v_place where id = v_r;
  insert into public.reply_earnings (kind, target_id, comment_id, author_username, replier_username, cents)
  values (p_kind, p_target, 'donate:' || v_s, v_author, v_me.me_name, p_cents);

  return jsonb_build_object('cents', p_cents);
end;
$$;

revoke all on function public.donate_post(text, text, integer, text) from public, anon;
grant execute on function public.donate_post(text, text, integer, text) to authenticated;
