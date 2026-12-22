-- Allow two more call outcomes from the browser: "missed" (nobody answered or the caller cancelled) and "busy" (already on a call).
do $patch$
declare
  d text := pg_get_functiondef('public.deez_guard_message_write()'::regprocedure);
begin
  if position('(request|accept|decline)' in d) = 0 then raise exception 'deez_guard_message_write has changed; patch not applied.'; end if;
  execute replace(d, '(request|accept|decline)', '(request|accept|decline|missed|busy)');
end;
$patch$;
