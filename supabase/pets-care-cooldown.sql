-- The server accepts at most one pet care click per second per member. Safe to run again.

create table if not exists public.pet_care_cooldowns (
  user_id uuid primary key references auth.users(id) on delete cascade,
  cared_at timestamptz not null
);
alter table public.pet_care_cooldowns enable row level security;
revoke all on public.pet_care_cooldowns from public, anon, authenticated;

create or replace function public.deez_pet_care_cooldown()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.pet_care_cooldowns as c (user_id, cared_at)
  values (auth.uid(), clock_timestamp())
  on conflict (user_id) do update set cared_at = excluded.cared_at
  where c.cared_at <= excluded.cared_at - interval '1 second';
  if not found then
    raise exception 'Wait a second before the next care click.';
  end if;
end $$;

revoke all on function public.deez_pet_care_cooldown() from public, anon, authenticated;

do $$
declare d text := pg_get_functiondef('public.deez_care_pet(text,text)'::regprocedure);
begin
  if d not like '%deez_pet_care_cooldown%' then
    d := replace(d, 'perform public.deez_pet_settle(me);', 'perform public.deez_pet_care_cooldown();
  perform public.deez_pet_settle(me);');
    if d not like '%deez_pet_care_cooldown%' then raise exception 'deez_care_pet not patched'; end if;
    execute d;
  end if;
end $$;

do $$
declare u uuid; n text; blocked boolean := false;
begin
  select user_id, username into u, n from public.profiles where user_id is not null limit 1;
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
    perform set_config('request.jwt.claim.sub', u::text, true);
    update public.profiles set balance_cents = 100000000 where username = n;
    delete from public.pet_raises where username = n;
    perform public.deez_hatch_pet();
    perform public.deez_care_pet('water', '');
    begin
      perform public.deez_care_pet('feed', '');
    exception when others then
      if sqlerrm not like 'Wait a second%' then raise; end if;
      blocked := true;
    end;
    if not blocked then raise exception 'second click was allowed'; end if;
    perform pg_sleep(1.05);
    perform public.deez_care_pet('feed', '');
    raise exception 'rollback test' using errcode = 'ZZ001';
  exception when sqlstate 'ZZ001' then null;
  end;
end $$;

select 'cooldown ok' as result;
