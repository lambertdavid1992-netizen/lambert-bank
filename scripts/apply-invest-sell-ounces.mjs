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
const file = readFileSync(resolve(process.cwd(), "supabase/investments-metals.sql"), "utf8");
const start = file.indexOf("create or replace function public.deez_invest_trade");
const end = file.indexOf("create or replace function public.deez_invest_alert");
const sql = file.slice(start, end).trim();

if (!token || !ref || start < 0 || end < 0) {
  console.error("Could not prepare the sell fix.");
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
  select pg_get_functiondef('public.deez_invest_trade(text, text, integer)'::regprocedure) as def
`);
const parsed = JSON.parse(check);
const def = parsed?.[0]?.def || "";
const fixed = def.includes("h.ounces - sold") && def.includes("'Bought ' || initcap(p_asset)") && def.includes("'Sold ' || initcap(p_asset)");
console.log(fixed ? "Investment trade titles now match the other history rows." : "Trade function still looks unchanged.");
if (!fixed) process.exit(1);
