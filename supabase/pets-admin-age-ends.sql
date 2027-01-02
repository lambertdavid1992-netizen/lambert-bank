-- KingDavid-only: + on the final age finishes the pet, - on the first age wipes the raise.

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
  select p.username into me from public.profiles p where p.user_id = (select auth.uid()) for update;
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

  if p_step < 0 and raise_row.age <= 0 then
    perform public.deez_pet_settle(me);
    update public.profiles
    set pet_care_points = greatest(0, coalesce(pet_care_points, 0) - coalesce(raise_row.points, 0)),
        pet_rehatch_count = 0
    where username = me;
    delete from public.pet_raises where username = me;
  elsif p_step > 0 and raise_row.age >= 11 then
    update public.pet_raises
    set water = 8, feed = 8, play = 8, train = 8, ready = true
    where username = me;
  else
    update public.pet_raises
    set age = greatest(0, least(11, raise_row.age + p_step)),
        water = 0, feed = 0, play = 0, train = 0, ready = false
    where username = me;
  end if;

  return public.deez_pet_state();
end $$;

revoke all on function public.deez_admin_pet_age(integer) from public, anon;
grant execute on function public.deez_admin_pet_age(integer) to authenticated;

do $$
declare u uuid; n text; a numeric; b numeric; r public.pet_raises%rowtype;
begin
  select user_id, username into u, n from public.profiles where lower(username) = 'kingdavid';
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
    perform set_config('request.jwt.claim.sub', u::text, true);
    select coalesce(sum(points), 0) into a from public.pet_collection where username = n;
    delete from public.pet_raises where username = n;
    update public.profiles set pet_care_points = a where username = n;
    insert into public.pet_raises (username, pet_no, variation) values (n, 3, 1);
    update public.pet_raises set age = 11 where username = n;
    perform public.deez_admin_pet_age(1);
    select * into r from public.pet_raises where username = n;
    if not r.ready or r.points <> 30 then raise exception 'finish failed'; end if;
    update public.pet_raises set age = 0, water = 1, feed = 0, play = 0, train = 0, ready = false where username = n;
    perform public.deez_admin_pet_age(-1);
    select pet_care_points into b from public.profiles where username = n;
    if exists (select 1 from public.pet_raises where username = n) or abs(a - b) > 0.0001 then raise exception 'wipe failed'; end if;
    raise exception 'rollback test' using errcode = 'ZZ001';
  exception when sqlstate 'ZZ001' then null;
  end;
end $$;

select 'admin age ends ok' as result;
