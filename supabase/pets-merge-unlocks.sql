-- Remember every merge card a user has ever acquired, so its artwork stays unlocked
-- after the card is sold, traded, merged away or lost. Safe to run again.

begin;

create table if not exists public.pet_merge_unlocks (
  username text not null references public.profiles (username) on delete cascade on update cascade,
  pet_no integer not null,
  variation integer not null,
  unlocked_at timestamptz not null default now(),
  primary key (username, pet_no, variation)
);

alter table public.pet_merge_unlocks enable row level security;
revoke all on table public.pet_merge_unlocks from public, anon, authenticated;

lock table public.pet_collection, public.pet_raises in share row exclusive mode;

create or replace function public.deez_track_pet_merge_unlock()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.pet_no >= 12 or new.variation = 6 then
    insert into public.pet_merge_unlocks (username, pet_no, variation)
    values (new.username, new.pet_no, new.variation)
    on conflict do nothing;
  end if;
  return null;
end $$;

revoke all on function public.deez_track_pet_merge_unlock() from public, anon, authenticated;

drop trigger if exists pet_collection_merge_unlock on public.pet_collection;
create trigger pet_collection_merge_unlock
after insert or update of copies on public.pet_collection
for each row execute function public.deez_track_pet_merge_unlock();

drop trigger if exists pet_raises_merge_unlock on public.pet_raises;
create trigger pet_raises_merge_unlock
after insert or update of pet_no, variation on public.pet_raises
for each row execute function public.deez_track_pet_merge_unlock();

-- Backfill from current pets, past acquisitions and past merge payments.
insert into public.pet_merge_unlocks (username, pet_no, variation)
select s.username, s.pet_no, s.variation
from (
  select username, pet_no, variation from public.pet_collection where copies > 0
  union
  select username, pet_no, variation from public.pet_raises
  union
  select username, pet_no, variation from public.pet_acquisitions
  union
  select t.username, p.pet_no, case when p.pet_no <= 11 then 6 else 1 end
  from public.transactions t
  join (
    select n as pet_no, public.deez_pet_label(n) as label from generate_series(1, 18) n
    union all values (10, 'Moko'), (12, 'OP')
  ) p on p.label = split_part(split_part(t.title, ' · ', 2), ' - ', 1)
  where t.title like 'Pet merge · %'
) s
where (s.pet_no >= 12 or s.variation = 6)
  and exists (select 1 from public.profiles pr where pr.username = s.username)
on conflict do nothing;

-- An admin reset starts the account over, unlocks included.
do $$
declare
  d text := pg_get_functiondef((select oid from pg_proc where proname = 'deez_admin_reset' and pronamespace = 'public'::regnamespace));
begin
  if position('pet_merge_unlocks' in d) = 0 then
    d := replace(d, 'delete from public.pet_collection where true;',
      'delete from public.pet_collection where true; delete from public.pet_merge_unlocks where true;');
    d := replace(d, 'delete from public.pet_collection where lower(username) = t;',
      'delete from public.pet_collection where lower(username) = t; delete from public.pet_merge_unlocks where lower(username) = t;');
    execute d;
  end if;
end $$;

create or replace function public.deez_pet_merge_unlocks()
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
    select json_agg(json_build_object('pet_no', u.pet_no, 'variation', u.variation))
    from public.pet_merge_unlocks u
    where u.username = me
  ), '[]'::json);
end $$;

revoke all on function public.deez_pet_merge_unlocks() from public, anon;
grant execute on function public.deez_pet_merge_unlocks() to authenticated;

commit;

notify pgrst, 'reload schema';

select
  (select count(*) from public.pet_merge_unlocks where lower(username) = 'kingdavid') as king_unlocks,
  (select count(*) from regexp_matches(prosrc, 'pet_merge_unlocks', 'g')) as reset_hooks
from pg_proc where proname = 'deez_admin_reset' and pronamespace = 'public'::regnamespace;
