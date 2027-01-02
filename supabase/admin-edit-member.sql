-- Admin can edit one member detail at a time and delete a profile picture.
-- Usernames are left out because messages, payments and friends are keyed by them.

create or replace function public.deez_admin_edit_member(p_profile_id uuid, p_field text, p_value text)
returns jsonb
language plpgsql
security definer
set search_path = public, auth, extensions
as $$
declare
  clean text := btrim(coalesce(p_value, ''));
  target public.profiles;
  born date;
  parts text[];
  n integer;
  new_city text;
  new_country text;
  new_address text;
begin
  if auth.uid() is null or not public.deez_is_admin() then
    raise exception 'Only the administrator can do this.' using errcode = '42501';
  end if;
  select * into target from public.profiles where id = p_profile_id for update;
  if not found then raise exception 'That member was not found.'; end if;
  if clean = '' then raise exception 'This field cannot be empty.'; end if;
  if length(clean) > 300 then raise exception 'That value is too long.'; end if;

  if p_field in ('first_name', 'last_name') then
    if clean !~ '^[a-zA-Z\s''-]+$' then
      raise exception 'First and last names cannot contain numbers or special symbols.';
    end if;
    execute format('update public.profiles set %I = $1 where id = $2', p_field) using clean, target.id;

  elsif p_field = 'dob' then
    born := clean::date;
    if born > (current_date - interval '18 years')::date then
      raise exception 'Members must be 18 or older.';
    end if;
    if born < date '1900-01-01' then raise exception 'Please enter a valid date of birth.'; end if;
    update public.profiles set dob = born where id = target.id;
    clean := to_char(born, 'YYYY-MM-DD');

  elsif p_field = 'gender' then
    clean := initcap(clean);
    if clean not in ('Male', 'Female') then raise exception 'Choose Male or Female.'; end if;
    update public.profiles set gender = clean where id = target.id;

  elsif p_field in ('religion', 'employment_status') then
    execute format('update public.profiles set %I = $1 where id = $2', p_field) using clean, target.id;

  elsif p_field in ('city', 'country', 'address') then
    new_city := target.city;
    new_country := target.country;
    if p_field = 'address' then
      parts := array_remove(regexp_split_to_array(clean, '\s*,\s*'), '');
      n := coalesce(array_length(parts, 1), 0);
      if n < 2 then raise exception 'Enter the address as City, Country.'; end if;
      new_city := case when n >= 3 then parts[n - 2] else parts[1] end;
      new_country := parts[n];
      new_address := clean;
    else
      if p_field = 'city' then new_city := clean; else new_country := clean; end if;
      new_address := concat_ws(', ', nullif(new_city, ''), nullif(new_country, ''));
    end if;
    update public.profiles set city = new_city, country = new_country where id = target.id;
    insert into public.profile_private (profile_id, user_id, address)
    values (target.id, target.user_id, new_address)
    on conflict (profile_id) do update set address = excluded.address;
    return jsonb_build_object('city', new_city, 'country', new_country, 'address', new_address);

  elsif p_field = 'email' then
    clean := lower(clean);
    if clean !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Please enter a valid email address.'; end if;
    -- Admin rights follow this address, so it is never moved.
    if clean = 'admin@admin.com' or lower(target.username) = 'kingdavid'
       or exists (select 1 from auth.users where id = target.user_id and lower(email) = 'admin@admin.com') then
      raise exception 'The administrator email cannot be changed here.';
    end if;
    if target.user_id is null then raise exception 'That sign-in account was not found.'; end if;
    if exists (select 1 from auth.users where lower(email) = clean and id <> target.user_id)
       or exists (select 1 from public.profile_private where lower(email) = clean and profile_id <> target.id) then
      raise exception 'That email is already used by another account.';
    end if;
    update auth.users
    set email = clean,
        email_change = '',
        email_change_token_new = '',
        email_change_token_current = '',
        email_change_confirm_status = 0,
        raw_user_meta_data = case when raw_user_meta_data ? 'email'
          then jsonb_set(raw_user_meta_data, '{email}', to_jsonb(clean)) else raw_user_meta_data end,
        updated_at = now()
    where id = target.user_id;
    if not found then raise exception 'That sign-in account was not found.'; end if;
    update auth.identities
    set identity_data = jsonb_set(identity_data, '{email}', to_jsonb(clean)), updated_at = now()
    where user_id = target.user_id and provider = 'email';
    insert into public.profile_private (profile_id, user_id, email)
    values (target.id, target.user_id, clean)
    on conflict (profile_id) do update set email = excluded.email;

  else
    raise exception 'That field cannot be edited.';
  end if;

  return jsonb_build_object(p_field, clean);
end;
$$;

create or replace function public.deez_admin_delete_photo(p_profile_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  target public.profiles;
begin
  if auth.uid() is null or not public.deez_is_admin() then
    raise exception 'Only the administrator can do this.' using errcode = '42501';
  end if;
  select * into target from public.profiles where id = p_profile_id for update;
  if not found then raise exception 'That member was not found.'; end if;
  if coalesce(target.photo_url, '') = '' then return null; end if;
  update public.profiles set photo_url = null, avatar_url = null where id = target.id;
  -- Profile pictures are mirrored into the gallery, so that copy goes too.
  delete from public.gallery_likes where gallery_id in (
    select id from public.profile_gallery
    where lower(profile_username) = lower(target.username) and image_url = target.photo_url);
  delete from public.profile_gallery
  where lower(profile_username) = lower(target.username) and image_url = target.photo_url;
  return target.photo_url;
end;
$$;

revoke all on function public.deez_admin_edit_member(uuid, text, text) from public, anon;
revoke all on function public.deez_admin_delete_photo(uuid) from public, anon;
grant execute on function public.deez_admin_edit_member(uuid, text, text) to authenticated;
grant execute on function public.deez_admin_delete_photo(uuid) to authenticated;

notify pgrst, 'reload schema';
