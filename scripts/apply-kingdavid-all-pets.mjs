import { readFileSync } from "fs";
import { resolve } from "path";

const env = Object.fromEntries(
  readFileSync(resolve(process.cwd(), ".env.local"), "utf8")
    .split(/\r?\n/)
    .filter((line) => line && !line.startsWith("#") && line.includes("="))
    .map((line) => {
      const i = line.indexOf("=");
      return [line.slice(0, i).trim(), line.slice(i + 1).trim().replace(/^["']|["']$/g, "")];
    })
);

const url = env.NEXT_PUBLIC_SUPABASE_URL || "https://bucijzexpxsuxvsnwwyu.supabase.co";
const token = env.SUPABASE_ACCESS_TOKEN || process.env.SUPABASE_ACCESS_TOKEN;
const ref = (url.match(/https:\/\/([^.]+)\.supabase\.co/) || [])[1];
const sql = readFileSync(resolve(process.cwd(), "supabase/kingdavid-all-pets.sql"), "utf8");

if (!token || !ref) {
  console.error("SUPABASE_ACCESS_TOKEN is missing.");
  process.exit(2);
}

async function query(text) {
  const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ query: text }),
  });
  const body = await res.text();
  if (!res.ok) {
    console.error("Management API failed", res.status, body.slice(0, 500));
    process.exit(1);
  }
  return body;
}

await query(sql);
const check = await query(`
  select
    count(*)::int as kinds,
    coalesce(sum(copies), 0)::int as copies,
    count(*) filter (where copies < 1)::int as empty
  from public.pet_collection
  where lower(username) = 'kingdavid'
`);
console.log("KingDavid pets", check.slice(0, 300));
