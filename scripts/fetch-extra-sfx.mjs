import { writeFileSync } from "fs";

async function mixkit(id, name) {
  const url = `https://assets.mixkit.co/active_storage/sfx/${id}/${id}-preview.mp3`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${name} ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  writeFileSync(`public/gifts/sfx/${name}.mp3`, buf);
  console.log(`OK ${name} <- ${id} (${buf.length})`);
}

async function freesound(page, name) {
  const res = await fetch(page, { headers: { "User-Agent": "Mozilla/5.0" } });
  const html = await res.text();
  const m = html.match(/https:\/\/cdn\.freesound\.org\/previews\/[^"'\\\s]+-hq\.mp3/)
    || html.match(/https:\/\/cdn\.freesound\.org\/previews\/[^"'\\\s]+\.mp3/);
  if (!m) throw new Error(`no preview for ${name}`);
  const audio = await fetch(m[0], { headers: { "User-Agent": "Mozilla/5.0" } });
  const buf = Buffer.from(await audio.arrayBuffer());
  writeFileSync(`public/gifts/sfx/${name}.mp3`, buf);
  console.log(`OK ${name} <- ${m[0]} (${buf.length})`);
}

// Champagne cork pop (CC0-friendly previews)
const champagnePages = [
  "https://freesound.org/people/Breviceps/sounds/445978/",
  "https://freesound.org/people/InspectorJ/sounds/411749/",
  "https://freesound.org/people/joedeshon/sounds/78553/",
];
let champagneOk = false;
for (const page of champagnePages) {
  try {
    await freesound(page, "champagne");
    champagneOk = true;
    break;
  } catch (e) {
    console.log("champagne try fail", e.message);
  }
}
if (!champagneOk) {
  // Pop + keep short; fizz-ish bubble as last resort already have 2364
  await mixkit(2925, "champagne");
}

// Handbag zipper / purse open
const bagPages = [
  "https://freesound.org/people/InspectorJ/sounds/416292/",
  "https://freesound.org/people/BashSplat/sounds/413255/",
];
let bagOk = false;
for (const page of bagPages) {
  try {
    await freesound(page, "handbag");
    bagOk = true;
    break;
  } catch (e) {
    console.log("handbag try fail", e.message);
  }
}
if (!bagOk) await mixkit(900, "handbag");

// Bigger theatrical roar if available
try {
  await mixkit(95, "lion");
} catch {
  /* keep existing */
}

// Louder / longer supernova impact
try {
  await mixkit(2777, "supernova");
} catch {
  await mixkit(2782, "supernova");
}
