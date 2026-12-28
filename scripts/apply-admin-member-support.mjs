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

const raw = readFileSync(resolve(process.cwd(), ".env.local"));
const text = raw[0] === 0xff && raw[1] === 0xfe ? raw.toString("utf16le") : raw.toString("utf8");
const env = Object.fromEntries(
  text
    .split(/\r?\n/)
    .filter((line) => line && !line.startsWith("#") && line.includes("="))
    .map((line) => {
      const i = line.indexOf("=");
      return [line.slice(0, i).trim(), line.slice(i + 1).trim().replace(/^["']|["']$/g, "")];
    })
);

const token = env.SUPABASE_ACCESS_TOKEN || process.env.SUPABASE_ACCESS_TOKEN || cliToken();
const sql = readFileSync(resolve(process.cwd(), "supabase/admin-member-support.sql"), "utf8");
const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };

const applied = await fetch("https://api.supabase.com/v1/projects/bucijzexpxsuxvsnwwyu/database/query", {
  method: "POST",
  headers,
  body: JSON.stringify({ query: sql }),
});
const appliedText = await applied.text();
console.log("status", applied.status);
console.log(appliedText.slice(0, 1500));
if (!applied.ok) process.exit(1);

const check = await fetch("https://api.supabase.com/v1/projects/bucijzexpxsuxvsnwwyu/database/query", {
  method: "POST",
  headers,
  body: JSON.stringify({
    query: `select json_build_object(
      'password_fn', exists(select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'deez_admin_set_password'),
      'pin_fn', exists(select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'deez_admin_set_pin'),
      'private_phone', exists(select 1 from information_schema.columns where table_schema = 'public' and table_name = 'profile_private' and column_name = 'mobile_phone'),
      'profile_phone', exists(select 1 from information_schema.columns where table_schema = 'public' and table_name = 'profiles' and column_name = 'mobile_phone')
    ) as result;`,
  }),
});
console.log("check", check.status, await check.text());
if (!check.ok) process.exit(1);
