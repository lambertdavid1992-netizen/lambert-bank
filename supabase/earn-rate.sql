-- Membership earn rate is 0.1 added to the multiplier per full day.
-- Time ranks 7 to 10 take 942, 1672, 2767 and 4227 days.

update public.time_badges set min_days = 942 where title = 'Chronographer';
update public.time_badges set min_days = 1672 where title = 'Time Titan';
update public.time_badges set min_days = 2767 where title = 'Eon Warden';
update public.time_badges set min_days = 4227 where title = 'Grand Timekeeper';

update public.time_badges
set multiplier = trim(to_char(1 + min_days * 0.1, '999990.0')) || 'x';

do $$
declare d text;
begin
  d := pg_get_functiondef('public.claim_pending_balance(uuid,text,text,text,bigint)'::regprocedure);
  d := replace(d, 'total_days * 0.01', 'total_days * 0.1');
  execute d;

  d := pg_get_functiondef('public.deez_pending_cents(bigint,bigint)'::regprocedure);
  d := replace(d, '86400) * 0.01', '86400) * 0.1');
  execute d;
end $$;
