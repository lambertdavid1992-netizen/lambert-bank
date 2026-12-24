"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import InvestChart from "@/components/InvestChart";
import { openCreditNotice, openSiteNotice } from "@/components/SiteNotice";
import {
  INVEST_REFRESH_MS,
  candlesFor,
  formatSpot,
  previousClose,
  type InvestAssetId,
  type InvestBoard,
  type InvestRange,
} from "@/lib/investments";
import { formatMoney } from "@/lib/money";
import { createClient } from "@/lib/supabase/client";

type Holding = { asset_id: InvestAssetId; ounces: number; cost_cents: number };
type Account = { holdings: Holding[] };

const METALS: InvestAssetId[] = ["gold", "silver"];
const BOARD_CACHE = "deez-invest-board-v1";

function readCachedBoard(): InvestBoard | null {
  try {
    const raw = localStorage.getItem(BOARD_CACHE);
    if (!raw) return null;
    const board = JSON.parse(raw) as InvestBoard;
    return board?.quotes?.length ? board : null;
  } catch {
    return null;
  }
}

function writeCachedBoard(board: InvestBoard) {
  try {
    localStorage.setItem(BOARD_CACHE, JSON.stringify(board));
  } catch {
    /* ignore quota errors */
  }
}

function mergeBoard(current: InvestBoard | null, next: InvestBoard): InvestBoard {
  if (!current) return next;
  return {
    ...next,
    days: next.days?.length ? next.days : current.days,
    candles: next.candles?.length ? next.candles : current.candles,
    ticks: next.ticks?.length ? next.ticks : current.ticks,
  };
}

function MetalBars({ metal }: { metal: InvestAssetId }) {
  const fill = metal === "gold" ? "#e7b833" : "#d1d5db";
  const edge = metal === "gold" ? "#b8860b" : "#9ca3af";
  return (
    <svg viewBox="0 0 28 22" className="h-5 w-6 shrink-0" aria-hidden="true">
      <path d="M4 14.5 7 9h14l3 5.5v4H4v-4Z" fill={fill} stroke={edge} strokeWidth="1" />
      <path d="M7 9h14l-1.4-3.2H8.4L7 9Z" fill={fill} stroke={edge} strokeWidth="1" />
      <path d="M8 5.8 10.2 2h7.6L20 5.8H8Z" fill={fill} stroke={edge} strokeWidth="1" />
    </svg>
  );
}

export default function InvestmentsPage() {
  const supabase = useMemo(() => createClient(), []);
  const [board, setBoard] = useState<InvestBoard | null>(null);
  const [failed, setFailed] = useState(false);
  const [account, setAccount] = useState<Account | null>(null);
  const [balanceCents, setBalanceCents] = useState<number | null>(null);
  const [ouncesInput, setOuncesInput] = useState<Record<InvestAssetId, string>>({ gold: "", silver: "" });
  const [busy, setBusy] = useState(false);
  const [openChart, setOpenChart] = useState<InvestAssetId | null>(null);
  const [range, setRange] = useState<InvestRange>("1d");
  const ounceRefs = useRef<Record<InvestAssetId, HTMLInputElement | null>>({ gold: null, silver: null });
  const popupOunceRef = useRef<HTMLInputElement | null>(null);

  const loadAccount = useCallback(async () => {
    const { data, error } = await supabase.rpc("deez_invest_account");
    if (!error && data) setAccount(data as Account);
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) return;
    const { data: profile } = await supabase.from("profiles").select("balance_cents").eq("user_id", auth.user.id).maybeSingle();
    if (profile) setBalanceCents(Number(profile.balance_cents) || 0);
  }, [supabase]);

  useEffect(() => {
    const cached = readCachedBoard();
    if (cached) setBoard(cached);
  }, []);

  useEffect(() => {
    let alive = true;
    const pull = async (lite: boolean) => {
      try {
        const response = await fetch(lite ? "/api/investments?lite=1" : `/api/investments?range=${openChart ? range : "1d"}`);
        if (!response.ok) throw new Error();
        const body: InvestBoard = await response.json();
        if (!alive) return;
        setBoard((current) => {
          const merged = mergeBoard(current, body);
          writeCachedBoard(merged);
          return merged;
        });
        setFailed(false);
      } catch {
        if (alive) setFailed(true);
      }
    };
    const refresh = async () => {
      if (!openChart) await pull(true);
      await pull(false);
    };
    refresh();
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") refresh();
    }, INVEST_REFRESH_MS);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [openChart, range]);

  useEffect(() => {
    loadAccount();
  }, [loadAccount]);

  const readOunces = (asset: InvestAssetId, fromPopup = false) => {
    const input = fromPopup ? popupOunceRef.current : ounceRefs.current[asset];
    const raw = (input?.value || ouncesInput[asset]).trim();
    const ounces = Number(raw);
    if (!raw || !Number.isInteger(ounces) || ounces < 1) {
      input?.setCustomValidity("Please enter a valid amount.");
      input?.reportValidity();
      return null;
    }
    input?.setCustomValidity("");
    return ounces;
  };

  const trade = async (asset: InvestAssetId, side: "buy" | "sell", fromPopup = false) => {
    const ounces = readOunces(asset, fromPopup);
    if (ounces == null) return;
    const quote = board?.quotes.find((item) => item.asset_id === asset);
    const price = quote ? Number(quote.price_usd) : 0;
    const costCents = Math.round(ounces * price * 100);
    const input = fromPopup ? popupOunceRef.current : ounceRefs.current[asset];
    if (side === "buy") {
      if (balanceCents === null || costCents > balanceCents) {
        input?.setCustomValidity("Value exceeds available balance.");
        input?.reportValidity();
        return;
      }
    }
    setBusy(true);
    const { data, error } = await supabase.rpc("deez_invest_trade", { p_asset: asset, p_side: side, p_ounces: ounces });
    setBusy(false);
    if (error) {
      if (error.message.toLowerCase().includes("not enough credit")) openCreditNotice("Not enough credit in your balance.");
      else openSiteNotice("Investments", error.message);
      return;
    }
    setAccount(data as Account);
    setOuncesInput((current) => ({ ...current, [asset]: "" }));
    await loadAccount();
    openSiteNotice(
      "Investments",
      side === "buy"
        ? `You bought ${ounces} ${ounces === 1 ? "ounce" : "ounces"} of ${asset}.`
        : `You sold ${ounces} ${ounces === 1 ? "ounce" : "ounces"} of ${asset}.`,
    );
  };

  const chartCandles = openChart && board ? candlesFor(board, openChart) : [];

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-lg font-black text-gray-900">Investments</h1>
        <p className="text-sm text-gray-600">Buy or sell whole ounces. Open Trading view for the chart.</p>
      </div>

      {failed && !board ? (
        <p className="text-sm font-semibold text-scarlet">Prices are loading. Try again in a moment.</p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {METALS.map((id) => {
            const quote = board?.quotes.find((item) => item.asset_id === id);
            const previous = board ? previousClose(board, id) : null;
            const price = quote ? Number(quote.price_usd) : 0;
            const change = previous ? price - Number(previous.close_usd) : 0;
            const holding = account?.holdings.find((item) => item.asset_id === id);
            const owned = holding ? Number(holding.ounces) : 0;
            const wholeOwned = Math.floor(owned);
            const name = id === "gold" ? "Gold" : "Silver";
            const up = change >= 0;
            return (
              <div key={id} className="overflow-hidden rounded-xl border border-gray-200 bg-white text-left shadow-sm">
                <div className="flex items-center justify-between bg-black px-4 py-3">
                  <h2 className="flex items-center gap-2 text-base font-bold text-white">
                    <MetalBars metal={id} />
                    {name}
                  </h2>
                  <button
                    type="button"
                    onClick={() => {
                      setOpenChart(id);
                      setRange("1d");
                    }}
                    className="cursor-pointer text-xs font-bold text-brand hover:text-white"
                  >
                    Trading view
                  </button>
                </div>
                <div className="h-1 bg-brand" />
                <div className="px-4 pt-4">
                  <p className="flex items-center gap-2 text-3xl font-black text-gray-900">
                    {price ? formatSpot(price) : "—"}
                    {previous && (
                      <span className={up ? "text-money" : "text-scarlet"} aria-label={up ? "Up" : "Down"}>
                        {up ? "▲" : "▼"}
                      </span>
                    )}
                  </p>
                  <p className="text-xs font-bold uppercase tracking-wide text-gray-500">Per ounce</p>
                  <p className={`mt-1 text-sm font-black ${up ? "text-money" : "text-scarlet"}`}>
                    {previous ? (up ? "Up today" : "Down today") : "Price now"}
                  </p>
                  <p className="mt-2 text-sm font-bold text-gray-700">
                    {wholeOwned > 0 ? `You own ${wholeOwned} ${wholeOwned === 1 ? "ounce" : "ounces"}` : "You do not own any yet"}
                  </p>
                </div>
                <div className="space-y-3 px-4 py-4">
                  <div>
                    <label className="mb-1 block text-xs font-bold uppercase text-gray-700">Ounces</label>
                    <input
                      ref={(node) => {
                        ounceRefs.current[id] = node;
                      }}
                      type="number"
                      step="1"
                      min="1"
                      inputMode="numeric"
                      value={ouncesInput[id]}
                      onChange={(event) => {
                        event.target.setCustomValidity("");
                        const next = event.target.value.replace(/[^\d]/g, "");
                        setOuncesInput((current) => ({ ...current, [id]: next }));
                      }}
                      placeholder="1"
                      className="w-full rounded border border-gray-300 px-3 py-2 font-mono text-sm text-black focus:border-brand focus:outline-none"
                    />
                    <div className="mt-1 flex justify-between text-xs text-gray-500">
                      <span>Whole ounces only</span>
                      <span>
                        Available: <strong>{balanceCents !== null ? formatMoney(balanceCents) : "$—"}</strong>
                      </span>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => trade(id, "buy")}
                      className="cursor-pointer rounded-lg bg-money px-3 py-2.5 text-sm font-black text-white shadow-xs hover:bg-money-dark disabled:opacity-50"
                    >
                      Buy
                    </button>
                    <button
                      type="button"
                      disabled={busy || wholeOwned < 1}
                      onClick={() => trade(id, "sell")}
                      className="cursor-pointer rounded-lg bg-scarlet px-3 py-2.5 text-sm font-black text-white shadow-xs hover:bg-scarlet-dark disabled:cursor-default disabled:opacity-40"
                    >
                      Sell
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {openChart && (() => {
        const quote = board?.quotes.find((item) => item.asset_id === openChart);
        const previous = board ? previousClose(board, openChart) : null;
        const price = quote ? Number(quote.price_usd) : 0;
        const change = previous ? price - Number(previous.close_usd) : 0;
        const holding = account?.holdings.find((item) => item.asset_id === openChart);
        const wholeOwned = Math.floor(holding ? Number(holding.ounces) : 0);
        const up = change >= 0;
        return (
          <div className="fixed inset-0 z-[100000] flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
            <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-gray-200 bg-white text-left shadow-2xl">
              <div className="shrink-0">
                <div className="flex items-center justify-between bg-black px-4 py-3">
                  <h2 className="flex items-center gap-2 text-base font-bold text-white">
                    <MetalBars metal={openChart} />
                    {openChart === "gold" ? "Gold" : "Silver"} trading view
                  </h2>
                  <button type="button" onClick={() => setOpenChart(null)} className="cursor-pointer text-lg leading-none text-gray-400 hover:text-white" aria-label="Close">
                    ✕
                  </button>
                </div>
                <div className="h-1 bg-brand" />
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto">
                <div className="flex flex-wrap gap-2 px-4 py-3">
                  {(
                    [
                      ["1y", "Year"],
                      ["1m", "Month"],
                      ["1w", "Week"],
                      ["1d", "Day"],
                      ["1h", "Hour"],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setRange(id)}
                      aria-pressed={range === id}
                      className={`rounded-lg px-3 py-2 text-sm font-black cursor-pointer ${
                        range === id ? "bg-brand text-gray-900" : "bg-slate-100 text-gray-700"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <div className="px-4 pt-1">
                  <p className="flex items-center gap-2 text-3xl font-black text-gray-900">
                    {price ? formatSpot(price) : "—"}
                    {previous && (
                      <span className={up ? "text-money" : "text-scarlet"} aria-label={up ? "Up" : "Down"}>
                        {up ? "▲" : "▼"}
                      </span>
                    )}
                  </p>
                  <p className="text-xs font-bold uppercase tracking-wide text-gray-500">Per ounce</p>
                  <p className={`mt-1 text-sm font-black ${up ? "text-money" : "text-scarlet"}`}>
                    {previous ? (up ? "Up today" : "Down today") : "Price now"}
                  </p>
                  <p className="mt-2 text-sm font-bold text-gray-700">
                    {wholeOwned > 0 ? `You own ${wholeOwned} ${wholeOwned === 1 ? "ounce" : "ounces"}` : "You do not own any yet"}
                  </p>
                </div>
                <div className="px-4 pb-4 pt-3">
                  <InvestChart
                    key={`${openChart}-${range}`}
                    candles={chartCandles}
                    label={openChart === "gold" ? "Gold" : "Silver"}
                    range={range}
                    style="candle"
                    studies={[]}
                  />
                  <p className="mt-2 text-xs font-semibold text-gray-500">Drag the chart to look earlier or later. Click to add a price line, and click the line again to remove it.</p>
                </div>
              </div>
              <div className="shrink-0 space-y-3 border-t border-gray-100 bg-white px-4 py-4">
                <div>
                  <label className="mb-1 block text-xs font-bold uppercase text-gray-700">Ounces</label>
                  <input
                    ref={popupOunceRef}
                    type="number"
                    step="1"
                    min="1"
                    inputMode="numeric"
                    value={ouncesInput[openChart]}
                    onChange={(event) => {
                      event.target.setCustomValidity("");
                      const next = event.target.value.replace(/[^\d]/g, "");
                      setOuncesInput((current) => ({ ...current, [openChart]: next }));
                    }}
                    placeholder="1"
                    className="w-full rounded border border-gray-300 px-3 py-2 font-mono text-sm text-black focus:border-brand focus:outline-none"
                  />
                  <div className="mt-1 flex justify-between text-xs text-gray-500">
                    <span>Whole ounces only</span>
                    <span>
                      Available: <strong>{balanceCents !== null ? formatMoney(balanceCents) : "$—"}</strong>
                    </span>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => trade(openChart, "buy", true)}
                    className="cursor-pointer rounded-lg bg-money px-3 py-2.5 text-sm font-black text-white shadow-xs hover:bg-money-dark disabled:opacity-50"
                  >
                    Buy
                  </button>
                  <button
                    type="button"
                    disabled={busy || wholeOwned < 1}
                    onClick={() => trade(openChart, "sell", true)}
                    className="cursor-pointer rounded-lg bg-scarlet px-3 py-2.5 text-sm font-black text-white shadow-xs hover:bg-scarlet-dark disabled:cursor-default disabled:opacity-40"
                  >
                    Sell
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
