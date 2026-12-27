-- Luna hatch odds rise from 0.01% to 1%. The extra 0.99% comes from Zumi.

create or replace function public.deez_pet_roll_pet()
returns integer
language sql
volatile
as $$
  select public.deez_pet_weighted_roll(array[1500, 1400, 1300, 1200, 1100, 1000, 800, 700, 500, 400, 100]);
$$;

revoke all on function public.deez_pet_roll_pet() from public, anon, authenticated;

notify pgrst, 'reload schema';

select pg_get_functiondef('public.deez_pet_roll_pet()'::regprocedure) as roll_pet;
