"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import InvestChart from "@/components/InvestChart";
import { openCreditNotice, openSiteNotice } from "@/components/SiteNotice";
import {
  INVEST_REFRESH_MS,
  candlesFor,
  daysFor,
  formatDayLabel,
  formatSpot,
  previousClose,
  type InvestAssetId,
  type InvestBoard,
  type InvestCandle,
  type InvestDay,
  type InvestRange,
} from "@/lib/investments";
import { formatMoney } from "@/lib/money";
import { cleanTextFilterInput, startsWithText } from "@/lib/search";
import { lockPageScroll } from "@/lib/scrollLock";
import { createClient } from "@/lib/supabase/client";

type Holding = { asset_id: InvestAssetId; ounces: number; cost_cents: number; stop_usd?: number | null; take_usd?: number | null };
type ShareLot = {
  id: number;
  asset_id: InvestAssetId;
  cost_cents: number;
  stop_usd?: number | null;
  take_usd?: number | null;
  buy_txn_id?: string | null;
  bought_at?: string;
  sold_at?: string | null;
  sold_cents?: number | null;
};
type TradeKind = "basic" | "advanced";
type ViewTab = "main" | "trades" | "days";
type Account = { holdings: Holding[]; lots?: ShareLot[] };
type TradeRow = {
  id: string;
  title: string;
  detail: string;
  amount: string;
  when: string;
  metal: InvestAssetId;
  side: "buy" | "sell";
  ounces: number;
  cents: number;
  price: number;
  held: number;
  pnlCents: number | null;
};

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

const RANGE_NOTE: Record<InvestRange, string> = {
  "1h": "Hour shows the last 1 hour.",
  "1d": "Day shows the latest session.",
  "1w": "Week shows the last 5 days.",
  "1m": "Month shows the last 1 month.",
  "1y": "Year shows the last 1 year.",
};

function ownedLabel(count: number) {
  if (count < 1) return "You do not own any yet";
  return `You own ${count} ${count === 1 ? "ounce" : "ounces"}`;
}

function formatPnl(cents: number) {
  const sign = cents > 0 ? "+" : cents < 0 ? "-" : "";
  return `${sign}${formatMoney(Math.abs(cents))}`;
}

function pnlClass(cents: number) {
  if (cents > 0) return "text-money";
  if (cents < 0) return "text-scarlet";
  return "text-gray-700";
}

function sharesForBuys(rows: TradeRow[], lots: ShareLot[]) {
  const assigned = new Map<string, ShareLot[]>();
  const used = new Set<number>();
  for (const row of rows) {
    if (row.side !== "buy") continue;
    const linked = lots.filter((lot) => lot.buy_txn_id === row.id);
    if (!linked.length) continue;
    assigned.set(row.id, linked.slice().sort((a, b) => a.id - b.id));
    linked.forEach((lot) => used.add(lot.id));
  }
  const orphans = lots.filter((lot) => !used.has(lot.id) && !lot.buy_txn_id && !lot.sold_at).sort((a, b) => a.id - b.id);
  let orphanAt = 0;
  for (const row of [...rows].reverse()) {
    if (row.side !== "buy" || row.held < 1 || assigned.has(row.id)) continue;
    const take = orphans.slice(orphanAt, orphanAt + row.held);
    orphanAt += take.length;
    if (take.length) assigned.set(row.id, take);
  }
  return assigned;
}

function withRecordedPnl(rows: TradeRow[]) {
  const lots: Record<InvestAssetId, Array<{ id: string; left: number; centsEach: number }>> = { gold: [], silver: [] };
  const next = new Map<string, TradeRow>();
  for (const row of [...rows].reverse()) {
    const price = row.ounces > 0 ? row.cents / 100 / row.ounces : 0;
    if (row.side === "buy") {
      lots[row.metal].push({ id: row.id, left: row.ounces, centsEach: row.ounces > 0 ? row.cents / row.ounces : 0 });
      next.set(row.id, { ...row, price, held: row.ounces, pnlCents: null });
      continue;
    }
    let left = row.ounces;
    let costOut = 0;
    for (const lot of lots[row.metal]) {
      if (left <= 0) break;
      const take = Math.min(lot.left, left);
      costOut += Math.round(take * lot.centsEach);
      lot.left -= take;
      left -= take;
      const buy = next.get(lot.id);
      if (buy) next.set(lot.id, { ...buy, held: lot.left });
    }
    const sold = row.ounces - left;
    next.set(row.id, {
      ...row,
      price: sold > 0 ? costOut / 100 / sold : price,
      held: 0,
      pnlCents: row.cents - costOut,
    });
  }
  return rows.map((row) => next.get(row.id) || row);
}

function tradeFromTitle(title: string): { metal: InvestAssetId; detail: string; title: string } | null {
  const counted = title.match(/^(Bought|Sold) (\d+) ounces? of (Gold|Silver)$/i);
  const named = title.match(/^(Bought|Sold) (Gold|Silver)(?: · (\d+) ounces?)?(?: · (Stop loss|Take profit))?$/i);
  const match = counted || named;
  if (!match) return null;
  const side = match[1][0].toUpperCase() + match[1].slice(1).toLowerCase();
  const metalName = (counted ? match[3] : match[2]).toLowerCase();
  const ounces = Number(counted ? match[2] : match[3] || 0);
  const exit = named ? match[4] : "";
  return {
    metal: metalName === "silver" ? "silver" : "gold",
    title: `${side} ${metalName === "silver" ? "Silver" : "Gold"}`,
    detail: [ounces > 0 ? `${ounces} ${ounces === 1 ? "ounce" : "ounces"}` : "", exit].filter(Boolean).join(" · "),
  };
}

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
  const [lotStop, setLotStop] = useState<Record<number, string>>({});
  const [lotTake, setLotTake] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState(false);
  const [openChart, setOpenChart] = useState<InvestAssetId | null>(null);
  const [range, setRange] = useState<InvestRange>("1d");
  const [rangeCandles, setRangeCandles] = useState<Partial<Record<InvestRange, InvestCandle[]>>>({});
  const [lookupDays, setLookupDays] = useState<InvestDay[]>([]);
  const [viewTab, setViewTab] = useState<ViewTab>("main");
  const [tradeRows, setTradeRows] = useState<TradeRow[]>([]);
  const [daySearch, setDaySearch] = useState("");
  const ounceRefs = useRef<Record<InvestAssetId, HTMLInputElement | null>>({ gold: null, silver: null });
  const popupOunceRef = useRef<HTMLInputElement | null>(null);

  const loadAccount = useCallback(async () => {
    const { data, error } = await supabase.rpc("deez_invest_account");
    if (!error && data) {
      const next = data as Account;
      setAccount(next);
      setLotStop((current) => {
        const drafts = { ...current };
        for (const lot of next.lots || []) {
          if (lot.sold_at) continue;
          if (!(lot.id in drafts)) drafts[lot.id] = lot.stop_usd == null ? "" : String(lot.stop_usd);
        }
        return drafts;
      });
      setLotTake((current) => {
        const drafts = { ...current };
        for (const lot of next.lots || []) {
          if (lot.sold_at) continue;
          if (!(lot.id in drafts)) drafts[lot.id] = lot.take_usd == null ? "" : String(lot.take_usd);
        }
        return drafts;
      });
    }
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) return;
    const { data: profile } = await supabase.from("profiles").select("username, balance_cents").eq("user_id", auth.user.id).maybeSingle();
    if (profile) setBalanceCents(Number(profile.balance_cents) || 0);
    if (!profile?.username) return;
    const { data: txns } = await supabase
      .from("transactions")
      .select("id, title, cents_amount, date_time")
      .eq("username", profile.username)
      .order("created_at", { ascending: false });
    setTradeRows(
      (txns || []).flatMap((txn) => {
        const parsed = tradeFromTitle(String(txn.title || ""));
        if (!parsed) return [];
        const cents = Math.abs(Number(txn.cents_amount) || 0);
        const ounces = Number((parsed.detail.match(/^(\d+)/) || [])[1] || 0);
        return [{
          id: String(txn.id),
          title: parsed.title,
          detail: parsed.detail,
          amount: formatMoney(cents),
          when: formatDayLabel(String(txn.date_time || "")),
          metal: parsed.metal,
          side: parsed.title.startsWith("Sold") ? "sell" : "buy",
          ounces,
          cents,
          price: ounces > 0 ? cents / 100 / ounces : 0,
          held: 0,
          pnlCents: null,
        }];
      }),
    );
    setTradeRows((current) => withRecordedPnl(current));
  }, [supabase]);

  useEffect(() => {
    const cached = readCachedBoard();
    if (cached) setBoard(cached);
  }, []);

  useEffect(() => {
    let alive = true;
    const pull = async (target: InvestRange | "lite") => {
      try {
        const response = await fetch(target === "lite" ? "/api/investments?lite=1" : `/api/investments?range=${target}`);
        if (!response.ok) throw new Error();
        const body: InvestBoard = await response.json();
        if (!alive) return;
        if (target !== "lite" && body.candles?.length) {
          setRangeCandles((current) => ({ ...current, [target]: body.candles }));
        }
        if (body.days?.length) {
          setLookupDays((current) => (body.days.length >= current.length ? body.days : current));
        }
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
      if (!openChart) await pull("lite");
      const current = openChart ? range : "1d";
      if (openChart) {
        for (const id of ZOOM_ORDER) {
          if (id !== current) void pull(id);
        }
      }
      await pull(current);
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

  useEffect(() => {
    if (!openChart) return;
    return lockPageScroll();
  }, [openChart]);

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

  const saveLotProtection = async (lot: ShareLot) => {
    const stop = readLevel(lotStop[lot.id] ?? (lot.stop_usd == null ? "" : String(lot.stop_usd)));
    const take = readLevel(lotTake[lot.id] ?? (lot.take_usd == null ? "" : String(lot.take_usd)));
    if (stop === undefined || take === undefined) {
      openSiteNotice("Investments", "Enter a valid price, or leave it blank for none.");
      return;
    }
    const { data, error } = await supabase.rpc("deez_invest_protect_lot", { p_lot_id: lot.id, p_stop: stop, p_take: take });
    if (error) {
      openSiteNotice("Investments", error.message);
      return;
    }
    const next = data as Account;
    setAccount(next);
    setLotStop((current) => ({ ...current, [lot.id]: stop == null ? "" : String(stop) }));
    setLotTake((current) => ({ ...current, [lot.id]: take == null ? "" : String(take) }));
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
    if (side === "buy") {
      setStopInput((current) => ({ ...current, [asset]: "" }));
      setTakeInput((current) => ({ ...current, [asset]: "" }));
    }
    await loadAccount();
    openSiteNotice(
      "Investments",
      side === "buy"
        ? `You bought ${ounces} ${ounces === 1 ? "ounce" : "ounces"} of ${asset}.`
        : `You sold ${ounces} ${ounces === 1 ? "ounce" : "ounces"} of ${asset}.`,
    );
  };

  const sellLot = async (asset: InvestAssetId, lotId: number) => {
    setBusy(true);
    const { data, error } = await supabase.rpc("deez_invest_sell_lot", { p_lot_id: lotId });
    setBusy(false);
    if (error) {
      openSiteNotice("Investments", error.message);
      return;
    }
    setAccount(data as Account);
    await loadAccount();
    openSiteNotice("Investments", `You sold 1 ounce of ${asset}.`);
  };

  const sellOunces = async (asset: InvestAssetId, ounces: number) => {
    if (ounces < 1) return;
    setBusy(true);
    const { data, error } = await supabase.rpc("deez_invest_trade", {
      p_asset: asset,
      p_side: "sell",
      p_ounces: ounces,
      p_stop: null,
      p_take: null,
      p_protect: false,
    });
    setBusy(false);
    if (error) {
      openSiteNotice("Investments", error.message);
      return;
    }
    setAccount(data as Account);
    await loadAccount();
    openSiteNotice("Investments", `You sold ${ounces} ${ounces === 1 ? "ounce" : "ounces"} of ${asset}.`);
  };

  const chartCandles = openChart
    ? candlesFor({ candles: rangeCandles[range] || (board?.range === range ? board.candles : []) } as InvestBoard, openChart)
    : [];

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
                      setViewTab("main");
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
                    {!previous && <span className="text-sm font-black text-gray-500">Price now</span>}
                  </p>
                  <p className="text-xs font-bold uppercase tracking-wide text-gray-500">Per ounce</p>
                  <p className="mt-2 text-sm font-bold text-gray-700">
                    {ownedLabel(wholeOwned)}
                  </p>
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
                        {kind === "basic" ? "Basic Trade" : "Advanced Trade"}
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
                          placeholder="$0.00"
                          className="w-full rounded border border-scarlet px-3 py-2 font-mono text-sm text-scarlet placeholder:text-gray-400 focus:border-scarlet-dark focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-bold uppercase text-money">Take profit (optional)</label>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={takeInput[id]}
                          onChange={(event) => setTakeInput((current) => ({ ...current, [id]: event.target.value.replace(/[^\d.]/g, "") }))}
                          placeholder="$0.00"
                          className="w-full rounded border border-money px-3 py-2 font-mono text-sm text-money placeholder:text-gray-400 focus:border-money-dark focus:outline-none"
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
          <div className="fixed inset-0 z-[100000] flex flex-col overflow-hidden overscroll-none bg-white text-left">
            <div className="shrink-0">
              <div className="flex items-center justify-between gap-3 bg-black px-3 py-2">
                <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
                  <MetalBars metal={openChart} />
                  <span className="text-sm font-bold text-white">{openChart === "gold" ? "Gold" : "Silver"}</span>
                  <span className="text-xl font-black text-white">{price ? formatSpot(price) : "—"}</span>
                  {previous && (
                    <span className={up ? "text-money-bright" : "text-scarlet-bright"} aria-label={up ? "Up" : "Down"}>
                      {up ? "▲" : "▼"}
                    </span>
                  )}
                  {!previous && <span className="text-xs font-black text-gray-300">Price now</span>}
                  <span className="text-[10px] font-bold uppercase tracking-wide text-gray-400">Per ounce</span>
                  {wholeOwned > 0 && (
                    <span className="text-xs font-bold text-gray-300">
                      {ownedLabel(wholeOwned)}
                    </span>
                  )}
                </div>
                <button type="button" onClick={() => setOpenChart(null)} className="shrink-0 cursor-pointer px-1 text-2xl leading-none text-white hover:text-brand" aria-label="Close">
                  ✕
                </button>
              </div>
              <div className="h-1 bg-brand" />
              <div className="flex gap-1 bg-white px-2 py-1">
                {([
                  ["main", "Main"],
                  ["trades", "Trades"],
                  ["days", "Daily lookup"],
                ] as const).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setViewTab(id)}
                    aria-pressed={viewTab === id}
                    className={`cursor-pointer rounded px-2 py-1 text-[11px] font-black ${viewTab === id ? "bg-brand text-gray-900" : "bg-slate-100 text-gray-700"}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            {viewTab === "main" ? (
            <div className="flex min-h-0 flex-1 flex-col px-2 pt-1">
              <div className="min-h-0 flex-1 overflow-hidden">
                <InvestChart
                  key={openChart}
                  candles={chartCandles}
                  label={openChart === "gold" ? "Gold" : "Silver"}
                  range={range}
                  style="candle"
                  studies={[]}
                  fill
                />
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-1 py-1">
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
                <p className="text-[10px] font-semibold text-gray-500">{RANGE_NOTE[range]}</p>
              </div>
            </div>
            ) : viewTab === "trades" ? (
            <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
              {(() => {
                const rows = tradeRows.filter((row) => row.metal === openChart);
                const saleCents = Math.round(wholeOwned * price * 100);
                const heldCost = holding ? Number(holding.cost_cents) || 0 : 0;
                const overall = wholeOwned > 0 ? saleCents - heldCost : 0;
                return (
                  <>
                    {wholeOwned > 0 ? (
                    <div className="mb-3 rounded-lg border border-gray-200 px-3 py-2">
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <p className="text-sm font-black text-scarlet">SELL ALL</p>
                          <p className="text-xs font-semibold text-gray-700">Total sale price {formatMoney(saleCents)}</p>
                          <p className={`text-xs font-black ${pnlClass(overall)}`}>
                            {overall > 0 ? "Overall profit" : overall < 0 ? "Overall loss" : "Overall profit or loss"} {formatPnl(overall)}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => sellOunces(openChart, wholeOwned)}
                          className="cursor-pointer rounded-lg bg-scarlet px-3 py-2 text-sm font-black text-white disabled:opacity-40"
                        >
                          Sell all
                        </button>
                      </div>
                    </div>
                    ) : (
                      <p className="mb-3 text-sm font-semibold text-gray-700">You don't own any</p>
                    )}
                    <span className="mb-1 block text-[10px] font-black uppercase text-gray-500">History</span>
                    {rows.length ? (
                      <div className="overflow-hidden rounded-lg border border-gray-200">
                        <div className="grid grid-cols-[5.2rem_minmax(0,1fr)_minmax(0,1fr)_3.4rem] gap-1 bg-slate-50 px-2 py-2 text-[10px] font-black uppercase text-gray-500">
                          <span>Buy/Sell</span>
                          <span>Purchase Price</span>
                          <span>Profit/Loss</span>
                          <span></span>
                        </div>
                        {rows.map((row) => {
                          const invested = row.side === "buy" ? row.cents : Math.round(row.price * row.ounces * 100);
                          const livePnl = row.side === "buy" && row.held > 0
                            ? Math.round(row.held * price * 100) - Math.round(row.held * row.price * 100)
                            : row.pnlCents;
                          const shares = row.side === "buy" ? (sharesForBuys(rows, (account?.lots || []).filter((lot) => lot.asset_id === openChart)).get(row.id) || []) : [];
                          return (
                            <div key={row.id} className="border-t border-gray-100">
                              <div className="grid grid-cols-[5.2rem_minmax(0,1fr)_minmax(0,1fr)_3.4rem] items-center gap-1 px-2 py-2 text-xs font-semibold text-gray-800">
                                <span className={`font-black ${row.side === "sell" ? "text-scarlet" : "text-money"}`}>
                                  {row.side === "sell" ? "Sell" : "Buy"} ({row.ounces})
                                </span>
                                <span>{formatMoney(invested)}</span>
                                <span className={`font-black ${livePnl == null ? "text-gray-400" : pnlClass(livePnl)}`}>
                                  {livePnl == null ? "—" : formatPnl(livePnl)}
                                </span>
                                {row.side === "buy" && row.held > 0 && !shares.length ? (
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => sellOunces(openChart, row.held)}
                                    className="cursor-pointer rounded bg-scarlet px-2 py-1 text-[10px] font-black text-white disabled:opacity-50"
                                  >
                                    Sell
                                  </button>
                                ) : (
                                  <span />
                                )}
                              </div>
                              {shares.map((lot, index) => {
                                const open = !lot.sold_at;
                                const sharePnl = open
                                  ? Math.round(price * 100) - Number(lot.cost_cents || 0)
                                  : lot.sold_cents == null ? null : Number(lot.sold_cents) - Number(lot.cost_cents || 0);
                                return (
                                  <div key={lot.id} className="border-t border-gray-50 bg-slate-50 px-2 py-2">
                                    <div className="grid grid-cols-[5.2rem_minmax(0,1fr)_minmax(0,1fr)_3.4rem] items-center gap-1 text-xs font-semibold text-gray-800">
                                      <span>Share {index + 1}</span>
                                      <span>{formatMoney(Number(lot.cost_cents) || 0)}</span>
                                      <span className={`font-black ${sharePnl == null ? "text-gray-400" : pnlClass(sharePnl)}`}>
                                        {sharePnl == null ? "—" : formatPnl(sharePnl)}
                                      </span>
                                      {open ? (
                                        <button
                                          type="button"
                                          disabled={busy}
                                          onClick={() => sellLot(openChart, lot.id)}
                                          className="cursor-pointer rounded bg-scarlet px-2 py-1 text-[10px] font-black text-white disabled:opacity-50"
                                        >
                                          Sell
                                        </button>
                                      ) : (
                                        <span />
                                      )}
                                    </div>
                                    {open ? (
                                      <div className="mt-2 grid grid-cols-2 gap-2">
                                        <label>
                                          <span className="mb-0.5 block text-[10px] font-bold uppercase text-scarlet">Stop loss</span>
                                          <input
                                            type="text"
                                            inputMode="decimal"
                                            value={lotStop[lot.id] ?? (lot.stop_usd == null ? "" : String(lot.stop_usd))}
                                            onChange={(event) => setLotStop((current) => ({ ...current, [lot.id]: event.target.value.replace(/[^\d.]/g, "") }))}
                                            onBlur={() => saveLotProtection(lot)}
                                            placeholder="$0.00"
                                            className="w-full rounded border border-scarlet px-2 py-1 font-mono text-sm text-scarlet placeholder:text-gray-400 focus:border-scarlet-dark focus:outline-none"
                                          />
                                        </label>
                                        <label>
                                          <span className="mb-0.5 block text-[10px] font-bold uppercase text-money">Take profit</span>
                                          <input
                                            type="text"
                                            inputMode="decimal"
                                            value={lotTake[lot.id] ?? (lot.take_usd == null ? "" : String(lot.take_usd))}
                                            onChange={(event) => setLotTake((current) => ({ ...current, [lot.id]: event.target.value.replace(/[^\d.]/g, "") }))}
                                            onBlur={() => saveLotProtection(lot)}
                                            placeholder="$0.00"
                                            className="w-full rounded border border-money px-2 py-1 font-mono text-sm text-money placeholder:text-gray-400 focus:border-money-dark focus:outline-none"
                                          />
                                        </label>
                                      </div>
                                    ) : (
                                      <p className="mt-1 text-[10px] font-bold uppercase text-gray-500">
                                        {[
                                          lot.stop_usd ? `Stop loss ${formatSpot(Number(lot.stop_usd))}` : "Stop loss none",
                                          lot.take_usd ? `Take profit ${formatSpot(Number(lot.take_usd))}` : "Take profit none",
                                        ].join(" · ")}
                                      </p>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <p className="text-sm font-semibold text-gray-500">No trade history yet.</p>
                    )}
                  </>
                );
              })()}
            </div>
            ) : (
            <div className="flex min-h-0 flex-1 flex-col px-3 py-3">
              <label className="mb-2 block shrink-0">
                <span className="mb-1 block text-[10px] font-black uppercase text-gray-500">Search day</span>
                <input
                  type="text"
                  value={daySearch}
                  onChange={(event) => setDaySearch(cleanTextFilterInput(event.target.value))}
                  placeholder="Dec 24 2026"
                  className="w-full rounded border border-gray-300 px-2 py-1 text-sm text-black focus:border-brand focus:outline-none"
                />
              </label>
              <div className="grid shrink-0 grid-cols-5 gap-2 rounded-t-lg border border-b-0 border-gray-200 bg-slate-50 px-3 py-2 text-[10px] font-black uppercase text-gray-500">
                <span>Day</span>
                <span>Open</span>
                <span>High</span>
                <span>Low</span>
                <span>Close</span>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto rounded-b-lg border border-gray-200">
                {daysFor({ days: lookupDays } as InvestBoard, openChart)
                  .slice()
                  .reverse()
                  .filter((day) => {
                    const label = formatDayLabel(`${day.day}T00:00:00.000Z`).replace(/,/g, "");
                    return startsWithText(label, daySearch) || startsWithText(day.day, daySearch);
                  })
                  .map((day) => (
                    <div key={day.day} className="grid grid-cols-5 gap-2 border-t border-gray-100 px-3 py-2 text-xs font-semibold text-gray-800">
                      <span>{formatDayLabel(`${day.day}T00:00:00.000Z`)}</span>
                      <span>{formatSpot(Number(day.open_usd))}</span>
                      <span>{formatSpot(Number(day.high_usd))}</span>
                      <span>{formatSpot(Number(day.low_usd))}</span>
                      <span>{formatSpot(Number(day.close_usd))}</span>
                    </div>
                  ))}
                {!daysFor({ days: lookupDays } as InvestBoard, openChart).length && (
                  <p className="px-3 py-2 text-sm font-semibold text-gray-500">Daily prices are still loading.</p>
                )}
              </div>
            </div>
            )}
            <div className="shrink-0 border-t border-gray-100 bg-white px-3 py-2">
              <div className="flex items-start gap-3">
                <div className="flex w-[7.25rem] shrink-0 flex-col gap-1">
                  {(["basic", "advanced"] as const).map((kind) => (
                    <button
                      key={kind}
                      type="button"
                      onClick={() => setTradeKind((current) => ({ ...current, [openChart]: kind }))}
                      aria-pressed={tradeKind[openChart] === kind}
                      className={`cursor-pointer rounded px-2 py-1 text-left text-[10px] font-black ${tradeKind[openChart] === kind ? "bg-brand text-gray-900" : "bg-slate-100 text-gray-700"}`}
                    >
                      {kind === "basic" ? "Basic Trade" : "Advanced Trade"}
                    </button>
                  ))}
                </div>
                <div className="min-w-0 flex-1 space-y-2">
                  {tradeKind[openChart] === "advanced" && (
                    <div className="grid grid-cols-2 gap-2">
                      <label>
                        <span className="mb-0.5 block text-[10px] font-bold uppercase text-scarlet">Stop loss (optional)</span>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={stopInput[openChart]}
                          onChange={(event) => setStopInput((current) => ({ ...current, [openChart]: event.target.value.replace(/[^\d.]/g, "") }))}
                          placeholder="$0.00"
                          className="w-full rounded border border-scarlet px-2 py-1 font-mono text-sm text-scarlet placeholder:text-gray-400 focus:border-scarlet-dark focus:outline-none"
                        />
                      </label>
                      <label>
                        <span className="mb-0.5 block text-[10px] font-bold uppercase text-money">Take profit (optional)</span>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={takeInput[openChart]}
                          onChange={(event) => setTakeInput((current) => ({ ...current, [openChart]: event.target.value.replace(/[^\d.]/g, "") }))}
                          placeholder="$0.00"
                          className="w-full rounded border border-money px-2 py-1 font-mono text-sm text-money placeholder:text-gray-400 focus:border-money-dark focus:outline-none"
                        />
                      </label>
                    </div>
                  )}
                  <div className="flex flex-wrap items-end gap-x-3 gap-y-1">
                    <label className="w-28">
                      <span className="mb-0.5 block text-[10px] font-bold uppercase text-gray-700">Ounces</span>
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
                        className="w-full rounded border border-gray-300 px-2 py-1 font-mono text-sm text-black focus:border-brand focus:outline-none"
                      />
                    </label>
                    <div className="pb-1 text-xs text-gray-500">
                      <p>Whole ounces only</p>
                      <p>
                        Available: <strong>{balanceCents !== null ? formatMoney(balanceCents) : "$—"}</strong>
                      </p>
                    </div>
                  </div>
                </div>
              </div>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => trade(openChart, "buy", true)}
                  className="cursor-pointer rounded-lg bg-money px-3 py-2 text-sm font-black text-white shadow-xs hover:bg-money-dark disabled:opacity-50"
                >
                  Buy
                </button>
                <button
                  type="button"
                  disabled={busy || wholeOwned < 1}
                  onClick={() => trade(openChart, "sell", true)}
                  className="cursor-pointer rounded-lg bg-scarlet px-3 py-2 text-sm font-black text-white shadow-xs hover:bg-scarlet-dark disabled:cursor-default disabled:opacity-40"
                >
                  Sell
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
