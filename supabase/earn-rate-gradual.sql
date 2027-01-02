-- Membership multiplier grows by 1 per day, building up gradually through the day
-- in steps of 0.00001. Safe to run again.

create or replace function public.deez_membership_multiplier(p_seconds bigint)
returns numeric
language sql
immutable
as $$
  select 1 + floor(greatest(0, coalesce(p_seconds, 0))::numeric * 100000 / 86400) / 100000;
$$;

update public.time_badges set multiplier = (1 + min_days)::text || 'x';

do $$
declare d text;
begin
  d := pg_get_functiondef('public.claim_pending_balance(uuid,text,text,text,bigint)'::regprocedure);
  d := replace(d, '1.00 + (total_days * 0.1)', 'public.deez_membership_multiplier(effective_seconds::bigint)');
  if d not like '%deez_membership_multiplier%' then raise exception 'claim_pending_balance not patched'; end if;
  execute d;

  d := pg_get_functiondef('public.deez_pending_cents(bigint,bigint)'::regprocedure);
  d := replace(d, '(1.00 + floor(coalesce(p_seconds, 0) / 86400) * 0.1)', 'public.deez_membership_multiplier(p_seconds)');
  if d not like '%deez_membership_multiplier%' then raise exception 'deez_pending_cents not patched'; end if;
  execute d;
end $$;

notify pgrst, 'reload schema';

select public.deez_membership_multiplier(43200) as half_day, public.deez_pending_cents(86400, 0) as one_day_cents;
