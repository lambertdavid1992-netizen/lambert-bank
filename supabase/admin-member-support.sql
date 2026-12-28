-- Admin can set a member password or 2FA PIN. Stored secrets stay hashed,
-- so the original values cannot be read back. Mobile phone is unused.

create extension if not exists pgcrypto with schema extensions;

create or replace function public.deez_admin_set_password(p_user_id uuid, p_password text)
returns void
language plpgsql
security definer
set search_path = public, auth, extensions
as $$
declare
  clean text := btrim(coalesce(p_password, ''));
begin
  if not public.deez_is_admin() then
    raise exception 'Only the administrator can do this.' using errcode = '42501';
  end if;
  if p_user_id is null then
    raise exception 'No member was selected.';
  end if;
  if length(clean) < 6 then
    raise exception 'Password must be at least 6 characters.';
  end if;
  update auth.users
  set encrypted_password = extensions.crypt(clean, extensions.gen_salt('bf')),
      updated_at = now()
  where id = p_user_id;
  if not found then
    raise exception 'That sign-in account was not found.';
  end if;
end;
$$;

create or replace function public.deez_admin_set_pin(p_user_id uuid, p_pin text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  clean text := btrim(coalesce(p_pin, ''));
  target_profile uuid;
begin
  if not public.deez_is_admin() then
    raise exception 'Only the administrator can do this.' using errcode = '42501';
  end if;
  if p_user_id is null then
    raise exception 'No member was selected.';
  end if;
  if clean !~ '^[0-9]{6}$' then
    raise exception 'PIN must be exactly 6 digits.';
  end if;
  select id into target_profile from public.profiles where user_id = p_user_id;
  if target_profile is null then
    raise exception 'That member was not found.';
  end if;
  insert into public.profile_private (profile_id, user_id, pin)
  values (target_profile, p_user_id, clean)
  on conflict (profile_id) do update
    set pin = excluded.pin,
        user_id = coalesce(public.profile_private.user_id, excluded.user_id);
end;
$$;

revoke all on function public.deez_admin_set_password(uuid, text) from public, anon;
revoke all on function public.deez_admin_set_pin(uuid, text) from public, anon;
grant execute on function public.deez_admin_set_password(uuid, text) to authenticated;
grant execute on function public.deez_admin_set_pin(uuid, text) to authenticated;

do $$
declare r record; d text;
begin
  for r in
    select p.oid
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prokind = 'f' and pg_get_functiondef(p.oid) like '%mobile_phone%'
  loop
    d := replace(pg_get_functiondef(r.oid), 'new.mobile_phone := null;', '');
    execute d;
  end loop;
end $$;

alter table public.profile_private drop column if exists mobile_phone;
alter table public.profiles drop column if exists mobile_phone;

notify pgrst, 'reload schema';
