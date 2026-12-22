-- Active time (and so pending balance) stops at 200,000 days = 17,280,000,000 seconds.

create or replace function public.deez_cap_session_seconds() returns trigger language plpgsql as $$
begin
  if new.accumulated_session_seconds > 17280000000 then
    new.accumulated_session_seconds := 17280000000;
  end if;
  return new;
end $$;

drop trigger if exists deez_cap_session_seconds on public.profiles;
create trigger deez_cap_session_seconds
  before insert or update of accumulated_session_seconds on public.profiles
  for each row execute function public.deez_cap_session_seconds();

update public.profiles set accumulated_session_seconds = 17280000000 where accumulated_session_seconds > 17280000000;

-- The client-seconds claim overload earns from the reported time, so it is clamped too.
do $$
declare d text;
begin
  d := pg_get_functiondef('public.claim_pending_balance(uuid,text,text,text,bigint)'::regprocedure);
  if position('LEAST(effective_seconds, 17280000000)' in d) = 0 then
    execute replace(d, 'total_days := FLOOR(effective_seconds / 86400)::INT;',
      'effective_seconds := LEAST(effective_seconds, 17280000000);' || chr(10) || '    total_days := FLOOR(effective_seconds / 86400)::INT;');
  end if;
end $$;
