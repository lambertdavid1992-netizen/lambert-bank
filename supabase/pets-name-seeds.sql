-- One million pet names built from short word lists, such as "Mr. Ashford" and "Kenji Yamakawa".
-- Each member keeps only a seed and a position, which walk the whole list in their own
-- shuffled order without repeats. Needs pets-nicknames.sql. Safe to run again.

begin;

create table if not exists public.pet_name_seeds (
  username text primary key references public.profiles (username) on delete cascade on update cascade,
  seed bigint not null,
  pos integer not null default 0
);
alter table public.pet_name_seeds enable row level security;
revoke all on table public.pet_name_seeds from public, anon, authenticated;

create or replace function public.deez_pet_name_seed()
returns bigint
language sql
volatile
set search_path = ''
as $$
  select ('x' || left(replace(gen_random_uuid()::text, '-', ''), 8))::bit(32)::bigint;
$$;

-- A keyed shuffle of 0..999999: every seed gives its own order and every number appears once.
create or replace function public.deez_pet_name_slot(p_seed bigint, p_pos integer)
returns integer
language plpgsql
immutable
set search_path = ''
as $$
declare
  x bigint := p_pos;
  l bigint;
  r bigint;
  t bigint;
  k bigint;
begin
  loop
    l := x >> 10;
    r := x & 1023;
    for i in 1..6 loop
      k := (r * 654435761 + p_seed + i * 40503) & 2147483647;
      k := ((k # (k >> 15)) * 1246822519) & 2147483647;
      k := ((k # (k >> 13)) * 1266489917) & 2147483647;
      t := l # ((k # (k >> 16)) & 1023);
      l := r;
      r := t;
    end loop;
    x := (l << 10) | r;
    exit when x < 1000000;
  end loop;
  return x::integer;
end $$;

create or replace function public.deez_pet_name_at(p_slot integer)
returns text
language sql
immutable
set search_path = ''
as $$
  -- Four styles of 250,000 names: formal, Japanese, Native American inspired, Norse and Celtic.
  select case p_slot / 250000
    when 0 then (array['Mr.','Mrs.','Ms.','Miss','Dr.','Prof.','Sir','Lord','Lady','Dame','Baron','Duke','Earl','Major','Capt.','Sgt.','Rev.','Judge','Madam','Teddy','Henry','Oliver','Arthur','George','Albert','Walter','Harold','Edward','Alfred','Archie','Percy','Felix','Oscar','James','John','Jack','Harry','Thomas','Robert','Peter','Paul','Frank','Fred','Billy','Tommy','Sam','Ben','Max','Leo','Adam','Daniel','Simon','Victor','Gordon','Reggie','Colin','Alice','Edith','Agnes','Mabel','Hazel','Ethel','Clara','Grace','Rose','Ruby','Daisy','Ivy','Lily','Lucy','Molly','Betty','Peggy','Maggie','Annie','Emma','Helen','Mary','Jane','Kate','Sarah','Laura','Julia','Diana','Audrey','Vera','Iris','June','May','Ada','Eve','Amy','Mia','Zoe','Nina','Fiona','Wendy','Holly','Penny','Polly'])[(p_slot % 250000) / 2500 + 1] || ' '
      || (array['Ash','Brad','Buck','Burn','Clay','Corn','Cran','Dale','Dun','East','Elm','Fair','Fern','Fox','Glen','Gold','Grey','Hart','Hay','High','Hill','Holm','Kent','Lang','Lind','Long','Low','Mill','Moor','New','Nor','Oak','Old','Park','Pen','Rad','Red','Rich','Rock','Rose','Sand','Shaw','Shel','Stan','Wal','West','Whit','Win','Wood','Wych'])[(p_slot % 2500) / 50 + 1]
      || (array['ford','ton','ley','wood','well','field','worth','by','ham','more','man','son','wick','bury','dale','den','hill','land','lock','low','mere','mont','port','ridge','shaw','stead','stock','way','wyn','brook','croft','gate','grave','grove','holm','hurst','lake','moor','ney','stow','thorp','ville','ward','win','cliff','cote','comb','don','fall','hall'])[p_slot % 50 + 1]
    when 1 then (array['Akira','Hiro','Kenji','Koji','Ken','Ryu','Ryo','Ren','Sora','Kaito','Daiki','Haru','Haruto','Yuto','Yuki','Shin','Sho','Jun','Jin','Gen','Isamu','Jiro','Ichiro','Saburo','Taro','Goro','Shiro','Jubei','Kojiro','Heizo','Heiji','Hanzo','Izo','Juzo','Katsu','Kei','Keiji','Kenta','Masao','Minoru','Naoki','Naoto','Osamu','Rikuto','Riku','Ryuji','Ryota','Satoru','Seiji','Shige','Shingo','Shota','Susumu','Taiga','Taiyo','Takumi','Takeo','Tetsu','Toshi','Yamato','Yasuo','Yoji','Yosuke','Yuji','Yuma','Zen','Zenji','Genji','Hideki','Kanbei','Kojuro','Nobuo','Tadao','Toru','Wataru','Aiko','Akane','Aoi','Asuka','Ayame','Chiyo','Emi','Fumi','Hana','Haruka','Hina','Hotaru','Kaede','Kiku','Koharu','Mai','Maki','Mei','Midori','Mika','Mio','Nami','Nao','Rin','Saki'])[(p_slot % 250000) / 2500 + 1] || ' '
      || (array['Yama','Seta','Kawa','Naka','Taka','Fuji','Ishi','Mori','Kuro','Kita','Miya','Hara','Haya','Iwa','Kana','Kiri','Kuma','Mura','Naga','Oka','Saka','Sasa','Sugi','Take','Tama','Tera','Ume','Waka','Asa','Hana','Hira','Ike','Ina','Kado','Kage','Kaze','Kiyo','Koma','Masa','Mizu','Naru','Sawa','Sumi','Tani','Toku','Tomo','Toyo','Uchi','Ura','Yasu'])[(p_slot % 2500) / 50 + 1]
      || (array['moto','kawa','yama','naka','mura','shima','shita','guchi','saki','zaki','hara','bara','wara','tani','dani','gawa','ta','da','no','ki','be','oka','saka','zaka','mori','kura','gura','hata','bata','jima','uchi','tsuka','zuka','seki','zeki','matsu','naga','michi','mine','hama','taira','dera','tera','kabe','gaki','sako','kuchi','kado','gado','kane'])[p_slot % 50 + 1]
    when 2 then (array['Winona','Chaska','Mato','Waya','Dakota','Takoda','Kiona','Tala','Wambli','Tate','Luta','Nodin','Paytah','Sahale','Tokala','Ahanu','Adsila','Inola','Salali','Tsula','Wesa','Ayita','Kimi','Leotie','Nita','Olathe','Winema','Enapay','Kangee','Hototo','Mapiya','Shappa','Migina','Donoma','Halona','Hinto','Honovi','Kele','Lansa','Tuwa','Tiva','Soyala','Poloma','Pakuna','Tadi','Taima','Nadie','Lomasi','Magena','Chenoa'])[(p_slot % 250000) / 5000 + 1] || ' '
      || (array['Red','Grey','White','Black','Blue','Green','Gold','Brown','Iron','Flint','Stone','Rock','Cedar','Pine','Oak','Ash','Elm','Birch','Maple','Sage','Grass','Reed','Corn','Sun','Moon','Star','Sky','Cloud','Rain','Snow','Storm','Wind','Fire','Smoke','Ember','Frost','Ice','Mist','Dawn','Dusk','Night','River','Lake','Creek','Brook','Sand','Clay','Hill','Mesa','Cliff','Cave','Plain','Grove','High','Long','Tall','Lone','Two','Many','Swift','Quiet','Calm','Wild','Clear','Deep','Still','Young','Old','Fleet','Keen','True','Kind','Noble','Hardy','Quick','North','South','East','West','Rainy','Sunny','Windy','Misty','Snowy','Aspen','Ridge','Amber','Jade','Opal','Pearl','Ruby','Slate','Ochre','Hazel','Alder','Beech','Holly','Ivy','Fern','Moss'])[(p_slot % 5000) / 50 + 1]
      || (array['bear','wolf','hawk','crow','owl','elk','deer','fawn','doe','buck','stag','pony','mare','foal','colt','fox','lynx','loon','swan','dove','lark','wren','jay','kite','pike','fish','fin','wing','tail','claw','hoof','horn','mane','eye','hand','foot','step','path','road','way','song','call','cry','howl','roar','glow','leaf','root','seed','tree'])[p_slot % 50 + 1]
    when 3 then (array['Bjorn','Erik','Leif','Olaf','Sven','Ulf','Ivar','Gunnar','Harald','Sigurd','Ragnar','Hakon','Knut','Magnus','Arne','Arvid','Einar','Egil','Finn','Halvar','Ingvar','Kjell','Lars','Nils','Odd','Orm','Rolf','Sten','Stig','Tor','Tore','Vidar','Asger','Askel','Brand','Dag','Eirik','Geir','Grim','Hauk','Helgi','Hrolf','Ketil','Ottar','Skarde','Skuli','Snorri','Trygve','Ubbe','Vali','Vemund','Yngvar','Astrid','Ingrid','Sigrid','Hilda','Helga','Gudrun','Thora','Tove','Ylva','Asa','Asta','Bodil','Dagny','Disa','Eira','Frida','Gerda','Groa','Gyda','Hervor','Inga','Kari','Liv','Runa','Saga','Signe','Siv','Thyra','Ulla','Unn','Vigdis','Yrsa','Angus','Fergus','Duncan','Dougal','Ewan','Hamish','Iain','Callum','Connor','Cormac','Declan','Liam','Niall','Rory','Sean','Aidan'])[(p_slot % 250000) / 2500 + 1] || ' '
      || (array['Iron','Rock','Rune','Moss','Gale','Brim','Ice','Snow','Wolf','Bear','Fire','Ash','Oak','Elm','Grey','Red','Gold','Dark','Moon','Sun','Star','Sky','Sea','Salt','Wind','Rain','Mist','Fog','Grim','Bold','Hard','High','Long','Deep','Cold','West','East','Fell','Holm','Berg','Dal','Vik','Lund','Skog','Sten','Ulf','Arn','Orm','Thor','Hall'])[(p_slot % 2500) / 50 + 1]
      || (array['son','sen','beard','axe','sword','blade','spear','hand','arm','fist','foot','leg','eye','brow','tooth','fang','claw','heart','bone','hide','skin','pelt','fur','cloak','coat','mail','helm','horn','wolf','bear','raven','crow','hawk','eagle','elk','boar','stag','horse','steed','hound','wyrm','drake','rider','bane','smith','ward','guard','lord','jarl','king'])[p_slot % 50 + 1]
  end;
$$;

create or replace function public.deez_draw_pet_name(p_username text, p_avoid text default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_seed bigint;
  v_pos integer;
  pick text;
begin
  insert into public.pet_name_seeds (username, seed) values (p_username, public.deez_pet_name_seed())
  on conflict (username) do nothing;
  select s.seed, s.pos into v_seed, v_pos from public.pet_name_seeds s where s.username = p_username for update;

  for tries in 1..50 loop
    if v_pos >= 1000000 then
      v_seed := public.deez_pet_name_seed();
      v_pos := 0;
    end if;
    pick := public.deez_pet_name_at(public.deez_pet_name_slot(v_seed, v_pos));
    v_pos := v_pos + 1;
    exit when lower(pick) is distinct from lower(p_avoid) and not exists (
      select 1 from public.pet_acquisitions a
      where a.username = p_username and a.removed_at is null and lower(a.nickname) = lower(pick)
    );
  end loop;

  update public.pet_name_seeds set seed = v_seed, pos = v_pos where username = p_username;
  return pick;
end $$;

revoke all on function public.deez_pet_name_seed() from public, anon, authenticated;
revoke all on function public.deez_pet_name_slot(bigint, integer) from public, anon, authenticated;
revoke all on function public.deez_pet_name_at(integer) from public, anon, authenticated;
revoke all on function public.deez_draw_pet_name(text, text) from public, anon, authenticated;

drop table if exists public.pet_name_bags;
drop table if exists public.pet_name_words;

commit;

notify pgrst, 'reload schema';
