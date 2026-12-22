-- Shared DM chat canvas themes. One row per pair; either member can change it.

create table if not exists public.chat_backgrounds (
  user_lo text not null,
  user_hi text not null,
  theme text not null default 'none',
  updated_by text not null,
  updated_at timestamptz not null default now(),
  primary key (user_lo, user_hi),
  constraint chat_backgrounds_order check (user_lo <= user_hi),
  constraint chat_backgrounds_theme check (
    theme in ('none', 'paper', 'fog', 'mint', 'peach', 'lilac', 'butter', 'aqua', 'rose', 'linen')
  )
);

alter table public.chat_backgrounds enable row level security;

revoke all on public.chat_backgrounds from public, anon;
grant select, insert, update on public.chat_backgrounds to authenticated;

drop policy if exists chat_backgrounds_select on public.chat_backgrounds;
create policy chat_backgrounds_select on public.chat_backgrounds
for select to authenticated
using (
  public.deez_is_admin()
  or lower(user_lo) = lower((select public.deez_my_username()))
  or lower(user_hi) = lower((select public.deez_my_username()))
);

drop policy if exists chat_backgrounds_insert on public.chat_backgrounds;
create policy chat_backgrounds_insert on public.chat_backgrounds
for insert to authenticated
with check (
  public.deez_is_admin()
  or lower(user_lo) = lower((select public.deez_my_username()))
  or lower(user_hi) = lower((select public.deez_my_username()))
);

drop policy if exists chat_backgrounds_update on public.chat_backgrounds;
create policy chat_backgrounds_update on public.chat_backgrounds
for update to authenticated
using (
  public.deez_is_admin()
  or lower(user_lo) = lower((select public.deez_my_username()))
  or lower(user_hi) = lower((select public.deez_my_username()))
)
with check (
  public.deez_is_admin()
  or lower(user_lo) = lower((select public.deez_my_username()))
  or lower(user_hi) = lower((select public.deez_my_username()))
);

create or replace function public.set_chat_background(p_peer text, p_theme text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me text := lower((select public.deez_my_username()));
  v_peer text := lower(public.deez_member(p_peer));
  v_lo text;
  v_hi text;
  v_theme text := lower(coalesce(p_theme, 'none'));
begin
  if v_me is null or v_me = '' then raise exception 'Sign in required.' using errcode = '42501'; end if;
  if v_peer is null then raise exception 'That member could not be found.'; end if;
  if v_theme not in ('none', 'paper', 'fog', 'mint', 'peach', 'lilac', 'butter', 'aqua', 'rose', 'linen') then
    raise exception 'Unknown chat background.';
  end if;

  if v_me <= v_peer then
    v_lo := v_me;
    v_hi := v_peer;
  else
    v_lo := v_peer;
    v_hi := v_me;
  end if;

  insert into public.chat_backgrounds (user_lo, user_hi, theme, updated_by, updated_at)
  values (v_lo, v_hi, v_theme, v_me, now())
  on conflict (user_lo, user_hi) do update
    set theme = excluded.theme,
        updated_by = excluded.updated_by,
        updated_at = now();

  return v_theme;
end;
$$;

revoke all on function public.set_chat_background(text, text) from public, anon;
grant execute on function public.set_chat_background(text, text) to authenticated;

-- Realtime so both open chats pick up the shared theme.
do $pub$
begin
  begin
    alter publication supabase_realtime add table public.chat_backgrounds;
  exception
    when duplicate_object then null;
    when undefined_object then null;
  end;
end;
$pub$;
