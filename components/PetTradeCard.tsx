"use client";

import { useEffect, useState } from "react";
import Handle, { atName } from "@/components/AdminBadge";
import { PetCardTitle, petCopyLabel } from "@/components/PetCollectionArt";
import { PetSceneAge } from "@/components/PetAgeLabel";
import { PetAura } from "@/components/PetAura";
import { preloadPetLevelFilm } from "@/components/PetLevelFilm";
import { petLook, petNameOnlyLabel, petRaiseCostCents, petVariationLabel, normalizePetTrade, petTradeItems, type PetTradeState } from "@/lib/pets";
import { formatMoney, formatRetail } from "@/lib/money";
import { PetOpenShow } from "@/components/PetOpenShow";
import { PetDetailDialog, type PetDetailView } from "@/components/PetDetailDialog";
import { createClient } from "@/lib/supabase/client";
import { aimDebit, showDebit } from "@/lib/replyCharge";
import { armSounds } from "@/lib/sfx";
import { openCreditNotice, openSiteNotice } from "@/components/SiteNotice";
import { utcStamp } from "@/lib/utc";

function PetTradeOfferArt({ petNo, variation }: { petNo: number; variation: number }) {
  const look = petLook(petNo, variation);
  const variationName = look?.variation.name;
  useEffect(() => {
    if (!variationName) return;
    preloadPetLevelFilm({ variation: variationName, petNo, end: true });
  }, [variationName, petNo]);
  return (
    <div className="relative isolate aspect-square overflow-hidden bg-black">
      <PetAura variation={look?.variation.name ?? "Nature"} age={11} compact petNo={petNo} idleSound={false} />
      <PetSceneAge age={11} />
    </div>
  );
}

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
}: {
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
  const supabase = createClient();
  const [trade, setTrade] = useState<PetTradeState | null>(null);
  const [busy, setBusy] = useState(false);
  const [showOpen, setShowOpen] = useState(false);
  const [detail, setDetail] = useState<PetDetailView | null>(null);
  const mine = (viewer || "").toLowerCase() === (sender || "").toLowerCase();
  const buyer = trade?.recipient || recipient;
  const openSale = Boolean(trade?.room_id) && !buyer;
  const cents = trade?.cents ?? fallbackCents;
  const status = trade?.status ?? "offered";
  const canAccept = status === "offered" && !mine && (openSale || (buyer || "").toLowerCase() === (viewer || "").toLowerCase());
  const items = trade
    ? petTradeItems(trade)
    : fallbackPetNo && fallbackVariation
      ? [{ pet_no: fallbackPetNo, variation: fallbackVariation, copies: 1, points: 0, pet_name: petNameOnlyLabel(fallbackName), variation_name: "" }]
      : [];

  const load = async () => {
    const { data, error } = await supabase.rpc("deez_pet_trade", { p_id: tradeId });
    if (error) return;
    const next = normalizePetTrade(data);
    if (next) setTrade(next);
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

  const card = "block w-full rounded-2xl border border-amber-300 bg-white px-3 py-2 text-center text-xs text-gray-900";
  const totalValue = items.reduce((sum, item) => sum + petRaiseCostCents(item.pet_no, item.variation) * Math.max(0, item.copies), 0);

  return (
    <div className={card}>
      <p className="font-black">Pet trade</p>
      <div className={`mt-2 grid gap-2 ${items.length > 1 ? "grid-cols-2" : "grid-cols-1"}`}>
        {items.map((item) => {
          const look = petLook(item.pet_no, item.variation);
          const petName = petNameOnlyLabel(item.pet_name || look?.pet.name || fallbackName);
          const variationName = petVariationLabel(item.variation_name || look?.variation.name || "");
          return (
            <div key={`${item.pet_no}-${item.variation}`} className="text-center">
              {variationName ? <PetCardTitle name={petName} variation={variationName} /> : <p className="px-1.5 pt-1 text-xs font-black leading-none text-gray-900">{petName}</p>}
              <button
                type="button"
                className="mt-0.5 block w-full cursor-pointer overflow-hidden rounded-lg border border-gray-200 bg-white text-left shadow-xs"
                onClick={() => setDetail({
                  petNo: item.pet_no,
                  variation: item.variation,
                  age: 11,
                  copies: item.copies,
                  points: item.points,
                })}
              >
                <PetTradeOfferArt petNo={item.pet_no} variation={item.variation} />
              </button>
              <p className="mt-1 text-[10px] font-black text-gray-900">{petCopyLabel(item.copies)}</p>
            </div>
          );
        })}
      </div>
      {items.length === 0 && <p className="mt-1 font-bold">{petNameOnlyLabel(fallbackName)}</p>}
      {items.length > 0 && <p className="mt-2 text-[10px] font-black text-money">Total value: {formatRetail(totalValue)}</p>}
      <p className="mt-2 text-[10px] font-bold text-scarlet">{mine ? "Selling price" : "Asking price"}: {formatMoney(cents)}</p>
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
                if (next) setTrade(next);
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
      {showOpen && items.length > 0 && <PetOpenShow items={items} onDone={() => setShowOpen(false)} />}
      {detail && <PetDetailDialog pet={detail} onClose={() => setDetail(null)} />}
    </div>
  );
}
