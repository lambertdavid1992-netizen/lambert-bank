import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { CARD_PREFIX, emptyCard, type PublicCard } from "@/lib/socialUpgrade";
import { cleanThoughtText } from "@/lib/thoughtBubble";

const SUPABASE_URL = "https://bucijzexpxsuxvsnwwyu.supabase.co";
const SUPABASE_ANON =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJ1Y2lqemV4cHhzdXh2c253d3l1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODg5MzM2NjAsImV4cCI6MjEwNDUwOTY2MH0.Gr34yXf6UDlZq54nEKZAvaUCnfXla26LoVSH3YY5u1M";
const DAY_MS = 24 * 60 * 60 * 1000;
type Thought = { text: string; at: string };
type CardRow = { id: string; content: string };

function supabaseFor(request: Request) {
  const authorization = request.headers.get("authorization");
  return createClient(SUPABASE_URL, SUPABASE_ANON, {
    global: authorization ? { headers: { Authorization: authorization } } : undefined,
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

function freshThought(text: string, at: string, now: number) {
  const started = new Date(at).getTime();
  if (!text.trim() || !Number.isFinite(started)) return null;
  const age = now - started;
  if (age < 0 || age >= DAY_MS) return null;
  return { text, at };
}

function cleanText(value: string) {
  return cleanThoughtText(value);
}

function parseCard(content?: string | null): PublicCard {
  if (!content?.startsWith(CARD_PREFIX)) return emptyCard();
  try {
    return { ...emptyCard(), ...JSON.parse(content.slice(CARD_PREFIX.length)) };
  } catch {
    return emptyCard();
  }
}

function sameThought(saved: Thought | undefined, want: Thought | null) {
  if (!want) return !saved?.text;
  return saved?.text === want.text && saved?.at === want.at;
}

async function latestCardRow(supabase: ReturnType<typeof supabaseFor>, username: string): Promise<CardRow | null> {
  const { data } = await supabase
    .from("posts")
    .select("id, content")
    .eq("profile_username", username)
    .like("content", `${CARD_PREFIX}%`)
    .order("created_at", { ascending: false })
    .limit(1);
  return data?.[0] ?? null;
}

async function signedInName(supabase: ReturnType<typeof supabaseFor>) {
  const { data } = await supabase.auth.getUser();
  const user = data.user;
  if (!user) return "";
  if (user.email?.toLowerCase() === "admin@admin.com") return "KingDavid";
  const { data: profile } = await supabase.from("profiles").select("username").eq("user_id", user.id).maybeSingle();
  return profile?.username || "";
}

async function writeStories(supabase: ReturnType<typeof supabaseFor>, username: string, stories: Thought[]) {
  const row = await latestCardRow(supabase, username);
  const card = parseCard(row?.content);
  const content = CARD_PREFIX + JSON.stringify({ ...card, stories });
  const want = stories[0] ?? null;
  if (row?.id) {
    const { data, error } = await supabase.from("posts").update({ content }).eq("id", row.id).select("content").maybeSingle();
    if (error) return error.message;
    if (data?.content && sameThought(parseCard(data.content).stories?.[0], want)) return null;
  }
  const { data, error } = await supabase
    .from("posts")
    .insert({
      profile_username: username,
      username,
      content,
      image_url: null,
    })
    .select("content")
    .maybeSingle();
  if (error) return error.message;
  return data?.content && sameThought(parseCard(data.content).stories?.[0], want) ? null : "Could not save that thought.";
}

async function readThought(supabase: ReturnType<typeof supabaseFor>, username: string) {
  const row = await latestCardRow(supabase, username);
  const story = parseCard(row?.content).stories?.[0];
  if (!story?.text) return { thought: null as Thought | null, expired: false };
  const thought = freshThought(story.text, story.at, Date.now());
  return { thought, expired: !thought };
}

export async function GET(request: Request) {
  const username = new URL(request.url).searchParams.get("username")?.trim() || "";
  if (!username) return json({ thought: null }, 400);
  const supabase = supabaseFor(request);
  const current = await readThought(supabase, username);
  if (current.expired && request.headers.get("authorization")) {
    const me = await signedInName(supabase);
    if (me && me.toLowerCase() === username.toLowerCase()) {
      await writeStories(supabase, username, []);
    }
  }
  return json({ thought: current.thought });
}

export async function POST(request: Request) {
  const supabase = supabaseFor(request);
  const me = await signedInName(supabase);
  if (!me) return json({ error: "Sign in to add a thought." }, 401);

  const body = await request.json().catch(() => null);
  const username = String(body?.username || "");
  if (username.toLowerCase() !== me.toLowerCase()) {
    return json({ error: "You can only set your own thought." }, 403);
  }
  const text = cleanText(String(body?.text || ""));
  if (!text) return json({ error: "Type a thought first." }, 400);

  const thought = { text, at: new Date().toISOString() };
  let error = await writeStories(supabase, username, [thought]);
  if (error) return json({ error }, 400);
  const saved = await readThought(supabase, username);
  if (!saved.thought || saved.thought.text !== text || saved.thought.at !== thought.at) {
    error = await writeStories(supabase, username, [thought]);
    if (error) return json({ error }, 400);
  }
  return json({ thought });
}

export async function DELETE(request: Request) {
  const supabase = supabaseFor(request);
  const me = await signedInName(supabase);
  if (!me) return json({ error: "Sign in to change your thought." }, 401);

  const body = await request.json().catch(() => null);
  const username = String(body?.username || "");
  if (username.toLowerCase() !== me.toLowerCase()) {
    return json({ error: "You can only change your own thought." }, 403);
  }

  const error = await writeStories(supabase, username, []);
  if (error) return json({ error }, 400);
  return json({ thought: null });
}
