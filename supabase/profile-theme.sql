-- Saves each member's chosen site theme on their profile so it follows them to any browser or device.
-- Run this whole file once in the Supabase SQL editor (Database > SQL Editor > New query). Safe to run again.

alter table public.profiles
  add column if not exists theme text not null default 'gold';

alter table public.profiles drop constraint if exists profiles_theme_check;
alter table public.profiles
  add constraint profiles_theme_check check (
    theme in ('gold', 'rosanite', 'onyx', 'amethyst', 'topaz', 'opal', 'sapphire', 'emerald', 'ruby', 'tanzanite', 'diamond', 'jade')
  );
