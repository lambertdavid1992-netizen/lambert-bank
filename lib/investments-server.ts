import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { SUPABASE_URL } from "@/lib/supabase/client";
import {
  INVEST_REFRESH_MS,
  type InvestAssetId,
  type InvestBoard,
  type InvestCandle,
  type InvestDay,
  type InvestQuote,
  type InvestRange,
  type InvestTick,
} from "@/lib/investments";

type LiveQuote = {
  goldUsd: number;
  silverUsd: number;
  quotedAt: string;
};

type ChartPoint = { t?: number; o?: number; h?: number; l?: number; c?: number; v?: number };

const RANGE_FETCH: Record<InvestRange, { range: string; interval: string; sliceMs?: number; ttl: number }> = {
  "1h": { range: "1d", interval: "1m", sliceMs: 60 * 60 * 1000, ttl: 60_000 },
  "1d": { range: "1d", interval: "5m", ttl: 60_000 },
  "1w": { range: "5d", interval: "30m", ttl: 120_000 },
  "1m": { range: "1mo", interval: "1d", ttl: 300_000 },
  "1y": { range: "1y", interval: "1d", ttl: 300_000 },
};

const memory = {
  quotes: null as LiveQuote | null,
  fetchedAt: 0,
  inflight: null as Promise<LiveQuote> | null,
  ticks: [] as InvestTick[],
  days: { gold: [] as InvestDay[], silver: [] as InvestDay[] },
  daysFetchedAt: 0,
  daysInflight: null as Promise<void> | null,
  charts: new Map<string, { at: number; candles: InvestCandle[] }>(),
  chartInflight: new Map<string, Promise<InvestCandle[]>>(),
  seeded: false,
};

function serviceClient() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_KEY || "";
  if (!key) return null;
  return createClient(SUPABASE_URL, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

async function readJson(url: string) {
  const response = await fetch(url, { cache: "no-store" });
  if (!response.ok) throw new Error(`Price lookup failed (${response.status})`);
  return response.json();
}

async function fetchLiveQuotes(): Promise<LiveQuote> {
  const [goldUsd, silverUsd] = await Promise.all([
    readJson("https://api.gold-api.com/price/XAU"),
    readJson("https://api.gold-api.com/price/XAG"),
  ]);
  const quote: LiveQuote = {
    goldUsd: Number(goldUsd.price),
    silverUsd: Number(silverUsd.price),
    quotedAt: String(goldUsd.updatedAt || new Date().toISOString()),
  };
  if (![quote.goldUsd, quote.silverUsd].every((price) => price > 0)) {
    throw new Error("Gold or silver price was missing.");
  }
  return quote;
}

function rememberTick(quote: LiveQuote) {
  const bucket = new Date(Math.floor(Date.now() / INVEST_REFRESH_MS) * INVEST_REFRESH_MS).toISOString();
  const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
  memory.ticks = memory.ticks.filter((tick) => new Date(tick.at).getTime() >= cutoff);
  for (const asset of ["gold", "silver"] as InvestAssetId[]) {
    const priceUsd = asset === "gold" ? quote.goldUsd : quote.silverUsd;
    const existing = memory.ticks.find((tick) => tick.asset_id === asset && tick.at === bucket);
    if (existing) existing.price_usd = priceUsd;
    else memory.ticks.push({ asset_id: asset, at: bucket, price_usd: priceUsd });
  }
}

async function liveQuotes() {
  if (memory.quotes && Date.now() - memory.fetchedAt < INVEST_REFRESH_MS) return memory.quotes;
  if (memory.inflight) return memory.inflight;
  memory.inflight = fetchLiveQuotes()
    .then((quote) => {
      memory.quotes = quote;
      memory.fetchedAt = Date.now();
      rememberTick(quote);
      return quote;
    })
    .finally(() => {
      memory.inflight = null;
    });
  return memory.inflight;
}

function dayFromUnix(seconds: number) {
  return new Date(seconds * 1000).toISOString().slice(0, 10);
}

function candleFromPoint(asset: InvestAssetId, point: ChartPoint): InvestCandle | null {
  const close = Number(point.c);
  const open = Number(point.o || point.c);
  const high = Number(point.h || point.c);
  const low = Number(point.l || point.c);
  const at = Number(point.t);
  if (!(close > 0) || !(at > 0)) return null;
  return {
    asset_id: asset,
    at: new Date(at * 1000).toISOString(),
    open,
    high: Math.max(high, open, close),
    low: Math.min(low, open, close),
    close,
    volume: Number(point.v) || 0,
  };
}

function daysFromCandles(candles: InvestCandle[]): InvestDay[] {
  return candles.map((candle) => ({
    asset_id: candle.asset_id,
    day: dayFromUnix(Math.floor(new Date(candle.at).getTime() / 1000)),
    open_usd: candle.open,
    high_usd: candle.high,
    low_usd: candle.low,
    close_usd: candle.close,
  }));
}

async function loadDailyHistory() {
  if (memory.days.gold.length && memory.days.silver.length && Date.now() - memory.daysFetchedAt < 6 * 60 * 60 * 1000) {
    return;
  }
  if (memory.daysInflight) return memory.daysInflight;
  memory.daysInflight = (async () => {
    const [goldChart, silverChart] = await Promise.all([
      readJson("https://xaus.com/api/v1/chart?symbol=xau&range=2y&interval=1d"),
      readJson("https://xaus.com/api/v1/chart?symbol=silver&range=2y&interval=1d"),
    ]);
    memory.days.gold = daysFromCandles(
      (goldChart.points || []).map((point: ChartPoint) => candleFromPoint("gold", point)).filter(Boolean) as InvestCandle[],
    );
    memory.days.silver = daysFromCandles(
      (silverChart.points || []).map((point: ChartPoint) => candleFromPoint("silver", point)).filter(Boolean) as InvestCandle[],
    );
    memory.daysFetchedAt = Date.now();
  })().finally(() => {
    memory.daysInflight = null;
  });
  return memory.daysInflight;
}

async function loadChart(asset: InvestAssetId, range: InvestRange) {
  const spec = RANGE_FETCH[range];
  const key = `${asset}:${range}`;
  const cached = memory.charts.get(key);
  if (cached && Date.now() - cached.at < spec.ttl) return cached.candles;
  const pending = memory.chartInflight.get(key);
  if (pending) return pending;
  const symbol = asset === "gold" ? "xau" : "silver";
  const job = readJson(`https://xaus.com/api/v1/chart?symbol=${symbol}&range=${spec.range}&interval=${spec.interval}`)
    .then((payload) => {
      let candles = ((payload.points || []) as ChartPoint[])
        .map((point) => candleFromPoint(asset, point))
        .filter(Boolean) as InvestCandle[];
      if (spec.sliceMs) {
        const from = Date.now() - spec.sliceMs;
        const sliced = candles.filter((candle) => new Date(candle.at).getTime() >= from);
        candles = sliced.length >= 2 ? sliced : candles.slice(-60);
      }
      memory.charts.set(key, { at: Date.now(), candles });
      return candles;
    })
    .finally(() => {
      memory.chartInflight.delete(key);
    });
  memory.chartInflight.set(key, job);
  return job;
}

function applyLive(candles: InvestCandle[], price: number) {
  if (!candles.length || !(price > 0)) return candles;
  const next = candles.map((candle) => ({ ...candle }));
  const last = next[next.length - 1];
  last.close = price;
  last.high = Math.max(last.high, price);
  last.low = Math.min(last.low, price);
  return next;
}

function quotesFromLive(quote: LiveQuote, updatedAt: string): InvestQuote[] {
  return [
    { asset_id: "gold", name: "Gold", price_usd: quote.goldUsd, quoted_at: quote.quotedAt, updated_at: updatedAt },
    { asset_id: "silver", name: "Silver", price_usd: quote.silverUsd, quoted_at: quote.quotedAt, updated_at: updatedAt },
  ];
}

function rangeStart(range: InvestRange) {
  const now = Date.now();
  if (range === "1h") return now - 60 * 60 * 1000;
  if (range === "1d") return now - 24 * 60 * 60 * 1000;
  if (range === "1w") return now - 7 * 24 * 60 * 60 * 1000;
  return now - 30 * 24 * 60 * 60 * 1000;
}

async function memoryBoard(range: InvestRange, quote: LiveQuote): Promise<InvestBoard> {
  const updatedAt = new Date(memory.fetchedAt || Date.now()).toISOString();
  const from = rangeStart(range);
  const [goldCandles, silverCandles] = await Promise.all([loadChart("gold", range), loadChart("silver", range)]);
  const candles = [...applyLive(goldCandles, quote.goldUsd), ...applyLive(silverCandles, quote.silverUsd)];
  const dayFrom =
    range === "1y"
      ? new Date(Date.now() - 365 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
      : new Date(Date.now() - 400 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  return {
    range,
    refresh_seconds: 30,
    updated_at: updatedAt,
    quotes: quotesFromLive(quote, updatedAt),
    ticks: range === "1m" || range === "1y" ? [] : memory.ticks.filter((tick) => new Date(tick.at).getTime() >= from),
    days: [...memory.days.gold, ...memory.days.silver].filter((day) => day.day >= dayFrom),
    candles,
    live: true,
  };
}

async function persist(admin: SupabaseClient, quote: LiveQuote) {
  const { data: needs } = await admin.rpc("deez_invest_needs_refresh");
  if (needs === false) return;
  await admin.rpc("deez_invest_save", {
    p_gold_usd: quote.goldUsd,
    p_silver_usd: quote.silverUsd,
    p_quoted_at: quote.quotedAt,
  });
  if (!memory.seeded) {
    await loadDailyHistory();
    await admin.rpc("deez_invest_seed_days", {
      p_asset_id: "gold",
      p_rows: memory.days.gold.map((day) => ({
        day: day.day,
        open: day.open_usd,
        close: day.close_usd,
        high: day.high_usd,
        low: day.low_usd,
      })),
    });
    await admin.rpc("deez_invest_seed_days", {
      p_asset_id: "silver",
      p_rows: memory.days.silver.map((day) => ({
        day: day.day,
        open: day.open_usd,
        close: day.close_usd,
        high: day.high_usd,
        low: day.low_usd,
      })),
    });
    memory.seeded = true;
  }
}

export async function loadInvestLite(): Promise<InvestBoard> {
  const quote = await liveQuotes();
  void loadDailyHistory().catch(() => undefined);
  const updatedAt = new Date(memory.fetchedAt || Date.now()).toISOString();
  return {
    range: "1d",
    refresh_seconds: 30,
    updated_at: updatedAt,
    quotes: quotesFromLive(quote, updatedAt),
    ticks: [],
    days: [...memory.days.gold, ...memory.days.silver],
    candles: [],
    live: true,
  };
}

export async function loadInvestBoard(range: InvestRange): Promise<InvestBoard> {
  const quote = await liveQuotes();
  await loadDailyHistory().catch(() => undefined);

  const admin = serviceClient();
  if (admin) {
    try {
      await persist(admin, quote);
    } catch {
      // Tables may not be applied yet; live charts still serve the site.
    }
  }

  return memoryBoard(range, quote);
}

export function parseInvestRange(value: string | null): InvestRange {
  if (value === "1h" || value === "1d" || value === "1w" || value === "1m" || value === "1y") return value;
  return "1d";
}
