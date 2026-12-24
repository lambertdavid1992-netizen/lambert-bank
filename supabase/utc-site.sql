-- Switch live stamp and day functions from Adelaide / Broken Hill to UTC.
-- Safe to run again.

do $$
declare
  r record;
  def text;
  next text;
begin
  for r in
    select p.oid
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.prokind in ('f', 'p')
      and pg_get_functiondef(p.oid) ~ 'Australia/(Adelaide|Broken_Hill)'
  loop
    def := pg_get_functiondef(r.oid);
    next := replace(replace(def, 'Australia/Adelaide', 'UTC'), 'Australia/Broken_Hill', 'UTC');
    next := replace(next, '''DD Mon YYYY, HH12:MI am''', '''DD Mon YYYY, HH12:MI am "UTC"''');
    execute next;
  end loop;
end $$;
