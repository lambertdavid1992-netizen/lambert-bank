-- Forwarding a gallery photo costs $0.25, the same as sending a photo in a message.
-- Thread forwards stay on the normal per-character text price.
-- Run this once in the Supabase SQL editor.

create or replace function public.deez_text_cents(p_text text)
returns integer
language sql
immutable
as $$
  select case
    when coalesce(p_text, '') ~ '^/user/[^/?#]+\?photo=[A-Za-z0-9_-]+$' then 25
    when u.chars + u.emojis * 4 = 0 then 0
    else greatest(1, round((u.chars + u.emojis * 4) / 4.0)::integer)
  end
  from public.deez_text_units(p_text) u;
$$;

notify pgrst, 'reload schema';
