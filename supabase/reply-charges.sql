-- Replies on a thread or gallery photo use the message text price.
-- The author pays nothing. Everyone else pays the author.
-- Direct inserts of those replies are refused so the charge cannot be skipped.

create table if not exists public.reply_earnings (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('thread', 'photo')),
  target_id text not null,
  comment_id text not null,
  author_username text not null,
  replier_username text not null,
  cents integer not null check (cents > 0),
  created_at timestamptz not null default now()
);

create index if not exists reply_earnings_target_idx on public.reply_earnings (target_id);

alter table public.reply_earnings enable row level security;

drop policy if exists reply_earnings_read on public.reply_earnings;
create policy reply_earnings_read on public.reply_earnings
  for select to anon, authenticated
  using (true);

revoke all on public.reply_earnings from public, anon, authenticated;
grant select on public.reply_earnings to anon, authenticated;

create or replace function public.deez_guard_paid_reply()
returns trigger
language plpgsql
as $$
begin
  if current_setting('deez.reply', true) = '1' then
    return new;
  end if;
  if tg_table_name = 'posts'
     and coalesce(new.content, '') not like 'DEEZPHOTO|%'
     and coalesce(new.content, '') not like 'DEEZPHOTOREPLY|%' then
    return new;
  end if;
  raise exception 'Send that reply from the reply box.';
end;
$$;

drop trigger if exists posts_paid_reply on public.posts;
create trigger posts_paid_reply
  before insert on public.posts
  for each row execute function public.deez_guard_paid_reply();

drop trigger if exists post_comments_paid_reply on public.post_comments;
create trigger post_comments_paid_reply
  before insert on public.post_comments
  for each row execute function public.deez_guard_paid_reply();

drop function if exists public.post_reply(text, text, text, text);

create or replace function public.post_reply(
  p_kind text,
  p_target text,
  p_text text,
  p_timestamp_str text default '',
  p_parent text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me record;
  v_text text := btrim(coalesce(p_text, ''));
  v_author text;
  v_profile text;
  v_content text;
  v_cents integer := 0;
  v_chars integer := 0;
  v_emojis integer := 0;
  v_detail text := '';
  v_label text;
  v_id text;
  v_s text;
  v_r text;
  v_parent text;
begin
  select * into v_me from public.deez_me();
  if v_text = '' then raise exception 'Reply is empty.'; end if;
  if char_length(replace(v_text, chr(8288), '')) > 25000 then raise exception 'A message can have up to 25,000 characters.'; end if;

  if p_kind = 'thread' then
    select p.username, p.profile_username, p.content
      into v_author, v_profile, v_content
    from public.posts p
    where p.id::text = p_target;
    if not found or coalesce(v_content, '') like 'DEEZ%' then
      raise exception 'That thread could not be found.';
    end if;
  elsif p_kind = 'photo' then
    select g.username, g.profile_username
      into v_author, v_profile
    from public.profile_gallery g
    where g.id::text = p_target;
    if not found then raise exception 'That photo could not be found.'; end if;
  else
    raise exception 'That reply could not be sent.';
  end if;

  v_parent := nullif(btrim(coalesce(p_parent, '')), '');
  if v_parent is not null then
    if p_kind = 'thread' then
      perform 1 from public.post_comments c
      where c.id::text = v_parent
        and c.post_id::text = p_target
        and (
          c.parent_id is null
          or exists (
            select 1 from public.post_comments g
            where g.id = c.parent_id
              and g.post_id = c.post_id
              and g.parent_id is null
          )
        );
      if not found then raise exception 'That comment could not be found.'; end if;
    else
      perform 1 from public.posts p
      where p.id::text = v_parent
        and (
          p.content like 'DEEZPHOTO|' || p_target || '|%'
          or (
            p.content like 'DEEZPHOTOREPLY|' || p_target || '|%'
            and exists (
              select 1 from public.posts g
              where g.id::text = split_part(substr(p.content, length('DEEZPHOTOREPLY|') + 1), '|', 2)
                and g.content like 'DEEZPHOTO|' || p_target || '|%'
            )
          )
        );
      if not found then raise exception 'That comment could not be found.'; end if;
    end if;
  end if;

  select u.chars, u.emojis into v_chars, v_emojis from public.deez_text_units(v_text) u;
  v_detail := case
    when v_chars > 0 and v_emojis > 0 then v_chars::text || case when v_chars = 1 then ' character & ' else ' characters & ' end || v_emojis::text || case when v_emojis = 1 then ' emoji' else ' emojis' end
    when v_chars > 0 then v_chars::text || case when v_chars = 1 then ' character' else ' characters' end
    when v_emojis > 0 then v_emojis::text || case when v_emojis = 1 then ' emoji' else ' emojis' end
    else ''
  end;
  v_label := case when p_kind = 'photo' then 'Gallery comment' else 'Thread comment' end;

  if lower(v_me.me_name) <> lower(v_author) then
    v_cents := public.deez_text_cents(v_text);
    if v_cents > 0 then
      if v_me.me_balance < v_cents then raise exception 'Not enough credit in your balance.'; end if;
      v_s := public.deez_txn_id();
      v_r := public.deez_txn_id();
      perform public.deez_charge(v_me.me_id, v_me.me_name, v_author, v_cents, coalesce(p_timestamp_str, ''), v_s, v_r);
      update public.transactions
        set title = v_label || ' to @' || v_author || case when v_detail = '' then '' else ' · ' || v_detail end
        where id = v_s;
      update public.transactions
        set title = v_label || ' from @' || v_me.me_name || case when v_detail = '' then '' else ' · ' || v_detail end
        where id = v_r;
    end if;
  end if;

  perform set_config('deez.reply', '1', true);

  if p_kind = 'thread' then
    insert into public.post_comments (post_id, username, content, parent_id)
    values (p_target::uuid, v_me.me_name, v_text, case when v_parent is null then null else v_parent::uuid end)
    returning id::text into v_id;
  elsif v_parent is not null then
    insert into public.posts (profile_username, username, content, image_url)
    values (v_profile, v_me.me_name, 'DEEZPHOTOREPLY|' || p_target || '|' || v_parent || '|' || v_text, null)
    returning id::text into v_id;
  else
    insert into public.posts (profile_username, username, content, image_url)
    values (v_profile, v_me.me_name, 'DEEZPHOTO|' || p_target || '|' || v_text, null)
    returning id::text into v_id;
  end if;

  if v_cents > 0 then
    insert into public.reply_earnings (kind, target_id, comment_id, author_username, replier_username, cents)
    values (p_kind, p_target, v_id, v_author, v_me.me_name, v_cents);
  end if;

  return jsonb_build_object('cents', v_cents, 'id', v_id);
end;
$$;

revoke all on function public.post_reply(text, text, text, text, text) from public, anon;
grant execute on function public.post_reply(text, text, text, text, text) to authenticated;

-- The profile photo is always a real gallery row so opening it uses the same dialog.
create or replace function public.ensure_profile_photo(p_username text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_url text;
  v_name text;
  v_id uuid;
begin
  select username, photo_url into v_name, v_url
  from public.profiles
  where lower(username) = lower(p_username);
  if v_name is null or v_url is null or btrim(v_url) = '' then
    return null;
  end if;
  perform pg_advisory_xact_lock(hashtext('ensure_profile_photo:' || lower(v_name)));

  select id into v_id
  from public.profile_gallery
  where lower(profile_username) = lower(v_name)
    and image_url = v_url
  order by created_at asc, id asc
  limit 1;
  if v_id is not null then
    return v_id;
  end if;
  begin
    insert into public.profile_gallery (profile_username, username, image_url)
    values (v_name, v_name, v_url)
    returning id into v_id;
  exception
    when unique_violation then
      select id into v_id
      from public.profile_gallery
      where lower(profile_username) = lower(v_name)
        and image_url = v_url
      order by created_at asc, id asc
      limit 1;
  end;
  return v_id;
end;
$$;

revoke all on function public.ensure_profile_photo(text) from public, anon;
grant execute on function public.ensure_profile_photo(text) to authenticated;

notify pgrst, 'reload schema';
