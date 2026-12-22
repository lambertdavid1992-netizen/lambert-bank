-- The post author can return a donation when their balance covers it.
-- The donation leaves that post's Earned.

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
  v_s text;
  v_r text;
begin
  select * into v_me from public.deez_me();

  select e.kind, e.cents, e.author_username, e.replier_username
    into v_kind, v_cents, v_author, v_donor
  from public.reply_earnings e
  where e.id = p_donation_id
    and e.comment_id like 'donate:%'
  for update;
  if v_author is null or v_donor is null or coalesce(v_cents, 0) < 1 then
    raise exception 'That donation could not be found.';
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
  delete from public.donation_likes where donation_id = p_donation_id;
  delete from public.reply_earnings where id = p_donation_id;

  return jsonb_build_object('cents', v_cents, 'refunded', true, 'charged', true);
end;
$$;

revoke all on function public.refund_donation(uuid, text) from public, anon;
grant execute on function public.refund_donation(uuid, text) to authenticated;
