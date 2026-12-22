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
const service = env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SERVICE_KEY;
const dbUrl = env.DATABASE_URL || env.SUPABASE_DB_URL || env.POSTGRES_URL;

const sql = readFileSync(resolve(process.cwd(), "scripts/_nuke-gift.sql"), "utf8");

async function viaPg() {
  if (!dbUrl) return false;
  const { default: pg } = await import("pg").catch(() => ({ default: null }));
  if (!pg) {
    console.error("pg package missing");
    return false;
  }
  const client = new pg.Client({ connectionString: dbUrl, ssl: { rejectUnauthorized: false } });
  await client.connect();
  await client.query(sql);
  const check = await client.query("select * from public.deez_gift('nuke')");
  console.log("deez_gift(nuke) =>", check.rows[0]);
  await client.end();
  return true;
}

async function viaManagement() {
  const token = env.SUPABASE_ACCESS_TOKEN || process.env.SUPABASE_ACCESS_TOKEN;
  const ref = (url.match(/https:\/\/([^.]+)\.supabase\.co/) || [])[1];
  if (!token || !ref) return false;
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
    console.error("Management API failed", res.status, text.slice(0, 300));
    return false;
  }
  console.log("Applied via Management API");
  return true;
}

async function main() {
  if (await viaPg()) return;
  if (await viaManagement()) return;
  if (!service) {
    console.error("No DATABASE_URL / SUPABASE_ACCESS_TOKEN / SERVICE_ROLE_KEY — apply scripts/_nuke-gift.sql in the Supabase SQL editor.");
    process.exit(2);
  }
  console.error("Service role cannot run DDL over REST. Apply scripts/_nuke-gift.sql in the Supabase SQL editor.");
  process.exit(2);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
