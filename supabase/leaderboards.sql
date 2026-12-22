-- Leaderboards: read-only totals worked out from existing rows, so nothing extra is written.

create or replace function public.deez_message_chars(p_content text) returns bigint
language plpgsql immutable as $$
begin
  if p_content is null or p_content like 'DEEZ%' or p_content like '[VIEW_ONCE%' then return 0; end if;
  if p_content like '[CHAT]%' then
    return coalesce(char_length((substr(p_content, 7)::jsonb) ->> 't'), 0);
  end if;
  return char_length(p_content);
exception when others then
  return 0;
end $$;

create or replace function public.deez_leaderboards(p_limit integer default 25)
returns json language sql stable security definer set search_path = public as $$
  with people as (
    select id, username, lower(username) as name, photo_url, gender, balance_cents,
      public.deez_membership_seconds(membership_started_at, membership_bonus_seconds) as accumulated_session_seconds
    from public.profiles
    where username is not null
  ),
  gifted as (
    select lower(recipient_username) as name, sum(split_part(content, '|', 3)::bigint) as v
    from public.messages
    where content like 'DEEZGIFT|%' and split_part(content, '|', 3) ~ '^[0-9]{1,12}$' and split_part(content, '|', 6) <> ''
    group by 1
  ),
  viewed as (
    select name, count(*)::bigint as v from (
      select lower(profile_username) as name,
             lower(username) as viewer,
             coalesce(nullif(split_part(content, '|', 3), ''), to_char(timezone('Australia/Adelaide', created_at), 'YYYY-MM-DD')) as day
      from public.posts
      where content like 'DEEZVIEW|%' and lower(username) <> lower(profile_username)
      group by 1, 2, 3
    ) days
    group by name
  ),
  friended as (
    select name, count(distinct other) as v from (
      select lower(sender_username) as name, lower(receiver_username) as other
      from public.friendships
      where status = 'accepted'
        and lower(sender_username) <> lower(receiver_username)
        and exists (select 1 from public.profiles p where lower(p.username) = lower(receiver_username))
      union all
      select lower(receiver_username), lower(sender_username)
      from public.friendships
      where status = 'accepted'
        and lower(sender_username) <> lower(receiver_username)
        and exists (select 1 from public.profiles p where lower(p.username) = lower(sender_username))
    ) pairs
    group by name
  ),
  talked as (
    select name, sum(v) as v from (
      select lower(sender_username) as name, public.deez_message_chars(content) as v
      from public.messages
      where sender_username is not null
      union all
      select lower(username), char_length(regexp_replace(content, '^DEEZPHOTO\|[^|]*\|', ''))
      from public.posts
      where content like 'DEEZPHOTO|%'
        and content not like '%DEEZREMOVED|%'
        and username is not null
      union all
      select lower(username), char_length(regexp_replace(content, '^DEEZPHOTOREPLY\|[^|]*\|[^|]*\|', ''))
      from public.posts
      where content like 'DEEZPHOTOREPLY|%'
        and content not like '%DEEZREMOVED|%'
        and username is not null
      union all
      select lower(username), char_length(content)
      from public.post_comments
      where username is not null
        and coalesce(content, '') <> ''
        and content not like 'DEEZ%'
        and content not like '%DEEZREMOVED|%'
    ) bits
    where v > 0
    group by name
  ),
  scores as (
    select 'richest' as board, p.name, coalesce(p.balance_cents, 0)::bigint as v from people p
    union all select 'time', p.name, coalesce(p.accumulated_session_seconds, 0)::bigint from people p
    union all select 'gifted', p.name, coalesce(g.v, 0)::bigint from people p left join gifted g using (name)
    union all select 'popular', p.name, coalesce(w.v, 0)::bigint from people p left join viewed w using (name)
    union all select 'friends', p.name, coalesce(f.v, 0)::bigint from people p left join friended f using (name)
    union all select 'talkative', p.name, coalesce(t.v, 0)::bigint from people p left join talked t using (name)
  ),
  ranked as (
    select s.board, s.v, p.username, p.photo_url, p.gender, p.balance_cents,
      rank() over (partition by s.board order by s.v desc) as place,
      row_number() over (partition by s.board order by s.v desc, p.username) as n
    from scores s join people p using (name)
    where s.v > 0
  )
  select json_build_object(
    'updated_at', now(),
    'boards', coalesce((
      select json_object_agg(board, rows) from (
        select board, json_agg(json_build_object(
          'place', place, 'username', username, 'photo_url', photo_url,
          'gender', gender, 'balance_cents', balance_cents, 'value', v
        ) order by n) as rows
        from ranked where n <= greatest(1, least(coalesce(p_limit, 25), 100))
        group by board
      ) b
    ), '{}'::json)
  )
$$;

revoke all on function public.deez_leaderboards(integer) from public;
grant execute on function public.deez_leaderboards(integer) to anon, authenticated;
revoke all on function public.deez_message_chars(text) from public, anon;

select public.deez_leaderboards(5)::text as result;
