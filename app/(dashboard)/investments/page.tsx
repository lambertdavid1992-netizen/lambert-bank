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

type Holding = { asset_id: InvestAssetId; ounces: number; cost_cents: number; stop_usd?: number | null; take_usd?: number | null };
type TradeKind = "basic" | "advanced";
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

const RANGES = [
  ["1y", "Year"],
  ["1m", "Month"],
  ["1w", "Week"],
  ["1d", "Day"],
  ["1h", "Hour"],
] as const;

const ZOOM_ORDER: InvestRange[] = ["1y", "1m", "1w", "1d", "1h"];

function ZoomGlass({ plus }: { plus: boolean }) {
  return (
    <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
      <circle cx="10.5" cy="10.5" r="6" />
      <path d="M15 15.5 20 20.5" strokeLinecap="round" />
      <path d={plus ? "M10.5 7.8v5.4M7.8 10.5h5.4" : "M7.8 10.5h5.4"} strokeLinecap="round" />
    </svg>
  );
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
  const [tradeKind, setTradeKind] = useState<Record<InvestAssetId, TradeKind>>({ gold: "basic", silver: "basic" });
  const [stopInput, setStopInput] = useState<Record<InvestAssetId, string>>({ gold: "", silver: "" });
  const [takeInput, setTakeInput] = useState<Record<InvestAssetId, string>>({ gold: "", silver: "" });
  const [busy, setBusy] = useState(false);
  const [openChart, setOpenChart] = useState<InvestAssetId | null>(null);
  const [range, setRange] = useState<InvestRange>("1d");
  const ounceRefs = useRef<Record<InvestAssetId, HTMLInputElement | null>>({ gold: null, silver: null });
  const popupOunceRef = useRef<HTMLInputElement | null>(null);

  const loadAccount = useCallback(async () => {
    const { data, error } = await supabase.rpc("deez_invest_account");
    if (!error && data) {
      const next = data as Account;
      setAccount(next);
      setStopInput((current) => ({
        gold: current.gold || String(next.holdings.find((item) => item.asset_id === "gold")?.stop_usd ?? ""),
        silver: current.silver || String(next.holdings.find((item) => item.asset_id === "silver")?.stop_usd ?? ""),
      }));
      setTakeInput((current) => ({
        gold: current.gold || String(next.holdings.find((item) => item.asset_id === "gold")?.take_usd ?? ""),
        silver: current.silver || String(next.holdings.find((item) => item.asset_id === "silver")?.take_usd ?? ""),
      }));
    }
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

  const readLevel = (raw: string) => {
    const text = raw.trim();
    if (!text) return null;
    const value = Number(text);
    if (!Number.isFinite(value) || value <= 0) return undefined;
    return value;
  };

  const saveProtection = async (asset: InvestAssetId) => {
    if (tradeKind[asset] !== "advanced") return;
    const holding = account?.holdings.find((item) => item.asset_id === asset);
    if (!holding || Math.floor(Number(holding.ounces)) < 1) return;
    const stop = readLevel(stopInput[asset]);
    const take = readLevel(takeInput[asset]);
    if (stop === undefined || take === undefined) {
      openSiteNotice("Investments", "Enter a valid price, or leave it blank for none.");
      return;
    }
    const { data, error } = await supabase.rpc("deez_invest_protect", { p_asset: asset, p_stop: stop, p_take: take });
    if (error) {
      openSiteNotice("Investments", error.message);
      return;
    }
    setAccount(data as Account);
  };

  const trade = async (asset: InvestAssetId, side: "buy" | "sell", fromPopup = false) => {
    const ounces = readOunces(asset, fromPopup);
    if (ounces == null) return;
    const quote = board?.quotes.find((item) => item.asset_id === asset);
    const price = quote ? Number(quote.price_usd) : 0;
    const costCents = Math.round(ounces * price * 100);
    const input = fromPopup ? popupOunceRef.current : ounceRefs.current[asset];
    const advanced = tradeKind[asset] === "advanced" && side === "buy";
    const stop = advanced ? readLevel(stopInput[asset]) : null;
    const take = advanced ? readLevel(takeInput[asset]) : null;
    if (stop === undefined || take === undefined) {
      openSiteNotice("Investments", "Enter a valid price, or leave it blank for none.");
      return;
    }
    if (side === "buy") {
      if (balanceCents === null || costCents > balanceCents) {
        input?.setCustomValidity("Value exceeds available balance.");
        input?.reportValidity();
        return;
      }
    }
    setBusy(true);
    const { data, error } = await supabase.rpc("deez_invest_trade", {
      p_asset: asset,
      p_side: side,
      p_ounces: ounces,
      p_stop: stop,
      p_take: take,
      p_protect: advanced,
    });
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
                  <p className="flex flex-wrap items-center gap-2 text-3xl font-black text-gray-900">
                    {price ? formatSpot(price) : "—"}
                    {previous && (
                      <span className={up ? "text-money" : "text-scarlet"} aria-label={up ? "Up" : "Down"}>
                        {up ? "▲" : "▼"}
                      </span>
                    )}
                    <span className={`text-sm font-black ${previous ? (up ? "text-money" : "text-scarlet") : "text-gray-500"}`}>
                      {previous ? (up ? "Up today" : "Down today") : "Price now"}
                    </span>
                  </p>
                  <p className="text-xs font-bold uppercase tracking-wide text-gray-500">Per ounce</p>
                  <p className="mt-2 text-sm font-bold text-gray-700">
                    {wholeOwned > 0 ? `You own ${wholeOwned} ${wholeOwned === 1 ? "ounce" : "ounces"}` : "You do not own any yet"}
                  </p>
                  {wholeOwned > 0 && (holding?.stop_usd || holding?.take_usd) && (
                    <p className="mt-1 text-xs font-semibold text-gray-600">
                      {[holding?.stop_usd ? `Stop loss ${formatSpot(Number(holding.stop_usd))}` : "", holding?.take_usd ? `Take profit ${formatSpot(Number(holding.take_usd))}` : ""].filter(Boolean).join(" · ")}
                    </p>
                  )}
                </div>
                <div className="space-y-3 px-4 py-4">
                  <div className="flex gap-1">
                    {(["basic", "advanced"] as const).map((kind) => (
                      <button
                        key={kind}
                        type="button"
                        onClick={() => setTradeKind((current) => ({ ...current, [id]: kind }))}
                        aria-pressed={tradeKind[id] === kind}
                        className={`cursor-pointer rounded px-2 py-0.5 text-[10px] font-black ${tradeKind[id] === kind ? "bg-brand text-gray-900" : "bg-slate-100 text-gray-700"}`}
                      >
                        {kind === "basic" ? "Basic trading" : "Advanced trading"}
                      </button>
                    ))}
                  </div>
                  {tradeKind[id] === "advanced" && (
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="mb-1 block text-xs font-bold uppercase text-scarlet">Stop loss (optional)</label>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={stopInput[id]}
                          onChange={(event) => setStopInput((current) => ({ ...current, [id]: event.target.value.replace(/[^\d.]/g, "") }))}
                          onBlur={() => saveProtection(id)}
                          placeholder="None"
                          className="w-full rounded border border-scarlet px-3 py-2 font-mono text-sm text-scarlet focus:border-scarlet-dark focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-bold uppercase text-money">Take profit (optional)</label>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={takeInput[id]}
                          onChange={(event) => setTakeInput((current) => ({ ...current, [id]: event.target.value.replace(/[^\d.]/g, "") }))}
                          onBlur={() => saveProtection(id)}
                          placeholder="None"
                          className="w-full rounded border border-money px-3 py-2 font-mono text-sm text-money focus:border-money-dark focus:outline-none"
                        />
                      </div>
                    </div>
                  )}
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
            <div className="flex max-h-[92vh] w-full max-w-[min(96vw,80rem)] flex-col overflow-hidden rounded-xl border border-gray-200 bg-white text-left shadow-2xl">
              <div className="shrink-0">
                <div className="flex items-center justify-between bg-black px-4 py-3">
                  <div className="min-w-0">
                    <p className="flex items-center gap-2 text-xs font-bold text-white">
                      <MetalBars metal={openChart} />
                      {openChart === "gold" ? "Gold" : "Silver"}
                    </p>
                    <p className="mt-1 flex flex-wrap items-center gap-2 text-2xl font-black text-white">
                      {price ? formatSpot(price) : "—"}
                      {previous && (
                        <span className={up ? "text-money-bright" : "text-scarlet-bright"} aria-label={up ? "Up" : "Down"}>
                          {up ? "▲" : "▼"}
                        </span>
                      )}
                      <span className={`text-sm font-black ${previous ? (up ? "text-money-bright" : "text-scarlet-bright") : "text-gray-300"}`}>
                        {previous ? (up ? "Up today" : "Down today") : "Price now"}
                      </span>
                    </p>
                    <p className="text-[10px] font-bold uppercase tracking-wide text-gray-400">Per ounce</p>
                  </div>
                  <button type="button" onClick={() => setOpenChart(null)} className="cursor-pointer text-lg leading-none text-gray-400 hover:text-white" aria-label="Close">
                    ✕
                  </button>
                </div>
                <div className="h-1 bg-brand" />
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto">
                <div className="px-4 pt-3">
                  <p className="text-sm font-bold text-gray-700">
                    {wholeOwned > 0 ? `You own ${wholeOwned} ${wholeOwned === 1 ? "ounce" : "ounces"}` : "You do not own any yet"}
                  </p>
                  {wholeOwned > 0 && (holding?.stop_usd || holding?.take_usd) && (
                    <p className="mt-1 text-xs font-semibold text-gray-600">
                      {[holding?.stop_usd ? `Stop loss ${formatSpot(Number(holding.stop_usd))}` : "", holding?.take_usd ? `Take profit ${formatSpot(Number(holding.take_usd))}` : ""].filter(Boolean).join(" · ")}
                    </p>
                  )}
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
                  <div className="mt-1.5 flex flex-wrap items-center gap-1">
                    <button
                      type="button"
                      aria-label="Zoom out"
                      disabled={range === "1y"}
                      onClick={() => setRange(ZOOM_ORDER[Math.max(0, ZOOM_ORDER.indexOf(range) - 1)])}
                      className="flex h-6 w-6 cursor-pointer items-center justify-center rounded bg-slate-100 text-gray-800 disabled:cursor-default disabled:opacity-40"
                    >
                      <ZoomGlass plus={false} />
                    </button>
                    {RANGES.map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setRange(id)}
                        aria-pressed={range === id}
                        className={`cursor-pointer rounded px-1.5 py-0.5 text-[10px] font-black ${
                          range === id ? "bg-brand text-gray-900" : "bg-slate-100 text-gray-700"
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                    <button
                      type="button"
                      aria-label="Zoom in"
                      disabled={range === "1h"}
                      onClick={() => setRange(ZOOM_ORDER[Math.min(ZOOM_ORDER.length - 1, ZOOM_ORDER.indexOf(range) + 1)])}
                      className="flex h-6 w-6 cursor-pointer items-center justify-center rounded bg-slate-100 text-gray-800 disabled:cursor-default disabled:opacity-40"
                    >
                      <ZoomGlass plus />
                    </button>
                  </div>
                  <p className="mt-2 text-xs font-semibold text-gray-500">Drag the chart to look earlier or later. Click to add a price line, and click the line again to remove it.</p>
                </div>
              </div>
              <div className="shrink-0 space-y-3 border-t border-gray-100 bg-white px-4 py-4">
                <div className="flex gap-1">
                  {(["basic", "advanced"] as const).map((kind) => (
                    <button
                      key={kind}
                      type="button"
                      onClick={() => setTradeKind((current) => ({ ...current, [openChart]: kind }))}
                      aria-pressed={tradeKind[openChart] === kind}
                      className={`cursor-pointer rounded px-2 py-0.5 text-[10px] font-black ${tradeKind[openChart] === kind ? "bg-brand text-gray-900" : "bg-slate-100 text-gray-700"}`}
                    >
                      {kind === "basic" ? "Basic trading" : "Advanced trading"}
                    </button>
                  ))}
                </div>
                {tradeKind[openChart] === "advanced" && (
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="mb-1 block text-xs font-bold uppercase text-scarlet">Stop loss (optional)</label>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={stopInput[openChart]}
                        onChange={(event) => setStopInput((current) => ({ ...current, [openChart]: event.target.value.replace(/[^\d.]/g, "") }))}
                        onBlur={() => saveProtection(openChart)}
                        placeholder="None"
                        className="w-full rounded border border-scarlet px-3 py-2 font-mono text-sm text-scarlet focus:border-scarlet-dark focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-bold uppercase text-money">Take profit (optional)</label>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={takeInput[openChart]}
                        onChange={(event) => setTakeInput((current) => ({ ...current, [openChart]: event.target.value.replace(/[^\d.]/g, "") }))}
                        onBlur={() => saveProtection(openChart)}
                        placeholder="None"
                        className="w-full rounded border border-money px-3 py-2 font-mono text-sm text-money focus:border-money-dark focus:outline-none"
                      />
                    </div>
                  </div>
                )}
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
