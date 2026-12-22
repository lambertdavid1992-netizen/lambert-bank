import { isAdminUsername } from "@/components/AdminBadge";
import { createClient } from "@/lib/supabase/client";

type Db = { from: (table: string) => any };

/** First and last name, keyed by lowercase username. KingDavid is never included. */
export async function loadRealNames(supabase: Db, usernames: string[]) {
  const unique = [...new Set(usernames.map((name) => name.trim()).filter((name) => name && !isAdminUsername(name)))];
  const map: Record<string, string> = {};
  if (!unique.length) return map;
  const { data, error } = await supabase.from("profiles").select("username, first_name, last_name").in("username", unique);
  if (error || !data) return map;
  for (const row of data as { username?: string; first_name?: string | null; last_name?: string | null }[]) {
    const username = String(row.username || "");
    if (!username || isAdminUsername(username)) continue;
    const name = [row.first_name, row.last_name]
      .map((part) => String(part || "").trim())
      .filter(Boolean)
      .join(" ");
    if (name) map[username.toLowerCase()] = name;
  }
  return map;
}

const cache = new Map<string, string | null>();
const originals = new Map<string, string>();
let batch: string[] = [];
let waiters: { keys: string[]; resolve: (map: Record<string, string | null>) => void }[] = [];
let scheduled = false;

function flush() {
  scheduled = false;
  const jobs = waiters.splice(0);
  const wanted = [...new Set(batch.splice(0))];
  const missing = wanted.filter((key) => !cache.has(key));
  const finish = () => {
    for (const job of jobs) {
      const map: Record<string, string | null> = {};
      for (const key of job.keys) map[key] = cache.get(key) ?? null;
      job.resolve(map);
    }
  };
  if (!missing.length) {
    finish();
    return;
  }
  loadRealNames(
    createClient(),
    missing.map((key) => originals.get(key) || key)
  )
    .then((found) => {
      for (const key of missing) cache.set(key, found[key] || null);
      finish();
    })
    .catch(() => finish());
}

/** One profiles read for every name that appears in the same paint. */
export function lookupRealNames(usernames: string[]) {
  const keys = [...new Set(usernames.map((name) => name.trim().toLowerCase()).filter(Boolean))];
  return new Promise<Record<string, string | null>>((resolve) => {
    for (const name of usernames) {
      const trimmed = name.trim();
      const key = trimmed.toLowerCase();
      if (!key) continue;
      if (!originals.has(key)) originals.set(key, trimmed);
      if (isAdminUsername(trimmed)) cache.set(key, null);
    }
    batch.push(...keys);
    waiters.push({ keys, resolve });
    if (!scheduled) {
      scheduled = true;
      queueMicrotask(flush);
    }
  });
}
