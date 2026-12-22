-- Pet hatch rarity, new multiplier chart, and Legendary rebirth.

alter table public.pet_raises
  add column if not exists rebirth_count integer not null default 0;

create or replace function public.deez_pet_total(p_pet_no integer, p_variation integer)
returns numeric
language sql
immutable
as $$
  select case
    when ((greatest(p_pet_no, 1) - 1) * 5 + (greatest(p_variation, 1) - 1)) <= 0 then 1
    else ((greatest(p_pet_no, 1) - 1) * 5 + (greatest(p_variation, 1) - 1)) * 3
  end::numeric;
$$;

create or replace function public.deez_pet_weighted_roll(p_weights integer[])
returns integer
language plpgsql
volatile
as $$
declare
  roll integer;
  seen integer := 0;
  total integer := 0;
  i integer;
begin
  for i in 1..coalesce(array_length(p_weights, 1), 0) loop
    total := total + greatest(p_weights[i], 0);
  end loop;
  if total <= 0 then
    return 1;
  end if;
  roll := floor(random() * total)::integer;
  for i in 1..array_length(p_weights, 1) loop
    seen := seen + greatest(p_weights[i], 0);
    if roll < seen then
      return i;
    end if;
  end loop;
  return array_length(p_weights, 1);
end $$;

create or replace function public.deez_pet_roll_pet()
returns integer
language sql
volatile
as $$
  select public.deez_pet_weighted_roll(array[16, 14, 13, 12, 11, 10, 8, 7, 5, 4]);
$$;

create or replace function public.deez_pet_roll_variation()
returns integer
language sql
volatile
as $$
  select public.deez_pet_weighted_roll(array[34, 26, 18, 14, 8]);
$$;

create or replace function public.deez_pet_roll_rebirth(p_pet_no integer, p_variation integer)
returns integer
language plpgsql
volatile
as $$
declare
  weights integer[];
begin
  weights := case p_variation
    when 1 then array[62, 22, 10, 4, 2, 0]
    when 2 then array[28, 36, 22, 10, 4, 0]
    when 3 then array[16, 28, 24, 22, 10, 0]
    when 4 then array[10, 16, 28, 24, 22, 0]
    else case when p_pet_no >= 10 then array[6, 10, 16, 28, 40, 0] else array[6, 10, 16, 28, 30, 10] end
  end;
  return public.deez_pet_weighted_roll(weights);
end $$;

create or replace function public.deez_pet_state()
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  me text;
  raise_row public.pet_raises%rowtype;
  profile_row record;
begin
  select username into me from public.profiles where user_id = auth.uid();
  if me is null then
    raise exception 'Sign in to see pets.' using errcode = '42501';
  end if;
  perform public.deez_pet_settle(me);
  select pet_care_points, pet_pending_cents, pet_checkpoint_seconds, balance_cents
    into profile_row
  from public.profiles
  where username = me;
  select * into raise_row from public.pet_raises where username = me;
  return json_build_object(
    'care_points', profile_row.pet_care_points,
    'pending_cents', profile_row.pet_pending_cents,
    'checkpoint_seconds', profile_row.pet_checkpoint_seconds,
    'balance_cents', profile_row.balance_cents,
    'raise', case when raise_row.username is null then null else json_build_object(
      'pet_no', raise_row.pet_no,
      'variation', raise_row.variation,
      'age', raise_row.age,
      'water', raise_row.water,
      'feed', raise_row.feed,
      'play', raise_row.play,
      'train', raise_row.train,
      'points', raise_row.points,
      'ready', raise_row.ready,
      'rebirth_count', coalesce(raise_row.rebirth_count, 0)
    ) end,
    'collection', coalesce((
      select json_agg(json_build_object(
        'pet_no', pet_no,
        'variation', variation,
        'copies', copies,
        'points', points
      ) order by pet_no, variation)
      from public.pet_collection
      where username = me
    ), '[]'::json)
  );
end $$;

create or replace function public.deez_hatch_pet()
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  me text;
  pet_no integer;
  variation integer;
begin
  select username into me from public.profiles where user_id = auth.uid();
  if me is null then
    raise exception 'Sign in to hatch a pet.' using errcode = '42501';
  end if;
  perform 1 from public.profiles where username = me for update;
  if exists (select 1 from public.pet_raises where username = me) then
    raise exception 'Finish and collect the pet you are raising first.';
  end if;
  pet_no := public.deez_pet_roll_pet();
  variation := public.deez_pet_roll_variation();
  insert into public.pet_raises (username, pet_no, variation, rebirth_count)
  values (me, pet_no, variation, 0);
  return public.deez_pet_state();
end $$;

create or replace function public.deez_rebirth_pet()
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  me text;
  raise_row public.pet_raises%rowtype;
  rolled integer;
  next_pet integer;
  next_variation integer;
begin
  select username into me from public.profiles where user_id = auth.uid();
  if me is null then
    raise exception 'Sign in to rebirth a pet.' using errcode = '42501';
  end if;
  perform 1 from public.profiles where username = me for update;
  select * into raise_row from public.pet_raises where username = me for update;
  if not found then
    raise exception 'Hatch a pet before rebirth.';
  end if;
  if not raise_row.ready then
    raise exception 'Raise this pet through Legendary before rebirth.';
  end if;

  perform public.deez_pet_settle(me);
  update public.profiles
  set pet_care_points = greatest(0, coalesce(pet_care_points, 0) - coalesce(raise_row.points, 0))
  where username = me;

  rolled := public.deez_pet_roll_rebirth(raise_row.pet_no, raise_row.variation);
  next_pet := raise_row.pet_no;
  next_variation := rolled;
  if rolled = 6 and raise_row.pet_no < 10 then
    next_pet := raise_row.pet_no + 1;
    next_variation := 1;
  elsif rolled < 1 or rolled > 5 then
    next_variation := raise_row.variation;
  end if;

  update public.pet_raises
  set pet_no = next_pet,
      variation = next_variation,
      age = 0,
      water = 0,
      feed = 0,
      play = 0,
      train = 0,
      points = 0,
      ready = false,
      rebirth_count = coalesce(rebirth_count, 0) + 1
  where username = me;

  return public.deez_pet_state();
end $$;

revoke all on function public.deez_pet_total(integer, integer) from public, anon, authenticated;
revoke all on function public.deez_pet_weighted_roll(integer[]) from public, anon, authenticated;
revoke all on function public.deez_pet_roll_pet() from public, anon, authenticated;
revoke all on function public.deez_pet_roll_variation() from public, anon, authenticated;
revoke all on function public.deez_pet_roll_rebirth(integer, integer) from public, anon, authenticated;
revoke all on function public.deez_pet_state() from public, anon;
revoke all on function public.deez_hatch_pet() from public, anon;
revoke all on function public.deez_rebirth_pet() from public, anon;
grant execute on function public.deez_pet_state() to authenticated;
grant execute on function public.deez_hatch_pet() to authenticated;
grant execute on function public.deez_rebirth_pet() to authenticated;

notify pgrst, 'reload schema';

select json_build_object(
  'rebirth_count', exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'pet_raises' and column_name = 'rebirth_count'
  ),
  'zumi_nature', public.deez_pet_total(1, 1),
  'zumi_aqua', public.deez_pet_total(1, 2),
  'pinka_nature', public.deez_pet_total(2, 1),
  'moko_volt', public.deez_pet_total(10, 5),
  'rebirth_fn', to_regprocedure('public.deez_rebirth_pet()') is not null
)::text as result;
