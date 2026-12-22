-- One counted profile view per person per Adelaide day.
-- The public total is that count. The name list is only for the profile owner.

create index if not exists posts_profile_views_idx
  on public.posts (lower(profile_username), created_at desc)
  where content like 'DEEZVIEW|%';

create unique index if not exists posts_one_view_per_day
  on public.posts (lower(profile_username), lower(username), split_part(content, '|', 3))
  where content ~ '^DEEZVIEW\|[^|]+\|[0-9]{4}-[0-9]{2}-[0-9]{2}$';

create or replace function public.profile_view_total(p_username text)
returns bigint
language sql
stable
security definer
set search_path = public
as $$
  select count(*)::bigint from (
    select lower(username) as viewer,
           coalesce(nullif(split_part(content, '|', 3), ''), to_char(timezone('Australia/Adelaide', created_at), 'YYYY-MM-DD')) as day
    from public.posts
    where content like 'DEEZVIEW|%'
      and lower(profile_username) = lower(coalesce(p_username, ''))
      and lower(username) <> lower(profile_username)
    group by 1, 2
  ) days;
$$;

create or replace function public.profile_viewers(p_username text)
returns table(username text, viewed_at timestamptz)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if lower(coalesce(public.deez_my_username(), '')) is distinct from lower(coalesce(p_username, '')) then
    raise exception 'Only the profile owner can see who viewed.' using errcode = '42501';
  end if;
  return query
  select v.username, v.viewed_at
  from (
    select distinct on (
      lower(p.username),
      coalesce(nullif(split_part(p.content, '|', 3), ''), to_char(timezone('Australia/Adelaide', p.created_at), 'YYYY-MM-DD'))
    )
      p.username,
      p.created_at as viewed_at
    from public.posts p
    where p.content like 'DEEZVIEW|%'
      and lower(p.profile_username) = lower(coalesce(p_username, ''))
      and lower(p.username) <> lower(p.profile_username)
    order by
      lower(p.username),
      coalesce(nullif(split_part(p.content, '|', 3), ''), to_char(timezone('Australia/Adelaide', p.created_at), 'YYYY-MM-DD')),
      p.created_at
  ) v
  order by v.viewed_at desc;
end $$;

create or replace function public.record_profile_view(p_username text)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  me text := public.deez_my_username();
  day text := to_char(timezone('Australia/Adelaide', now()), 'YYYY-MM-DD');
begin
  if coalesce(me, '') = '' then
    raise exception 'Sign in to view profiles.' using errcode = '42501';
  end if;
  if coalesce(p_username, '') = '' then
    raise exception 'Missing profile.' using errcode = '22023';
  end if;
  if lower(me) <> lower(p_username) then
    insert into public.posts (profile_username, username, content, image_url)
    select p_username, me, 'DEEZVIEW|' || me || '|' || day, null
    where not exists (
      select 1 from public.posts
      where content like 'DEEZVIEW|%'
        and lower(profile_username) = lower(p_username)
        and lower(username) = lower(me)
        and coalesce(nullif(split_part(content, '|', 3), ''), to_char(timezone('Australia/Adelaide', created_at), 'YYYY-MM-DD')) = day
    );
  end if;
  return public.profile_view_total(p_username);
exception when unique_violation then
  return public.profile_view_total(p_username);
end $$;

revoke all on function public.profile_view_total(text) from public;
grant execute on function public.profile_view_total(text) to anon, authenticated;
revoke all on function public.profile_viewers(text) from public;
grant execute on function public.profile_viewers(text) to authenticated;
revoke all on function public.record_profile_view(text) from public;
grant execute on function public.record_profile_view(text) to authenticated;
