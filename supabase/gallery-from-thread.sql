-- A gallery photo copied from a thread keeps its own file.
-- source_post_id remembers which thread it came from.
-- Deleting the thread does not remove the gallery photo.

alter table public.profile_gallery
  add column if not exists source_post_id uuid;

create unique index if not exists profile_gallery_source_post_idx
  on public.profile_gallery (lower(profile_username), source_post_id)
  where source_post_id is not null;

notify pgrst, 'reload schema';
