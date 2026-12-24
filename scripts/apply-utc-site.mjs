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
const sql = readFileSync(resolve(process.cwd(), "supabase/utc-site.sql"), "utf8");

if (!token || !ref) {
  console.error("SUPABASE_ACCESS_TOKEN is missing.");
  process.exit(2);
}

const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
  method: "POST",
  headers: {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
  },
  body: JSON.stringify({ query: sql }),
});
const text = await res.text();
if (!res.ok) {
  console.error("Management API failed", res.status, text.slice(0, 500));
  process.exit(1);
}

const check = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
  method: "POST",
  headers: {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
  },
  body: JSON.stringify({
    query: `
      select count(*)::int as leftover
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public'
        and p.prokind in ('f', 'p')
        and pg_get_functiondef(p.oid) ~ 'Australia/(Adelaide|Broken_Hill)'
    `,
  }),
});
const checkText = await check.text();
if (!check.ok) {
  console.error("UTC check failed", check.status, checkText.slice(0, 500));
  process.exit(1);
}
console.log("Applied UTC site functions.", checkText.slice(0, 300));
