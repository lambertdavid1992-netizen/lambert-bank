-- Luna is pet 10 and Roku is pet 11. Odds, prices and multipliers stay with the slot.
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
    when 10 then 'Luna'
    when 11 then 'Roku'
    when 12 then 'OP Brimstone'
    when 13 then 'Abygail'
    when 14 then 'Skye'
    when 15 then 'Elysha'
    when 16 then 'Timmy'
    when 17 then 'Darleya'
    when 18 then 'King David'
    else 'Roku'
  end;
$$;
