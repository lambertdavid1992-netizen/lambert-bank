-- Record when each collected pet copy was acquired (raised or traded),
-- so Collections can reset a custom arrangement to acquisition order.
-- Safe to run again.

begin;

create table if not exists public.pet_acquisitions (
  id bigint generated always as identity primary key,
  username text not null references public.profiles (username) on delete cascade on update cascade,
  pet_no integer not null,
  variation integer not null,
  acquired_at timestamptz not null default clock_timestamp(),
  removed_at timestamptz
);

create index if not exists pet_acquisitions_owner_idx
  on public.pet_acquisitions (username, pet_no, variation, acquired_at desc, id desc);

alter table public.pet_acquisitions enable row level security;
revoke all on table public.pet_acquisitions from public, anon, authenticated;

lock table public.pet_collection in share row exclusive mode;

-- Backfill existing copies from final-age care payments and opened trades.
do $$
begin
  if exists (select 1 from public.pet_acquisitions) then
    return;
  end if;

  with pets as (
    select n as pet_no, public.deez_pet_label(n) as label from generate_series(1, 18) n
    union all values (10, 'Moko'), (12, 'OP')
  ),
  looks as (
    select p.pet_no, v.variation, p.label || ' - ' || v.label as label
    from pets p
    cross join lateral (
      select g as variation, public.deez_pet_variation_name(p.pet_no, g) as label
      from generate_series(1, case when p.pet_no <= 11 then 6 else 1 end) g
      union all
      select 3, 'Violet' where p.pet_no <= 11
      union all
      select 1, 'Violet' where p.pet_no = 15
    ) v
  ),
  care as (
    select t.username, l.pet_no, l.variation, t.created_at,
           split_part(t.title, ' · ', 4) = 'Apocalyptic' as final_age
    from public.transactions t
    join looks l on l.label = split_part(t.title, ' · ', 3)
    where t.title like 'Pet care · %'
      and t.created_at is not null
      and exists (
        select 1 from public.pet_collection c
        where c.username = t.username and c.pet_no = l.pet_no and c.variation = l.variation
      )
  ),
  runs as (
    select *, count(*) filter (where not final_age) over (
      partition by username, pet_no, variation order by created_at, final_age
    ) as run
    from care
  ),
  raised as (
    select username, pet_no, variation, max(created_at) as at,
           row_number() over (partition by username, pet_no, variation order by max(created_at) desc) as recent
    from runs
    where final_age
    group by username, pet_no, variation, run
  ),
  events as (
    select r.username, r.pet_no, r.variation, r.at
    from raised r
    where not (r.recent = 1 and exists (
      select 1 from public.pet_raises pr
      where pr.username = r.username and pr.pet_no = r.pet_no and pr.variation = r.variation and pr.ready
    ))
    union all
    select t.recipient_username, coalesce(i.pet_no, t.pet_no), coalesce(i.variation, t.variation), t.created_at
    from public.pet_trades t
    left join public.pet_trade_items i on i.trade_id = t.id
    cross join lateral generate_series(1, coalesce(i.copies, 1))
    where t.status = 'opened'
  ),
  ranked as (
    select *, row_number() over (partition by username, pet_no, variation order by at desc) as n
    from events
  )
  insert into public.pet_acquisitions (username, pet_no, variation, acquired_at)
  select c.username, c.pet_no, c.variation, coalesce(e.at, '-infinity'::timestamptz)
  from public.pet_collection c
  cross join lateral generate_series(1, c.copies) g
  left join ranked e
    on e.username = c.username and e.pet_no = c.pet_no and e.variation = c.variation and e.n = g
  order by coalesce(e.at, '-infinity'::timestamptz), c.pet_no, c.variation;
end $$;

create or replace function public.deez_track_pet_acquisition()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner_name text;
  v_pet integer;
  v_variation integer;
  delta integer;
  restored integer := 0;
  ctx text;
begin
  if tg_op = 'DELETE' then
    owner_name := old.username; v_pet := old.pet_no; v_variation := old.variation;
    delta := -old.copies;
  else
    owner_name := new.username; v_pet := new.pet_no; v_variation := new.variation;
    delta := new.copies - case when tg_op = 'UPDATE' then old.copies else 0 end;
  end if;

  if delta < 0 then
    -- Keep removed copies so a cancelled trade offer can give back their original time.
    update public.pet_acquisitions
    set removed_at = clock_timestamp()
    where id in (
      select a.id from public.pet_acquisitions a
      where a.username = owner_name and a.pet_no = v_pet and a.variation = v_variation and a.removed_at is null
      order by a.acquired_at desc, a.id desc
      limit -delta
    );
  elsif delta > 0 then
    get diagnostics ctx = pg_context;
    if ctx like '%deez_cancel_pet_trade(%' then
      update public.pet_acquisitions
      set removed_at = null
      where id in (
        select a.id from public.pet_acquisitions a
        where a.username = owner_name and a.pet_no = v_pet and a.variation = v_variation and a.removed_at is not null
        order by a.removed_at desc, a.acquired_at desc, a.id desc
        limit delta
      );
      get diagnostics restored = row_count;
    end if;
    insert into public.pet_acquisitions (username, pet_no, variation)
    select owner_name, v_pet, v_variation from generate_series(1, delta - restored);
  end if;
  return null;
end $$;

revoke all on function public.deez_track_pet_acquisition() from public, anon, authenticated;

drop trigger if exists pet_collection_track_acquisition on public.pet_collection;
create trigger pet_collection_track_acquisition
after insert or update of copies or delete on public.pet_collection
for each row execute function public.deez_track_pet_acquisition();

-- The caller's collected copies, oldest first.
create or replace function public.deez_pet_acquired_order()
returns json
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me text;
begin
  select username into me from public.profiles where user_id = auth.uid();
  if me is null then
    raise exception 'Sign in to see your pets.' using errcode = '42501';
  end if;
  return coalesce((
    select json_agg(json_build_object('pet_no', a.pet_no, 'variation', a.variation) order by a.acquired_at, a.id)
    from public.pet_acquisitions a
    where a.username = me and a.removed_at is null
  ), '[]'::json);
end $$;

revoke all on function public.deez_pet_acquired_order() from public, anon;
grant execute on function public.deez_pet_acquired_order() to authenticated;

commit;

notify pgrst, 'reload schema';
