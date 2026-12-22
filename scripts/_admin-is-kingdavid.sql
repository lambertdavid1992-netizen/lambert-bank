-- KingDavid is the administrator even if the login email is no longer admin@admin.com.
create or replace function public.deez_is_admin() returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles p
    where p.user_id = auth.uid()
      and lower(p.username) = 'kingdavid'
  )
  or lower(coalesce(auth.jwt() ->> 'email', '')) = 'admin@admin.com'
$$;

select public.deez_is_admin() as i_am_admin;
