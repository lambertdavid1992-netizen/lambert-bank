-- A signed-in member can delete their own account.
-- Everything they made or received is removed, including their login and profile photo.
-- Other members keep their own transaction records of payments with this person.
-- The administrator account cannot be deleted.
-- Storage files cannot be deleted from SQL, so the site removes them with the Storage API first.

create or replace function public.deez_own_storage_paths()
returns json
language plpgsql
security definer
set search_path = public, storage
as $$
declare
  who record;
  t text;
  gallery_paths text[];
  chat_paths text[];
  photo_paths text[];
begin
  if auth.uid() is null then
    raise exception 'Sign in to delete your profile.' using errcode = '42501';
  end if;

  select id, user_id, username, photo_url into who
  from public.profiles
  where user_id = auth.uid();
  if not found then
    raise exception 'No profile was found for this sign-in.';
  end if;
  if lower(who.username) = 'kingdavid' then
    raise exception 'The administrator account cannot be deleted.';
  end if;

  t := lower(who.username);

  select coalesce(array_agg(distinct o.name), '{}') into gallery_paths
  from storage.objects o
  where o.bucket_id = 'gallery' and (
    lower(split_part(o.name, '/', 1)) = t
    or exists (select 1 from public.posts p where (lower(p.username) = t or lower(p.profile_username) = t) and p.image_url is not null and position(o.name in p.image_url) > 0)
    or exists (select 1 from public.profile_gallery g where (lower(g.username) = t or lower(g.profile_username) = t) and position(o.name in g.image_url) > 0)
    or exists (select 1 from public.messages m where (lower(m.sender_username) = t or lower(m.recipient_username) = t) and position(o.name in m.content) > 0)
  );

  select coalesce(array_agg(distinct o.name), '{}') into chat_paths
  from storage.objects o
  where o.bucket_id = 'chat-files' and (
    o.name like 'chat-view-once/' || who.user_id::text || '/%'
    or exists (select 1 from public.messages m where (lower(m.sender_username) = t or lower(m.recipient_username) = t) and position(o.name in m.content) > 0)
  );

  select coalesce(array_agg(distinct o.name), '{}') into photo_paths
  from storage.objects o
  where o.bucket_id = 'profile-photos' and (
    lower(split_part(o.name, '/', 1)) = t
    or (who.photo_url is not null and position(o.name in who.photo_url) > 0)
  );

  return json_build_object(
    'gallery', to_json(gallery_paths),
    'chat-files', to_json(chat_paths),
    'profile-photos', to_json(photo_paths)
  );
end $$;

create or replace function public.deez_delete_own_account()
returns json
language plpgsql
security definer
set search_path = public, storage, auth
as $$
declare
  who record;
  t text;
  paths json;
begin
  if auth.uid() is null then
    raise exception 'Sign in to delete your profile.' using errcode = '42501';
  end if;

  select id, user_id, username into who
  from public.profiles
  where user_id = auth.uid();
  if not found then
    raise exception 'No profile was found for this sign-in.';
  end if;
  if lower(who.username) = 'kingdavid' then
    raise exception 'The administrator account cannot be deleted.';
  end if;

  t := lower(who.username);
  paths := public.deez_own_storage_paths();

  if to_regclass('public.chat_file_access') is not null then
    delete from public.chat_file_access a
    where a.user_id = who.user_id
      or a.message_id in (select m.id from public.messages m where lower(m.sender_username) = t or lower(m.recipient_username) = t);
  end if;

  delete from public.messages where lower(sender_username) = t or lower(recipient_username) = t;
  delete from public.posts where lower(username) = t or lower(profile_username) = t;
  update public.posts set content = public.deez_clean_card(content, t)
  where content like 'DEEZCARD|%' and position(t in lower(content)) > 0;
  delete from public.post_comments where lower(username) = t;
  delete from public.post_likes where lower(username) = t;
  if to_regclass('public.comment_likes') is not null then
    delete from public.comment_likes where lower(username) = t;
  end if;
  delete from public.gallery_likes where lower(username) = t;
  if to_regclass('public.donation_likes') is not null then
    delete from public.donation_likes where lower(username) = t;
  end if;
  delete from public.profile_gallery where lower(username) = t or lower(profile_username) = t;
  delete from public.transactions where lower(username) = t;
  delete from public.friendships where lower(sender_username) = t or lower(receiver_username) = t;
  if to_regclass('public.stream_messages') is not null then
    delete from public.stream_messages where lower(username) = t;
  end if;
  if to_regclass('public.stream_signals') is not null then
    delete from public.stream_signals where lower(room_username) = t or lower(sender) = t or lower(target) = t;
  end if;
  if to_regclass('public.streams') is not null then
    delete from public.streams where lower(host_username) = t;
  end if;
  if to_regclass('public.call_holds') is not null then
    delete from public.call_holds where lower(caller) = t or lower(callee) = t;
  end if;
  if to_regclass('public.reply_earnings') is not null then
    delete from public.reply_earnings where lower(author_username) = t or lower(replier_username) = t;
  end if;
  if to_regclass('public.message_first_contact') is not null then
    delete from public.message_first_contact where lower(sender) = t or lower(recipient) = t;
  end if;
  if to_regclass('public.chat_backgrounds') is not null then
    delete from public.chat_backgrounds where lower(user_lo) = t or lower(user_hi) = t;
  end if;

  delete from public.profile_private where user_id = who.user_id or profile_id = who.id;
  delete from public.profiles where id = who.id;
  delete from auth.users where id = who.user_id;

  return json_build_object('deleted', who.username, 'storage', paths);
end $$;

revoke all on function public.deez_own_storage_paths() from public, anon;
revoke all on function public.deez_delete_own_account() from public, anon;
grant execute on function public.deez_own_storage_paths() to authenticated;
grant execute on function public.deez_delete_own_account() to authenticated;

notify pgrst, 'reload schema';

select json_build_object(
  'paths_fn', to_regprocedure('public.deez_own_storage_paths()') is not null,
  'delete_fn', to_regprocedure('public.deez_delete_own_account()') is not null
)::text as result;
