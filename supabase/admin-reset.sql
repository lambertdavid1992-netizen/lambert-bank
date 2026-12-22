-- Admin reset.
-- ALL: factory reset. Keeps only member accounts (profiles, private details, profile photos);
--      everything else (money, time, theme, transactions, messages, posts, About cards, thoughts, views, friendships,
--      gallery, streams, calls, chat files) is wiped, which also empties every leaderboard.
-- One user: that person as if they just joined. Keeps their account and photo, and other people's own transaction records;
--      everything else they made or received is wiped, including friendships.
-- Storage files cannot be deleted from SQL, so the function returns the paths for the admin's browser to remove.

create table if not exists public.admin_reset_log (
  id bigint generated always as identity primary key,
  target text not null,
  actor text,
  at timestamptz not null default now(),
  summary jsonb
);
alter table public.admin_reset_log enable row level security;
revoke all on public.admin_reset_log from anon, authenticated;
grant select on public.admin_reset_log to authenticated;
drop policy if exists admin_reset_log_admin on public.admin_reset_log;
create policy admin_reset_log_admin on public.admin_reset_log for select to authenticated using (public.deez_is_admin());

create or replace function public.deez_clean_card(p_content text, p_drop text default null) returns text
language plpgsql immutable as $$
declare card jsonb;
begin
  if p_content is null or p_content not like 'DEEZCARD|%' then return p_content; end if;
  card := substr(p_content, 10)::jsonb;
  if p_drop is null then
    card := card || jsonb_build_object('stories', '[]'::jsonb, 'likes', '[]'::jsonb, 'lastSeen', null, 'boostedUntil', null, 'photoVerified', false);
  else
    card := card || jsonb_build_object(
      'likes', coalesce((select jsonb_agg(e) from jsonb_array_elements_text(coalesce(card->'likes', '[]')) e where lower(e) <> p_drop), '[]'::jsonb),
      'favourites', coalesce((select jsonb_agg(e) from jsonb_array_elements_text(coalesce(card->'favourites', '[]')) e where lower(e) <> p_drop), '[]'::jsonb)
    );
  end if;
  return 'DEEZCARD|' || card::text;
exception when others then
  return p_content;
end $$;

create or replace function public.deez_admin_reset(p_target text) returns json
language plpgsql security definer set search_path = public, storage as $$
declare
  t text := lower(btrim(coalesce(p_target, '')));
  who record;
  label text := 'ALL';
  counts jsonb := '{}'::jsonb;
  n bigint;
  gallery_paths text[];
  chat_paths text[];
begin
  if not public.deez_is_admin() then
    raise exception 'Only the administrator can reset accounts.' using errcode = '42501';
  end if;
  if t = '' then raise exception 'Choose a user or ALL.'; end if;

  if t = 'all' then
    select coalesce(array_agg(name), '{}') into gallery_paths from storage.objects where bucket_id = 'gallery';
    select coalesce(array_agg(name), '{}') into chat_paths from storage.objects where bucket_id = 'chat-files';

    -- Requests from the site run with safeupdate, which rejects DELETE/UPDATE without a WHERE clause.
    delete from public.messages where true; get diagnostics n = row_count; counts := counts || jsonb_build_object('messages', n);
    delete from public.posts where true; get diagnostics n = row_count; counts := counts || jsonb_build_object('posts', n);
    delete from public.profile_gallery where true; get diagnostics n = row_count; counts := counts || jsonb_build_object('gallery', n);
    delete from public.friendships where true; get diagnostics n = row_count; counts := counts || jsonb_build_object('friendships', n);
    delete from public.transactions where true; get diagnostics n = row_count; counts := counts || jsonb_build_object('transactions', n);
    delete from public.stream_messages where true; delete from public.stream_signals where true;
    delete from public.streams where true; get diagnostics n = row_count; counts := counts || jsonb_build_object('streams', n);
    delete from public.call_holds where true; delete from public.chat_file_access where true;
    update public.profiles set
      balance_cents = 0, pending_claimed_cents = 0, accumulated_session_seconds = 0, accumulated_days = 0,
      active_session_seconds = 0, last_claim_date = null, last_heartbeat_timestamp = null,
      session_start_timestamp = null, active_session_id = null, theme = default,
      membership_started_at = now(), membership_bonus_seconds = 0
    where true;
    get diagnostics n = row_count; counts := counts || jsonb_build_object('profiles', n);
  else
    select id, user_id, username into who from public.profiles where lower(username) = t;
    if not found then raise exception 'No profile called "%".', p_target; end if;
    label := who.username;

    select coalesce(array_agg(distinct o.name), '{}') into gallery_paths from storage.objects o
    where o.bucket_id = 'gallery' and (
      lower(split_part(o.name, '/', 1)) = t
      or exists (select 1 from public.posts p where (lower(p.username) = t or lower(p.profile_username) = t) and p.image_url is not null and position(o.name in p.image_url) > 0)
      or exists (select 1 from public.profile_gallery g where (lower(g.username) = t or lower(g.profile_username) = t) and position(o.name in g.image_url) > 0)
      or exists (select 1 from public.messages m where (lower(m.sender_username) = t or lower(m.recipient_username) = t) and position(o.name in m.content) > 0)
    );
    select coalesce(array_agg(distinct o.name), '{}') into chat_paths from storage.objects o
    where o.bucket_id = 'chat-files' and (
      o.name like 'chat-view-once/' || who.user_id::text || '/%'
      or exists (select 1 from public.messages m where (lower(m.sender_username) = t or lower(m.recipient_username) = t) and position(o.name in m.content) > 0)
    );

    delete from public.chat_file_access a where a.user_id = who.user_id
      or a.message_id in (select m.id from public.messages m where lower(m.sender_username) = t or lower(m.recipient_username) = t);
    delete from public.messages where lower(sender_username) = t or lower(recipient_username) = t;
    get diagnostics n = row_count; counts := counts || jsonb_build_object('messages', n);
    delete from public.posts where lower(username) = t or lower(profile_username) = t;
    get diagnostics n = row_count; counts := counts || jsonb_build_object('posts', n);
    update public.posts set content = public.deez_clean_card(content, t) where content like 'DEEZCARD|%' and position(t in lower(content)) > 0;
    delete from public.post_comments where lower(username) = t;
    delete from public.post_likes where lower(username) = t;
    delete from public.comment_likes where lower(username) = t;
    delete from public.gallery_likes where lower(username) = t;
    delete from public.profile_gallery where lower(username) = t or lower(profile_username) = t;
    get diagnostics n = row_count; counts := counts || jsonb_build_object('gallery', n);
    delete from public.transactions where lower(username) = t;
    get diagnostics n = row_count; counts := counts || jsonb_build_object('transactions', n);
    delete from public.friendships where lower(sender_username) = t or lower(receiver_username) = t;
    get diagnostics n = row_count; counts := counts || jsonb_build_object('friendships', n);
    delete from public.stream_messages where lower(username) = t;
    delete from public.stream_signals where lower(room_username) = t or lower(sender) = t or lower(target) = t;
    delete from public.streams where lower(host_username) = t;
    delete from public.call_holds where lower(caller) = t or lower(callee) = t;
    update public.profiles set
      balance_cents = 0, pending_claimed_cents = 0, accumulated_session_seconds = 0, accumulated_days = 0,
      active_session_seconds = 0, last_claim_date = null, last_heartbeat_timestamp = null,
      session_start_timestamp = null, active_session_id = null, theme = default,
      membership_started_at = now(), membership_bonus_seconds = 0
    where id = who.id;
  end if;

  counts := counts || jsonb_build_object('gallery_files', coalesce(array_length(gallery_paths, 1), 0), 'chat_files', coalesce(array_length(chat_paths, 1), 0));
  insert into public.admin_reset_log (target, actor, summary)
  values (label, auth.jwt() ->> 'email', counts);

  return json_build_object('target', label, 'counts', counts,
    'storage', json_build_object('gallery', to_json(gallery_paths), 'chat-files', to_json(chat_paths)));
end $$;

revoke all on function public.deez_admin_reset(text) from public, anon;
grant execute on function public.deez_admin_reset(text) to authenticated;
revoke all on function public.deez_clean_card(text, text) from public, anon;

drop function if exists public.reset_user_session_time(text);

select json_build_object(
  'reset_fn', to_regprocedure('public.deez_admin_reset(text)') is not null,
  'old_reset_gone', to_regprocedure('public.reset_user_session_time(text)') is null,
  'log_table', to_regclass('public.admin_reset_log') is not null,
  'card_test', public.deez_clean_card('DEEZCARD|{"bio":"hi","stories":[{"text":"x"}],"likes":["a","B"],"favourites":["b"]}'),
  'card_drop_test', public.deez_clean_card('DEEZCARD|{"bio":"hi","likes":["a","B"],"favourites":["b"]}', 'b')
)::text as result;
