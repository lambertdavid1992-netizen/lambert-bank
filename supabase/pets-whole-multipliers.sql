-- Fully trained pet multipliers are whole numbers. Secret and row merge totals
-- round to the nearest whole number; OP Brimstone and King David build on those.
-- Safe to run again.

begin;

create temp table old_pet_totals on commit drop as
select p as pet_no, v as variation, public.deez_pet_total(p, v) as total
from generate_series(1, 18) p
cross join generate_series(1, 6) v
where (p <= 11 and v = 6) or (p > 11 and v = 1);

create or replace function public.deez_pet_total(p_pet_no integer, p_variation integer)
returns numeric
language sql
immutable
as $$
  select case
    when p_pet_no = 18 and p_variation = 1 then (
      select coalesce(sum(round(public.deez_pet_row_total(variation) * 1.5)), 0)
      from generate_series(1, 5) as variation
    ) * 2
    when p_pet_no = 12 and p_variation = 1 then (
      select coalesce(sum(round(public.deez_pet_kind_total(pet_no) * 1.25)), 0)
      from generate_series(1, 11) as pet_no
    ) * 2
    when p_pet_no between 13 and 17 and p_variation = 1 then round(public.deez_pet_row_total(p_pet_no - 12) * 1.5)
    when p_pet_no between 1 and 11 and p_variation = 6 then round(public.deez_pet_kind_total(p_pet_no) * 1.25)
    else public.deez_pet_normal_total(p_pet_no, p_variation)
  end;
$$;

-- Clear the tiny remainder left by adding up 240 care clicks.
create or replace function public.deez_snap_pet_points()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  total numeric := public.deez_pet_total(new.pet_no, new.variation);
begin
  if new.points <> total and abs(new.points - total) < 0.001 then
    update public.profiles
    set pet_care_points = greatest(0, coalesce(pet_care_points, 0) + (total - new.points))
    where username = new.username;
    new.points := total;
  end if;
  return new;
end $$;

revoke all on function public.deez_snap_pet_points() from public, anon, authenticated;

drop trigger if exists pet_raises_snap_points on public.pet_raises;
create trigger pet_raises_snap_points
before update of points, ready on public.pet_raises
for each row when (new.ready) execute function public.deez_snap_pet_points();

do $$
declare
  rec record;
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

  for rec in
    select r.username, r.points * (public.deez_pet_total(r.pet_no, r.variation) / o.total - 1) as diff
    from public.pet_raises r
    join old_pet_totals o on o.pet_no = r.pet_no and o.variation = r.variation
    where o.total <> public.deez_pet_total(r.pet_no, r.variation)
  loop
    if rec.diff <> 0 then
      perform public.deez_pet_settle(rec.username);
      update public.profiles set pet_care_points = greatest(0, coalesce(pet_care_points, 0) + rec.diff)
      where username = rec.username;
      update public.pet_raises set points = points + rec.diff where username = rec.username;
    end if;
  end loop;

  update public.profiles set pet_care_points = round(pet_care_points)
  where pet_care_points <> round(pet_care_points) and abs(pet_care_points - round(pet_care_points)) < 0.000001;
end $$;

update public.pet_trade_items i
set points = i.copies * public.deez_pet_total(i.pet_no, i.variation)
from public.pet_trades t
where t.id = i.trade_id and t.status in ('offered', 'accepted');

update public.pet_trades t
set points = coalesce(
  (select i.points from public.pet_trade_items i
   where i.trade_id = t.id and i.pet_no = t.pet_no and i.variation = t.variation),
  public.deez_pet_total(t.pet_no, t.variation))
where t.status in ('offered', 'accepted');

commit;

notify pgrst, 'reload schema';

select json_build_object(
  'op', public.deez_pet_total(12, 1),
  'king', public.deez_pet_total(18, 1),
  'zumi_secret', public.deez_pet_total(1, 6),
  'fractional', (select count(*) from public.pet_collection where points <> round(points))
) as result;
