-- Thread and gallery replies nest twice: a reply, then a reply to that reply.
-- Gallery replies are posts prefixed DEEZPHOTOREPLY|gallery|parent|text.
-- Thread replies use post_comments.parent_id. Gallery replies are posts
-- prefixed DEEZPHOTOREPLY|gallery|parent|text so they stay out of the comment list.

alter table public.post_comments
  add column if not exists parent_id uuid references public.post_comments (id) on delete cascade;

create index if not exists post_comments_parent_idx on public.post_comments (parent_id);

notify pgrst, 'reload schema';
