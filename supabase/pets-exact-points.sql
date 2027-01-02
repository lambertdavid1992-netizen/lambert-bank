-- A pet's points always follow its progress, and a finished pet always has its exact chart total.
-- Safe to run again.

begin;

create or replace function public.deez_pet_progress_points(p_pet_no integer, p_variation integer, p_age integer, p_clicks integer, p_ready boolean)
returns numeric
language sql
immutable
set search_path = ''
as $$
  select case when p_ready then public.deez_pet_total(p_pet_no, p_variation)
  else public.deez_pet_total(p_pet_no, p_variation) * (
    coalesce((select sum(public.deez_pet_care_needed(a) * 4 * (a + 1)) from generate_series(0, p_age - 1) a), 0)
    + p_clicks * (p_age + 1)
  ) / 1852.0 end;
$$;

create or replace function public.deez_snap_pet_points()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  target numeric := public.deez_pet_progress_points(new.pet_no, new.variation, new.age,
    new.water + new.feed + new.play + new.train, coalesce(new.ready, false));
begin
  if new.points is distinct from target then
    perform public.deez_pet_settle(new.username);
    update public.profiles
    set pet_care_points = greatest(0, coalesce(pet_care_points, 0) + (target - coalesce(new.points, 0)))
    where username = new.username;
    new.points := target;
  end if;
  return new;
end $$;

drop trigger if exists pet_raises_snap_points on public.pet_raises;
create trigger pet_raises_snap_points
before update on public.pet_raises
for each row execute function public.deez_snap_pet_points();

-- Bring pets in progress in line through the trigger.
update public.pet_raises set points = points;

do $$
declare rec record;
begin
  for rec in
    select c.username, c.pet_no, c.variation, c.copies * public.deez_pet_total(c.pet_no, c.variation) - c.points as diff
    from public.pet_collection c
    order by c.username
  loop
    if rec.diff <> 0 then
      perform public.deez_pet_settle(rec.username);
      update public.pet_collection set points = points + rec.diff
      where username = rec.username and pet_no = rec.pet_no and variation = rec.variation;
      update public.profiles set pet_care_points = greatest(0, coalesce(pet_care_points, 0) + rec.diff)
      where username = rec.username;
    end if;
  end loop;
end $$;

update public.profiles set pet_care_points = round(pet_care_points)
where pet_care_points <> round(pet_care_points) and abs(pet_care_points - round(pet_care_points)) < 0.000001;

commit;

-- Rolled-back check: skip ahead as admin, finish, and collect.
do $$
declare u uuid; n text; before_pts numeric; got numeric; after_pts numeric;
begin
  select user_id, username, pet_care_points into u, n, before_pts from public.profiles where lower(username) = 'kingdavid';
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
    perform set_config('request.jwt.claim.sub', u::text, true);
    delete from public.pet_raises where username = n;
    delete from public.pet_collection where username = n;
    insert into public.pet_raises (username, pet_no, variation) values (n, 3, 1);
    for i in 1..11 loop perform public.deez_admin_pet_age(1); end loop;
    select points into got from public.pet_raises where username = n;
    if abs(got - 30 * 1468 / 1852.0) > 0.0001 then raise exception 'skip points wrong: %', got; end if;
    update public.pet_raises set water = 8, feed = 8, play = 8, train = 7 where username = n;
    perform public.deez_admin_pet_care('train', 1);
    perform public.deez_commit_pet();
    select points into got from public.pet_collection where username = n;
    select pet_care_points into after_pts from public.profiles where username = n;
    if got <> 30 or abs(after_pts - before_pts - 30) > 0.0001 then raise exception 'finish wrong: % %', got, after_pts; end if;
    raise exception 'rollback test' using errcode = 'ZZ001';
  exception when sqlstate 'ZZ001' then null;
  end;
end $$;

select (select count(*) from public.pet_collection where points <> copies * public.deez_pet_total(pet_no, variation)) as off_cards,
  (select pet_care_points from public.profiles where lower(username) = 'kingdavid') as king_points,
  (select count(*) from public.profiles p where abs(coalesce(p.pet_care_points, 0)
    - coalesce((select sum(points) from public.pet_collection c where c.username = p.username), 0)
    - coalesce((select sum(points) from public.pet_raises r where r.username = p.username), 0)) > 0.0001) as off_profiles;
