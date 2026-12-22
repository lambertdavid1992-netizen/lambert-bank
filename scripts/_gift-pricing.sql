create or replace function public.deez_gift(p_id text, out gift_name text, out gift_cents integer)
language sql
immutable
as $$
  select g.name, g.cents
  from (values
    ('wink', 'Wink', 25), ('sun', 'Sun', 50), ('kiss', 'Kiss', 75), ('rose', 'Rose', 100),
    ('heart', 'Heart', 150), ('star', 'Star', 200), ('coffee', 'Coffee', 250), ('fire', 'Fire', 300),
    ('cake', 'Cake', 400), ('cat', 'Cat', 500), ('chocolate', 'Chocolate', 600),
    ('sausagedog', 'Doggy', 700), ('cookie', 'Cookie', 800),
    ('icecream', 'Ice Cream', 1000), ('donut', 'Donut', 1200), ('pizza', 'Pizza', 1500),
    ('rooster', 'Rooster', 2000), ('teddy', 'Teddy', 2500), ('balloon', 'Balloon', 3000), ('bouquet', 'Bouquet', 4000),
    ('perfume', 'Perfume', 5000), ('champagne', 'Champagne', 7500), ('watch', 'Watch', 10000), ('headphones', 'Headphones', 15000),
    ('crown', 'Crown', 20000), ('diamond', 'Diamond', 25000), ('ring', 'Ring', 30000), ('lipstick', 'Lipstick', 40000),
    ('heels', 'Heels', 50000), ('guitar', 'Guitar', 75000), ('lonewolf', 'Lone Wolf', 100000),
    ('camera', 'Camera', 125000), ('bicycle', 'Bicycle', 150000), ('motorcycle', 'Motorcycle', 200000), ('car', 'Car', 250000),
    ('sportscar', 'Sports Car', 300000), ('yacht', 'Yacht', 350000), ('helicopter', 'Helicopter', 400000), ('jet', 'Jet', 450000),
    ('rocket', 'Rocket', 500000), ('island', 'Island', 550000), ('castle', 'Castle', 600000), ('palace', 'Palace', 650000),
    ('trophy', 'Trophy', 700000), ('gold', 'Gold', 750000), ('treasure', 'Treasure', 800000), ('lion', 'Lion', 850000),
    ('unicorn', 'Unicorn', 900000), ('dragon', 'Dragon', 950000), ('galaxy', 'Galaxy', 975000), ('planet', 'Planet', 1000000),
    ('comet', 'Comet', 1500000), ('fortune', 'Fortune', 2000000),
    ('nuke', 'Nuke', 10000000), ('supernova', 'Supernova', 50000000), ('bodybag', 'Bodybag', 100000000),
    ('elon', 'Elon', 1000000000)
  ) as g(id, name, cents)
  where g.id = p_id;
$$;

select * from public.deez_gift('sausagedog');
select * from public.deez_gift('lonewolf');
select * from public.deez_gift('camera');
select * from public.deez_gift('fortune');
select * from public.deez_gift('elon');
