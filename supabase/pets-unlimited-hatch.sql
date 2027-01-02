-- Removes the one-hatch-per-day limit. Safe to run again.

create or replace function public.deez_hatch_pet()
returns json
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  me text;
  pet_no integer;
  variation integer;
begin
  select username into me from public.profiles where user_id = auth.uid();
  if me is null then
    raise exception 'Sign in to hatch a pet.' using errcode = '42501';
  end if;
  perform 1 from public.profiles where username = me for update;
  if exists (select 1 from public.pet_raises where username = me) then
    raise exception 'Finish and collect the pet you are raising first.';
  end if;
  pet_no := public.deez_pet_roll_pet();
  variation := public.deez_pet_roll_variation();
  insert into public.pet_raises (username, pet_no, variation, rebirth_count, luck_bonus, variation_luck)
  values (me, pet_no, variation, 0, 0, array[0, 0, 0, 0, 0]);
  return public.deez_pet_state();
end $function$;

do $$
declare d text := pg_get_functiondef('public.deez_pet_state()'::regprocedure);
begin
  d := regexp_replace(d, '\s*''next_hatch_at''.*?\(now\(\) at time zone ''UTC''\)::date\),', '');
  if d like '%pet_daily_hatches%' then raise exception 'deez_pet_state not patched'; end if;
  execute d;
end $$;

drop table if exists public.pet_daily_hatches;

notify pgrst, 'reload schema';

do $$
declare u uuid; n text;
begin
  select user_id, username into u, n from public.profiles where user_id is not null limit 1;
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
    perform set_config('request.jwt.claim.sub', u::text, true);
    delete from public.pet_raises where username = n;
    perform public.deez_hatch_pet();
    delete from public.pet_raises where username = n;
    perform public.deez_hatch_pet();
    raise exception 'rollback test' using errcode = 'ZZ001';
  exception when sqlstate 'ZZ001' then null;
  end;
end $$;

select 'two hatches in one day ok' as result;
