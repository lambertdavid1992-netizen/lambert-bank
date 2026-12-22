import { existsSync, readFileSync } from "fs";
import { homedir } from "os";
import { join, resolve } from "path";

function cliToken() {
  const files = [
    join(homedir(), ".supabase", "access-token"),
    join(process.env.APPDATA || "", "supabase", "access-token"),
  ];
  for (const file of files) {
    if (file && existsSync(file)) return readFileSync(file, "utf8").trim();
  }
  return "";
}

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
const dbUrl = env.DATABASE_URL || env.SUPABASE_DB_URL || env.POSTGRES_URL;
const sql = [
  "supabase/gallery-forward-price.sql",
  "supabase/remove-first-message-fee.sql",
  "supabase/reply-charges.sql",
].map((file) => readFileSync(resolve(process.cwd(), file), "utf8")).join("\n");

async function viaPg() {
  if (!dbUrl) return false;
  const { default: pg } = await import("pg").catch(() => ({ default: null }));
  if (!pg) return false;
  const client = new pg.Client({ connectionString: dbUrl, ssl: { rejectUnauthorized: false } });
  await client.connect();
  await client.query(sql);
  const check = await client.query("select public.deez_text_cents($1) as cents", ["/user/KingDavid?photo=abc"]);
  console.log("photo forward cents =>", check.rows[0].cents);
  const reply = await client.query("select proname from pg_proc where proname = 'post_reply'");
  console.log("post_reply installed =>", reply.rowCount);
  await client.end();
  return true;
}

async function viaManagement() {
  const token = env.SUPABASE_ACCESS_TOKEN || process.env.SUPABASE_ACCESS_TOKEN || cliToken();
  const ref = (url.match(/https:\/\/([^.]+)\.supabase\.co/) || [])[1];
  if (!token || !ref) return false;
  const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query: sql }),
  });
  if (!res.ok) {
    console.error("Management API failed", res.status);
    return false;
  }
  const check = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query: "select public.deez_text_cents('/user/KingDavid?photo=abc') as cents" }),
  });
  const body = await check.text();
  console.log("photo forward cents =>", body.slice(0, 200));
  return true;
}

async function main() {
  if (await viaPg()) return;
  if (await viaManagement()) return;
  console.error("Apply supabase/gallery-forward-price.sql in the Supabase SQL editor.");
  process.exit(2);
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
