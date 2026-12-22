-- The lockdown left posts without an UPDATE policy, so every About card save (bio, blocks, favourites,
-- thoughts and the once-a-minute lastSeen stamp) silently updated nothing and inserted a new card row instead.

drop policy if exists posts_update on public.posts;
create policy posts_update on public.posts for update to authenticated
  using (public.deez_is_admin() or lower(username) = lower((select public.deez_my_username())))
  with check (public.deez_is_admin() or lower(username) = lower((select public.deez_my_username())));

-- Keep only the newest card per profile; it is the one the site reads.
with ranked as (
  select id, row_number() over (partition by lower(profile_username) order by created_at desc, id desc) as n
  from public.posts
  where content like 'DEEZCARD|%'
)
delete from public.posts p using ranked r where p.id = r.id and r.n > 1;

select json_build_object(
  'update_policy', exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'posts' and policyname = 'posts_update'),
  'cards_per_profile', (select json_agg(json_build_object('profile', profile_username, 'n', n))
    from (select profile_username, count(*) n from public.posts where content like 'DEEZCARD|%' group by 1) x)
)::text as result;
