drop policy if exists "chat files delete sender receiver or admin" on storage.objects;
create policy "chat files delete sender receiver or admin" on storage.objects
for delete to authenticated
using (
  bucket_id = 'chat-files'
  and (
    owner_id = (auth.uid())::text
    or public.deez_can_read_chat_file(name)
    or public.deez_is_admin()
  )
);
