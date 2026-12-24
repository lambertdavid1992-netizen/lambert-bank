export const INVEST_REFRESH_MS = 30_000;

export const INVEST_RANGES = [
  { id: "1h", label: "Hour" },
  { id: "1d", label: "Day" },
  { id: "1w", label: "Week" },
  { id: "1m", label: "Month" },
  { id: "1y", label: "Year" },
] as const;

export const ZOOM_ORDER: InvestRange[] = ["1y", "1m", "1w", "1d", "1h"];

export const CHART_STYLES = [
  { id: "candle", label: "Candles" },
  { id: "ohlc", label: "OHLC bars" },
  { id: "heikin", label: "Heikin-Ashi" },
  { id: "line", label: "Line" },
  { id: "area", label: "Area" },
] as const;

export const CHART_STUDIES = [
  { id: "sma20", label: "SMA 20" },
  { id: "sma50", label: "SMA 50" },
  { id: "ema12", label: "EMA 12" },
  { id: "bb", label: "Bollinger" },
  { id: "volume", label: "Volume" },
] as const;

export type InvestRange = (typeof INVEST_RANGES)[number]["id"];

export function zoomRange(range: InvestRange, direction: "in" | "out"): InvestRange {
  const index = ZOOM_ORDER.indexOf(range);
  if (index < 0) return range;
  const next = direction === "in" ? index + 1 : index - 1;
  return ZOOM_ORDER[Math.max(0, Math.min(ZOOM_ORDER.length - 1, next))];
}
export type InvestAssetId = "gold" | "silver";
export type ChartStyle = (typeof CHART_STYLES)[number]["id"];
export type ChartStudy = (typeof CHART_STUDIES)[number]["id"];

export type InvestQuote = {
  asset_id: InvestAssetId;
  name: string;
  price_usd: number;
  quoted_at: string;
  updated_at: string;
};

export type InvestTick = {
  asset_id: InvestAssetId;
  at: string;
  price_usd: number;
};

export type InvestDay = {
  asset_id: InvestAssetId;
  day: string;
  open_usd: number;
  high_usd: number;
  low_usd: number;
  close_usd: number;
};

export type InvestCandle = {
  asset_id: InvestAssetId;
  at: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
};

export type InvestBoard = {
  range: InvestRange;
  refresh_seconds: number;
  updated_at: string | null;
  quotes: InvestQuote[];
  ticks: InvestTick[];
  days: InvestDay[];
  candles: InvestCandle[];
  live?: boolean;
};

export function formatSpot(price: number) {
  const digits = price >= 100 ? 2 : 3;
  return `$${price.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
}

export function formatChange(change: number, pct: number) {
  const sign = change > 0 ? "+" : "";
  return `${sign}${formatSpot(change)} (${sign}${pct.toFixed(2)}%)`;
}

export function formatDayLabel(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString("en-US", {
    timeZone: "UTC",
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: iso.includes("T") && !iso.endsWith("T00:00:00.000Z") ? "numeric" : undefined,
    minute: iso.includes("T") && !iso.endsWith("T00:00:00.000Z") ? "2-digit" : undefined,
  });
}

export function formatAxisLabel(iso: string, range: InvestRange) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  if (range === "1h" || range === "1d") {
    return date.toLocaleTimeString("en-US", { timeZone: "UTC", hour: "numeric", minute: "2-digit" });
  }
  if (range === "1w") {
    return date.toLocaleString("en-US", { timeZone: "UTC", weekday: "short", hour: "numeric" });
  }
  if (range === "1m") {
    return date.toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric" });
  }
  return date.toLocaleDateString("en-US", { timeZone: "UTC", month: "short", year: "2-digit" });
}

export function dayKey(iso: string) {
  return iso.slice(0, 10);
}

export function candlesFor(board: InvestBoard, asset: InvestAssetId) {
  return (board.candles || [])
    .filter((candle) => candle.asset_id === asset)
    .filter((candle) => candle.high > 0 && candle.low > 0 && candle.close > 0)
    .sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());
}

export function daysFor(board: InvestBoard, asset: InvestAssetId) {
  return (board.days || [])
    .filter((day) => day.asset_id === asset)
    .sort((a, b) => a.day.localeCompare(b.day));
}

export function previousClose(board: InvestBoard, asset: InvestAssetId) {
  const today = new Date().toISOString().slice(0, 10);
  const days = daysFor(board, asset).filter((day) => day.day < today);
  return days.length ? days[days.length - 1] : null;
}

export function heikinAshi(candles: InvestCandle[]): InvestCandle[] {
  const out: InvestCandle[] = [];
  for (const candle of candles) {
    const close = (candle.open + candle.high + candle.low + candle.close) / 4;
    const prev = out[out.length - 1];
    const open = prev ? (prev.open + prev.close) / 2 : (candle.open + candle.close) / 2;
    out.push({
      ...candle,
      open,
      close,
      high: Math.max(candle.high, open, close),
      low: Math.min(candle.low, open, close),
    });
  }
  return out;
}

export function sma(values: number[], period: number) {
  return values.map((_, index) => {
    if (index + 1 < period) return null;
    const slice = values.slice(index + 1 - period, index + 1);
    return slice.reduce((sum, value) => sum + value, 0) / period;
  });
}

export function ema(values: number[], period: number) {
  const k = 2 / (period + 1);
  let prev: number | null = null;
  return values.map((value, index) => {
    if (index + 1 < period) return null;
    if (prev == null) {
      prev = values.slice(0, period).reduce((sum, item) => sum + item, 0) / period;
      return prev;
    }
    prev = value * k + prev * (1 - k);
    return prev;
  });
}

export function bollinger(values: number[], period = 20, width = 2) {
  const mid = sma(values, period);
  return values.map((_, index) => {
    const mean = mid[index];
    if (mean == null) return null;
    const slice = values.slice(index + 1 - period, index + 1);
    const variance = slice.reduce((sum, value) => sum + (value - mean) ** 2, 0) / period;
    const dev = Math.sqrt(variance);
    return { mid: mean, upper: mean + width * dev, lower: mean - width * dev };
  });
}
