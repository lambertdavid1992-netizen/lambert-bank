-- Display labels only. Variation numbers, costs, and merge rules stay the same.

create or replace function public.deez_variation_label(p_variation integer)
returns text
language sql
immutable
as $$
  select case p_variation
    when 1 then 'Nature'
    when 2 then 'Aqua'
    when 3 then 'Shadow'
    when 4 then 'Inferno'
    when 5 then 'Volt'
    when 6 then 'Secret'
    else 'Volt'
  end;
$$;

create or replace function public.deez_pet_variation_name(p_pet_no integer, p_variation integer)
returns text
language sql
immutable
as $$
  select case
    when p_pet_no = 12 then 'Rainbow'
    when p_pet_no = 13 then 'Nature'
    when p_pet_no = 14 then 'Aqua'
    when p_pet_no = 15 then 'Shadow'
    when p_pet_no = 16 then 'Inferno'
    when p_pet_no = 17 then 'Volt'
    when p_pet_no = 18 then 'King'
    else public.deez_variation_label(p_variation)
  end;
$$;

do $$
declare
  rec record;
  def text;
begin
  for rec in
    select p.oid
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and pg_get_functiondef(p.oid) like '%Violet%'
  loop
    def := pg_get_functiondef(rec.oid);
    def := replace(def, 'Violet', 'Shadow');
    execute def;
  end loop;
end $$;
