"use client";

import { Multiplier } from "@/components/Multiplier";
import { useEffect, useMemo, useState } from "react";
import Handle, { atName } from "@/components/AdminBadge";
import { Emoji } from "@/components/Emoji";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { readSession } from "@/lib/authSession";
import { formatMoney } from "@/lib/money";
import { utcTime } from "@/lib/utc";
import type { ReactNode } from "react";
import { formatCarePoints } from "@/lib/pets";
import { gemBorderStyle } from "@/components/ProfileRanks";

type BoardId = "richest" | "time" | "gifted" | "popular" | "friends" | "talkative" | "pets" | "multiplier";

type Entry = {
  place: number;
  username: string;
  photo_url: string | null;
  gender: string | null;
  balance_cents: number | null;
  value: number;
};

type Payload = { updated_at?: string; boards?: Partial<Record<BoardId, Entry[]>> };

const REFRESH_MS = 30_000;

function plural(count: number, word: string) {
  return `${count.toLocaleString("en-AU")} ${word}${count === 1 ? "" : "s"}`;
}

function duration(seconds: number) {
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (days > 0) return `${days.toLocaleString("en-AU")}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  if (minutes > 0) return `${minutes}m`;
  return `${seconds}s`;
}

const BOARDS: { id: BoardId; title: string; blurb: string; show: (value: number) => ReactNode }[] = [
  { id: "richest", title: "Richest", blurb: "Highest bank balance", show: (v) => formatMoney(v) },
  {
    id: "time",
    title: "Longest Time",
    blurb: "Most time spent on DeezChats",
    show: duration,
  },
  { id: "gifted", title: "Most Gifted", blurb: "Total value of gifts received", show: (v) => formatMoney(v) },
  { id: "popular", title: "Most Popular", blurb: "Most profile views", show: (v) => plural(v, "view") },
  { id: "friends", title: "Most Friends", blurb: "Most current friends", show: (v) => plural(v, "friend") },
  { id: "talkative", title: "Most Talkative", blurb: "Social, messages, photo comments, and thread comments", show: (v) => plural(v, "character") },
  { id: "pets", title: "Most Pets", blurb: "Most pets committed to collections", show: (v) => plural(v, "pet") },
  { id: "multiplier", title: "Highest Multiplier", blurb: "Most pet multiplier points added", show: (v) => <Multiplier value={formatCarePoints(v)} /> },
];

const MEDALS = ["🥇", "🥈", "🥉"];

function BoardIcon({ id, className }: { id: BoardId; className?: string }) {
  const pen = {
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
  };
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      {id === "richest" && (
        <>
          <path {...pen} d="M8 8.5c.4-2 2-3.5 4-3.5s3.6 1.5 4 3.5" />
          <path {...pen} d="M6.5 9.5h11v8.2a2 2 0 0 1-2 2h-7a2 2 0 0 1-2-2z" />
          <path {...pen} d="M12 12.2v4.2M10.6 13.2c.3-.6.8-.9 1.4-.9.8 0 1.4.4 1.4 1s-.5.9-1.4 1.1-1.5.4-1.5 1.1.7 1.1 1.5 1.1c.6 0 1.1-.3 1.4-.8" />
        </>
      )}
      {id === "time" && (
        <>
          <path {...pen} d="M8 4.5h8M8 19.5h8" />
          <path {...pen} d="M9 4.5c0 3.4 3 4.4 3 7.5s-3 4.1-3 7.5M15 4.5c0 3.4-3 4.4-3 7.5s3 4.1 3 7.5" />
        </>
      )}
      {id === "gifted" && (
        <>
          <rect {...pen} x="5" y="11" width="14" height="8" rx="1.2" />
          <path {...pen} d="M4.5 8.5h15v2.5h-15zM12 8.5v10.5" />
          <path {...pen} d="M12 8.5c-1.2-2.4-4.2-2.2-4.2-.4 0 1.4 1.8 2 4.2.4zM12 8.5c1.2-2.4 4.2-2.2 4.2-.4 0 1.4-1.8 2-4.2.4z" />
        </>
      )}
      {id === "popular" && (
        <>
          <path {...pen} d="M3 12s3.2-5.5 9-5.5S21 12 21 12s-3.2 5.5-9 5.5S3 12 3 12z" />
          <circle {...pen} cx="12" cy="12" r="2.2" />
        </>
      )}
      {id === "friends" && (
        <>
          <circle {...pen} cx="8" cy="9" r="2.1" />
          <circle {...pen} cx="16" cy="9" r="2.1" />
          <path {...pen} d="M4.5 17.5c.5-2.3 2-3.5 3.5-3.5s3 1.2 3.5 3.5M12.5 17.5c.5-2.3 2-3.5 3.5-3.5s3 1.2 3.5 3.5" />
        </>
      )}
      {id === "talkative" && (
        <path {...pen} d="M6 6.5h12a1.5 1.5 0 0 1 1.5 1.5v6a1.5 1.5 0 0 1-1.5 1.5H11l-3.5 3v-3H6a1.5 1.5 0 0 1-1.5-1.5V8A1.5 1.5 0 0 1 6 6.5z" />
      )}
      {id === "pets" && (
        <>
          <ellipse {...pen} cx="7" cy="9" rx="1.4" ry="1.8" />
          <ellipse {...pen} cx="10.2" cy="7.4" rx="1.4" ry="1.8" />
          <ellipse {...pen} cx="13.8" cy="7.4" rx="1.4" ry="1.8" />
          <ellipse {...pen} cx="17" cy="9" rx="1.4" ry="1.8" />
          <path {...pen} d="M12 11.2c-2.6 0-4.6 1.7-4.6 3.8 0 1.6 1.3 2.8 3.1 2.8.6 0 1-.2 1.5-.2s.9.2 1.5.2c1.8 0 3.1-1.2 3.1-2.8 0-2.1-2-3.8-4.6-3.8z" />
        </>
      )}
      {id === "multiplier" && (
        <>
          <path {...pen} d="M5 16.5 10.5 7l3 5 2-3.5L19 16.5" />
          <path {...pen} d="M4.5 18.5h15" />
        </>
      )}
    </svg>
  );
}

export default function LeaderboardsPage() {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const [active, setActive] = useState<BoardId>("richest");
  const [payload, setPayload] = useState<Payload | null>(null);
  const [failed, setFailed] = useState(false);
  const [me, setMe] = useState("");

  useEffect(() => {
    let alive = true;
    (async () => {
      const session = await readSession(supabase);
      if (!session?.user) {
        router.push("/login");
        return;
      }
      if (session.user.email?.toLowerCase() === "admin@admin.com") {
        if (alive) setMe("KingDavid");
        return;
      }
      const { data: profile } = await supabase.from("profiles").select("username").eq("user_id", session.user.id).maybeSingle();
      if (alive) setMe(profile?.username || "");
    })();
    return () => {
      alive = false;
    };
  }, [router, supabase]);

  useEffect(() => {
    let alive = true;
    const pull = async () => {
      try {
        const response = await fetch("/api/leaderboards");
        if (!response.ok) throw new Error();
        const body: Payload = await response.json();
        if (!alive) return;
        setPayload(body);
        setFailed(false);
      } catch {
        if (alive) setFailed(true);
      }
    };
    pull();
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") pull();
    }, REFRESH_MS);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, []);

  const board = BOARDS.find((item) => item.id === active) ?? BOARDS[0];
  const rows = payload?.boards?.[active] ?? [];
  const mine = rows.find((row) => row.username.toLowerCase() === me.toLowerCase());
  const updated = payload?.updated_at ? new Date(payload.updated_at) : null;

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-gray-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h1 className="text-lg font-black text-gray-900">Leaderboards</h1>
            <p className="text-xs text-gray-500">Top 25 members in each category.</p>
          </div>
          <p className="text-[10px] font-bold uppercase tracking-wide text-gray-400">
            {updated ? `Updated ${utcTime(updated)} · refreshes every 30s` : "Loading…"}
          </p>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-1.5 sm:grid-cols-4">
          {BOARDS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActive(item.id)}
              aria-pressed={active === item.id}
              className={`flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-left text-xs font-bold transition cursor-pointer ${
                active === item.id ? "bg-brand text-gray-900 shadow-xs" : "bg-slate-100 text-gray-700 hover:bg-slate-200"
              }`}
            >
              <BoardIcon id={item.id} className="h-4 w-4 shrink-0" />
              <span className="truncate">{item.title}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="overflow-hidden rounded-lg border border-gray-200 bg-white shadow-sm">
        <div className="flex items-center justify-between bg-black px-5 py-3 text-white">
          <h2 className="text-sm font-black">
            <BoardIcon id={board.id} className="mr-1.5 inline-block h-4 w-4 align-[-0.2em]" /> {board.title}
          </h2>
          <span className="text-[11px] text-gray-300">{board.blurb}</span>
        </div>
        <div className="h-1 bg-brand" />

        {mine && (
          <div className="border-b border-gray-100 bg-amber-50 px-5 py-2 text-xs font-bold text-gray-900">
            You are #{mine.place} · {board.show(mine.value)}
          </div>
        )}

        {failed && !payload ? (
          <p className="px-5 py-10 text-center text-xs font-semibold text-scarlet">Leaderboards could not be loaded. Retrying…</p>
        ) : !payload ? (
          <p className="px-5 py-10 text-center text-xs font-semibold text-gray-500">Loading leaderboards…</p>
        ) : rows.length === 0 ? (
          <p className="px-5 py-10 text-center text-xs italic text-gray-400">Nobody is on this board yet.</p>
        ) : (
          <ol className="divide-y divide-gray-100">
            {rows.map((row) => {
              const isMe = row.username.toLowerCase() === me.toLowerCase();
              const female = row.gender?.toLowerCase() === "female";
              return (
                <li key={row.username} className={`flex items-center gap-3 px-4 py-2.5 sm:px-5 ${isMe ? "bg-amber-50" : ""}`}>
                  <span className="w-8 shrink-0 text-center text-sm font-black text-gray-700">
                    {row.place <= 3 ? <Emoji emoji={MEDALS[row.place - 1]} className="mx-auto h-5 w-5" align="" /> : `#${row.place}`}
                  </span>
                  <button
                    type="button"
                    onClick={() => router.push(`/user/${row.username}`)}
                    style={gemBorderStyle(row.balance_cents)}
                    className="h-11 w-11 shrink-0 overflow-hidden rounded-lg border-[3px] bg-gray-100 cursor-pointer"
                    title={`View ${atName(row.username)}`}
                  >
                    {row.photo_url ? (
                      <img src={row.photo_url} alt="" className="h-full w-full object-cover" />
                    ) : (
                      <span className="flex h-full w-full items-center justify-center text-[9px] font-bold text-gray-400">Img</span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => router.push(`/user/${row.username}`)}
                    className={`min-w-0 truncate rounded px-2 py-0.5 text-xs font-black uppercase text-gray-900 cursor-pointer hover:underline ${
                      female ? "bg-pink-200" : "bg-blue-200"
                    }`}
                  >
                    <Handle name={row.username} />
                    {isMe && <span className="ml-1 normal-case text-gray-600">(you)</span>}
                  </button>
                  <span className="ml-auto shrink-0 font-mono text-xs font-bold text-gray-900">{board.show(row.value)}</span>
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </div>
  );
}
