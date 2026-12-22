-- Only let members delete their own files in the gallery and profile-photos buckets.
-- Previously any signed-in member could delete any file in either bucket.

create or replace function public.deez_my_username()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select p.username from public.profiles p where p.user_id = auth.uid() limit 1;
$$;

revoke all on function public.deez_my_username() from public, anon;
grant execute on function public.deez_my_username() to authenticated;

-- Older view-once chat files live in gallery/chat-view-once/ and are deleted by the receiver once opened.
create or replace function public.deez_received_gallery_file(p_name text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select p_name like 'chat-view-once/%' and exists (
    select 1 from public.messages m
    where lower(m.recipient_username) = lower(public.deez_my_username())
      and position(p_name in m.content) > 0
  );
$$;

revoke all on function public.deez_received_gallery_file(text) from public, anon;
grant execute on function public.deez_received_gallery_file(text) to authenticated;

drop policy if exists "Allow authenticated deletions" on storage.objects;
drop policy if exists "Authenticated Deletes Gallery Images" on storage.objects;
drop policy if exists "Authenticated Deletes Profile Photos" on storage.objects;
drop policy if exists "Authenticated users can delete gallery items" on storage.objects;
drop policy if exists "Users can delete own gallery files" on storage.objects;

drop policy if exists "gallery and profile photos delete own or admin" on storage.objects;
create policy "gallery and profile photos delete own or admin" on storage.objects
for delete to authenticated
using (
  bucket_id in ('gallery', 'profile-photos')
  and (
    owner_id = auth.uid()::text
    or lower((storage.foldername(name))[1]) = lower(public.deez_my_username())
    or lower(coalesce(auth.jwt() ->> 'email', '')) = 'admin@admin.com'
    or (bucket_id = 'gallery' and public.deez_received_gallery_file(name))
  )
);
