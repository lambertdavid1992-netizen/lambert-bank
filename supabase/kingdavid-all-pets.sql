-- Give KingDavid exactly one copy of every pet card (73 total),
-- including secrets, OP, mystery pets and King David. Safe to run again.

do $$
declare
  king text;
  v_pet integer;
  v_variation integer;
  old_points numeric;
  new_points numeric;
begin
  select username into king from public.profiles where lower(username) = 'kingdavid' limit 1;
  if king is null then
    raise exception 'KingDavid profile not found.';
  end if;

  perform public.deez_pet_settle(king);
  select coalesce(sum(points), 0) into old_points from public.pet_collection where username = king;

  for v_pet in 1..18 loop
    for v_variation in 1..(case when v_pet <= 11 then 6 else 1 end) loop
      insert into public.pet_collection (username, pet_no, variation, copies, points)
      values (king, v_pet, v_variation, 1, public.deez_pet_total(v_pet, v_variation))
      on conflict (username, pet_no, variation) do update
        set copies = 1,
            points = excluded.points;
    end loop;
  end loop;

  select coalesce(sum(points), 0) into new_points from public.pet_collection where username = king;
  update public.profiles
  set pet_care_points = greatest(0, coalesce(pet_care_points, 0) + (new_points - old_points))
  where username = king;
end $$;
