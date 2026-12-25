-- Display labels only. Variation numbers, costs, and merge rules stay the same.

create or replace function public.deez_pet_label(p_pet_no integer)
returns text
language sql
immutable
as $$
  select case p_pet_no
    when 1 then 'Zumi'
    when 2 then 'Pinka'
    when 3 then 'Iron Claw'
    when 4 then 'Venomax'
    when 5 then 'Glimmer'
    when 6 then 'Scouter'
    when 7 then 'Ember'
    when 8 then 'Nimble'
    when 9 then 'Bramble'
    when 10 then 'Moko'
    when 11 then 'OP Brimstone'
    else 'Moko'
  end;
$$;

create or replace function public.deez_variation_label(p_variation integer)
returns text
language sql
immutable
as $$
  select case p_variation
    when 1 then 'Nature'
    when 2 then 'Aqua'
    when 3 then 'Violet'
    when 4 then 'Inferno'
    when 5 then 'Volt'
    when 6 then 'Secret'
    else 'Volt'
  end;
$$;

do $$
declare
  def text;
begin
  select pg_get_functiondef(p.oid) into def
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname = 'deez_merge_op_pet';
  if def is null then
    raise exception 'deez_merge_op_pet missing';
  end if;
  def := replace(def, 'You need one of every Shadow pet to merge the OP pet.', 'You need one of every Violet pet to merge OP Brimstone.');
  execute def;
end $$;
