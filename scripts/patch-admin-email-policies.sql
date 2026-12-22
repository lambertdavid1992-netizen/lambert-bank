-- Align remaining JWT email checks with admin@admin.com
do $$
declare r record;
begin
  for r in
    select schemaname, tablename, policyname, qual, with_check
    from pg_policies
    where qual ilike '%lambertdavid1992@gmail.com%'
       or with_check ilike '%lambertdavid1992@gmail.com%'
  loop
    raise notice 'Found policy %.% %', r.schemaname, r.tablename, r.policyname;
  end loop;
end $$;

-- Storage / chat policies often embed the email directly; recreate common helpers if present.
create or replace function public.deez_is_admin() returns boolean
language sql stable as $$
  select lower(coalesce(auth.jwt() ->> 'email', '')) in ('admin@admin.com', 'lambertdavid1992@gmail.com')
$$;
