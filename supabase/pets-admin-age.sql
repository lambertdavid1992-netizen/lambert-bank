-- KingDavid-only testing control: step the current raise age without completing care.
create or replace function public.deez_admin_pet_age(p_step integer)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  me text;
  raise_row public.pet_raises%rowtype;
begin
  select p.username into me from public.profiles p where p.user_id = (select auth.uid());
  if me is null or lower(me) <> 'kingdavid' then
    raise exception 'Only the administrator can do this.' using errcode = '42501';
  end if;
  if p_step is null or p_step not in (-1, 1) then
    raise exception 'Step the age up or down by one.';
  end if;

  select * into raise_row from public.pet_raises where username = me for update;
  if not found then
    raise exception 'Hatch a pet first.';
  end if;

  update public.pet_raises
  set age = greatest(0, least(11, raise_row.age + p_step)),
      water = 0,
      feed = 0,
      play = 0,
      train = 0,
      ready = false
  where username = me;

  return public.deez_pet_state();
end $$;

revoke all on function public.deez_admin_pet_age(integer) from public, anon;
grant execute on function public.deez_admin_pet_age(integer) to authenticated;

notify pgrst, 'reload schema';
