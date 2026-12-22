-- Social room lines last 24 hours from the time they were sent.
-- Wallet debits ("Room message in #…") are a different table and stay.

create index if not exists messages_room_created_idx
  on public.messages (room_id, created_at desc)
  where room_id is not null;

create index if not exists posts_profile_created_idx
  on public.posts (lower(profile_username), created_at desc, id desc);

create or replace function public.purge_expired_room_messages()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
begin
  delete from public.messages
  where room_id is not null
    and created_at < now() - interval '24 hours';
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke all on function public.purge_expired_room_messages() from public, anon;
grant execute on function public.purge_expired_room_messages() to authenticated;

-- Drop expired lines even when nobody has the room open.
do $$
declare
  v_job bigint;
begin
  if exists (select 1 from pg_namespace where nspname = 'cron') then
    select jobid into v_job from cron.job where jobname = 'purge-room-messages';
    if v_job is not null then
      perform cron.unschedule(v_job);
    end if;
    perform cron.schedule(
      'purge-room-messages',
      '*/15 * * * *',
      'select public.purge_expired_room_messages()'
    );
  end if;
end $$;

notify pgrst, 'reload schema';
