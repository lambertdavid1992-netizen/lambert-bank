-- Give KingDavid at least one copy of every pet, including secrets and OP.
-- Existing extra copies stay. Safe to run again.

do $$
declare
  king text;
  v_pet integer;
  v_variation integer;
  unit numeric;
  old_points numeric;
  new_points numeric;
begin
  select username into king from public.profiles where lower(username) = 'kingdavid' limit 1;
  if king is null then
    raise exception 'KingDavid profile not found.';
  end if;

  select coalesce(sum(points), 0) into old_points from public.pet_collection where username = king;

  for v_pet in 1..10 loop
    for v_variation in 1..6 loop
      unit := public.deez_pet_total(v_pet, v_variation);
      insert into public.pet_collection (username, pet_no, variation, copies, points)
      values (king, v_pet, v_variation, 1, unit)
      on conflict (username, pet_no, variation) do update
        set copies = greatest(public.pet_collection.copies, 1),
            points = case
              when public.pet_collection.copies < 1 then excluded.points
              else public.pet_collection.points
            end;
    end loop;
  end loop;

  unit := public.deez_pet_total(11, 1);
  insert into public.pet_collection (username, pet_no, variation, copies, points)
  values (king, 11, 1, 1, unit)
  on conflict (username, pet_no, variation) do update
    set copies = greatest(public.pet_collection.copies, 1),
        points = case
          when public.pet_collection.copies < 1 then excluded.points
          else public.pet_collection.points
        end;

  select coalesce(sum(points), 0) into new_points from public.pet_collection where username = king;
  update public.profiles
  set pet_care_points = greatest(0, coalesce(pet_care_points, 0) + (new_points - old_points))
  where username = king;
end $$;
