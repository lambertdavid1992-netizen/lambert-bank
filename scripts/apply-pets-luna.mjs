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

const token = env.SUPABASE_ACCESS_TOKEN || process.env.SUPABASE_ACCESS_TOKEN || cliToken();
const sql = readFileSync(resolve(process.cwd(), "supabase/pets-luna.sql"), "utf8");
const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };

const applied = await fetch("https://api.supabase.com/v1/projects/bucijzexpxsuxvsnwwyu/database/query", {
  method: "POST",
  headers,
  body: JSON.stringify({ query: sql }),
});
const appliedText = await applied.text();
console.log("status", applied.status);
console.log(appliedText.slice(0, 1200));
if (!applied.ok) process.exit(1);

const check = await fetch("https://api.supabase.com/v1/projects/bucijzexpxsuxvsnwwyu/database/query", {
  method: "POST",
  headers,
  body: JSON.stringify({
    query: "select public.deez_pet_label(11) as luna, public.deez_pet_label(12) as op, public.deez_pet_total(11,5) as luna_volt, public.deez_pet_allowed(12,1) as op_ok, public.deez_pet_merge_cents(12,1) as op_merge;",
  }),
});
const checkText = await check.text();
console.log("check", check.status);
console.log(checkText.slice(0, 800));
if (!check.ok) process.exit(1);
