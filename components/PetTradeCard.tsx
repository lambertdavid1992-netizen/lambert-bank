"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { fetchTradeCards, syncPetClock, useLiveCards, usePetCardList } from "@/lib/petCards";
import { createPortal } from "react-dom";
import Handle, { atName } from "@/components/AdminBadge";
import { PetTradeFace } from "@/components/PetCollectionArt";
import { preloadPetLevelFilm } from "@/components/PetLevelFilm";
import { type PetTradeItem, petLook, petNameOnlyLabel, petVariationTotal, normalizePetTrade, petTradeItems, type PetTradeState } from "@/lib/pets";
import { formatMoney } from "@/lib/money";
import { formatPetValue, petCardNames, petTradeCards, petTradeCount, petTradeValue, type PetCard } from "@/lib/petGrowth";
import { PetOpenShow } from "@/components/PetOpenShow";
import { PetDetailDialog, petCardDetail, type PetDetailView } from "@/components/PetDetailDialog";
import { createClient } from "@/lib/supabase/client";
import { aimDebit, showDebit } from "@/lib/replyCharge";
import { armSounds } from "@/lib/sfx";
import { openCreditNotice, openSiteNotice } from "@/components/SiteNotice";
import { utcStamp } from "@/lib/utc";

const SHOWN_CARDS = 6;

function PetTradeOfferArt({ card }: { card: PetCard }) {
  const { petNo, variation } = card;
  const variationName = petLook(petNo, variation)?.variation.name;
  useEffect(() => {
    if (!variationName) return;
    preloadPetLevelFilm({ variation: variationName, petNo, end: true });
  }, [variationName, petNo]);
  return <PetTradeFace card={card} layer="page" />;
}

const stop = (event: { stopPropagation: () => void }) => event.stopPropagation();

function stamp() {
  return utcStamp();
}

export function PetTradeCard({
  tradeId,
  viewer,
  sender,
  recipient,
  fallbackName,
  fallbackCents,
  fallbackPetNo = 0,
  fallbackVariation = 0,
  onOpened,
  wide = false,
}: {
  wide?: boolean;
  tradeId: string;
  viewer: string;
  sender: string;
  recipient: string;
  fallbackName: string;
  fallbackCents: number;
  fallbackPetNo?: number;
  fallbackVariation?: number;
  onOpened?: () => void;
}) {
  const supabase = useMemo(() => createClient(), []);
  const [trade, setTrade] = useState<PetTradeState | null>(null);
  const [busy, setBusy] = useState(false);
  const [showOpen, setShowOpen] = useState(false);
  const [detail, setDetail] = useState<PetDetailView | null>(null);
  const [showAll, setShowAll] = useState(false);
  const mine = (viewer || "").toLowerCase() === (sender || "").toLowerCase();
  const buyer = trade?.recipient || recipient;
  const openSale = Boolean(trade?.room_id) && !buyer;
  const cents = trade?.cents ?? fallbackCents;
  const status = trade?.status ?? "offered";
  const canAccept = status === "offered" && !mine && (openSale || (buyer || "").toLowerCase() === (viewer || "").toLowerCase());
  const items: PetTradeItem[] = useMemo(() => trade
    ? petTradeItems(trade)
    : fallbackPetNo && fallbackVariation
      ? [{ pet_no: fallbackPetNo, variation: fallbackVariation, copies: 1, points: petVariationTotal(fallbackPetNo, fallbackVariation), pet_name: petNameOnlyLabel(fallbackName), variation_name: "" }]
      : [], [trade, fallbackPetNo, fallbackVariation, fallbackName]);
  const firstCards = useMemo(() => petTradeCards(items).slice(0, SHOWN_CARDS), [items]);
  const preview = useLiveCards(firstCards);
  const count = petTradeCount(items);
  const loadAll = useCallback((offset: number) => fetchTradeCards(supabase, tradeId, items, offset), [supabase, tradeId, items]);
  const all = usePetCardList(showAll ? loadAll : null);
  const cards = showAll && all.cards.length ? all.cards : preview;

  const load = async () => {
    const { data, error } = await supabase.rpc("deez_pet_trade", { p_id: tradeId });
    if (error) return;
    const next = normalizePetTrade(data);
    if (next) {
      syncPetClock(next.now);
      setTrade(next);
    }
  };

  useEffect(() => {
    void load();
    // Each card needs its own channel. The same trade can show in the pets list and in chat at once.
    const channel = supabase
      .channel(`pet-trade-${tradeId}-${crypto.randomUUID()}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "pet_trades", filter: `id=eq.${tradeId}` }, () => {
        void load();
      })
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [tradeId]);

  const run = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  };

  // Chat bubbles shrink to fit, and the cards have no width of their own.
  const card = `${wide ? "w-full" : "w-[17rem] max-w-full"} block rounded-2xl border border-amber-300 bg-white px-3 py-2 text-center text-xs text-gray-900`;
  const totalValue = petTradeValue(items);

  return (
    <div className={card}>
      <p className="font-black">Pet trade</p>
      <div className={`mx-auto mt-2 grid gap-2 ${count > 1 ? "max-w-[24.5rem] grid-cols-2" : "max-w-[12rem] grid-cols-1"}`}>
        {cards.map((one) => (
          <button
            key={one.id}
            type="button"
            aria-label={one.nickname || petCardNames(one.petNo, one.variation).full}
            className="block w-full min-w-0 cursor-pointer text-left"
            onClick={() => setDetail(petCardDetail(one))}
          >
            <PetTradeOfferArt card={one} />
          </button>
        ))}
      </div>
      {showAll && all.ready && all.cards.length < all.total && (
        <button type="button" disabled={all.more} onClick={(event) => { event.stopPropagation(); void all.loadMore(); }} className="mr-2 mt-2 cursor-pointer rounded bg-slate-100 px-3 py-1 text-[10px] font-bold text-gray-800">
          Show more ({all.total - all.cards.length} left)
        </button>
      )}
      {count > SHOWN_CARDS && (
        <button type="button" onClick={(event) => { event.stopPropagation(); setShowAll(!showAll); }} className="mt-2 cursor-pointer rounded bg-slate-100 px-3 py-1 text-[10px] font-bold text-gray-800">
          {showAll ? "Show fewer" : `Show all ${count} pets`}
        </button>
      )}
      {items.length === 0 && <p className="mt-1 font-bold">{petNameOnlyLabel(fallbackName)}</p>}
      {items.length > 0 && <p className="mt-2 text-[10px] font-black text-money">Total value: {formatPetValue(totalValue)}</p>}
      <p className="mt-2 text-[10px] font-bold text-scarlet">{mine ? "Trading price" : "Asking price"}: {formatMoney(cents)}</p>
      <p className="mt-0.5 text-[10px] text-gray-600">
        {mine ? "From you" : <>From <Handle name={sender} /></>}
      </p>
      {canAccept && (
        <div className="mt-2 space-y-1.5">
          <button
            type="button"
            disabled={busy}
            onClick={(event) => {
              event.stopPropagation();
              aimDebit(event.currentTarget);
              void run(async () => {
                const { data, error } = await supabase.rpc("deez_accept_pet_trade", { p_id: tradeId, p_timestamp_str: stamp() });
                if (error) {
                  if (/not enough credit/i.test(error.message)) openCreditNotice("Not enough credit in your balance.");
                  else openSiteNotice("Pet trade", error.message);
                  return;
                }
                showDebit(cents);
                const next = normalizePetTrade(data);
                if (next) {
      syncPetClock(next.now);
      setTrade(next);
    }
                window.dispatchEvent(new CustomEvent("deez-paid"));
              });
            }}
            className="w-full cursor-pointer rounded bg-brand py-1.5 text-[11px] font-bold text-gray-900 disabled:opacity-60"
          >
            Accept trade
          </button>
          {!openSale && (
            <button
              type="button"
              disabled={busy}
              onClick={(event) => {
                event.stopPropagation();
                void run(async () => {
                  const { error } = await supabase.rpc("deez_cancel_pet_trade", { p_id: tradeId });
                  if (error) {
                    openSiteNotice("Pet trade", error.message);
                    return;
                  }
                  await load();
                });
              }}
              className="w-full cursor-pointer rounded bg-slate-100 py-1.5 text-[11px] font-bold text-gray-800 disabled:opacity-60"
            >
              Decline
            </button>
          )}
        </div>
      )}
      {status === "offered" && !mine && !canAccept && buyer && (
        <p className="mt-2 text-[10px] font-bold text-gray-600">This sale is no longer open.</p>
      )}
      {status === "offered" && mine && (
        <div className="mt-2 space-y-1.5">
          <p className="text-[10px] font-bold text-gray-600">
            {openSale || !buyer ? "Waiting for the first person to accept." : <>Waiting for {atName(buyer)} to accept.</>}
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={(event) => {
              event.stopPropagation();
              void run(async () => {
                const { error } = await supabase.rpc("deez_cancel_pet_trade", { p_id: tradeId });
                if (error) {
                  openSiteNotice("Pet trade", error.message);
                  return;
                }
                window.dispatchEvent(new CustomEvent("deez-pet-economy-refresh"));
                await load();
              });
            }}
            className="w-full cursor-pointer rounded bg-slate-100 py-1.5 text-[11px] font-bold text-gray-800 disabled:opacity-60"
          >
            Cancel trade
          </button>
        </div>
      )}
      {status === "accepted" && !mine && (buyer || "").toLowerCase() === (viewer || "").toLowerCase() && (
        <button
          type="button"
          disabled={busy}
          onClick={(event) => {
            event.stopPropagation();
            armSounds();
            void run(async () => {
              const { error } = await supabase.rpc("deez_open_pet_trade", { p_id: tradeId });
              if (error) {
                openSiteNotice("Pet trade", error.message);
                return;
              }
              await load();
              setShowOpen(true);
              onOpened?.();
              window.dispatchEvent(new CustomEvent("deez-pet-economy-refresh"));
            });
          }}
          className="mt-2 w-full cursor-pointer rounded bg-brand py-1.5 text-[11px] font-bold uppercase tracking-wide text-gray-900 disabled:opacity-60"
        >
          Tap to open
        </button>
      )}
      {status === "accepted" && mine && (
        <p className="mt-2 text-[10px] font-bold text-gray-600">{atName(buyer)} paid. The pets stay until they open them.</p>
      )}
      {status === "accepted" && !mine && (buyer || "").toLowerCase() !== (viewer || "").toLowerCase() && (
        <p className="mt-2 text-[10px] font-bold text-gray-600">{atName(buyer)} bought these pets.</p>
      )}
      {status === "opened" && (
        <p className="mt-2 text-[10px] font-bold text-money">{mine ? `${atName(buyer)} opened this trade.` : (buyer || "").toLowerCase() === (viewer || "").toLowerCase() ? "These pets are in your collections." : `${atName(buyer)} bought these pets.`}</p>
      )}
      {status === "cancelled" && <p className="mt-2 text-[10px] font-bold text-gray-500">This trade was cancelled.</p>}
      {showOpen && items.length > 0 && <PetOpenShow tradeId={tradeId} items={items} onDone={() => setShowOpen(false)} />}
      {detail && createPortal(
        // Keep clicks in the window from reaching the chat bubble behind it.
        <div className="contents" onClick={stop} onPointerDown={stop} onPointerMove={stop} onPointerUp={stop} onPointerCancel={stop} onContextMenu={stop}>
          <PetDetailDialog pet={detail} onClose={() => setDetail(null)} />
        </div>,
        document.body,
      )}
    </div>
  );
}
