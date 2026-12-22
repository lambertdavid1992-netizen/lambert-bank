-- Deleting a member must remove the sign-in, or the same email cannot register again.
-- KingDavid is recognised by the profile, not by one email address.

create or replace function public.admin_delete_user(target_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  if not public.deez_is_admin() then
    raise exception 'Unauthorized: Administrative clearance required.';
  end if;
  if target_user_id is null then
    raise exception 'No member was selected.';
  end if;
  if exists (
    select 1 from public.profiles
    where user_id = target_user_id and lower(username) = 'kingdavid'
  ) then
    raise exception 'The administrator account cannot be deleted.';
  end if;
  delete from public.profile_private where user_id = target_user_id;
  delete from auth.users where id = target_user_id;
end;
$$;

revoke all on function public.admin_delete_user(uuid) from public, anon;
grant execute on function public.admin_delete_user(uuid) to authenticated;

notify pgrst, 'reload schema';
