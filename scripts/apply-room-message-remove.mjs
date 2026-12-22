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
  readFileSync(resolve(process.cwd(), "supabase/room-message-remove.sql"), "utf8"),
  readFileSync(resolve(process.cwd(), "supabase/message-remove.sql"), "utf8"),
].join("\n");
const checkSql = `select proname from pg_proc where proname in ('remove_room_message', 'remove_direct_message') order by proname`;

async function viaPg() {
  if (!dbUrl) return false;
  const { default: pg } = await import("pg").catch(() => ({ default: null }));
  if (!pg) return false;
  const client = new pg.Client({ connectionString: dbUrl, ssl: { rejectUnauthorized: false } });
  await client.connect();
  await client.query(sql);
  const check = await client.query(checkSql);
  console.log(JSON.stringify(check.rows));
  await client.end();
  return true;
}

async function viaManagement() {
  const token = env.SUPABASE_ACCESS_TOKEN || process.env.SUPABASE_ACCESS_TOKEN || cliToken();
  const ref = (url.match(/https:\/\/([^.]+)\.supabase\.co/) || [])[1];
  if (!token || !ref) return false;
  const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
  const run = (query) => fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
    method: "POST",
    headers,
    body: JSON.stringify({ query }),
  });
  const res = await run(sql);
  if (!res.ok) {
    console.error("Management API failed", res.status, (await res.text()).slice(0, 400));
    return false;
  }
  const check = await run(checkSql);
  console.log((await check.text()).slice(0, 400));
  return check.ok;
}

async function main() {
  if (await viaPg()) return;
  if (await viaManagement()) return;
  console.error("Apply supabase/room-message-remove.sql in the Supabase SQL editor.");
  process.exit(2);
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
