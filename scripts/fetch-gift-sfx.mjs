import { writeFileSync, mkdirSync } from "fs";
import { resolve } from "path";

const dir = resolve("public/gifts/sfx");
mkdirSync(dir, { recursive: true });

async function mixkit(id, name) {
  const url = `https://assets.mixkit.co/active_storage/sfx/${id}/${id}-preview.mp3`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${name} ${id} ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  writeFileSync(resolve(dir, `${name}.mp3`), buf);
  console.log(`OK ${name} <- ${id} (${buf.length})`);
}

async function freesoundPreview(pageUrl, name) {
  const res = await fetch(pageUrl, { headers: { "User-Agent": "Mozilla/5.0" } });
  const html = await res.text();
  const m = html.match(/https:\/\/cdn\.freesound\.org\/previews\/[^"'\\\s]+-hq\.mp3/)
    || html.match(/https:\/\/cdn\.freesound\.org\/previews\/[^"'\\\s]+\.mp3/);
  if (!m) throw new Error(`no preview ${name}`);
  const audio = await fetch(m[0], { headers: { "User-Agent": "Mozilla/5.0" } });
  if (!audio.ok) throw new Error(`dl ${name} ${audio.status}`);
  const buf = Buffer.from(await audio.arrayBuffer());
  writeFileSync(resolve(dir, `${name}.mp3`), buf);
  console.log(`OK ${name} <- freesound (${buf.length})`);
}

const jobs = [
  // cookie: crispy cookie chew (not walking)
  () => mixkit(122, "cookie"),
  // pizza: open-mouth crunchy eating
  () => mixkit(120, "pizza"),
  // perfume: mist spray
  () => mixkit(1890, "perfume"),
  // champagne: try cork/pop then fizz fallbacks
  async () => {
    try {
      await freesoundPreview("https://freesound.org/people/InspectorJ/sounds/411749/", "champagne");
    } catch {
      await mixkit(2364, "champagne");
    }
  },
  // diamond: crystal ding shine
  () => mixkit(3108, "diamond"),
  // handbag: zipper-ish / bag open — soft whoosh + bag feel via money bag is wrong; use leather-ish page? Use whoosh open
  () => mixkit(1490, "handbag"),
  // sports car: fast drive-by
  () => mixkit(1538, "sportscar"),
  // yacht: sea waves
  () => mixkit(1185, "yacht"),
  // helicopter: pure propellers
  () => mixkit(2704, "helicopter"),
  // jet: engine taking off / starting power
  () => mixkit(1577, "jet"),
  // treasure: coins clattering
  () => mixkit(1939, "treasure"),
  // lion: big wild roar (closest to theatrical big-cat roar)
  () => mixkit(6, "lion"),
  // galaxy: sparkle twinkles
  () => mixkit(871, "galaxy"),
  // planet: slow spinning whoosh (orbit)
  () => mixkit(2650, "planet"),
  // supernova: massive loud explosion
  () => mixkit(2782, "supernova"),
  // also refresh donut to distinct munch from cookie
  () => mixkit(118, "donut"),
];

for (const job of jobs) {
  try {
    await job();
  } catch (err) {
    console.error("FAIL", err.message || err);
  }
}
