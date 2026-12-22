-- Hatch gives one random pet and one random variation. Only one raise at a time.

drop function if exists public.deez_hatch_pet(integer, integer);

create or replace function public.deez_hatch_pet()
returns json
language plpgsql
security definer
set search_path = public
as $$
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
  insert into public.pet_raises (username, pet_no, variation)
  values (me, pet_no, variation);
  return public.deez_pet_state();
end $$;

revoke all on function public.deez_hatch_pet() from public, anon;
grant execute on function public.deez_hatch_pet() to authenticated;

notify pgrst, 'reload schema';

select json_build_object(
  'random_hatch', to_regprocedure('public.deez_hatch_pet()') is not null,
  'old_hatch_gone', to_regprocedure('public.deez_hatch_pet(integer,integer)') is null
)::text as result;
