"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import InvestChart from "@/components/InvestChart";
import { openCreditNotice, openSiteNotice } from "@/components/SiteNotice";
import {
  INVEST_REFRESH_MS,
  candlesFor,
  daysFor,
  formatSpot,
  type InvestAssetId,
  type InvestBoard,
  type InvestRange,
} from "@/lib/investments";
import { formatMoney } from "@/lib/money";
import { createClient } from "@/lib/supabase/client";

type Holding = { asset_id: InvestAssetId; ounces: number; cost_cents: number };
type Account = { holdings: Holding[] };

const METALS: InvestAssetId[] = ["gold", "silver"];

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

  const loadAccount = useCallback(async () => {
    const { data, error } = await supabase.rpc("deez_invest_account");
    if (!error && data) setAccount(data as Account);
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) return;
    const { data: profile } = await supabase.from("profiles").select("balance_cents").eq("user_id", auth.user.id).maybeSingle();
    if (profile) setBalanceCents(Number(profile.balance_cents) || 0);
  }, [supabase]);

  useEffect(() => {
    let alive = true;
    const pull = async () => {
      try {
        const response = await fetch(`/api/investments?range=${openChart ? range : "1d"}`);
        if (!response.ok) throw new Error();
        const body: InvestBoard = await response.json();
        if (!alive) return;
        setBoard(body);
        setFailed(false);
      } catch {
        if (alive) setFailed(true);
      }
    };
    pull();
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") pull();
    }, INVEST_REFRESH_MS);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [openChart, range]);

  useEffect(() => {
    loadAccount();
  }, [loadAccount]);

  const readOunces = (asset: InvestAssetId) => {
    const input = ounceRefs.current[asset];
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

  const trade = async (asset: InvestAssetId, side: "buy" | "sell") => {
    const ounces = readOunces(asset);
    if (ounces == null) return;
    const quote = board?.quotes.find((item) => item.asset_id === asset);
    const price = quote ? Number(quote.price_usd) : 0;
    const costCents = Math.round(ounces * price * 100);
    if (side === "buy") {
      if (balanceCents === null || costCents > balanceCents) {
        ounceRefs.current[asset]?.setCustomValidity("Value exceeds available balance.");
        ounceRefs.current[asset]?.reportValidity();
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
        <p className="text-sm text-gray-600">Buy or sell whole ounces. Tap a card to see the chart.</p>
      </div>

      {failed && !board ? (
        <p className="text-sm font-semibold text-scarlet">Prices are loading. Try again in a moment.</p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {METALS.map((id) => {
            const quote = board?.quotes.find((item) => item.asset_id === id);
            const days = board ? daysFor(board, id) : [];
            const previous = days.length > 1 ? days[days.length - 2] : null;
            const price = quote ? Number(quote.price_usd) : 0;
            const change = previous ? price - Number(previous.close_usd) : 0;
            const holding = account?.holdings.find((item) => item.asset_id === id);
            const owned = holding ? Number(holding.ounces) : 0;
            const wholeOwned = Math.floor(owned);
            const name = id === "gold" ? "Gold" : "Silver";
            const up = change >= 0;
            return (
              <div key={id} className="overflow-hidden rounded-xl border border-gray-200 bg-white text-left shadow-sm">
                <button
                  type="button"
                  onClick={() => {
                    setOpenChart(id);
                    setRange("1d");
                  }}
                  className="w-full cursor-pointer text-left"
                >
                  <div className="flex items-center justify-between bg-black px-4 py-3">
                    <h2 className="text-base font-bold text-white">{name}</h2>
                    <span className={`text-lg font-black ${up ? "text-money-bright" : "text-scarlet-bright"}`} aria-label={up ? "Up" : "Down"}>
                      {previous ? (up ? "▲" : "▼") : ""}
                    </span>
                  </div>
                  <div className="h-1 bg-brand" />
                  <div className="px-4 pt-4">
                    <p className="text-3xl font-black text-gray-900">{price ? formatSpot(price) : "—"}</p>
                    <p className="text-xs font-bold uppercase tracking-wide text-gray-500">Per ounce</p>
                    <p className={`mt-1 text-sm font-black ${up ? "text-money" : "text-scarlet"}`}>
                      {previous ? (up ? "Up today" : "Down today") : "Price now"}
                    </p>
                    <p className="mt-2 text-sm font-bold text-gray-700">
                      {wholeOwned > 0 ? `You own ${wholeOwned} ${wholeOwned === 1 ? "ounce" : "ounces"}` : "You do not own any yet"}
                    </p>
                  </div>
                </button>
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

      {openChart && (
        <div className="overflow-hidden rounded-lg border border-gray-200 bg-white shadow-sm">
          <div className="flex items-center justify-between gap-3 border-b border-gray-100 px-4 py-3">
            <h2 className="text-base font-black text-gray-900">{openChart === "gold" ? "Gold" : "Silver"} chart</h2>
            <button
              type="button"
              onClick={() => setOpenChart(null)}
              className="rounded-lg bg-slate-100 px-3 py-2 text-sm font-black text-gray-800 cursor-pointer"
            >
              Close
            </button>
          </div>
          <div className="flex flex-wrap gap-2 px-4 py-3">
            {(
              [
                ["1y", "Year"],
                ["1m", "Month"],
                ["1w", "Week"],
                ["1d", "Day"],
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
          <div className="px-4 pb-4">
            <InvestChart
              key={`${openChart}-${range}`}
              candles={chartCandles}
              label={openChart === "gold" ? "Gold" : "Silver"}
              range={range}
              style="candle"
              studies={[]}
              onZoom={(direction) => {
                const order: InvestRange[] = ["1y", "1m", "1w", "1d"];
                const index = order.indexOf(range);
                const next = direction === "in" ? index + 1 : index - 1;
                setRange(order[Math.max(0, Math.min(order.length - 1, next < 0 ? 0 : next))]);
              }}
            />
            <p className="mt-2 text-xs font-semibold text-gray-500">Drag the chart to look earlier or later.</p>
          </div>
        </div>
      )}
    </div>
  );
}
