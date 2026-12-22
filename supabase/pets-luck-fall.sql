-- Luck stays on a variation when rebirth falls back to it. Leveling up clears luck on the new variation.
-- Falling back restores that variation's luck from its own rebirths.

alter table public.pet_raises
  add column if not exists variation_luck integer[] not null default array[0, 0, 0, 0, 0];

update public.pet_raises
set variation_luck = array[0, 0, 0, 0, 0]
where variation_luck is null
   or coalesce(array_length(variation_luck, 1), 0) <> 5;

update public.pet_raises
set variation_luck[variation] = coalesce(luck_bonus, 0)
where variation between 1 and 5
  and coalesce(luck_bonus, 0) > 0
  and coalesce(variation_luck[variation], 0) = 0;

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
  shown_luck integer;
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
  shown_luck := coalesce(raise_row.luck_bonus, 0);
  if raise_row.username is not null and raise_row.variation between 1 and 5 then
    shown_luck := coalesce(raise_row.variation_luck[raise_row.variation], raise_row.luck_bonus, 0);
  end if;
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
      'rebirth_count', coalesce(raise_row.rebirth_count, 0),
      'luck_bonus', shown_luck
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
  insert into public.pet_raises (username, pet_no, variation, rebirth_count, luck_bonus, variation_luck)
  values (me, pet_no, variation, 0, 0, array[0, 0, 0, 0, 0]);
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
  luck_arr integer[];
  current_luck integer;
  next_luck integer;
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

  luck_arr := coalesce(raise_row.variation_luck, array[0, 0, 0, 0, 0]);
  if coalesce(array_length(luck_arr, 1), 0) <> 5 then
    luck_arr := array[0, 0, 0, 0, 0];
  end if;
  current_luck := coalesce(luck_arr[raise_row.variation], raise_row.luck_bonus, 0);

  rolled := public.deez_pet_roll_rebirth(raise_row.pet_no, raise_row.variation, current_luck);
  next_pet := raise_row.pet_no;
  next_variation := rolled;
  if rolled = 6 and raise_row.pet_no < 10 then
    next_pet := raise_row.pet_no + 1;
    next_variation := 1;
  elsif rolled < 1 or rolled > 5 then
    next_variation := raise_row.variation;
  end if;

  if next_pet <> raise_row.pet_no or next_variation > raise_row.variation then
    if next_pet <> raise_row.pet_no then
      luck_arr := array[0, 0, 0, 0, 0];
    else
      luck_arr[raise_row.variation] := current_luck + 1;
      luck_arr[next_variation] := 0;
    end if;
    next_luck := 0;
  elsif next_variation < raise_row.variation then
    next_luck := coalesce(raise_row.rebirth_count, 0) + 1;
    luck_arr[next_variation] := next_luck;
  else
    next_luck := current_luck + 1;
    luck_arr[next_variation] := next_luck;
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
      rebirth_count = coalesce(rebirth_count, 0) + 1,
      luck_bonus = next_luck,
      variation_luck = luck_arr
  where username = me;

  return public.deez_pet_state();
end $$;

revoke all on function public.deez_pet_state() from public, anon;
revoke all on function public.deez_hatch_pet() from public, anon;
revoke all on function public.deez_rebirth_pet() from public, anon;
grant execute on function public.deez_pet_state() to authenticated;
grant execute on function public.deez_hatch_pet() to authenticated;
grant execute on function public.deez_rebirth_pet() to authenticated;

notify pgrst, 'reload schema';

select json_build_object(
  'variation_luck', exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'pet_raises' and column_name = 'variation_luck'
  ),
  'rebirth_fn', to_regprocedure('public.deez_rebirth_pet()') is not null,
  'fall_uses_rebirth_count', pg_get_functiondef('public.deez_rebirth_pet()'::regprocedure) like '%next_luck := coalesce(raise_row.rebirth_count, 0) + 1%'
)::text as result;
