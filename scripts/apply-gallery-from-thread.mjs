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
const sql = readFileSync(resolve(process.cwd(), "supabase/gallery-from-thread.sql"), "utf8");
const token = env.SUPABASE_ACCESS_TOKEN || process.env.SUPABASE_ACCESS_TOKEN || cliToken();
const ref = (url.match(/https:\/\/([^.]+)\.supabase\.co/) || [])[1];

if (!token || !ref) {
  console.error("Missing Supabase token or project ref.");
  process.exit(2);
}

const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };

const applied = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
  method: "POST",
  headers,
  body: JSON.stringify({ query: sql }),
});
const appliedText = await applied.text();
console.log("status", applied.status);
console.log(appliedText.slice(0, 500));
if (!applied.ok) process.exit(1);

const check = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
  method: "POST",
  headers,
  body: JSON.stringify({
    query: "select indexname from pg_indexes where indexname = 'profile_gallery_source_post_idx'",
  }),
});
console.log("index", (await check.text()).slice(0, 300));
