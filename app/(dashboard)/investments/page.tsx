"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import InvestChart from "@/components/InvestChart";
import { enterDetailFullScreen, useDetailFullScreen } from "@/components/PetFullScreen";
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
import { utcDateTime } from "@/lib/utc";

type Holding = { asset_id: InvestAssetId; ounces: number; cost_cents: number; stop_usd?: number | null; take_usd?: number | null };
type ShareLot = {
  id: number;
  asset_id: InvestAssetId;
  ounces?: number;
  cost_cents: number;
  stop_usd?: number | null;
  take_usd?: number | null;
  buy_txn_id?: string | null;
  bought_at?: string;
  sold_at?: string | null;
  sold_cents?: number | null;
};
type TradeKind = "basic" | "advanced";
type ViewTab = "main" | "holdings" | "history" | "days";
type HistoryTab = "holding" | "history";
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
  at?: number;
};

const METALS: InvestAssetId[] = ["gold", "silver"];
const BOARD_CACHE = "deez-invest-board-v1";
const VIEW_CACHE = "deez-invest-view-v1";

type SavedView = { chart: InvestAssetId; tab: ViewTab; history: HistoryTab; range: InvestRange };

function isChart(value: unknown): value is InvestAssetId {
  return value === "gold" || value === "silver";
}

function isViewTab(value: unknown): value is ViewTab {
  return value === "main" || value === "holdings" || value === "history" || value === "days";
}

function savedViewTab(value: unknown, history: unknown): ViewTab {
  if (value === "trades") return history === "history" || history === "buy" || history === "sell" ? "history" : "holdings";
  return isViewTab(value) ? value : "main";
}

function savedHistoryTab(value: unknown): HistoryTab {
  if (value === "buy" || value === "sell" || value === "history") return "history";
  return "holding";
}

function isRange(value: unknown): value is InvestRange {
  return value === "1y" || value === "1m" || value === "1w" || value === "1d" || value === "1h";
}

function readSavedView(): SavedView | null {
  try {
    const raw = sessionStorage.getItem(VIEW_CACHE);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedView>;
    if (!isChart(parsed.chart)) return null;
    return {
      chart: parsed.chart,
      tab: savedViewTab(parsed.tab, parsed.history),
      history: savedViewTab(parsed.tab, parsed.history) === "history" ? "history" : "holding",
      range: isRange(parsed.range) ? parsed.range : "1d",
    };
  } catch {
    return null;
  }
}

function writeSavedView(view: SavedView | null) {
  try {
    if (!view) sessionStorage.removeItem(VIEW_CACHE);
    else sessionStorage.setItem(VIEW_CACHE, JSON.stringify(view));
  } catch {
    /* ignore quota errors */
  }
}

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

function formatOunces(count: number) {
  return Math.floor(count).toLocaleString("en-US");
}

function formatPnl(cents: number) {
  const sign = cents > 0 ? "+" : cents < 0 ? "-" : "";
  return `${sign}${formatMoney(Math.abs(cents))}`;
}

function formatLevel(price: number) {
  return `$${price.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function buySpotUsd(cents: number, ounces: number) {
  return ounces > 0 ? cents / 100 / ounces : 0;
}

function historyTextWidth(node: HTMLElement) {
  const range = document.createRange();
  range.selectNodeContents(node);
  return Math.ceil(range.getBoundingClientRect().width);
}

function historyColumnWidth(root: HTMLElement, column: string) {
  const nodes = Array.from(root.querySelectorAll<HTMLElement>(`[data-history-col="${column}"]`));
  return nodes.reduce((max, node) => Math.max(max, historyTextWidth(node)), 0);
}

function mobileTradingWidth() {
  return window.matchMedia("(max-width: 767px)").matches;
}

const HISTORY_COLUMNS = [
  ["type", "Type"],
  ["amount", "Amount"],
  ["invested", "Invested"],
  ["buy", "Buy price"],
  ["sell", "Sell price"],
  ["pnl", "Profit/Loss"],
  ["time", "Timestamp"],
] as const;
type HistoryColumn = (typeof HISTORY_COLUMNS)[number][0];
/** Invested and profit/loss always show; the rest join in this order as room allows. */
const HISTORY_EXTRAS: HistoryColumn[] = ["sell", "type", "buy", "amount", "time"];
const HOLDING_EXTRAS = ["buy", "amount"] as const;

function extrasThatFit(widths: number[], base: number, room: number, gap: number, spare = 0) {
  let used = base;
  let count = 0;
  for (const width of widths) {
    used += gap + width;
    const last = count === widths.length - 1;
    if (used - (last ? spare : 0) > room) break;
    count += 1;
  }
  return count;
}

function historyExtrasThatFit(root: HTMLElement) {
  const gap = window.matchMedia("(min-width: 640px)").matches ? 12 : 8;
  const arrow = 20 + gap;
  const base = historyColumnWidth(root, "invested") + gap + historyColumnWidth(root, "pnl") + arrow;
  return extrasThatFit(HISTORY_EXTRAS.map((column) => historyColumnWidth(root, column) + 2), base + 4, root.clientWidth - 16, gap, arrow);
}

/** One shared set of column widths, so every holdings row lines up with the header. */
function holdingLayout(root: HTMLElement) {
  const gap = window.matchMedia("(min-width: 640px)").matches ? 12 : 8;
  const widths = new Map<string, number>();
  for (const node of Array.from(root.querySelectorAll<HTMLElement>("[data-holding-col]"))) {
    const column = node.dataset.holdingCol || "";
    // Undo any shrink so the choice of columns does not flip back and forth.
    const scale = Number(node.closest<HTMLElement>("[data-holding-scale]")?.dataset.holdingScale || 1);
    widths.set(column, Math.max(widths.get(column) || 0, Math.ceil(historyTextWidth(node) / scale) + 3));
  }
  const width = (column: string) => widths.get(column) || 0;
  const edit = Math.ceil(root.querySelector<HTMLElement>("[data-protect-edit-measure]")?.getBoundingClientRect().width || 0);
  const stop = Math.max(edit, width("stop"));
  const take = Math.max(edit, width("take"));
  const room = root.clientWidth - 16;
  const button = 19 + gap;
  const all = [width("amount"), width("invested"), width("buy"), width("pnl"), stop, take];
  const grid = (columns: number[], buttons: number) =>
    [...columns.map((size) => `minmax(${size}px, 1fr)`), ...Array<string>(buttons).fill("19px")].join(" ");
  if (!mobileTradingWidth() && all.reduce((sum, size) => sum + size + gap, 19) <= room) {
    return { overflow: false, extras: HOLDING_EXTRAS.length as number, grid: grid(all, 1), scale: 1 };
  }
  const base = width("invested") + gap + width("pnl") + 2 * button;
  const extras = extrasThatFit(HOLDING_EXTRAS.map(width), base, room, gap);
  const columns = [
    ...(extras >= 2 ? [width("amount")] : []),
    width("invested"),
    ...(extras >= 1 ? [width("buy")] : []),
    width("pnl"),
  ];
  const text = width("invested") + width("pnl");
  if (base > room && text > 0) {
    // Even the two main columns are too wide, so shrink their text to fit.
    const scale = Math.max(0.6, Math.floor(((room - gap - 2 * button) / text) * 100) / 100);
    return { overflow: true, extras: 0, grid: grid(columns.map((size) => Math.ceil(size * scale)), 2), scale };
  }
  return { overflow: true, extras, grid: grid(columns, 2), scale: 1 };
}

function cleanPriceInput(raw: string) {
  const text = raw.replace(/[^\d.]/g, "");
  const dot = text.indexOf(".");
  if (dot < 0) return text;
  return `${text.slice(0, dot + 1)}${text.slice(dot + 1).replace(/\./g, "").slice(0, 2)}`;
}

function sellResultText(receiveCents: number, pnlCents: number) {
  const receive = `You will receive ${formatMoney(receiveCents)}.`;
  if (pnlCents > 0) return `${receive} You are at a profit of ${formatPnl(pnlCents)}.`;
  if (pnlCents < 0) return `${receive} You are at a loss of ${formatPnl(pnlCents)}.`;
  return `${receive} You are at break even.`;
}

function pnlClass(cents: number) {
  if (cents > 0) return "text-money";
  if (cents < 0) return "text-scarlet";
  return "text-gray-700";
}

function lotOunces(lot: ShareLot) {
  return Math.max(1, Math.floor(Number(lot.ounces) || 1));
}

function sharesForBuys(rows: TradeRow[], lots: ShareLot[]) {
  const assigned = new Map<string, ShareLot[]>();
  const used = new Set<number>();
  for (const row of rows) {
    if (row.side !== "buy") continue;
    const linked = lots.filter((lot) => lot.buy_txn_id != null && String(lot.buy_txn_id) === String(row.id));
    if (!linked.length) continue;
    assigned.set(row.id, linked.slice().sort((a, b) => a.id - b.id));
    linked.forEach((lot) => used.add(lot.id));
  }
  const orphans = lots.filter((lot) => !used.has(lot.id) && !lot.buy_txn_id && !lot.sold_at).sort((a, b) => a.id - b.id);
  let orphanAt = 0;
  for (const row of [...rows].reverse()) {
    if (row.side !== "buy" || row.held < 1 || assigned.has(row.id)) continue;
    const take: ShareLot[] = [];
    let got = 0;
    while (orphanAt < orphans.length && got < row.held) {
      take.push(orphans[orphanAt]);
      got += lotOunces(orphans[orphanAt]);
      orphanAt += 1;
    }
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

function lotTradeRow(id: string, side: "buy" | "sell", lots: ShareLot[], when: string): TradeRow {
  const metal = lots[0].asset_id;
  const ounces = lots.reduce((sum, lot) => sum + lotOunces(lot), 0);
  const cost = lots.reduce((sum, lot) => sum + (Number(lot.cost_cents) || 0), 0);
  const cents = side === "buy" ? cost : lots.reduce((sum, lot) => sum + (Number(lot.sold_cents) || 0), 0);
  return {
    id,
    title: `${side === "buy" ? "Bought" : "Sold"} ${metal === "silver" ? "Silver" : "Gold"}`,
    detail: `${ounces} ${ounces === 1 ? "ounce" : "ounces"}`,
    amount: formatMoney(cents),
    when,
    metal,
    side,
    ounces,
    cents,
    price: ounces > 0 ? cost / 100 / ounces : 0,
    held: side === "buy" ? lots.reduce((sum, lot) => sum + (lot.sold_at ? 0 : lotOunces(lot)), 0) : 0,
    pnlCents: side === "sell" ? cents - cost : null,
    at: Date.parse(when) || 0,
  };
}

/** Adds trades whose holdings exist but whose wallet transactions are missing. */
function withMissingTrades(rows: TradeRow[], lots: ShareLot[]) {
  const known = new Set(rows.map((row) => row.id));
  const linked = new Set(lots.map((lot) => String(lot.buy_txn_id ?? "")));
  const legacy = new Set(rows.filter((row) => row.side === "buy" && !linked.has(row.id)).map((row) => row.metal));
  const buys = new Map<string, ShareLot[]>();
  const sells = new Map<string, ShareLot[]>();
  const add = (groups: Map<string, ShareLot[]>, key: string, lot: ShareLot) => groups.set(key, [...(groups.get(key) || []), lot]);
  for (const lot of lots) {
    if (lot.buy_txn_id ? known.has(String(lot.buy_txn_id)) : legacy.has(lot.asset_id)) continue;
    add(buys, lot.buy_txn_id ? String(lot.buy_txn_id) : `lot-${lot.id}`, lot);
    if (lot.sold_at && lot.sold_cents != null) add(sells, `lot-sale-${lot.asset_id}-${lot.sold_at}`, lot);
  }
  if (!buys.size) return rows;
  const extra: TradeRow[] = [];
  for (const [id, group] of sells) {
    const sale = lotTradeRow(id, "sell", group, group[0].sold_at || "");
    // A sale recorded after the purchase went missing is already listed.
    const recorded = rows.find((row) => row.side === "sell" && row.metal === sale.metal && Math.abs((row.at || 0) - (sale.at || 0)) < 5000);
    if (recorded) {
      if (recorded.cents === sale.cents) {
        recorded.price = sale.price;
        recorded.pnlCents = sale.pnlCents;
      }
    } else extra.push(sale);
  }
  for (const [id, group] of buys) extra.push(lotTradeRow(id, "buy", group, group[0].bought_at || ""));
  return [...rows, ...extra].sort((a, b) => (b.at || 0) - (a.at || 0));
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
  const [editingProtect, setEditingProtect] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [openChart, setOpenChart] = useState<InvestAssetId | null>(null);
  const [range, setRange] = useState<InvestRange>("1d");
  const [rangeCandles, setRangeCandles] = useState<Partial<Record<InvestRange, InvestCandle[]>>>({});
  const [lookupDays, setLookupDays] = useState<InvestDay[]>([]);
  const [viewTab, setViewTab] = useState<ViewTab>("main");
  const [historyTab, setHistoryTab] = useState<HistoryTab>("holding");
  const [sellAsk, setSellAsk] = useState<{ message: string; confirm: () => void } | null>(null);
  const [tradeRows, setTradeRows] = useState<TradeRow[]>([]);
  const [daySearch, setDaySearch] = useState("");
  const ounceRefs = useRef<Record<InvestAssetId, HTMLInputElement | null>>({ gold: null, silver: null });
  const popupOunceRef = useRef<HTMLInputElement | null>(null);
  const historyTableRef = useRef<HTMLDivElement | null>(null);
  const [viewReady, setViewReady] = useState(false);
  const [protectOverflow, setProtectOverflow] = useState(false);
  const [expandedHolding, setExpandedHolding] = useState<string | null>(null);
  const [historyExtras, setHistoryExtras] = useState(HISTORY_EXTRAS.length);
  const [holdingExtras, setHoldingExtras] = useState<number>(HOLDING_EXTRAS.length);
  const [holdingGrid, setHoldingGrid] = useState("");
  const [holdingScale, setHoldingScale] = useState(1);
  const historyPriceDrop = historyExtras < HISTORY_EXTRAS.length;
  const [expandedHistory, setExpandedHistory] = useState<string | null>(null);

  useLayoutEffect(() => {
    const saved = readSavedView();
    if (saved) {
      setOpenChart(saved.chart);
      setViewTab(saved.tab);
      setHistoryTab(saved.history);
      setRange(saved.range);
    }
    setViewReady(true);
  }, []);

  useEffect(() => {
    if (!viewReady) return;
    writeSavedView(openChart ? { chart: openChart, tab: viewTab, history: historyTab, range } : null);
  }, [viewReady, openChart, viewTab, historyTab, range]);

  useLayoutEffect(() => {
    if (historyTab !== "holding" || viewTab !== "holdings" || !openChart) {
      setProtectOverflow(false);
      return;
    }
    const root = historyTableRef.current;
    if (!root) {
      setProtectOverflow(false);
      return;
    }
    const update = () => {
      const next = holdingLayout(root);
      setProtectOverflow(next.overflow);
      setHoldingExtras(next.extras);
      setHoldingGrid(next.grid);
      setHoldingScale(next.scale);
    };
    update();
    let alive = true;
    void document.fonts?.ready.then(() => { if (alive) update(); });
    const observer = new ResizeObserver(update);
    observer.observe(root);
    return () => {
      alive = false;
      observer.disconnect();
    };
  }, [historyTab, viewTab, openChart, account, tradeRows, editingProtect, lotStop, lotTake, board, expandedHolding]);

  useLayoutEffect(() => {
    if (viewTab !== "history" || !openChart) {
      setHistoryExtras(HISTORY_EXTRAS.length);
      setExpandedHistory(null);
      return;
    }
    const root = historyTableRef.current;
    if (!root) {
      setHistoryExtras(HISTORY_EXTRAS.length);
      return;
    }
    const update = () => {
      const next = historyExtrasThatFit(root);
      setHistoryExtras(next);
      if (next === HISTORY_EXTRAS.length) setExpandedHistory((current) => (current ? null : current));
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(root);
    return () => observer.disconnect();
  }, [viewTab, openChart, account, tradeRows, board]);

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
    // Only trade transactions, in pages, so a busy wallet cannot push older trades out.
    const txns: Array<{ id: string; title: string; cents_amount: number; date_time: string; created_at: string }> = [];
    const pageSize = 1000;
    for (let from = 0; ; from += pageSize) {
      const { data: page, error: pageError } = await supabase
        .from("transactions")
        .select("id, title, cents_amount, date_time, created_at")
        .eq("username", profile.username)
        .or("title.ilike.Bought *,title.ilike.Sold *")
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range(from, from + pageSize - 1);
      if (pageError) break;
      txns.push(...(page || []));
      if (!page || page.length < pageSize) break;
    }
    const recorded = (txns || []).flatMap((txn): TradeRow[] => {
        const parsed = tradeFromTitle(String(txn.title || ""));
        if (!parsed) return [];
        const cents = Math.abs(Number(txn.cents_amount) || 0);
        const ounces = Number((parsed.detail.match(/^(\d+)/) || [])[1] || 0);
        return [{
          id: String(txn.id),
          title: parsed.title,
          detail: parsed.detail,
          amount: formatMoney(cents),
          when: String(txn.date_time || ""),
          metal: parsed.metal,
          side: parsed.title.startsWith("Sold") ? "sell" : "buy",
          ounces,
          cents,
          price: ounces > 0 ? cents / 100 / ounces : 0,
          held: 0,
          pnlCents: null,
          at: Date.parse(txn.created_at) || 0,
        }];
      });
    setTradeRows(withMissingTrades(withRecordedPnl(recorded), (!error && (data as Account | null)?.lots) || []));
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

  useDetailFullScreen(Boolean(openChart), () => {
    setOpenChart(null);
    setSellAsk(null);
    writeSavedView(null);
  });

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
    const text = raw.trim().replace(/^\$/, "").replace(/,/g, "");
    if (!text) return null;
    const value = Number(text);
    if (!Number.isFinite(value) || value < 0) return undefined;
    if (value === 0) return null;
    return Math.round(value * 100) / 100;
  };

  const costForSell = (asset: InvestAssetId, ounces: number, lotId?: number) => {
    const openLots = (account?.lots || [])
      .filter((lot) => lot.asset_id === asset && !lot.sold_at)
      .sort((a, b) => a.id - b.id);
    if (lotId != null) {
      const lot = openLots.find((item) => item.id === lotId);
      return lot ? Number(lot.cost_cents) || 0 : 0;
    }
    let left = ounces;
    let cost = 0;
    for (const lot of openLots) {
      if (left <= 0) break;
      const held = lotOunces(lot);
      const take = Math.min(held, left);
      const lotCost = Number(lot.cost_cents) || 0;
      cost += take === held ? lotCost : Math.round(lotCost * take / held);
      left -= take;
    }
    if (left <= 0) return cost;
    const holding = account?.holdings.find((item) => item.asset_id === asset);
    const owned = Math.floor(holding ? Number(holding.ounces) : 0);
    const heldCost = holding ? Number(holding.cost_cents) || 0 : 0;
    return owned > 0 ? Math.round(heldCost * ounces / owned) : 0;
  };

  const askSell = (asset: InvestAssetId, ounces: number, confirm: () => void, lotId?: number) => {
    const quote = board?.quotes.find((item) => item.asset_id === asset);
    const price = quote ? Number(quote.price_usd) : 0;
    const receiveCents = Math.round(ounces * price * 100);
    const pnlCents = receiveCents - costForSell(asset, ounces, lotId);
    setSellAsk({
      message: sellResultText(receiveCents, pnlCents),
      confirm,
    });
  };

  const saveLotProtection = async (lots: ShareLot[], field: "stop" | "take") => {
    const lot = lots[0];
    if (!lot) return;
    const stop = field === "stop"
      ? readLevel(lotStop[lot.id] ?? (lot.stop_usd == null ? "" : String(lot.stop_usd)))
      : lot.stop_usd == null ? null : Number(lot.stop_usd);
    const take = field === "take"
      ? readLevel(lotTake[lot.id] ?? (lot.take_usd == null ? "" : String(lot.take_usd)))
      : lot.take_usd == null ? null : Number(lot.take_usd);
    if (stop === undefined || take === undefined) {
      openSiteNotice("Investments", "Enter a valid price, or leave it blank for none.");
      return;
    }
    let next: Account | null = null;
    for (const item of lots) {
      const itemStop = field === "stop" ? stop : item.stop_usd == null ? null : Number(item.stop_usd);
      const itemTake = field === "take" ? take : item.take_usd == null ? null : Number(item.take_usd);
      const { data, error } = await supabase.rpc("deez_invest_protect_lot", { p_lot_id: item.id, p_stop: itemStop, p_take: itemTake });
      if (error) {
        openSiteNotice("Investments", error.message);
        return;
      }
      next = data as Account;
    }
    if (next) setAccount(next);
    setLotStop((current) => {
      const drafts = { ...current };
      for (const item of lots) drafts[item.id] = (field === "stop" ? stop : item.stop_usd) == null ? "" : String(field === "stop" ? stop : item.stop_usd);
      return drafts;
    });
    setLotTake((current) => {
      const drafts = { ...current };
      for (const item of lots) drafts[item.id] = (field === "take" ? take : item.take_usd) == null ? "" : String(field === "take" ? take : item.take_usd);
      return drafts;
    });
    setEditingProtect((current) => (current === `${lot.id}:${field}` ? null : current));
  };

  const trade = async (asset: InvestAssetId, side: "buy" | "sell", fromPopup = false, confirmed = false) => {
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
    if (side === "sell" && !confirmed) {
      askSell(asset, ounces, () => {
        void trade(asset, "sell", fromPopup, true);
      });
      return;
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
        ? `You bought ${formatOunces(ounces)} ${ounces === 1 ? "ounce" : "ounces"} of ${asset}.`
        : `You sold ${formatOunces(ounces)} ${ounces === 1 ? "ounce" : "ounces"} of ${asset}.`,
    );
  };

  const sellLot = async (asset: InvestAssetId, lotId: number, confirmed = false) => {
    await sellLots(asset, [lotId], confirmed);
  };

  const sellLots = async (asset: InvestAssetId, lotIds: number[], confirmed = false) => {
    if (!lotIds.length) return;
    if (!confirmed) {
      const quote = board?.quotes.find((item) => item.asset_id === asset);
      const price = quote ? Number(quote.price_usd) : 0;
      const ounces = lotIds.reduce((sum, lotId) => {
        const lot = (account?.lots || []).find((item) => item.id === lotId);
        return sum + (lot ? lotOunces(lot) : 0);
      }, 0);
      const receiveCents = Math.round(ounces * price * 100);
      const costCents = lotIds.reduce((sum, lotId) => {
        const lot = (account?.lots || []).find((item) => item.id === lotId);
        return sum + (lot ? Number(lot.cost_cents) || 0 : 0);
      }, 0);
      setSellAsk({
        message: sellResultText(receiveCents, receiveCents - costCents),
        confirm: () => {
          void sellLots(asset, lotIds, true);
        },
      });
      return;
    }
    setBusy(true);
    let next: Account | null = null;
    for (const lotId of lotIds) {
      const { data, error } = await supabase.rpc("deez_invest_sell_lot", { p_lot_id: lotId });
      if (error) {
        setBusy(false);
        if (next) setAccount(next);
        openSiteNotice("Investments", error.message);
        return;
      }
      next = data as Account;
    }
    setBusy(false);
    if (next) setAccount(next);
    await loadAccount();
    const soldOunces = lotIds.reduce((sum, lotId) => {
      const lot = (account?.lots || []).find((item) => item.id === lotId);
      return sum + (lot ? lotOunces(lot) : 0);
    }, 0) || lotIds.length;
    openSiteNotice("Investments", `You sold ${formatOunces(soldOunces)} ${soldOunces === 1 ? "ounce" : "ounces"} of ${asset}.`);
  };

  const sellOunces = async (asset: InvestAssetId, ounces: number, confirmed = false) => {
    if (ounces < 1) return;
    if (!confirmed) {
      askSell(asset, ounces, () => {
        void sellOunces(asset, ounces, true);
      });
      return;
    }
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
    openSiteNotice("Investments", `You sold ${formatOunces(ounces)} ${ounces === 1 ? "ounce" : "ounces"} of ${asset}.`);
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
            const holdingsText = wholeOwned > 0 ? `${formatOunces(wholeOwned)}oz` : "None";
            const heldCost = holding ? Number(holding.cost_cents) || 0 : 0;
            const holdingPnl = wholeOwned > 0 && price > 0 ? Math.round(wholeOwned * price * 100) - heldCost : null;
            const name = id === "gold" ? "Gold" : "Silver";
            const up = change >= 0;
            return (
              <div key={id} className="min-w-0 overflow-hidden rounded-xl border border-gray-200 bg-white text-left shadow-sm">
                <div className="flex items-center justify-between bg-black px-4 py-3">
                  <h2 className="flex items-center gap-2 text-base font-bold text-white">
                    <MetalBars metal={id} />
                    {name}
                  </h2>
                  <button
                    type="button"
                    onClick={() => {
                      enterDetailFullScreen();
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
                  <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
                    <div className="min-w-0">
                      <p className="text-xs font-bold uppercase tracking-wide text-gray-500">Per ounce</p>
                      <p className="flex items-center gap-2 whitespace-nowrap text-3xl font-black text-gray-900">
                        {price ? formatSpot(price) : "—"}
                        {previous && (
                          <span className={up ? "text-money" : "text-scarlet"} aria-label={up ? "Up" : "Down"}>
                            {up ? "▲" : "▼"}
                          </span>
                        )}
                        {!previous && <span className="text-sm font-black text-gray-500">Price now</span>}
                      </p>
                    </div>
                    <div className="ml-auto min-w-0 text-right">
                      <p className="text-xs font-bold uppercase tracking-wide text-gray-500">My holdings</p>
                      <p className="break-words text-3xl font-black text-gray-900">{holdingsText}</p>
                      {holdingPnl != null && (
                        <p className={`text-[10px] font-black leading-tight ${pnlClass(holdingPnl)}`}>{formatPnl(holdingPnl)}</p>
                      )}
                    </div>
                  </div>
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
                    <div className="mt-1 flex flex-wrap justify-between gap-x-2 text-xs text-gray-500">
                      <span>Whole ounces only</span>
                      <span>
                        Available: <strong>{balanceCents !== null ? formatMoney(balanceCents) : "$—"}</strong>
                      </span>
                    </div>
                  </div>
                  {tradeKind[id] === "advanced" && (
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="mb-1 block text-xs font-bold uppercase text-scarlet">Stop loss (optional)</label>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={stopInput[id]}
                          onChange={(event) => setStopInput((current) => ({ ...current, [id]: cleanPriceInput(event.target.value) }))}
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
                </div>
                <button type="button" onClick={() => { setOpenChart(null); writeSavedView(null); }} className="shrink-0 cursor-pointer px-1 text-2xl leading-none text-white hover:text-brand" aria-label="Close">
                  ✕
                </button>
              </div>
              <div className="h-1 bg-brand" />
              <div className="flex flex-wrap gap-1 bg-white px-2 py-1">
                {([
                  ["main", "Main"],
                  ["holdings", "Holdings"],
                  ["history", "My History"],
                  ["days", "Daily Lookup"],
                ] as const).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      setViewTab(id);
                      setExpandedHistory(null);
                      if (id === "holdings") setHistoryTab("holding");
                      if (id === "history") setHistoryTab("history");
                    }}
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
            ) : viewTab === "holdings" || viewTab === "history" ? (
            <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
              {(() => {
                      const rows = tradeRows.filter((row) => row.metal === openChart);
                const saleCents = Math.round(wholeOwned * price * 100);
                const heldCost = holding ? Number(holding.cost_cents) || 0 : 0;
                const overall = wholeOwned > 0 ? saleCents - heldCost : 0;
                return (
                  <>
                    {viewTab === "holdings" && (wholeOwned > 0 ? (
                    <div className="mb-2 rounded-lg border border-gray-200 px-3 py-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-black text-scarlet">My Holdings ({formatOunces(wholeOwned)})</p>
                          <p className="text-xs font-semibold text-gray-700">Total sale price {formatMoney(saleCents)}</p>
                          <p className={`text-xs font-black ${pnlClass(overall)}`}>
                            {overall > 0 ? "Overall profit" : overall < 0 ? "Overall loss" : "Overall profit or loss"} {formatPnl(overall)}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => sellOunces(openChart, wholeOwned)}
                          className="shrink-0 cursor-pointer whitespace-nowrap rounded-lg bg-scarlet px-3 py-2 text-sm font-black text-white disabled:opacity-40"
                        >
                          SELL ALL ({formatOunces(wholeOwned)})
                        </button>
                      </div>
                    </div>
                    ) : null)}
                    {(() => {
                      const metalLots = (account?.lots || []).filter((lot) => lot.asset_id === openChart);
                      const assigned = sharesForBuys(rows, metalLots);
                      const sharePnl = (lot: ShareLot) => (
                        !lot.sold_at
                          ? Math.round(lotOunces(lot) * price * 100) - Number(lot.cost_cents || 0)
                          : lot.sold_cents == null ? 0 : Number(lot.sold_cents) - Number(lot.cost_cents || 0)
                      );
                      const historyTrades = rows.flatMap((row) => {
                        const invested = row.side === "buy" ? row.cents : Math.round(row.price * row.ounces * 100);
                        const livePnl = row.side === "buy" && row.held > 0
                          ? Math.round(row.held * price * 100) - Math.round(row.held * row.price * 100)
                          : row.pnlCents;
                        const shares = row.side === "buy" ? (assigned.get(row.id) || []) : [];
                        if (historyTab === "holding") {
                          const openLots = shares.filter((lot) => !lot.sold_at);
                          if (openLots.length) {
                            return [{
                              key: row.id,
                              row,
                              lot: openLots[0],
                              lots: openLots,
                              ounces: openLots.reduce((sum, lot) => sum + lotOunces(lot), 0),
                              invested: openLots.reduce((sum, lot) => sum + (Number(lot.cost_cents) || 0), 0),
                              livePnl: openLots.reduce((sum, lot) => sum + sharePnl(lot), 0),
                            }];
                          }
                          if (row.side === "buy" && row.held > 0 && !shares.length) {
                            return [{ key: row.id, row, lot: null as ShareLot | null, lots: [] as ShareLot[], ounces: row.held, invested: Math.round(row.held * row.price * 100), livePnl }];
                          }
                          return [];
                        }
                        if (row.side === "buy") {
                          return [{
                            key: row.id,
                            row,
                            lot: null as ShareLot | null,
                            lots: shares,
                            ounces: row.ounces,
                            invested: row.cents,
                            livePnl: shares.length
                              ? (shares.every((lot) => lot.sold_at && lot.sold_cents == null) ? null : shares.reduce((sum, lot) => sum + sharePnl(lot), 0))
                              : livePnl,
                          }];
                        }
                        return [{ key: row.id, row, lot: null as ShareLot | null, lots: [] as ShareLot[], ounces: row.ounces, invested, livePnl }];
                      });
                      const shownLots = new Set(historyTrades.flatMap((trade) => trade.lots.map((lot) => lot.id)));
                      const listedTrades = historyTab === "holding"
                        ? [
                            ...historyTrades,
                            ...metalLots.filter((lot) => !lot.sold_at && !shownLots.has(lot.id)).map((lot) => {
                              const ounces = lotOunces(lot);
                              const cents = Number(lot.cost_cents) || 0;
                              const row: TradeRow = {
                                id: `lot-${lot.id}`,
                                title: `Bought ${openChart === "silver" ? "Silver" : "Gold"}`,
                                detail: `${ounces} ${ounces === 1 ? "ounce" : "ounces"}`,
                                amount: formatMoney(cents),
                                when: lot.bought_at || "",
                                metal: openChart,
                                side: "buy",
                                ounces,
                                cents,
                                price: ounces > 0 ? cents / 100 / ounces : 0,
                                held: ounces,
                                pnlCents: null,
                              };
                              return {
                                key: row.id,
                                row,
                                lot,
                                lots: [lot],
                                ounces,
                                invested: cents,
                                livePnl: sharePnl(lot),
                              };
                            }),
                          ]
                        : historyTrades;
                      const protectCols = historyTab === "holding";
                      const hideProtectCols = protectCols && protectOverflow;
                                            const holdingField = "min-w-0 text-left";
                      const holdingRow = "grid items-center gap-x-2 px-2 sm:gap-x-3";
                      const holdingStyle = protectCols ? { fontSize: holdingScale < 1 ? `${holdingScale * 100}%` : undefined, gridTemplateColumns: holdingGrid || `repeat(${hideProtectCols ? holdingExtras + 2 : 6}, minmax(0, 1fr)) ${hideProtectCols ? "19px 19px" : "19px"}` } : undefined;
                      const showBuy = !hideProtectCols || holdingExtras >= 1;
                      const showAmount = !hideProtectCols || holdingExtras >= 2;
                      const shows = (column: HistoryColumn) => column === "invested" || column === "pnl" || HISTORY_EXTRAS.slice(0, historyExtras).includes(column);
                      const historyCol = "whitespace-nowrap text-left";
                      const historyRow = "flex items-center gap-x-2 px-2 sm:gap-x-3";
                      const historyGrid = historyPriceDrop ? `repeat(${historyExtras + 2}, minmax(max-content, 1fr)) 1.25rem` : "repeat(7, minmax(max-content, 1fr))";
                      const historyArrow = (tradeKey: string) => {
                        if (historyTab !== "history" || !historyPriceDrop) return null;
                        const open = expandedHistory === tradeKey;
                        return (
                          <button
                            type="button"
                            aria-label={open ? "Hide details" : "Show more details"}
                            aria-expanded={open}
                            onClick={() => setExpandedHistory((current) => (current === tradeKey ? null : tradeKey))}
                            className="inline-flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center text-gray-600"
                          >
                            <svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true" className={open ? "rotate-180" : ""}>
                              <path strokeLinecap="round" strokeLinejoin="round" d="M3 6l5 5 5-5" />
                            </svg>
                          </button>
                        );
                      };
                      const settingsTradeButton = (tradeKey: string, open: boolean) => (
                        hideProtectCols && open ? (
                          <button
                            type="button"
                            onClick={() => setExpandedHolding((current) => (current === tradeKey ? null : tradeKey))}
                            aria-label="Stop loss and take profit"
                            aria-expanded={expandedHolding === tradeKey}
                            className="inline-flex h-[23px] w-[19px] shrink-0 cursor-pointer items-center justify-center rounded border border-gray-300 bg-white text-gray-700"
                          >
                            <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                              <path strokeLinecap="round" strokeLinejoin="round" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 0 0 2.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 0 0 1.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 0 0-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 0 0-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 0 0-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 0 0-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 0 0 1.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065Z" />
                              <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" />
                            </svg>
                          </button>
                        ) : hideProtectCols ? (
                          <span className="h-[23px] w-[19px] shrink-0" />
                        ) : null
                      );
                      const closeTradeButton = (trade: (typeof historyTrades)[number], lots: ShareLot[], lot: ShareLot | null, open: boolean) => (
                        open ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={(event) => {
                              event.stopPropagation();
                              if (lots.length) sellLots(openChart, lots.map((item) => item.id));
                              else if (lot) sellLot(openChart, lot.id);
                              else sellOunces(openChart, trade.row.held);
                            }}
                            aria-label="Close the position"
                            className="inline-flex h-[23px] w-[19px] shrink-0 cursor-pointer items-center justify-center rounded bg-scarlet text-white disabled:opacity-50"
                          >
                            <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
                              <path d="M4 4l8 8M12 4l-8 8" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" />
                            </svg>
                          </button>
                        ) : (
                          <span className="h-[23px] w-[19px] shrink-0" />
                        )
                      );
                      return listedTrades.length ? (
                      <div ref={protectCols || historyTab === "history" ? historyTableRef : undefined} className={historyTab === "history" ? "relative grid gap-x-2 overflow-x-auto overflow-y-hidden rounded-lg border border-gray-200 [-webkit-text-size-adjust:100%] [text-size-adjust:100%] sm:gap-x-3" : "relative overflow-x-auto overflow-y-hidden rounded-lg border border-gray-200 [-webkit-text-size-adjust:100%] [text-size-adjust:100%]"} style={historyTab === "history" ? { gridTemplateColumns: historyGrid } : undefined}>
                        {protectCols ? (
                          <div data-protect-edit-measure="" className="pointer-events-none absolute left-0 top-0 invisible flex items-center gap-1" aria-hidden="true">
                            <span className="w-16 rounded border px-1 py-0.5 font-mono text-[12px]">$0.00</span>
                            <span className="text-[11px] font-black underline">Save</span>
                          </div>
                        ) : null}
                        {protectCols ? (
                          <div className="pointer-events-none absolute left-0 top-0 h-0 w-0 overflow-hidden invisible whitespace-nowrap text-[11px] font-black uppercase leading-tight" aria-hidden="true">
                            <span data-holding-col="amount">Amount</span>
                            <span data-holding-col="invested">Invested</span>
                            <span data-holding-col="buy">Buy price</span>
                            <span data-holding-col="pnl">Profit/Loss</span>
                            <span data-holding-col="stop">Stop loss</span>
                            <span data-holding-col="take">Take profit</span>
                          </div>
                        ) : null}
                        {historyTab === "history" ? (
                          <div className="pointer-events-none absolute left-0 top-0 h-0 w-0 overflow-hidden invisible whitespace-nowrap text-[11px] font-black uppercase leading-tight" aria-hidden="true">
                            <span data-history-col="type">Type</span>
                            <span data-history-col="amount">Amount</span>
                            <span data-history-col="invested">Invested</span>
                            <span data-history-col="buy">Buy price</span>
                            <span data-history-col="sell">Sell price</span>
                            <span data-history-col="pnl">Profit/Loss</span>
                            <span data-history-col="time">Timestamp</span>
                          </div>
                        ) : null}
                        <div className={`${historyTab === "history" ? "col-span-full grid grid-cols-subgrid items-center px-2" : holdingRow} ${historyTab === "history" ? "min-h-7 py-1" : "min-h-8 py-1.5"} bg-slate-50 text-left text-[11px] font-black uppercase leading-tight text-gray-500`} data-holding-scale={protectCols ? holdingScale : undefined} style={holdingStyle && holdingScale < 1 ? { ...holdingStyle, fontSize: `${11 * holdingScale}px` } : holdingStyle}>
                          {historyTab === "history" ? (
                            <>
                              {HISTORY_COLUMNS.filter(([column]) => shows(column)).map(([column, label]) => (
                                <span key={column} data-history-col={column} className={historyCol}>{label}</span>
                              ))}
                              {historyPriceDrop ? <span className="h-5 w-5 shrink-0" /> : null}
                            </>
                          ) : (
                            <>
                              {showAmount && <span data-holding-measure="" data-holding-col="amount" className={`${holdingField} whitespace-nowrap text-left`}>Amount</span>}
                              <span data-holding-measure="" data-holding-col="invested" className={`${holdingField} whitespace-nowrap text-left`}>Invested</span>
                              {showBuy && <span data-holding-measure="" data-holding-col="buy" className={`${holdingField} whitespace-nowrap text-left`}>Buy price</span>}
                              <span data-holding-measure="" data-holding-col="pnl" className={`${holdingField} whitespace-nowrap text-left`}>Profit/Loss</span>
                            </>
                          )}
                          {protectCols && !hideProtectCols && (
                            <>
                              <span data-holding-measure="" className={`${holdingField} whitespace-nowrap text-left`}>Stop loss</span>
                              <span data-holding-measure="" className={`${holdingField} whitespace-nowrap text-left`}>Take profit</span>
                            </>
                          )}
                          {protectCols && hideProtectCols && <span className="h-[23px] w-[19px] shrink-0" />}
                          {protectCols && <span className="h-[23px] w-[19px] shrink-0" />}
                        </div>
                        {listedTrades.map((trade) => {
                            const row = trade.row;
                            const livePnl = trade.livePnl;
                            const lots = trade.lots;
                            const lot = trade.lot;
                            const open = lots.length ? lots.every((item) => !item.sold_at) : lot ? !lot.sold_at : row.side === "buy" && row.held > 0;
                            const manage = historyTab === "holding" && open;
                            const tradePnl = livePnl;
                            const editingStop = Boolean(manage && lot && editingProtect === `${lot.id}:stop`);
                            const editingTake = Boolean(manage && lot && editingProtect === `${lot.id}:take`);
                            const sameStop = lots.length ? lots.every((item) => (item.stop_usd == null) === (lots[0].stop_usd == null) && Number(item.stop_usd) === Number(lots[0].stop_usd)) : true;
                            const sameTake = lots.length ? lots.every((item) => (item.take_usd == null) === (lots[0].take_usd == null) && Number(item.take_usd) === Number(lots[0].take_usd)) : true;
                            const stopShown = !sameStop || lot?.stop_usd == null ? "" : formatLevel(Number(lot.stop_usd));
                            const takeShown = !sameTake || lot?.take_usd == null ? "" : formatLevel(Number(lot.take_usd));
                            const soldLots = lots.filter((item) => item.sold_at);
                            const historyBuyCents = row.side === "sell"
                              ? (row.pnlCents == null ? null : row.cents - row.pnlCents)
                              : row.cents;
                            const historySellCents = row.side === "sell"
                              ? row.cents
                              : soldLots.length && soldLots.every((item) => item.sold_cents != null)
                                ? soldLots.reduce((sum, item) => sum + Number(item.sold_cents), 0)
                                : null;
                            const historyBuySpot = historyBuyCents != null && trade.ounces > 0
                              ? buySpotUsd(historyBuyCents, trade.ounces)
                              : row.price;
                            const buyPriceText = trade.ounces > 0 ? formatSpot(buySpotUsd(trade.invested, trade.ounces)) : "—";
                            const amountCell = showAmount ? (
                                  <span data-holding-measure="" data-holding-col="amount" className={`${holdingField} whitespace-nowrap font-black text-gray-900`}>
                                    {formatOunces(trade.ounces)}
                                  </span>
                            ) : null;
                            const investedCell = (
                                  <span data-holding-measure="" data-holding-col="invested" className={`${holdingField} whitespace-nowrap`}>{formatMoney(trade.invested)}</span>
                            );
                            const buyPriceCell = showBuy ? (
                                  <span data-holding-measure="" data-holding-col="buy" className={`${holdingField} whitespace-nowrap`}>{buyPriceText}</span>
                            ) : null;
                            const pnlCell = (
                                  <span data-holding-measure="" data-holding-col="pnl" className={`${holdingField} whitespace-nowrap font-black ${tradePnl == null ? "text-gray-400" : pnlClass(tradePnl)}`}>
                                    {tradePnl == null ? "—" : formatPnl(tradePnl)}
                                  </span>
                            );
                            const historyCells: Record<HistoryColumn, [string, string]> = {
                              type: [row.side === "sell" ? "SELL" : "BUY", `font-black ${row.side === "sell" ? "text-scarlet" : "text-money"}`],
                              amount: [formatOunces(trade.ounces), "font-black text-gray-900"],
                              invested: [historyBuyCents == null ? "—" : formatMoney(historyBuyCents), ""],
                              buy: [historyBuySpot > 0 ? formatSpot(historyBuySpot) : "—", ""],
                              sell: [historySellCents == null ? "—" : formatMoney(historySellCents), ""],
                              pnl: [tradePnl == null ? "—" : formatPnl(tradePnl), `font-black ${tradePnl == null ? "text-gray-400" : pnlClass(tradePnl)}`],
                              time: [utcDateTime(row.when) || row.when, "text-[10px] font-semibold text-gray-500"],
                            };
                            const droppedCells = HISTORY_COLUMNS.filter(([column]) => !shows(column));
                            return (
                              <div
                                key={trade.key}
                                className={historyTab === "history" ? "relative col-span-full grid grid-cols-subgrid border-t border-gray-100 text-[12px] font-semibold leading-tight text-gray-800" : "relative border-t border-gray-100 text-[12px] font-semibold leading-tight text-gray-800"}
                              >
                                <div className={`${historyTab === "history" ? "col-span-full grid grid-cols-subgrid items-center px-2" : holdingRow} ${historyTab === "history" ? "min-h-7 py-0.5" : "min-h-9 py-1.5"}`} data-holding-scale={protectCols ? holdingScale : undefined} style={holdingStyle}>
                                  {historyTab === "history" ? (
                                    <>
                                      {HISTORY_COLUMNS.filter(([column]) => shows(column)).map(([column]) => (
                                        <span key={column} data-history-col={column} className={`${historyCol} ${historyCells[column][1]}`}>{historyCells[column][0]}</span>
                                      ))}
                                      {historyArrow(trade.key)}
                                    </>
                                  ) : (
                                    <>
                                  {amountCell}
                                  {investedCell}
                                  {buyPriceCell}
                                  {pnlCell}
                                  {protectCols && !hideProtectCols && (
                                  <>
                                  {editingStop && lot ? (
                                    <div data-protect-measure="" className={`${holdingField} flex items-center gap-1`}>
                                      <input
                                        type="text"
                                        inputMode="decimal"
                                        value={lotStop[lot.id] ?? (lot.stop_usd == null ? "$0.00" : formatLevel(Number(lot.stop_usd)))}
                                        onChange={(event) => setLotStop((current) => ({ ...current, [lot.id]: cleanPriceInput(event.target.value) }))}
                                        onKeyDown={(event) => {
                                          if (event.key !== "Enter") return;
                                          event.preventDefault();
                                          void saveLotProtection(lots.length ? lots : lot ? [lot] : [], "stop");
                                        }}
                                        onFocus={(event) => event.target.select()}
                                        placeholder="$0.00"
                                        className="w-16 rounded border border-scarlet px-1 py-0.5 font-mono text-[12px] text-scarlet placeholder:text-gray-400 focus:border-scarlet-dark focus:outline-none"
                                      />
                                      <button
                                        type="button"
                                        disabled={busy}
                                        onClick={() => saveLotProtection(lots.length ? lots : lot ? [lot] : [], "stop")}
                                          className="shrink-0 cursor-pointer text-[11px] font-black text-gray-900 underline disabled:opacity-50"
                                        >
                                          Save
                                      </button>
                                    </div>
                                  ) : (
                                    <span data-protect-measure="" className={`${holdingField} flex items-center gap-1 whitespace-nowrap`}>
                                      <span className="font-mono text-scarlet">{stopShown}</span>
                                      {manage && lot ? (
                                        <button
                                          type="button"
                                          disabled={busy}
                                          onClick={() => {
                                            setLotStop((current) => ({ ...current, [lot.id]: lot.stop_usd == null ? "$0.00" : formatLevel(Number(lot.stop_usd)) }));
                                            setEditingProtect(`${lot.id}:stop`);
                                          }}
                                          className="shrink-0 cursor-pointer text-[11px] font-black text-gray-700 underline disabled:opacity-50"
                                        >
                                          Edit
                                        </button>
                                      ) : null}
                                    </span>
                                  )}
                                  {editingTake && lot ? (
                                    <div data-protect-measure="" className={`${holdingField} flex items-center gap-1`}>
                                      <input
                                        type="text"
                                        inputMode="decimal"
                                        value={lotTake[lot.id] ?? (lot.take_usd == null ? "$0.00" : formatLevel(Number(lot.take_usd)))}
                                        onChange={(event) => setLotTake((current) => ({ ...current, [lot.id]: cleanPriceInput(event.target.value) }))}
                                        onKeyDown={(event) => {
                                          if (event.key !== "Enter") return;
                                          event.preventDefault();
                                          void saveLotProtection(lots.length ? lots : lot ? [lot] : [], "take");
                                        }}
                                        onFocus={(event) => event.target.select()}
                                        placeholder="$0.00"
                                        className="w-16 rounded border border-money px-1 py-0.5 font-mono text-[12px] text-money placeholder:text-gray-400 focus:border-money-dark focus:outline-none"
                                      />
                                      <button
                                        type="button"
                                        disabled={busy}
                                        onClick={() => saveLotProtection(lots.length ? lots : lot ? [lot] : [], "take")}
                                          className="shrink-0 cursor-pointer text-[11px] font-black text-gray-900 underline disabled:opacity-50"
                                        >
                                          Save
                                      </button>
                                    </div>
                                  ) : (
                                    <span data-protect-measure="" className={`${holdingField} flex items-center gap-1 whitespace-nowrap`}>
                                      <span className="font-mono text-money">{takeShown}</span>
                                      {manage && lot ? (
                                        <button
                                          type="button"
                                          disabled={busy}
                                          onClick={() => {
                                            setLotTake((current) => ({ ...current, [lot.id]: lot.take_usd == null ? "$0.00" : formatLevel(Number(lot.take_usd)) }));
                                            setEditingProtect(`${lot.id}:take`);
                                          }}
                                          className="shrink-0 cursor-pointer text-[11px] font-black text-gray-700 underline disabled:opacity-50"
                                        >
                                          Edit
                                        </button>
                                      ) : null}
                                    </span>
                                  )}
                                  </>
                                  )}
                                  {protectCols ? settingsTradeButton(trade.key, open) : null}
                                  {protectCols ? closeTradeButton(trade, lots, lot, open) : null}
                                    </>
                                  )}
                                </div>
                                {historyTab === "history" && historyPriceDrop && expandedHistory === trade.key && (
                                  <div className={`${historyRow} col-span-full w-0 min-w-full flex-wrap gap-y-1 pb-1 text-[11px] font-semibold leading-tight text-gray-800 [contain:inline-size]`}>
                                    {droppedCells.map(([column, label]) => (
                                      <span key={column} className="min-w-0 max-w-full [overflow-wrap:anywhere]"><span className="mr-1 text-[10px] font-black uppercase text-gray-500">{label}</span><span className={historyCells[column][1]}>{historyCells[column][0]}</span></span>
                                    ))}
                                  </div>
                                )}
                                {historyTab === "history" && historyPriceDrop && (
                                  <div className="pointer-events-none absolute left-0 top-0 h-0 w-0 overflow-hidden invisible whitespace-nowrap opacity-0" aria-hidden="true">
                                    {droppedCells.map(([column]) => (
                                      <span key={column} data-history-col={column} className={historyCells[column][1]}>{historyCells[column][0]}</span>
                                    ))}
                                  </div>
                                )}
                                {hideProtectCols && (
                                  <div className="pointer-events-none absolute left-0 top-0 h-0 w-0 overflow-hidden invisible whitespace-nowrap opacity-0" aria-hidden="true">
                                    <span data-holding-col="stop"><span className="font-mono">{stopShown}</span> <span className="text-[11px] font-black">Edit</span></span>
                                    <span data-holding-col="take"><span className="font-mono">{takeShown}</span> <span className="text-[11px] font-black">Edit</span></span>
                                    {!showAmount && <span data-holding-col="amount" className="font-black">{formatOunces(trade.ounces)}</span>}
                                    {!showBuy && <span data-holding-col="buy">{buyPriceText}</span>}
                                  </div>
                                )}
                                {hideProtectCols && !showAmount && expandedHolding === trade.key && (
                                  <div className={`${historyRow} flex-wrap gap-y-1 pb-1.5 text-[11px]`}>
                                    <span className="whitespace-nowrap"><span className="mr-1 text-[10px] font-black uppercase text-gray-500">Amount</span><span className="font-black text-gray-900">{formatOunces(trade.ounces)}</span></span>
                                    {!showBuy && <span className="whitespace-nowrap"><span className="mr-1 text-[10px] font-black uppercase text-gray-500">Buy price</span>{buyPriceText}</span>}
                                  </div>
                                )}
                                {protectCols && hideProtectCols && expandedHolding === trade.key && (
                                  <div
                                    className={`${historyRow} relative flex-wrap gap-y-1.5 pb-1.5`}
                                    onClick={(event) => event.stopPropagation()}
                                  >
                                  <div className="flex flex-auto items-center gap-2"><span className="shrink-0 text-[10px] font-black uppercase text-gray-500">Stop loss</span>
                                  {editingStop && lot ? (
                                    <div className="flex flex-auto items-center gap-1">
                                      <input
                                        type="text"
                                        inputMode="decimal"
                                        value={lotStop[lot.id] ?? (lot.stop_usd == null ? "$0.00" : formatLevel(Number(lot.stop_usd)))}
                                        onChange={(event) => setLotStop((current) => ({ ...current, [lot.id]: cleanPriceInput(event.target.value) }))}
                                        onKeyDown={(event) => {
                                          if (event.key !== "Enter") return;
                                          event.preventDefault();
                                          void saveLotProtection(lots.length ? lots : lot ? [lot] : [], "stop");
                                        }}
                                        onFocus={(event) => event.target.select()}
                                        placeholder="$0.00"
                                        className="w-16 rounded border border-scarlet px-1 py-0.5 font-mono text-[12px] text-scarlet placeholder:text-gray-400 focus:border-scarlet-dark focus:outline-none"
                                      />
                                      <button
                                        type="button"
                                        disabled={busy}
                                        onClick={() => saveLotProtection(lots.length ? lots : lot ? [lot] : [], "stop")}
                                          className="shrink-0 cursor-pointer text-[11px] font-black text-gray-900 underline disabled:opacity-50"
                                        >
                                          Save
                                      </button>
                                    </div>
                                  ) : (
                                    <span className="flex flex-auto items-center gap-1 whitespace-nowrap">
                                      <span className="font-mono text-scarlet">{stopShown}</span>
                                      {manage && lot ? (
                                        <button
                                          type="button"
                                          disabled={busy}
                                          onClick={() => {
                                            setLotStop((current) => ({ ...current, [lot.id]: lot.stop_usd == null ? "$0.00" : formatLevel(Number(lot.stop_usd)) }));
                                            setEditingProtect(`${lot.id}:stop`);
                                          }}
                                          className="shrink-0 cursor-pointer text-[11px] font-black text-gray-700 underline disabled:opacity-50"
                                        >
                                          Edit
                                        </button>
                                      ) : null}
                                    </span>
                                  )}
                                  </div><div className="flex flex-auto items-center gap-2"><span className="shrink-0 text-[10px] font-black uppercase text-gray-500">Take profit</span>
                                  {editingTake && lot ? (
                                    <div className="flex flex-auto items-center gap-1">
                                      <input
                                        type="text"
                                        inputMode="decimal"
                                        value={lotTake[lot.id] ?? (lot.take_usd == null ? "$0.00" : formatLevel(Number(lot.take_usd)))}
                                        onChange={(event) => setLotTake((current) => ({ ...current, [lot.id]: cleanPriceInput(event.target.value) }))}
                                        onKeyDown={(event) => {
                                          if (event.key !== "Enter") return;
                                          event.preventDefault();
                                          void saveLotProtection(lots.length ? lots : lot ? [lot] : [], "take");
                                        }}
                                        onFocus={(event) => event.target.select()}
                                        placeholder="$0.00"
                                        className="w-16 rounded border border-money px-1 py-0.5 font-mono text-[12px] text-money placeholder:text-gray-400 focus:border-money-dark focus:outline-none"
                                      />
                                      <button
                                        type="button"
                                        disabled={busy}
                                        onClick={() => saveLotProtection(lots.length ? lots : lot ? [lot] : [], "take")}
                                          className="shrink-0 cursor-pointer text-[11px] font-black text-gray-900 underline disabled:opacity-50"
                                        >
                                          Save
                                      </button>
                                    </div>
                                  ) : (
                                    <span className="flex flex-auto items-center gap-1 whitespace-nowrap">
                                      <span className="font-mono text-money">{takeShown}</span>
                                      {manage && lot ? (
                                        <button
                                          type="button"
                                          disabled={busy}
                                          onClick={() => {
                                            setLotTake((current) => ({ ...current, [lot.id]: lot.take_usd == null ? "$0.00" : formatLevel(Number(lot.take_usd)) }));
                                            setEditingProtect(`${lot.id}:take`);
                                          }}
                                          className="shrink-0 cursor-pointer text-[11px] font-black text-gray-700 underline disabled:opacity-50"
                                        >
                                          Edit
                                        </button>
                                      ) : null}
                                    </span>
                                  )}
                                  </div></div>
                                )}
                              </div>
                            );
                        })}
                      </div>
                    ) : (
                      <p className="text-sm font-semibold text-gray-500">
                        {historyTab === "holding" ? "No holdings yet." : "No history yet."}
                      </p>
                    );
                    })()}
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
                  {tradeKind[openChart] === "advanced" && (
                    <div className="grid grid-cols-2 gap-2">
                      <label>
                        <span className="mb-0.5 block text-[10px] font-bold uppercase text-scarlet">Stop loss (optional)</span>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={stopInput[openChart]}
                          onChange={(event) => setStopInput((current) => ({ ...current, [openChart]: cleanPriceInput(event.target.value) }))}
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
      {sellAsk ? (
        <div className="fixed inset-0 z-[100002] flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-sm overflow-hidden rounded-xl border border-gray-200 bg-white text-left shadow-2xl">
            <div className="flex items-center justify-between bg-black p-4 font-bold text-white">
              <h3 className="text-base font-bold text-white">Sell</h3>
              <button type="button" onClick={() => setSellAsk(null)} className="cursor-pointer text-lg leading-none text-gray-400 hover:text-white">
                ✕
              </button>
            </div>
            <div className="h-1 bg-brand" />
            <div className="space-y-4 p-5">
              <p className="text-xs font-medium leading-relaxed text-gray-700">{sellAsk.message}</p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setSellAsk(null)}
                  className="cursor-pointer rounded bg-slate-100 py-2 text-xs font-bold text-gray-800"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    const confirm = sellAsk.confirm;
                    setSellAsk(null);
                    confirm();
                  }}
                  className="cursor-pointer rounded bg-scarlet py-2 text-xs font-bold text-white disabled:opacity-50"
                >
                  Sell
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
