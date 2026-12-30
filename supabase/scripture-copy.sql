-- Copying a scripture pays the next step on today's ladder: $0.01, then $0.02, up to $0.50.
-- Sapphire, Emerald, and Ruby each double that step. Tanzanite, Diamond, and Jade each raise it by 10.
-- A full day is $12.75, then $25.50, $51, $102, $1,020, $10,200, and $102,000.
-- The bar plays the whole pool. The order changes with the UTC day.
-- Each verse pays once that day. Skipping one does not reset the ladder.
-- The day rolls over at midnight UTC.
-- Safe to run again.

do $$
declare r record;
begin
  for r in
    select conname from pg_constraint
    where conrelid = 'public.scripture_copies'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%scripture_index%'
  loop
    execute format('alter table public.scripture_copies drop constraint %I', r.conname);
  end loop;
end $$;

alter table public.scripture_copies
  add constraint scripture_copies_scripture_index_check
  check (scripture_index >= 0);

create table if not exists public.scripture_copies (
  user_id uuid not null,
  day date not null,
  scripture_index smallint not null check (scripture_index >= 0),
  copy_number smallint not null check (copy_number between 1 and 50),
  cents integer not null,
  created_at timestamptz not null default now(),
  primary key (user_id, day, scripture_index),
  unique (user_id, day, copy_number)
);

alter table public.scripture_copies
  alter column cents type integer
  using cents::integer;

alter table public.scripture_copies enable row level security;
revoke all on table public.scripture_copies from public, anon, authenticated;

create or replace function public.scripture_gem_multiplier(p_balance bigint)
returns integer
language sql
immutable
as $$
  select case
    when coalesce(p_balance, 0) >= 100000000000 then 8000
    when coalesce(p_balance, 0) >= 10000000000 then 800
    when coalesce(p_balance, 0) >= 1000000000 then 80
    when coalesce(p_balance, 0) >= 100000000 then 8
    when coalesce(p_balance, 0) >= 10000000 then 4
    when coalesce(p_balance, 0) >= 1000000 then 2
    else 1
  end;
$$;

revoke all on function public.scripture_gem_multiplier(bigint) from public, anon, authenticated;

create or replace function public.claim_scripture_copy(p_index integer, p_timestamp_str text default '')
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me record;
  v_day date;
  v_count integer;
  v_copy integer;
  v_cents integer;
  v_balance bigint;
  v_cite text;
  v_stamp text;
  v_id text;
  v_cites text[] := array[
    'John 3:16-17', 'Romans 5:8', 'Romans 6:23', 'Romans 10:9-10',
    'Ephesians 2:8-9', 'John 14:6', 'Acts 4:12', '1 Corinthians 15:3-6',
    'Isaiah 53:4-6', 'John 5:24', 'Luke 19:10', 'Mark 1:15',
    'Acts 3:19-21', 'Acts 17:30-31', '2 Peter 3:9', 'Isaiah 41:10',
    'Joshua 1:9', 'Psalm 23:1-3', 'Psalm 46:1-3', 'Matthew 11:28-30',
    'Philippians 4:6-7', 'Isaiah 40:30-31', 'Lamentations 3:22-23', 'Psalm 34:17-18',
    'Psalm 121:1-2', 'Exodus 14:13-14', 'Revelation 21:4-5', 'Revelation 3:20',
    'Revelation 22:17', 'Revelation 1:8', 'Proverbs 3:5-6', 'Proverbs 9:10',
    'Proverbs 4:7', 'James 1:5', '1 John 4:1', '1 Thessalonians 5:21-22',
    'Hebrews 4:12', 'Psalm 119:105', 'Genesis 1:1-3', 'Psalm 19:1-2',
    'John 1:1-3', 'Deuteronomy 6:4-5', 'Micah 6:8', 'John 11:25-26',
    'John 8:31-32', '2 Corinthians 5:17', 'Psalm 51:10', 'Matthew 28:19-20',
    'Psalm 37:5', 'Psalm 23:4', 'Psalm 27:1', 'Psalm 34:8',
    'Psalm 37:4', 'Psalm 46:10', 'Psalm 55:22', 'Psalm 56:3',
    'Psalm 62:1-2', 'Psalm 91:1-2', 'Psalm 100:4-5', 'Psalm 103:1-5',
    'Psalm 118:24', 'Psalm 119:11', 'Psalm 127:1', 'Psalm 133:1',
    'Psalm 139:14', 'Psalm 145:8-9', 'Psalm 147:3', 'Numbers 6:24-26',
    'Deuteronomy 31:6', 'Deuteronomy 31:8', 'Joshua 1:8', '1 Samuel 16:7',
    'Nehemiah 8:9-10', 'Job 19:25-27', 'Ecclesiastes 3:1-8', 'Proverbs 16:3',
    'Proverbs 17:17', 'Proverbs 18:24', 'Proverbs 22:6', 'Proverbs 27:17',
    'Isaiah 26:3', 'Isaiah 43:2', 'Jeremiah 29:11', 'Jeremiah 33:3',
    'Nahum 1:7', 'Habakkuk 3:19', 'Zephaniah 3:17', 'Matthew 5:9',
    'Matthew 5:14-16', 'Matthew 5:44-45', 'Matthew 6:33', 'Matthew 7:7-8',
    'Matthew 19:26', 'Matthew 22:37-39', 'Mark 10:27', 'Mark 11:24',
    'Luke 6:31', 'Luke 1:37', 'John 1:12-13', 'John 3:3',
    'John 6:35', 'John 8:12', 'John 10:10', 'John 10:27-28',
    'John 13:34-35', 'John 14:1-2', 'John 14:27', 'John 15:5',
    'John 15:13', 'John 16:33', 'Acts 1:8', 'Acts 2:20-21',
    'Acts 16:30-31', 'Acts 20:35', 'Romans 1:16', 'Romans 5:1-2',
    'Romans 8:1', 'Romans 8:28', 'Romans 8:31', 'Romans 8:38-39',
    'Romans 10:13', 'Romans 12:1-2', 'Romans 12:12-13', 'Romans 15:13',
    '1 Corinthians 2:9', '1 Corinthians 10:13', '1 Corinthians 13:4-7', '1 Corinthians 13:13',
    '1 Corinthians 15:57-58', '1 Corinthians 16:14', '2 Corinthians 5:7-8', '2 Corinthians 9:7',
    '2 Corinthians 12:8-9', 'Galatians 2:20', 'Galatians 5:22-23', 'Galatians 6:9',
    'Ephesians 2:10', 'Ephesians 3:20-21', 'Ephesians 4:32', 'Ephesians 6:10-11',
    'Philippians 1:6-7', 'Philippians 4:4', 'Philippians 4:8', 'Philippians 4:13',
    'Philippians 4:19', 'Colossians 3:23-24', '1 Thessalonians 5:16-18', '2 Timothy 1:7',
    '2 Timothy 3:16-17', 'Hebrews 4:16', 'Hebrews 11:1', 'Hebrews 11:6',
    'Hebrews 13:5', 'Hebrews 13:8', 'James 1:17', 'James 4:7-8',
    '1 Peter 5:7', '1 Peter 2:9-10', '1 Peter 3:15-16', '1 John 1:9',
    '1 John 3:1', '1 John 4:7-8', '1 John 4:18-19', 'Jude 1:24-25',
    '2 John 1:3', '1 Thessalonians 5:23', '1 Timothy 1:2', '2 Timothy 1:2',
    'Titus 1:4', '1 Peter 1:3-5', '2 Corinthians 13:14', '2 Thessalonians 2:16-17',
    'Colossians 1:2', 'Ephesians 1:3-6', 'Luke 10:26-27', 'Romans 1:7',
    '1 Chronicles 22:19', '1 Corinthians 1:3', '1 Kings 8:22-24', '2 Chronicles 6:14-15',
    'Acts 20:24', 'Daniel 9:4-6', 'Deuteronomy 7:9-10', 'Galatians 1:3-5',
    'Hebrews 13:20-21', 'Mark 12:30', 'Nehemiah 1:5-6', 'Philemon 1:3',
    'Philippians 1:2', 'Psalm 69:13', 'Revelation 12:10', '2 Kings 19:15',
    '2 Peter 1:2-4', 'Exodus 10:17', 'Ezra 6:22', 'Genesis 24:26-27',
    'Habakkuk 3:3', 'Isaiah 12:2', 'James 2:1', 'Jeremiah 4:2',
    'Joshua 22:5', 'Matthew 3:16-17', '1 John 4:2-3', '1 Samuel 15:29-30',
    '2 Samuel 22:47', 'Amos 7:1-2', 'Ecclesiastes 1:13', 'Ezekiel 14:14',
    'Hosea 4:1', 'Job 33:26', 'Joel 3:16', 'John 1:17',
    'Jonah 2:7', 'Judges 16:28', 'Leviticus 4:30-31', 'Malachi 2:2',
    'Numbers 15:28', 'Proverbs 11:12', 'Zechariah 10:6', 'Esther 9:29-31',
    'Haggai 1:14-15', 'Lamentations 1:18', 'Micah 1:2', 'Ruth 2:12',
    'Zephaniah 1:4-6', '3 John 1:1', 'Nahum 1:14', 'Obadiah 1:21',
    'Song of Solomon 1:7', '1 Peter 5:10', '1 Thessalonians 1:3-4', 'Ephesians 6:23',
    'Romans 15:30-32', '2 Corinthians 1:2', '2 Corinthians 4:6', '2 Thessalonians 1:2',
    'Colossians 3:16', 'Romans 14:17', 'Romans 16:20', 'Romans 5:21',
    '1 Chronicles 16:35', '1 Corinthians 12:3', '1 Corinthians 4:5', '1 Kings 10:9',
    '1 Peter 2:5', '1 Thessalonians 2:19', '1 Thessalonians 3:13', '2 Chronicles 15:8-13',
    '2 Chronicles 7:3', '2 Chronicles 9:8', '2 Corinthians 11:31', '2 Peter 3:18',
    '2 Thessalonians 3:5', '2 Timothy 2:22', '2 Timothy 3:15', '2 Timothy 4:22',
    'Acts 10:36-38', 'Acts 15:11', 'Acts 26:18', 'Acts 28:31',
    'Acts 7:54-56', 'Acts 8:22', 'Daniel 2:37', 'Deuteronomy 10:12-13',
    'Deuteronomy 11:12-14', 'Deuteronomy 13:3', 'Deuteronomy 30:6', 'Galatians 3:14',
    'Galatians 6:18', 'Hebrews 10:29', 'Isaiah 30:15', 'Isaiah 61:3',
    'James 5:15', 'Jeremiah 42:20', 'Joshua 24:19', 'Luke 19:38',
    'Philippians 2:11', 'Philippians 3:3', 'Psalm 18:2', 'Psalm 20:6',
    'Psalm 24:5', 'Psalm 28:7', 'Psalm 30:12', 'Psalm 31:5',
    'Psalm 40:10', 'Psalm 42:4', 'Psalm 62:7', 'Psalm 64:10',
    'Revelation 19:1-2', 'Romans 10:6-7', 'Romans 3:22-26', 'Titus 2:13-14',
    '1 Chronicles 28:2-3', '1 Chronicles 29:20', '1 Corinthians 14:25', '1 Corinthians 16:23',
    '1 Corinthians 5:4-5', '1 Corinthians 6:11', '1 Corinthians 8:6', '1 John 5:1',
    '1 Kings 11:2', '1 Kings 17:17-21', '1 Peter 4:14', '1 Samuel 2:1',
    '1 Samuel 25:28', '1 Thessalonians 4:16-17', '1 Timothy 5:21', '1 Timothy 6:11',
    '2 Chronicles 1:1', '2 Chronicles 13:5', '2 Chronicles 20:6', '2 Chronicles 29:10',
    '2 Chronicles 30:27', '2 Chronicles 33:13', '2 Chronicles 34:31', '2 Chronicles 36:23',
    '2 Corinthians 3:3', '2 Corinthians 8:9', '2 Kings 17:14-16', '2 Kings 18:22',
    '2 Samuel 7:27', 'Acts 11:23', 'Acts 14:22', 'Acts 16:14',
    'Acts 2:36', 'Colossians 2:5', 'Daniel 10:19', 'Daniel 4:18',
    'Daniel 5:14', 'Deuteronomy 12:15', 'Deuteronomy 15:10', 'Deuteronomy 2:30',
    'Deuteronomy 21:8', 'Deuteronomy 23:5', 'Deuteronomy 24:13', 'Deuteronomy 26:16',
    'Deuteronomy 28:47-48', 'Deuteronomy 4:29', 'Deuteronomy 9:26', 'Ecclesiastes 2:24',
    'Ecclesiastes 9:1', 'Ephesians 2:12-13', 'Ephesians 3:11-12', 'Ephesians 5:20-21',
    'Exodus 15:13', 'Exodus 35:20-21', 'Ezekiel 16:8', 'Ezekiel 24:25-26',
    'Ezekiel 25:6-7', 'Ezekiel 3:12', 'Ezekiel 32:8', 'Ezekiel 36:5',
    'Ezekiel 39:25-26', 'Ezra 1:2', 'Ezra 7:27-28', 'Galatians 2:21',
    'Galatians 5:5', 'Genesis 50:17', 'Hebrews 12:2', 'Hebrews 2:9',
    'Hebrews 3:1-2', 'Hebrews 8:10-11', 'Hebrews 9:24-26', 'Isaiah 33:6',
    'Isaiah 35:2', 'Isaiah 36:7', 'Isaiah 37:16', 'Isaiah 42:6-7',
    'Isaiah 45:8', 'Isaiah 48:17', 'Isaiah 49:13', 'Isaiah 5:16',
    'Isaiah 50:10', 'Isaiah 52:10', 'Isaiah 54:5', 'Isaiah 55:7',
    'Isaiah 59:19', 'Isaiah 60:19', 'James 1:1', 'Jeremiah 13:16',
    'Jeremiah 14:13', 'Jeremiah 15:16', 'Jeremiah 17:7', 'Jeremiah 22:8-9',
    'Jeremiah 3:23', 'Jeremiah 31:33', 'Jeremiah 9:24', 'Job 36:5',
    'John 17:3', 'John 3:5', 'John 4:24', 'Joshua 2:11',
    'Joshua 23:11', 'Joshua 7:19', 'Luke 1:68-75', 'Luke 2:40',
    'Luke 4:8', 'Mark 1:1-2', 'Mark 10:24', 'Mark 11:25',
    'Mark 2:5', 'Mark 3:28-30', 'Matthew 18:35', 'Matthew 26:63',
    'Matthew 4:10', 'Matthew 5:3', 'Matthew 9:2', 'Nehemiah 8:6',
    'Numbers 30:5', 'Philippians 4:23', 'Proverbs 19:8', 'Psalm 10:3',
    'Psalm 104:1', 'Psalm 105:3', 'Psalm 106:47', 'Psalm 108:1',
    'Psalm 11:5', 'Psalm 112:1', 'Psalm 115:1', 'Psalm 13:5',
    'Psalm 138:2', 'Psalm 140:7', 'Psalm 141:8', 'Psalm 143:1',
    'Psalm 145:21', 'Psalm 148:13', 'Psalm 19:14', 'Psalm 21:1',
    'Psalm 25:10', 'Psalm 29:11', 'Psalm 32:11', 'Psalm 33:5',
    'Psalm 34:22', 'Psalm 35:9', 'Psalm 36:5', 'Psalm 4:1',
    'Psalm 43:5', 'Psalm 57:3', 'Psalm 66:20', 'Psalm 68:32-33',
    'Psalm 71:5', 'Psalm 84:2', 'Psalm 85:10', 'Psalm 86:12',
    'Psalm 89:5', 'Psalm 98:3', 'Psalm 99:9', 'Revelation 1:5-6',
    'Revelation 11:15', 'Revelation 14:7', 'Revelation 20:6', 'Revelation 21:9-13',
    'Revelation 22:21', 'Revelation 5:12', 'Revelation 7:12', 'Romans 2:16',
    'Romans 6:11', 'Romans 7:25', 'Titus 3:5-7', 'Zechariah 12:5',
    'Zechariah 8:17', '1 Chronicles 11:13-14', '1 Chronicles 13:14', '1 Chronicles 15:25-26',
    '1 Chronicles 17:25', '1 Chronicles 21:26', '1 Chronicles 23:13', '1 Corinthians 15:31',
    '1 Corinthians 2:5', '1 Corinthians 7:25', '1 Corinthians 9:1', '1 John 1:7',
    '1 John 2:1-2', '1 John 3:21', '1 Kings 15:2-3', '1 Kings 18:37',
    '1 Kings 20:35', '1 Kings 22:53', '1 Kings 3:15', '1 Kings 4:29',
    '1 Kings 5:12', '1 Kings 9:3', '1 Peter 3:5-6', '1 Samuel 1:9-10',
    '1 Samuel 10:18-19', '1 Samuel 12:24', '1 Samuel 13:13', '1 Samuel 14:45',
    '1 Samuel 16:16', '1 Samuel 18:3', '1 Samuel 20:3', '1 Samuel 26:23',
    '1 Samuel 28:17-18', '1 Samuel 3:16-17', '1 Samuel 30:6', '1 Samuel 4:4',
    '1 Samuel 6:20', '1 Timothy 2:5-6', '1 Timothy 3:13', '1 Timothy 4:6',
    '2 Chronicles 11:16', '2 Chronicles 12:1', '2 Chronicles 18:15-16', '2 Chronicles 19:8-9',
    '2 Chronicles 21:7', '2 Chronicles 23:3', '2 Chronicles 26:16', '2 Chronicles 31:20',
    '2 Chronicles 35:3-4', '2 Chronicles 5:14', '2 Corinthians 12:19', '2 Corinthians 2:15-16',
    '2 Corinthians 5:18-19', '2 Corinthians 6:7-10', '2 Corinthians 7:1', '2 Corinthians 9:14',
    '2 Kings 14:27', '2 Kings 2:6', '2 Kings 20:19', '2 Kings 23:21',
    '2 Kings 5:17', '2 Kings 7:19', '2 Peter 2:5-10', '2 Samuel 14:20',
    '2 Samuel 20:19', '2 Samuel 23:5', '2 Samuel 24:3', '2 Samuel 3:21',
    '2 Samuel 4:9-11', '2 Samuel 6:18', 'Acts 1:22-25', 'Acts 12:23',
    'Acts 17:24-28', 'Acts 18:5', 'Acts 19:13', 'Acts 21:13',
    'Acts 3:26', 'Acts 4:33', 'Acts 5:31', 'Acts 9:17',
    'Amos 2:14-15', 'Amos 3:11', 'Amos 5:15', 'Amos 9:8',
    'Colossians 4:7-9', 'Daniel 11:28', 'Deuteronomy 1:10', 'Deuteronomy 14:2',
    'Deuteronomy 16:17', 'Deuteronomy 19:14', 'Deuteronomy 25:16', 'Deuteronomy 27:7',
    'Deuteronomy 29:12-13', 'Deuteronomy 3:21', 'Deuteronomy 31:26', 'Deuteronomy 32:15',
    'Deuteronomy 33:13-16', 'Deuteronomy 34:9', 'Deuteronomy 5:2', 'Deuteronomy 6:24-25',
    'Deuteronomy 8:5', 'Ecclesiastes 3:17', 'Ecclesiastes 5:20', 'Ephesians 4:30',
    'Exodus 20:11', 'Exodus 23:25', 'Exodus 28:29', 'Exodus 31:3-5',
    'Exodus 32:32', 'Exodus 34:14-16', 'Exodus 36:2-3', 'Exodus 5:2-3',
    'Exodus 8:19', 'Ezekiel 10:19', 'Ezekiel 11:21', 'Ezekiel 13:16',
    'Ezekiel 17:19', 'Ezekiel 2:4', 'Ezekiel 20:39', 'Ezekiel 22:12',
    'Ezekiel 23:22-23', 'Ezekiel 28:6-7', 'Ezekiel 31:10-11', 'Ezekiel 34:2',
    'Ezekiel 4:14', 'Ezekiel 43:5', 'Ezekiel 44:9', 'Ezekiel 45:15',
    'Ezra 10:3', 'Ezra 3:10-11', 'Ezra 8:28', 'Ezra 9:15',
    'Galatians 4:6', 'Genesis 1:17-18', 'Genesis 14:18-20', 'Genesis 2:4-5',
    'Genesis 26:24', 'Genesis 27:4', 'Genesis 28:21-22', 'Genesis 30:27',
    'Genesis 33:11', 'Genesis 34:3', 'Genesis 4:13', 'Genesis 47:23-25',
    'Genesis 48:9', 'Genesis 49:24-26', 'Genesis 9:24-26', 'Habakkuk 1:12',
    'Haggai 2:9', 'Hebrews 1:8', 'Hebrews 11:33-34', 'Hebrews 4:14',
    'Hebrews 6:4-6', 'Hosea 1:7', 'Hosea 10:12', 'Hosea 11:12',
    'Hosea 3:1', 'Hosea 5:4', 'Hosea 9:1', 'Isaiah 10:19-20',
    'Isaiah 11:2-4', 'Isaiah 14:13-14', 'Isaiah 16:5', 'Isaiah 17:3',
    'Isaiah 23:11', 'Isaiah 26:4-5', 'Isaiah 27:11-13', 'Isaiah 29:19',
    'Isaiah 31:1', 'Isaiah 32:6', 'Isaiah 38:18', 'Isaiah 39:8',
    'Isaiah 41:14', 'Isaiah 43:3', 'Isaiah 44:6', 'Isaiah 46:13',
    'Isaiah 47:4', 'Isaiah 51:5', 'Isaiah 56:1', 'Isaiah 57:1',
    'Isaiah 6:3', 'Isaiah 62:3', 'Isaiah 63:9', 'Isaiah 65:14',
    'Isaiah 66:12', 'Isaiah 9:7', 'James 3:14', 'Jeremiah 10:10',
    'Jeremiah 11:3-5', 'Jeremiah 16:11-13', 'Jeremiah 18:23', 'Jeremiah 20:13',
    'Jeremiah 23:6', 'Jeremiah 24:7', 'Jeremiah 29:7', 'Jeremiah 33:25-26',
    'Jeremiah 34:13-14', 'Jeremiah 37:3', 'Jeremiah 38:17-18', 'Jeremiah 43:12',
    'Jeremiah 44:7-8', 'Jeremiah 46:25-26', 'Jeremiah 5:24', 'Jeremiah 50:40',
    'Jeremiah 51:10', 'Jeremiah 7:28', 'Job 1:8', 'Job 12:13',
    'Job 27:8', 'Job 29:13', 'Joel 2:14', 'John 11:40',
    'John 12:43', 'John 20:31', 'John 21:20', 'John 7:39',
    'John 8:42', 'Jonah 4:6', 'Joshua 14:8', 'Judges 10:15-16',
    'Judges 5:9', 'Lamentations 3:18-19', 'Leviticus 10:17', 'Leviticus 11:45',
    'Leviticus 16:2', 'Leviticus 19:31', 'Leviticus 20:7', 'Leviticus 21:8',
    'Leviticus 22:3', 'Leviticus 23:27', 'Leviticus 26:45', 'Leviticus 27:28',
    'Leviticus 5:15-16', 'Leviticus 6:7', 'Leviticus 7:20', 'Leviticus 9:23',
    'Luke 11:13', 'Luke 12:10', 'Luke 14:15', 'Luke 16:11',
    'Luke 18:42', 'Luke 22:32', 'Luke 23:41-42', 'Luke 3:21-22',
    'Luke 5:20', 'Luke 6:19-20', 'Luke 7:47-50', 'Luke 9:60',
    'Malachi 1:9', 'Malachi 3:12', 'Mark 14:60-61', 'Mark 15:43',
    'Mark 16:19', 'Matthew 1:18', 'Matthew 11:25', 'Matthew 12:28',
    'Matthew 13:44', 'Matthew 14:32-33', 'Matthew 16:17', 'Matthew 19:14',
    'Matthew 20:31', 'Matthew 21:31', 'Matthew 25:23', 'Matthew 6:14-15',
    'Matthew 7:21', 'Micah 5:3-4', 'Micah 7:7', 'Nehemiah 2:4',
    'Numbers 10:9', 'Numbers 11:29', 'Numbers 14:19', 'Numbers 18:17',
    'Numbers 21:5', 'Numbers 27:16-17', 'Proverbs 10:21', 'Proverbs 12:20',
    'Proverbs 14:10', 'Proverbs 15:29', 'Proverbs 16:13', 'Proverbs 2:10-17',
    'Proverbs 22:11', 'Proverbs 28:25', 'Proverbs 3:12', 'Psalm 1:6',
    'Psalm 100:1', 'Psalm 103:19', 'Psalm 109:26-27', 'Psalm 111:1',
    'Psalm 113:4', 'Psalm 116:5', 'Psalm 117:2', 'Psalm 118:14',
    'Psalm 119:81', 'Psalm 12:1', 'Psalm 122:6', 'Psalm 123:2',
    'Psalm 130:5', 'Psalm 134:3', 'Psalm 135:21', 'Psalm 136:26',
    'Psalm 14:2', 'Psalm 142:7', 'Psalm 144:1-2', 'Psalm 146:1',
    'Psalm 15:2', 'Psalm 150:1', 'Psalm 16:9', 'Psalm 27:14',
    'Psalm 3:8', 'Psalm 39:12', 'Psalm 41:13', 'Psalm 45:2',
    'Psalm 46:11', 'Psalm 48:10', 'Psalm 49:18', 'Psalm 5:12',
    'Psalm 50:6', 'Psalm 51:12', 'Psalm 52:8', 'Psalm 54:4',
    'Psalm 56:10', 'Psalm 59:17', 'Psalm 61:7', 'Psalm 63:5-6',
    'Psalm 65:5-7', 'Psalm 7:17', 'Psalm 70:4', 'Psalm 72:18',
    'Psalm 73:27-28', 'Psalm 78:22-24', 'Psalm 79:9', 'Psalm 8:1',
    'Psalm 80:19', 'Psalm 81:1', 'Psalm 88:1-3', 'Psalm 9:1',
    'Psalm 94:22', 'Psalm 96:5', 'Psalm 97:11', 'Revelation 15:4',
    'Revelation 16:7', 'Revelation 17:17', 'Revelation 18:20', 'Romans 12:3',
    'Romans 13:14', 'Romans 4:7', 'Romans 8:2', 'Romans 9:1-2',
    'Ruth 4:14', 'Zechariah 11:5', 'Zechariah 6:5', 'Zechariah 7:2-3',
    'Zechariah 9:14', 'Zephaniah 2:11', 'Zephaniah 3:2', '1 Chronicles 10:14',
    '1 Chronicles 12:23', '1 Chronicles 14:2', '1 Chronicles 19:13', '1 Chronicles 24:19',
    '1 Chronicles 25:3', '1 Chronicles 26:5', '1 Chronicles 27:23', '1 Chronicles 6:49',
    '1 Chronicles 9:26', '1 Corinthians 10:31', '1 Corinthians 11:13', '1 Corinthians 3:11',
    '1 Kings 12:26-27', '1 Kings 13:5', '1 Kings 14:7-10', '1 Kings 16:33',
    '1 Kings 2:6', '1 Kings 21:7', '1 Kings 6:19', '1 Samuel 11:6',
    '1 Samuel 17:45', '1 Samuel 19:9', '1 Samuel 22:3', '1 Samuel 23:21',
    '1 Samuel 29:7', '1 Samuel 5:8', '1 Samuel 7:5', '1 Samuel 8:6',
    '2 Chronicles 10:15', '2 Chronicles 14:2-4', '2 Chronicles 16:7', '2 Chronicles 17:4',
    '2 Chronicles 2:1', '2 Chronicles 22:7', '2 Chronicles 24:17-18', '2 Chronicles 25:1-2',
    '2 Chronicles 27:6', '2 Chronicles 28:25', '2 Chronicles 32:16', '2 Corinthians 10:16-17',
    '2 Kings 1:12', '2 Kings 11:17', '2 Kings 13:23', '2 Kings 16:2',
    '2 Kings 21:19-22', '2 Kings 22:14-17', '2 Kings 3:18', '2 Kings 6:10'
  ];
begin
  if auth.uid() is null then
    return jsonb_build_object('paid', false, 'reason', 'guest');
  end if;
  if p_index is null or p_index < 0 or p_index >= cardinality(v_cites) then
    return jsonb_build_object('paid', false, 'reason', 'index');
  end if;

  select * into v_me from public.deez_me();
  perform pg_advisory_xact_lock(hashtext('scripture:' || v_me.me_id::text));

  v_day := (timezone('UTC', now()))::date;
  v_cite := v_cites[p_index + 1];

  if exists (
    select 1 from public.scripture_copies
    where user_id = v_me.me_id and day = v_day and scripture_index = p_index
  ) then
    return jsonb_build_object('paid', false, 'reason', 'repeat');
  end if;

  select count(*) into v_count
  from public.scripture_copies
  where user_id = v_me.me_id and day = v_day;

  if v_count >= 50 then
    return jsonb_build_object('paid', false, 'reason', 'limit');
  end if;

  v_copy := v_count + 1;
  v_cents := v_copy * public.scripture_gem_multiplier(v_me.me_balance);
  if v_me.me_balance + v_cents > 9007199254740991 then
    return jsonb_build_object('paid', false, 'reason', 'full');
  end if;

  insert into public.scripture_copies (user_id, day, scripture_index, copy_number, cents)
  values (v_me.me_id, v_day, p_index, v_copy, v_cents);

  update public.profiles
  set balance_cents = balance_cents + v_cents
  where user_id = v_me.me_id
  returning balance_cents into v_balance;

  v_stamp := left(btrim(coalesce(p_timestamp_str, '')), 80);
  if v_stamp = '' then
    v_stamp := to_char(timezone('UTC', now()), 'DD Mon YYYY, HH12:MI am "UTC"');
  end if;
  v_id := 'TXN-' || to_char(clock_timestamp(), 'HH24MISS') || '-' || lpad((floor(random() * 9000) + 1000)::int::text, 4, '0');

  insert into public.transactions (id, username, date_time, title, category, type, cents_amount, balance_after_cents, recipient_name)
  values (v_id, v_me.me_name, v_stamp, 'Scripture · ' || v_cite, 'Credit', 'CREDIT', v_cents, v_balance, v_me.me_name);

  return jsonb_build_object('paid', true, 'cents', v_cents, 'balance', v_balance, 'copy', v_copy, 'cite', v_cite);
end;
$$;

revoke all on function public.claim_scripture_copy(integer, text) from public, anon;
grant execute on function public.claim_scripture_copy(integer, text) to authenticated;

-- The verses this member already claimed today, so the bar can mark the one on screen.
create or replace function public.scripture_claims_today()
returns integer[]
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(array_agg(c.scripture_index order by c.scripture_index), '{}'::integer[])
  from public.scripture_copies c
  where c.user_id = auth.uid()
    and c.day = (timezone('UTC', now()))::date;
$$;

revoke all on function public.scripture_claims_today() from public, anon;
grant execute on function public.scripture_claims_today() to authenticated;

notify pgrst, 'reload schema';
