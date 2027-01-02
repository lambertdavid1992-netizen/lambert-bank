-- Pet names can be up to 24 characters now that the age sits under the XP bar. Safe to run again.

begin;

do $$
declare
  c record;
begin
  for c in
    select conrelid::regclass as tbl, conname from pg_constraint
    where conrelid in ('public.pet_raises'::regclass, 'public.pet_acquisitions'::regclass)
      and contype = 'c' and pg_get_constraintdef(oid) ilike '%nickname%'
  loop
    execute format('alter table %s drop constraint %I', c.tbl, c.conname);
  end loop;
end $$;

alter table public.pet_raises add constraint pet_raises_nickname_check check (char_length(nickname) between 1 and 24);
alter table public.pet_acquisitions add constraint pet_acquisitions_nickname_check check (char_length(nickname) between 1 and 24);

create or replace function public.deez_name_pet(p_name text)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  me text;
  clean text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
begin
  select username into me from public.profiles where user_id = (select auth.uid());
  if me is null then
    raise exception 'Sign in to name a pet.' using errcode = '42501';
  end if;
  if char_length(clean) > 24 then
    raise exception 'Pet names can be up to 24 characters.';
  end if;
  if clean <> '' and clean !~ '^[A-Za-z0-9 .]+$' then
    raise exception 'Use only letters, numbers, spaces and full stops in a pet name.';
  end if;
  perform 1 from public.profiles where username = me for update;
  update public.pet_raises set nickname = nullif(clean, '') where username = me;
  if not found then
    raise exception 'Pets can only be named while they are being raised.';
  end if;
  return public.deez_pet_state();
end $$;

revoke all on function public.deez_name_pet(text) from public, anon;
grant execute on function public.deez_name_pet(text) to authenticated;

commit;

notify pgrst, 'reload schema';

select conname, pg_get_constraintdef(oid) as rule from pg_constraint where conname like '%nickname_check';
