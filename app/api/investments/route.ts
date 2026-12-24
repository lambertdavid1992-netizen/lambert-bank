import { NextResponse } from "next/server";
import { loadInvestBoard, parseInvestRange } from "@/lib/investments-server";

// One gold/silver lookup every 30 seconds serves the whole site. Visitors only read that shared register.
export const revalidate = 0;

export async function GET(request: Request) {
  try {
    const range = parseInvestRange(new URL(request.url).searchParams.get("range"));
    const board = await loadInvestBoard(range);
    return NextResponse.json(board);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Investments could not be loaded.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
