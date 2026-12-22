import { writeFileSync } from "fs";

const pages = [
  ["cash-debit-fast", "https://freesound.org/people/contadordehistoriascast/sounds/407137/"],
  ["cash-debit", "https://freesound.org/people/contadordehistoriascast/sounds/407138/"],
  ["cash-debit-alt", "https://freesound.org/people/hopflog/sounds/40952/"],
];

for (const [name, page] of pages) {
  const res = await fetch(page, { headers: { "User-Agent": "Mozilla/5.0" } });
  const html = await res.text();
  const m = html.match(/https:\/\/cdn\.freesound\.org\/previews\/[^"'\\\s]+\.mp3/);
  console.log(name, m ? m[0] : "none");
  if (!m) continue;
  const audio = await fetch(m[0], { headers: { "User-Agent": "Mozilla/5.0" } });
  if (!audio.ok) {
    console.log("  download failed", audio.status);
    continue;
  }
  const buf = Buffer.from(await audio.arrayBuffer());
  const out = `public/money/sfx/_${name}.mp3`;
  writeFileSync(out, buf);
  console.log("  wrote", out, buf.length);
}
