import { NextResponse } from "next/server";
import { makeJoinChallenge, openSeal, picksMatch, seal, takeNonce, type JoinChallenge, type JoinPass } from "@/lib/joinMatch";

export const runtime = "nodejs";

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export async function GET() {
  try {
    return json(makeJoinChallenge());
  } catch {
    return json({ error: "Join check is unavailable." }, 503);
  }
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const token = String(body?.token || "");
  const picks: number[] = Array.isArray(body?.picks) ? body.picks.map((value: unknown) => Number(value)) : [];

  try {
    const challenge = openSeal<JoinChallenge>(token, "challenge");
    if (!challenge || !takeNonce(challenge.nonce, challenge.exp)) {
      return json({ ok: false, error: "That grid expired. Try a new one." }, 400);
    }
    if (!picks.every((value) => Number.isInteger(value) && value >= 0 && value < 9) || !picksMatch(challenge.matches, picks)) {
      return json({ ok: false, error: "Those tiles do not match. Try a new grid." }, 400);
    }
    const pass: JoinPass = {
      kind: "pass",
      exp: Date.now() + 10 * 60 * 1000,
      nonce: challenge.nonce,
    };
    return json({ ok: true, pass: seal(pass) });
  } catch {
    return json({ ok: false, error: "Join check is unavailable." }, 503);
  }
}

export async function PUT(request: Request) {
  const body = await request.json().catch(() => null);
  const token = String(body?.pass || "");
  try {
    const pass = openSeal<JoinPass>(token, "pass");
    if (!pass || !takeNonce(`pass:${pass.nonce}`, pass.exp)) {
      return json({ ok: false, error: "Complete the match grid before creating an account." }, 400);
    }
    return json({ ok: true });
  } catch {
    return json({ ok: false, error: "Join check is unavailable." }, 503);
  }
}
