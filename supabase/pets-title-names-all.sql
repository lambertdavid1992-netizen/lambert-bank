-- Every pet now starts with its own title and can be renamed in the card title while raising.
-- Removes random names and the word lists behind them. Safe to run again.

begin;

-- Any rehatch gives up the chosen name and returns to the default title.
create or replace function public.deez_auto_pet_name()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  ctx text;
begin
  get diagnostics ctx = pg_context;
  if ctx like '%deez_rehatch_pet(%' or ctx like '%deez_rebirth_pet(%' then
    new.nickname := null;
  end if;
  return new;
end $$;

revoke all on function public.deez_auto_pet_name() from public, anon, authenticated;
drop trigger if exists pet_raises_auto_name on public.pet_raises;
create trigger pet_raises_auto_name
before update of pet_no on public.pet_raises
for each row execute function public.deez_auto_pet_name();

-- Clearing a name restores the default title.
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
  if char_length(clean) > 16 then
    raise exception 'Pet names can be up to 16 characters.';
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

drop function if exists public.deez_draw_pet_name(text, text);
drop function if exists public.deez_pet_name_at(integer);
drop function if exists public.deez_pet_name_slot(bigint, integer);
drop function if exists public.deez_pet_name_seed();
drop table if exists public.pet_name_seeds;

commit;

notify pgrst, 'reload schema';

select count(*) as leftover from pg_proc
where pronamespace = 'public'::regnamespace
  and (prosrc ilike '%deez_draw_pet_name%' or prosrc ilike '%deez_pet_name_%' or prosrc ilike '%pet_name_seeds%');
