import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";

const SUPABASE_URL = "https://bucijzexpxsuxvsnwwyu.supabase.co";
const SUPABASE_ANON =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJ1Y2lqemV4cHhzdXh2c253d3l1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODg5MzM2NjAsImV4cCI6MjEwNDUwOTY2MH0.Gr34yXf6UDlZq54nEKZAvaUCnfXla26LoVSH3YY5u1M";

function supabaseFor(request: Request) {
  const authorization = request.headers.get("authorization");
  return createClient(SUPABASE_URL, SUPABASE_ANON, {
    global: authorization ? { headers: { Authorization: authorization } } : undefined,
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

type ViewRow = { username: string; content: string; created_at: string };

function adelaideDay(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Australia/Adelaide",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function viewDay(row: ViewRow) {
  return row.content.split("|")[2] || adelaideDay(row.created_at);
}

async function signedInName(supabase: ReturnType<typeof supabaseFor>) {
  const { data } = await supabase.auth.getUser();
  const user = data.user;
  if (!user) return "";
  if (user.email?.toLowerCase() === "admin@admin.com") return "KingDavid";
  const { data: profile } = await supabase.from("profiles").select("username").eq("user_id", user.id).maybeSingle();
  return profile?.username || "";
}

async function loadViews(supabase: ReturnType<typeof supabaseFor>, username: string) {
  const rows: ViewRow[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from("posts")
      .select("username, content, created_at")
      .ilike("profile_username", username)
      .like("content", "DEEZVIEW|%")
      .order("created_at", { ascending: true })
      .range(from, from + 999);
    if (error) return { rows, error: error.message };
    const page = (data || []) as ViewRow[];
    rows.push(...page);
    if (page.length < 1000) break;
  }
  return { rows, error: "" };
}

function counted(rows: ViewRow[], username: string) {
  const owner = username.toLowerCase();
  const first = new Map<string, ViewRow>();
  for (const row of rows) {
    const name = row.username || "";
    if (!name || name.toLowerCase() === owner) continue;
    const key = `${name.toLowerCase()}|${viewDay(row)}`;
    if (!first.has(key)) first.set(key, row);
  }
  return [...first.values()];
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const username = url.searchParams.get("username")?.trim() || "";
  if (!username) return NextResponse.json({ count: 0 }, { status: 400 });
  const supabase = supabaseFor(request);

  const loaded = await loadViews(supabase, username);
  if (loaded.error) return NextResponse.json({ error: loaded.error }, { status: 400 });
  const visits = counted(loaded.rows, username);

  if (url.searchParams.get("list") === "1") {
    const me = await signedInName(supabase);
    if (!me || me.toLowerCase() !== username.toLowerCase()) {
      return NextResponse.json({ error: "Only you can see who viewed your profile." }, { status: 403 });
    }
    const viewers = visits
      .map((row) => ({ username: row.username, at: row.created_at }))
      .sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime());
    return NextResponse.json({ viewers });
  }

  return NextResponse.json({ count: visits.length });
}

export async function POST(request: Request) {
  const supabase = supabaseFor(request);
  const me = await signedInName(supabase);
  if (!me) return NextResponse.json({ error: "Sign in to view profiles." }, { status: 401 });

  const body = await request.json().catch(() => null);
  const username = String(body?.username || "").trim();
  if (!username) return NextResponse.json({ error: "Missing profile." }, { status: 400 });

  const loaded = await loadViews(supabase, username);
  if (loaded.error) return NextResponse.json({ error: loaded.error }, { status: 400 });
  const today = adelaideDay(new Date().toISOString());
  const already = username.toLowerCase() === me.toLowerCase() || counted(loaded.rows, username).some((row) => {
    return row.username.toLowerCase() === me.toLowerCase() && viewDay(row) === today;
  });
  if (!already) {
    const { error } = await supabase.from("posts").insert({
      profile_username: username,
      username: me,
      content: `DEEZVIEW|${me}|${today}`,
      image_url: null,
    });
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    loaded.rows.push({ username: me, content: `DEEZVIEW|${me}|${today}`, created_at: new Date().toISOString() });
  }
  return NextResponse.json({ count: counted(loaded.rows, username).length });
}
