-- One gallery row per photo on a profile. Two page loads at once were inserting the same profile photo twice.

-- Keep the oldest copy. Move likes, comments, and earnings onto that row first.
do $$
declare
  rec record;
begin
  for rec in
    with ranked as (
      select
        id,
        first_value(id) over (
          partition by lower(profile_username), image_url
          order by created_at asc, id asc
        ) as keep_id,
        row_number() over (
          partition by lower(profile_username), image_url
          order by created_at asc, id asc
        ) as n
      from public.profile_gallery
      where image_url is not null and btrim(image_url) <> ''
    )
    select id as drop_id, keep_id
    from ranked
    where n > 1
  loop
    update public.gallery_likes as likes
    set gallery_id = rec.keep_id
    where likes.gallery_id = rec.drop_id
      and not exists (
        select 1
        from public.gallery_likes as kept
        where kept.gallery_id = rec.keep_id
          and lower(kept.username) = lower(likes.username)
      );

    delete from public.gallery_likes where gallery_id = rec.drop_id;

    update public.posts
    set content = 'DEEZPHOTO|' || rec.keep_id::text || substr(content, length('DEEZPHOTO|' || rec.drop_id::text) + 1)
    where content like 'DEEZPHOTO|' || rec.drop_id::text || '|%';

    update public.posts
    set content = 'DEEZPHOTOREPLY|' || rec.keep_id::text || substr(content, length('DEEZPHOTOREPLY|' || rec.drop_id::text) + 1)
    where content like 'DEEZPHOTOREPLY|' || rec.drop_id::text || '|%';

    update public.reply_earnings
    set target_id = rec.keep_id::text
    where kind = 'photo'
      and target_id = rec.drop_id::text
      and not exists (
        select 1
        from public.reply_earnings as kept
        where kept.kind = 'photo'
          and kept.target_id = rec.keep_id::text
          and kept.comment_id = reply_earnings.comment_id
      );

    delete from public.reply_earnings
    where kind = 'photo' and target_id = rec.drop_id::text;

    delete from public.profile_gallery where id = rec.drop_id;
  end loop;
end $$;

create unique index if not exists profile_gallery_profile_url_idx
  on public.profile_gallery (lower(profile_username), image_url);

create or replace function public.ensure_profile_photo(p_username text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_url text;
  v_name text;
  v_id uuid;
begin
  select username, photo_url into v_name, v_url
  from public.profiles
  where lower(username) = lower(p_username);
  if v_name is null or v_url is null or btrim(v_url) = '' then
    return null;
  end if;

  perform pg_advisory_xact_lock(hashtext('ensure_profile_photo:' || lower(v_name)));

  select id into v_id
  from public.profile_gallery
  where lower(profile_username) = lower(v_name)
    and image_url = v_url
  order by created_at asc, id asc
  limit 1;
  if v_id is not null then
    return v_id;
  end if;

  begin
    insert into public.profile_gallery (profile_username, username, image_url)
    values (v_name, v_name, v_url)
    returning id into v_id;
  exception
    when unique_violation then
      select id into v_id
      from public.profile_gallery
      where lower(profile_username) = lower(v_name)
        and image_url = v_url
      order by created_at asc, id asc
      limit 1;
  end;
  return v_id;
end;
$$;

revoke all on function public.ensure_profile_photo(text) from public, anon;
grant execute on function public.ensure_profile_photo(text) to authenticated;

notify pgrst, 'reload schema';
