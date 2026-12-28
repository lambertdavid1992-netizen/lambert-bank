-- KingDavid-only testing control: step one care action up or down without paying.
create or replace function public.deez_admin_pet_care(p_action text, p_step integer)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  me text;
  raise_row public.pet_raises%rowtype;
  action_count integer;
  needed integer;
  delta numeric;
  next_age integer;
  next_water integer;
  next_feed integer;
  next_play integer;
  next_train integer;
  next_ready boolean := false;
begin
  select p.username into me from public.profiles p where p.user_id = (select auth.uid()) for update;
  if me is null or lower(me) <> 'kingdavid' then
    raise exception 'Only the administrator can do this.' using errcode = '42501';
  end if;
  if p_action is null or p_action not in ('water', 'feed', 'play', 'train') then
    raise exception 'Choose water, feed, play, or train.';
  end if;
  if p_step is null or p_step not in (-1, 1) then
    raise exception 'Step care up or down by one.';
  end if;

  select * into raise_row from public.pet_raises where username = me for update;
  if not found then
    raise exception 'Hatch a pet first.';
  end if;
  if raise_row.ready then
    raise exception 'This pet is ready for collections.';
  end if;

  needed := public.deez_pet_care_needed(raise_row.age);
  action_count := case p_action
    when 'water' then raise_row.water
    when 'feed' then raise_row.feed
    when 'play' then raise_row.play
    else raise_row.train
  end;
  if action_count + p_step < 0 or action_count + p_step > needed then
    return public.deez_pet_state();
  end if;

  perform public.deez_pet_settle(me);
  delta := public.deez_pet_click_points(raise_row.pet_no, raise_row.variation, raise_row.age);
  if p_step < 0 then
    delta := -least(delta, greatest(raise_row.points, 0));
  end if;

  next_water := raise_row.water + case when p_action = 'water' then p_step else 0 end;
  next_feed := raise_row.feed + case when p_action = 'feed' then p_step else 0 end;
  next_play := raise_row.play + case when p_action = 'play' then p_step else 0 end;
  next_train := raise_row.train + case when p_action = 'train' then p_step else 0 end;
  next_age := raise_row.age;
  if next_water >= needed and next_feed >= needed and next_play >= needed and next_train >= needed then
    if raise_row.age >= 11 then
      next_ready := true;
    else
      next_age := raise_row.age + 1;
      next_water := 0;
      next_feed := 0;
      next_play := 0;
      next_train := 0;
    end if;
  end if;

  update public.profiles
  set pet_care_points = greatest(0, coalesce(pet_care_points, 0) + delta)
  where username = me;

  update public.pet_raises
  set age = next_age,
      water = next_water,
      feed = next_feed,
      play = next_play,
      train = next_train,
      points = points + delta,
      ready = next_ready
  where username = me;

  return public.deez_pet_state();
end $$;

revoke all on function public.deez_admin_pet_care(text, integer) from public, anon;
grant execute on function public.deez_admin_pet_care(text, integer) to authenticated;

notify pgrst, 'reload schema';
