create or replace function public.deez_sell_pets(p_items jsonb, p_timestamp_str text)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  item jsonb;
  pet_no integer;
  variation integer;
  copies integer;
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) < 1 then
    raise exception 'Choose the pets to sell.';
  end if;

  for item in select value from jsonb_array_elements(p_items)
  loop
    pet_no := coalesce((item->>'pet_no')::integer, 0);
    variation := coalesce((item->>'variation')::integer, 0);
    copies := coalesce((item->>'copies')::integer, 0);
    perform public.deez_sell_pet(pet_no, variation, false, p_timestamp_str, copies);
  end loop;

  return public.deez_pet_state();
end $$;

revoke all on function public.deez_sell_pets(jsonb, text) from public, anon;
grant execute on function public.deez_sell_pets(jsonb, text) to authenticated;

notify pgrst, 'reload schema';

select json_build_object(
  'sell_batch_fn', to_regprocedure('public.deez_sell_pets(jsonb,text)') is not null
)::text as result;
