-- Security lockdown, stage A. Safe to run before the matching site deploy.

create extension if not exists pgcrypto with schema extensions;

create or replace function public.deez_is_admin() returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles p
    where p.user_id = auth.uid()
      and lower(p.username) = 'kingdavid'
  )
  or lower(coalesce(auth.jwt() ->> 'email', '')) = 'admin@admin.com'
$$;

-- 1. Admin-only and own-account checks inside the server functions.
do $$
declare
  r record;
  d text;
  admin_guard text := $g$IF NOT public.deez_is_admin() THEN RAISE EXCEPTION 'Only the administrator can do this.' USING ERRCODE = '42501'; END IF;$g$;
  own_guard text := $g$IF NOT public.deez_is_admin() AND lower(coalesce(%s, '')) IS DISTINCT FROM lower(coalesce(public.deez_my_username(), '')) THEN RAISE EXCEPTION 'You can only do this for your own account.' USING ERRCODE = '42501'; END IF;$g$;
begin
  for r in
    select * from (values
      ('public.increment_balance_by_user(uuid,bigint)', admin_guard),
      ('public.admin_add_session_time(text,bigint,bigint,bigint,bigint)', admin_guard),
      ('public.reset_user_session_time(text)', admin_guard),
      ('public.send_chat_message(text,uuid,text,text,text)', format(own_guard, 'p_username')),
      ('public.start_session(text,text)', format(own_guard, 'target_username')),
      ('public.record_session_heartbeat(text,text)', format(own_guard, 'target_username')),
      ('public.end_session_secure(text,text)', format(own_guard, 'target_username'))
    ) v(sig, guard)
  loop
    d := pg_get_functiondef(r.sig::regprocedure);
    if position('deez-guard' in d) = 0 then
      execute regexp_replace(d, '\mBEGIN\M', 'BEGIN /* deez-guard */ ' || r.guard, 'i');
    end if;
  end loop;
end $$;

-- 2. Nothing logged out may call server functions except the login lookups.
do $$
declare r record; had_auth boolean;
begin
  for r in
    select p.oid, p.oid::regprocedure::text as sig
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prosecdef
  loop
    had_auth := has_function_privilege('authenticated', r.oid, 'execute');
    execute format('revoke execute on function %s from public, anon', r.sig);
    if had_auth then execute format('grant execute on function %s to authenticated', r.sig); end if;
  end loop;
end $$;

-- Unused functions that let a caller move or create money for any account.
revoke execute on function public.transfer_funds(text, text, bigint, text, text, text, text) from public, anon, authenticated;
revoke execute on function public.secure_claim_daily(uuid, text, bigint, text, text, text) from public, anon, authenticated;
revoke execute on function public.increment_balance(text, bigint) from public, anon, authenticated;
revoke execute on function public.admin_add_session_days(text, integer) from public, anon, authenticated;

-- 3. Private sign-up details live outside the public profiles table.
create table if not exists public.profile_private (
  profile_id uuid primary key references public.profiles(id) on delete cascade,
  user_id uuid,
  email text,
  mobile_phone text,
  pin text,
  address text,
  updated_at timestamptz not null default now()
);
alter table public.profile_private enable row level security;
revoke all on public.profile_private from anon, authenticated;
grant select, insert, update on public.profile_private to authenticated;
drop policy if exists profile_private_owner on public.profile_private;
create policy profile_private_owner on public.profile_private for all to authenticated
  using (public.deez_is_admin() or exists (select 1 from public.profiles p where p.id = profile_id and p.user_id = auth.uid()))
  with check (public.deez_is_admin() or exists (select 1 from public.profiles p where p.id = profile_id and p.user_id = auth.uid()));

create or replace function public.deez_hash_private_pin() returns trigger language plpgsql as $$
begin
  if new.pin is not null and new.pin !~ '^\$2[aby]\$' then
    new.pin := extensions.crypt(new.pin, extensions.gen_salt('bf'));
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists deez_hash_private_pin on public.profile_private;
create trigger deez_hash_private_pin before insert or update on public.profile_private
  for each row execute function public.deez_hash_private_pin();

alter table public.profiles add column if not exists city text;
alter table public.profiles add column if not exists country text;

insert into public.profile_private (profile_id, user_id, email, mobile_phone, pin, address)
select id, user_id, email, mobile_phone, pin, address from public.profiles
where email is not null or mobile_phone is not null or pin is not null or address is not null
on conflict (profile_id) do update set
  user_id = coalesce(excluded.user_id, profile_private.user_id),
  email = coalesce(excluded.email, profile_private.email),
  mobile_phone = coalesce(excluded.mobile_phone, profile_private.mobile_phone),
  pin = coalesce(excluded.pin, profile_private.pin),
  address = coalesce(excluded.address, profile_private.address);

create or replace function public.verify_user_pin(entered_pin text) returns boolean
language plpgsql security definer set search_path = public, extensions as $$
declare stored text;
begin
  select coalesce(pp.pin, p.pin) into stored
  from public.profiles p left join public.profile_private pp on pp.profile_id = p.id
  where p.user_id = auth.uid() limit 1;
  if stored is null or entered_pin is null then return false; end if;
  if stored ~ '^\$2[aby]\$' then return extensions.crypt(entered_pin, stored) = stored; end if;
  return stored = entered_pin;
end $$;
revoke execute on function public.verify_user_pin(text) from public, anon;
grant execute on function public.verify_user_pin(text) to authenticated;

create or replace function public.deez_login_email(p_username text) returns text
language sql stable security definer set search_path = public as $$
  select coalesce(pp.email, p.email)
  from public.profiles p left join public.profile_private pp on pp.profile_id = p.id
  where lower(p.username) = lower(btrim(coalesce(p_username, ''))) limit 1
$$;

create or replace function public.deez_signup_conflict(
  p_email text default null, p_first text default null, p_last text default null, p_dob date default null, p_address text default null
) returns text language sql stable security definer set search_path = public as $$
  select case
    when p_email is not null and (
      exists (select 1 from public.profiles where lower(email) = lower(btrim(p_email)))
      or exists (select 1 from public.profile_private where lower(email) = lower(btrim(p_email)))
    ) then 'email'
    when p_first is not null and exists (
      select 1 from public.profiles p left join public.profile_private pp on pp.profile_id = p.id
      where p.first_name = p_first and p.last_name = p_last and p.dob = p_dob and coalesce(pp.address, p.address) = p_address
    ) then 'identity'
  end
$$;
grant execute on function public.deez_login_email(text) to anon, authenticated;
grant execute on function public.deez_signup_conflict(text, text, text, date, text) to anon, authenticated;

-- 4. Balances, time and usernames only change through the server; city and country come from the address.
create or replace function public.deez_guard_profile_write() returns trigger language plpgsql as $$
declare parts text[]; n integer;
begin
  if new.address is not null and (tg_op = 'INSERT' or new.address is distinct from old.address or new.city is null) then
    parts := array_remove(regexp_split_to_array(btrim(new.address), '\s*,\s*'), '');
    n := coalesce(array_length(parts, 1), 0);
    if n > 0 then
      new.city := case when n >= 3 then parts[n - 2] else parts[1] end;
      new.country := parts[n];
    end if;
  end if;
  if current_user not in ('authenticated', 'anon') or public.deez_is_admin() then return new; end if;
  if tg_op = 'INSERT' then
    new.balance_cents := 0;
    new.pending_claimed_cents := 0;
    new.accumulated_session_seconds := 0;
    new.accumulated_days := 0;
    new.active_session_seconds := 0;
    new.last_claim_date := null;
    new.last_heartbeat_timestamp := null;
    return new;
  end if;
  if (new.balance_cents, new.pending_claimed_cents, new.accumulated_session_seconds, new.accumulated_days,
      new.active_session_seconds, new.last_claim_date, new.last_heartbeat_timestamp, new.username)
     is distinct from
     (old.balance_cents, old.pending_claimed_cents, old.accumulated_session_seconds, old.accumulated_days,
      old.active_session_seconds, old.last_claim_date, old.last_heartbeat_timestamp, old.username)
     or (old.user_id is not null and new.user_id is distinct from old.user_id) then
    raise exception 'Balances, time and usernames can only be changed by the server.' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists deez_guard_profile_write on public.profiles;
create trigger deez_guard_profile_write before insert or update on public.profiles
  for each row execute function public.deez_guard_profile_write();

update public.profiles set city = city where address is not null and city is null;

-- 5. Table rules: everyone can see public content, but only change their own.
do $$
declare r record;
begin
  for r in
    select policyname, tablename from pg_policies
    where schemaname = 'public' and tablename in (
      'profiles', 'transactions', 'messages', 'posts', 'post_comments', 'post_likes', 'comment_likes',
      'gallery_likes', 'profile_gallery', 'friendships', 'streams', 'stream_messages', 'stream_signals'
    )
  loop
    execute format('drop policy %I on public.%I', r.policyname, r.tablename);
  end loop;
end $$;

create policy profiles_read on public.profiles for select to anon, authenticated using (true);
create policy profiles_insert on public.profiles for insert to authenticated
  with check (user_id = auth.uid() or public.deez_is_admin());
create policy profiles_update on public.profiles for update to authenticated
  using (user_id = auth.uid() or public.deez_is_admin())
  with check (user_id = auth.uid() or public.deez_is_admin());
create policy profiles_delete on public.profiles for delete to authenticated using (public.deez_is_admin());

create policy transactions_read on public.transactions for select to authenticated
  using (public.deez_is_admin() or lower(username) = lower((select public.deez_my_username())));
create policy transactions_insert on public.transactions for insert to authenticated with check (public.deez_is_admin());
create policy transactions_delete on public.transactions for delete to authenticated using (public.deez_is_admin());

create policy messages_read on public.messages for select to authenticated
  using (room_id is not null or public.deez_is_admin()
    or lower(sender_username) = lower((select public.deez_my_username()))
    or lower(recipient_username) = lower((select public.deez_my_username())));
create policy messages_insert on public.messages for insert to authenticated
  with check (public.deez_is_admin() or (room_id is null and lower(sender_username) = lower((select public.deez_my_username()))));
create policy messages_update on public.messages for update to authenticated
  using (room_id is not null or public.deez_is_admin()
    or lower(sender_username) = lower((select public.deez_my_username()))
    or lower(recipient_username) = lower((select public.deez_my_username())))
  with check (room_id is not null or public.deez_is_admin()
    or lower(sender_username) = lower((select public.deez_my_username()))
    or lower(recipient_username) = lower((select public.deez_my_username())));
create policy messages_delete on public.messages for delete to authenticated
  using (public.deez_is_admin()
    or lower(sender_username) = lower((select public.deez_my_username()))
    or lower(recipient_username) = lower((select public.deez_my_username())));

create policy posts_read on public.posts for select to anon, authenticated using (true);
create policy posts_insert on public.posts for insert to authenticated
  with check (public.deez_is_admin() or lower(username) = lower((select public.deez_my_username())));
create policy posts_update on public.posts for update to authenticated
  using (public.deez_is_admin() or lower(username) = lower((select public.deez_my_username())))
  with check (public.deez_is_admin() or lower(username) = lower((select public.deez_my_username())));
create policy posts_delete on public.posts for delete to authenticated
  using (public.deez_is_admin()
    or lower(username) = lower((select public.deez_my_username()))
    or lower(profile_username) = lower((select public.deez_my_username())));

create policy post_comments_read on public.post_comments for select to anon, authenticated using (true);
create policy post_comments_insert on public.post_comments for insert to authenticated
  with check (public.deez_is_admin() or lower(username) = lower((select public.deez_my_username())));
create policy post_comments_delete on public.post_comments for delete to authenticated
  using (public.deez_is_admin()
    or lower(username) = lower((select public.deez_my_username()))
    or exists (select 1 from public.posts p where p.id = post_id and lower(p.profile_username) = lower((select public.deez_my_username()))));

do $$
declare t text;
begin
  foreach t in array array['post_likes', 'comment_likes', 'gallery_likes'] loop
    execute format('create policy %I on public.%I for select to anon, authenticated using (true)', t || '_read', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (public.deez_is_admin() or lower(username) = lower((select public.deez_my_username())))', t || '_insert', t);
    execute format('create policy %I on public.%I for update to authenticated using (public.deez_is_admin() or lower(username) = lower((select public.deez_my_username()))) with check (public.deez_is_admin() or lower(username) = lower((select public.deez_my_username())))', t || '_update', t);
    execute format('create policy %I on public.%I for delete to authenticated using (public.deez_is_admin() or lower(username) = lower((select public.deez_my_username())))', t || '_delete', t);
  end loop;
end $$;

create policy profile_gallery_read on public.profile_gallery for select to anon, authenticated using (true);
create policy profile_gallery_insert on public.profile_gallery for insert to authenticated
  with check (public.deez_is_admin() or lower(profile_username) = lower((select public.deez_my_username())));
create policy profile_gallery_delete on public.profile_gallery for delete to authenticated
  using (public.deez_is_admin()
    or lower(profile_username) = lower((select public.deez_my_username()))
    or lower(username) = lower((select public.deez_my_username())));

create policy friendships_read on public.friendships for select to authenticated using (true);
create policy friendships_insert on public.friendships for insert to authenticated
  with check (public.deez_is_admin() or (status = 'pending' and lower(sender_username) = lower((select public.deez_my_username()))));
create policy friendships_update on public.friendships for update to authenticated
  using (public.deez_is_admin() or lower(receiver_username) = lower((select public.deez_my_username())))
  with check (public.deez_is_admin() or lower(receiver_username) = lower((select public.deez_my_username())));
create policy friendships_delete on public.friendships for delete to authenticated
  using (public.deez_is_admin()
    or lower(sender_username) = lower((select public.deez_my_username()))
    or lower(receiver_username) = lower((select public.deez_my_username())));

create policy streams_read on public.streams for select to anon, authenticated using (true);
create policy streams_insert on public.streams for insert to authenticated
  with check (public.deez_is_admin() or lower(host_username) = lower((select public.deez_my_username())));
create policy streams_update on public.streams for update to authenticated
  using (public.deez_is_admin() or lower(host_username) = lower((select public.deez_my_username())))
  with check (public.deez_is_admin() or lower(host_username) = lower((select public.deez_my_username())));
create policy streams_delete on public.streams for delete to authenticated
  using (public.deez_is_admin() or lower(host_username) = lower((select public.deez_my_username())));

create policy stream_messages_read on public.stream_messages for select to anon, authenticated using (true);
create policy stream_messages_insert on public.stream_messages for insert to authenticated
  with check (public.deez_is_admin() or lower(username) = lower((select public.deez_my_username())));

-- stream_signals is unused by the site and keeps no policies, so it is closed.

-- 6. Photo storage: profile photos go only in your own folder; no anonymous uploads.
do $$
declare r record;
begin
  for r in
    select policyname from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and (coalesce(qual, '') || coalesce(with_check, '')) ~ '(gallery|profile-photos)'
      and (coalesce(qual, '') || coalesce(with_check, '')) !~ 'chat-files'
  loop
    execute format('drop policy %I on storage.objects', r.policyname);
  end loop;
end $$;

create policy deez_photos_read on storage.objects for select to anon, authenticated
  using (bucket_id in ('gallery', 'profile-photos'));
create policy deez_photos_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'gallery'
    or (bucket_id = 'profile-photos' and (
      public.deez_is_admin()
      or lower((storage.foldername(name))[1]) = lower((select public.deez_my_username()))
      or name like auth.uid()::text || '-%'
    ))
  );
create policy deez_photos_update on storage.objects for update to authenticated
  using (bucket_id in ('gallery', 'profile-photos') and (
    owner_id = auth.uid()::text
    or public.deez_is_admin()
    or lower((storage.foldername(name))[1]) = lower((select public.deez_my_username()))
  ));
create policy deez_photos_delete on storage.objects for delete to authenticated
  using (bucket_id in ('gallery', 'profile-photos') and (
    owner_id = auth.uid()::text
    or public.deez_is_admin()
    or lower((storage.foldername(name))[1]) = lower((select public.deez_my_username()))
    or (bucket_id = 'gallery' and public.deez_received_gallery_file(name))
  ));

select json_build_object(
  'guards', (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.prokind = 'f' and pg_get_functiondef(p.oid) like '%deez-guard%'),
  'anon_definer_fns', (select string_agg(p.proname, ',') from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.prosecdef and has_function_privilege('anon', p.oid, 'execute')),
  'auth_can_transfer_funds', has_function_privilege('authenticated', 'public.transfer_funds(text,text,bigint,text,text,text,text)'::regprocedure, 'execute'),
  'private_rows', (select count(*) from public.profile_private),
  'hashed_pins', (select count(*) from public.profile_private where pin ~ '^\$2'),
  'with_city', (select count(*) from public.profiles where city is not null),
  'public_policies', (select count(*) from pg_policies where schemaname = 'public'),
  'photo_policies', (select string_agg(policyname, ',') from pg_policies where schemaname = 'storage' and tablename = 'objects')
)::text as result;
