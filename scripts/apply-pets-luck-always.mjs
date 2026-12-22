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
  readFileSync(resolve(process.cwd(), ".env.local"))
    .toString("utf8")
    .replace(/\u0000/g, "")
    .split(/\r?\n/)
    .filter((line) => line && !line.startsWith("#") && line.includes("="))
    .map((line) => {
      const i = line.indexOf("=");
      return [line.slice(0, i).trim(), line.slice(i + 1).trim().replace(/^["']|["']$/g, "")];
    })
);

const sql = readFileSync(resolve(process.cwd(), "supabase/pets-luck-always.sql"), "utf8");
const tokens = [...new Set([cliToken(), process.env.SUPABASE_ACCESS_TOKEN, env.SUPABASE_ACCESS_TOKEN].filter(Boolean))];
let appliedText = "No Supabase access token was found.";
let status = 401;

for (const token of tokens) {
  const applied = await fetch("https://api.supabase.com/v1/projects/bucijzexpxsuxvsnwwyu/database/query", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query: sql }),
  });
  status = applied.status;
  appliedText = await applied.text();
  if (applied.ok || applied.status !== 401) break;
}

console.log("status", status);
console.log(appliedText.slice(0, 1500));
if (status < 200 || status >= 300) process.exit(1);
