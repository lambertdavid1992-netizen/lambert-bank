-- Caller hang-up while ringing is "cancel" (not "missed"). Timeout / no pickup stays "missed".
do $patch$
declare
  d text := pg_get_functiondef('public.deez_guard_message_write()'::regprocedure);
begin
  if position('|cancel|' in d) > 0 or position('cancel|' in d) > 0 then
    return;
  end if;
  if position('(request|accept|decline|missed|busy)' in d) > 0 then
    execute replace(d, '(request|accept|decline|missed|busy)', '(request|accept|decline|missed|busy|cancel)');
    return;
  end if;
  if position('(request|accept|decline)' in d) > 0 then
    execute replace(d, '(request|accept|decline)', '(request|accept|decline|missed|busy|cancel)');
    return;
  end if;
  raise exception 'deez_guard_message_write has changed; call-cancel patch not applied.';
end;
$patch$;
