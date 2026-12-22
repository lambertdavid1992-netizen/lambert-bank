import { NextResponse } from "next/server";

const TARGETS = new Set([
  "es",
  "zh-CN",
  "fr",
  "de",
  "it",
  "pt",
  "ja",
  "ko",
  "ar",
  "hi",
  "vi",
  "th",
  "id",
  "tl",
  "ceb",
]);

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const text = String(body?.text || "").trim().slice(0, 450);
  const target = String(body?.target || "");
  if (!text || !TARGETS.has(target)) {
    return NextResponse.json({ text: "" }, { status: 400 });
  }

  try {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${encodeURIComponent(target)}&dt=t&q=${encodeURIComponent(text)}`;
    const response = await fetch(url);
    if (!response.ok) throw new Error("translator unavailable");
    const data = await response.json();
    const translated = Array.isArray(data?.[0])
      ? data[0].map((part: unknown) => (Array.isArray(part) ? String(part[0] || "") : "")).join("")
      : "";
    const detected = typeof data?.[2] === "string" ? data[2] : "";
    if (!translated || detected.toLowerCase() === target.toLowerCase()) {
      return NextResponse.json({ text, detected });
    }
    return NextResponse.json({ text: translated, detected });
  } catch {
    return NextResponse.json({ text: "" }, { status: 502 });
  }
}
