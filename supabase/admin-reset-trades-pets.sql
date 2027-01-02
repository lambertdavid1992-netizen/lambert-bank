-- An admin reset also wipes investment trades, price alerts, pet trades, claimed pet bonuses and pet card history.
-- Patches the live reset function in place so its earlier additions are kept.

begin;

-- Wipes one member's records, or everyone's when p_user is null. Returns how many investment trades went.
create or replace function public.deez_reset_trades_and_pets(p_user text)
returns bigint language plpgsql security definer set search_path = '' as $$
declare
  t text := lower(p_user);
  trade record;
  wiped bigint;
begin
  if p_user is null then
    perform pg_advisory_xact_lock(hashtext('invest:' || p.username)) from (select username from public.profiles order by username) p;
    delete from public.invest_lots where true;
    get diagnostics wiped = row_count;
    delete from public.invest_holdings where true;
    delete from public.invest_alerts where true;
    delete from public.pet_trades where true;
    delete from public.pet_collection_claims where true;
    delete from public.pet_acquisitions where true;
    delete from public.pet_care_cooldowns where true;
    update public.profiles set pet_rehatch_count = 0, pet_growth_rate = 0
    where pet_rehatch_count <> 0 or pet_growth_rate <> 0;
    return wiped;
  end if;

  perform pg_advisory_xact_lock(hashtext('invest:' || p_user));
  delete from public.invest_lots where lower(username) = t;
  get diagnostics wiped = row_count;
  delete from public.invest_holdings where lower(username) = t;
  delete from public.invest_alerts where lower(username) = t;

  -- The other member keeps their cards: unanswered offers go back, and paid cards are delivered.
  for trade in
    select id, sender_username, recipient_username, status from public.pet_trades
    where (lower(recipient_username) = t and status = 'offered')
       or (lower(sender_username) = t and status = 'accepted' and recipient_username is not null)
    order by id for update
  loop
    if trade.status = 'offered' then
      perform public.deez_pet_settle(trade.sender_username);
      perform public.deez_pet_release_trade(trade.id, trade.sender_username, false);
    else
      perform public.deez_pet_settle(trade.recipient_username);
      perform public.deez_pet_release_trade(trade.id, trade.recipient_username, true);
    end if;
  end loop;

  delete from public.pet_trades where lower(sender_username) = t or lower(recipient_username) = t;
  delete from public.pet_collection_claims where lower(username) = t;
  delete from public.pet_acquisitions where lower(username) = t;
  delete from public.pet_care_cooldowns where user_id = (select user_id from public.profiles where username = p_user);
  update public.profiles set pet_rehatch_count = 0, pet_growth_rate = 0 where username = p_user;
  return wiped;
end $$;

revoke all on function public.deez_reset_trades_and_pets(text) from public, anon, authenticated;

do $$
declare
  d text := pg_get_functiondef('public.deez_admin_reset(text)'::regprocedure);
  all_at constant text := 'delete from public.transactions where true;';
  one_at constant text := 'delete from public.transactions where lower(username) = t;';
begin
  if position('deez_reset_trades_and_pets' in d) > 0 then return; end if;
  if position(all_at in d) = 0 or position(one_at in d) = 0 then
    raise exception 'Could not find where to add the trade and pet wipe to deez_admin_reset.';
  end if;
  d := replace(d, all_at,
    'counts := counts || jsonb_build_object(''trades'', public.deez_reset_trades_and_pets(null));' || chr(10) || '    ' || all_at);
  d := replace(d, one_at,
    'counts := counts || jsonb_build_object(''trades'', public.deez_reset_trades_and_pets(who.username));' || chr(10) || '    ' || one_at);
  execute d;
end $$;

commit;

select (select count(*) from regexp_matches(prosrc, 'deez_reset_trades_and_pets', 'g')) as reset_hooks
from pg_proc where oid = 'public.deez_admin_reset(text)'::regprocedure;
