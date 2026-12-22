-- Reactions on a donation use the same rules as comment reactions.

create table if not exists public.donation_likes (
  id uuid primary key default gen_random_uuid(),
  donation_id uuid not null,
  username text not null,
  reaction_type text not null,
  created_at timestamptz not null default now(),
  unique (donation_id, username)
);

create index if not exists donation_likes_donation_idx on public.donation_likes (donation_id);

alter table public.donation_likes enable row level security;

drop policy if exists donation_likes_read on public.donation_likes;
create policy donation_likes_read on public.donation_likes
  for select to anon, authenticated
  using (true);

drop policy if exists donation_likes_insert on public.donation_likes;
create policy donation_likes_insert on public.donation_likes
  for insert to authenticated
  with check (public.deez_is_admin() or lower(username) = lower((select public.deez_my_username())));

drop policy if exists donation_likes_update on public.donation_likes;
create policy donation_likes_update on public.donation_likes
  for update to authenticated
  using (public.deez_is_admin() or lower(username) = lower((select public.deez_my_username())))
  with check (public.deez_is_admin() or lower(username) = lower((select public.deez_my_username())));

drop policy if exists donation_likes_delete on public.donation_likes;
create policy donation_likes_delete on public.donation_likes
  for delete to authenticated
  using (public.deez_is_admin() or lower(username) = lower((select public.deez_my_username())));

grant select on public.donation_likes to anon, authenticated;
grant insert, update, delete on public.donation_likes to authenticated;

do $$
begin
  alter publication supabase_realtime add table public.donation_likes;
exception
  when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.reply_earnings;
exception
  when duplicate_object then null;
end $$;
