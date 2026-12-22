-- Gifts open once: the recipient may append "|opened" to a gift message, and nothing else about it can change.
-- Patches the live message guard in place so its other rules stay exactly as they are.

do $$
declare d text;
begin
  d := pg_get_functiondef('public.deez_guard_message_write()'::regprocedure);
  if position('|opened' in d) = 0 then
    d := replace(d, $r$if old.content ~ '^\[VIEW_ONCE_(IMAGE|FILE)\]:'$r$,
$r$if old.content like 'DEEZGIFT|%' and old.content not like '%|opened' and new.content = old.content || '|opened'
    and lower(coalesce(old.recipient_username, '')) = lower(coalesce(public.deez_my_username(), '')) then
    return new;
  end if;

  if old.content ~ '^\[VIEW_ONCE_(IMAGE|FILE)\]:'$r$);
    execute d;
  end if;
end $$;

select json_build_object(
  'guard_allows_open', position('|opened' in pg_get_functiondef('public.deez_guard_message_write()'::regprocedure)) > 0
)::text as result;
