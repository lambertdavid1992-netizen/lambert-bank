import { createClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "@/lib/supabase/client";

// One database read per 30 seconds serves every visitor; the boards themselves write nothing.
export const revalidate = 30;

function anonClient() {
  return createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function GET() {
  const { data, error } = await anonClient().rpc("deez_leaderboards", { p_limit: 25 });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json(data);
}

// Admin resets call this so the boards don't show pre-reset totals until the cache expires.
export async function POST(request: Request) {
  const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") || "";
  if (!token) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  const { data, error } = await anonClient().auth.getUser(token);
  if (error || data.user?.email?.toLowerCase() !== "admin@admin.com") {
    return NextResponse.json({ error: "Only the administrator can refresh the leaderboards." }, { status: 403 });
  }
  revalidatePath("/api/leaderboards");
  return NextResponse.json({ ok: true });
}
