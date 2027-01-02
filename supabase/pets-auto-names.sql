-- Every pet gets a random name when it hatches or rehatches. Needs pets-nicknames.sql.
-- Run pets-name-seeds.sql first, which provides deez_draw_pet_name. Safe to run again.

begin;

create or replace function public.deez_auto_pet_name()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  ctx text;
begin
  if tg_op = 'INSERT' then
    if new.nickname is null then
      new.nickname := public.deez_draw_pet_name(new.username);
    end if;
    return new;
  end if;
  -- Any rehatch gives up the old name and draws a new one.
  get diagnostics ctx = pg_context;
  if ctx like '%deez_rehatch_pet(%' or ctx like '%deez_rebirth_pet(%' then
    new.nickname := public.deez_draw_pet_name(new.username, old.nickname);
  end if;
  return new;
end $$;

revoke all on function public.deez_auto_pet_name() from public, anon, authenticated;
drop trigger if exists pet_raises_clear_rehatch_name on public.pet_raises;
drop function if exists public.deez_clear_rehatch_name();
drop trigger if exists pet_raises_auto_name on public.pet_raises;
create trigger pet_raises_auto_name
before insert or update of pet_no on public.pet_raises
for each row execute function public.deez_auto_pet_name();

-- Clearing a name draws a new random one.
create or replace function public.deez_name_pet(p_name text)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  me text;
  current_name text;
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
  select r.nickname into current_name from public.pet_raises r where r.username = me for update;
  if not found then
    raise exception 'Pets can only be named while they are being raised.';
  end if;
  if clean = '' then
    clean := public.deez_draw_pet_name(me, current_name);
  end if;
  update public.pet_raises set nickname = clean where username = me;
  return public.deez_pet_state();
end $$;

revoke all on function public.deez_name_pet(text) from public, anon;
grant execute on function public.deez_name_pet(text) to authenticated;

-- Name the pets already being raised.
update public.pet_raises set nickname = public.deez_draw_pet_name(username) where nickname is null;

commit;

notify pgrst, 'reload schema';
