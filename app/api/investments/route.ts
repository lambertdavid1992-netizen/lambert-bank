import { NextResponse } from "next/server";
import { loadInvestBoard, loadInvestLite, parseInvestRange } from "@/lib/investments-server";

// One gold/silver lookup every 30 seconds serves the whole site. Visitors only read that shared register.
export const revalidate = 0;

export async function GET(request: Request) {
  try {
    const params = new URL(request.url).searchParams;
    const board = params.get("lite") === "1" ? await loadInvestLite() : await loadInvestBoard(parseInvestRange(params.get("range")));
    return NextResponse.json(board);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Investments could not be loaded.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
