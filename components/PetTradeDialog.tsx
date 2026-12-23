"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import RecipientLookup from "@/components/RecipientLookup";
import { PetTradeFace } from "@/components/PetCollectionArt";
import { PetDetailDialog, type PetDetailView } from "@/components/PetDetailDialog";
import { openSiteNotice } from "@/components/SiteNotice";
import { createClient } from "@/lib/supabase/client";
import { formatRetail } from "@/lib/money";
import { normalizePetEconomy, petRaiseCostCents, petVariationTotal } from "@/lib/pets";
import { paymentIdPrefix } from "@/lib/search";

function stamp() {
  const now = new Date();
  const datePart = now.toLocaleDateString("en-AU", { day: "2-digit", month: "short", year: "numeric" });
  const timePart = now.toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit", hour12: true }).toLowerCase();
  return `${datePart}, ${timePart}`;
}

function dollarsToCents(value: string) {
  const cleaned = value.replace(/[^0-9.]/g, "");
  if (!cleaned) return 0;
  const amount = Number(cleaned);
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  return Math.round(amount * 100);
}

export function PetPawIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
      <ellipse cx="6.2" cy="8.4" rx="2" ry="2.5" />
      <ellipse cx="10.3" cy="6.2" rx="2" ry="2.5" />
      <ellipse cx="14.6" cy="6.2" rx="2" ry="2.5" />
      <ellipse cx="18.2" cy="8.6" rx="2" ry="2.5" />
      <path d="M12.2 11.1c-3.4 0-6.2 2.3-6.2 5.2 0 2.2 1.8 3.8 4.2 3.8.8 0 1.4-.3 2-.3s1.2.3 2 .3c2.4 0 4.2-1.6 4.2-3.8 0-2.9-2.8-5.2-6.2-5.2Z" />
    </svg>
  );
}

export function PetTradeHandIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M8.2 11.2 5.4 8.8a1.6 1.6 0 0 1 2.2-2.3l3.1 2.7" />
      <path d="m10.4 9.1 1.7-1.6a1.5 1.5 0 0 1 2.1 2.1L12.6 11" />
      <path d="m13.4 8.8 1.5-1.4a1.45 1.45 0 1 1 2 2.1L15.2 11" />
      <path d="m16.2 9.6 1.2-1.1a1.4 1.4 0 0 1 1.9 2.1l-2.6 2.6c-1.3 1.3-2.4 2.4-4.4 2.4H9.4c-1.2 0-2.2-.5-3-1.4L4.8 12.4" />
      <path d="m15.8 12.8 2.6 2.2a1.6 1.6 0 0 1-2.2 2.3l-2.4-2" />
      <path d="M4.2 13.8 2.8 15.4" />
      <path d="M19.8 10.2 21.2 8.6" />
    </svg>
  );
}

type OwnedPet = { petNo: number; variation: number; copies: number; points: number };

export function PetTradeDialog({
  viewer,
  recipient,
  roomId,
  petNo,
  variation,
  onClose,
  onSent,
}: {
  viewer: string;
  recipient?: string;
  roomId?: string;
  petNo?: number;
  variation?: number;
  onClose: () => void;
  onSent?: (recipient: string) => void;
}) {
  const supabase = useMemo(() => createClient(), []);
  const priceRef = useRef<HTMLInputElement>(null);
  const [to, setTo] = useState(recipient || "");
  const [salePrice, setSalePrice] = useState("");
  const [owned, setOwned] = useState<OwnedPet[]>([]);
  const [qty, setQty] = useState<Record<string, number>>({});
  const [step, setStep] = useState<"pets" | "price">("pets");
  const [busy, setBusy] = useState(false);
  const [belowRetail, setBelowRetail] = useState(false);
  const [detail, setDetail] = useState<PetDetailView | null>(null);
  const social = Boolean(roomId);

  useEffect(() => {
    let alive = true;
    (async () => {
      const { data, error } = await supabase.rpc("deez_pet_state");
      if (!alive || error) return;
      const state = normalizePetEconomy(data);
      const rows = state.collection
        .filter((row) => row.copies > 0)
        .map((row) => ({ petNo: row.pet_no, variation: row.variation, copies: row.copies, points: row.points }))
        .sort((a, b) => a.petNo - b.petNo || a.variation - b.variation);
      setOwned(rows);
      if (petNo && variation) setQty({ [`${petNo}-${variation}`]: 1 });
    })();
    return () => {
      alive = false;
    };
  }, [supabase, petNo, variation]);

  const selected = owned
    .map((row) => ({ ...row, take: Math.min(row.copies, Math.max(0, qty[`${row.petNo}-${row.variation}`] || 0)) }))
    .filter((row) => row.take > 0);
  const selectedCount = selected.reduce((sum, row) => sum + row.take, 0);
  const retailCents = selected.reduce((sum, row) => sum + petRaiseCostCents(row.petNo, row.variation) * row.take, 0);
  const retailMultiplier = selected.reduce((sum, row) => sum + petVariationTotal(row.petNo, row.variation) * row.take, 0);

  const setTake = (row: OwnedPet, next: number) => {
    const key = `${row.petNo}-${row.variation}`;
    setQty((current) => ({ ...current, [key]: Math.max(0, Math.min(row.copies, next)) }));
  };

  const send = async (allowBelow = false) => {
    if (busy || selectedCount < 1) return;
    const target = paymentIdPrefix(recipient || to);
    const cents = dollarsToCents(salePrice);
    if (!social && !target) {
      openSiteNotice("Pet trade", "Choose who to trade this pet with.");
      return;
    }
    if (cents < 1) {
      priceRef.current?.setCustomValidity("Please enter a valid amount.");
      priceRef.current?.reportValidity();
      return;
    }
    if (!allowBelow && cents < retailCents) {
      setBelowRetail(true);
      return;
    }
    setBusy(true);
    const { data, error } = await supabase.rpc("deez_offer_pet_trade_items", {
      p_recipient: social ? "" : target,
      p_items: selected.map((row) => ({ pet_no: row.petNo, variation: row.variation, copies: row.take })),
      p_cents: cents,
      p_timestamp_str: stamp(),
      p_room_id: roomId || null,
    });
    setBusy(false);
    if (error) {
      openSiteNotice("Pet trade", error.message);
      return;
    }
    const payload = data && typeof data === "object" ? (data as { recipient?: string }) : {};
    window.dispatchEvent(new CustomEvent("deez-pet-economy-refresh"));
    onSent?.(payload.recipient || target);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[100001] flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
      <div className="flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden rounded-xl border border-gray-200 bg-white text-left shadow-2xl">
        <div className="flex items-center justify-between bg-black p-4 font-bold text-white">
          <h3 className="text-base font-bold text-white">{step === "pets" ? "Trade pet" : "Selling price"}</h3>
          <button type="button" onClick={onClose} className="cursor-pointer text-lg leading-none text-gray-400 hover:text-white">
            ✕
          </button>
        </div>
        <div className="h-1 bg-brand" />
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-5">
          {step === "pets" ? (
            <>
              <p className="text-xs font-medium leading-relaxed text-gray-700">
                Choose the pets and how many to trade. {selectedCount} selected.
              </p>
              <div className="grid min-w-0 grid-cols-2 gap-3 sm:grid-cols-3">
                {owned.map((row) => {
                  const take = qty[`${row.petNo}-${row.variation}`] || 0;
                  return (
                    <div key={`${row.petNo}-${row.variation}`} className={`overflow-hidden rounded-lg border bg-white shadow-xs ${take > 0 ? "border-brand" : "border-gray-200"}`}>
                      <button
                        type="button"
                        className="block w-full cursor-pointer text-left"
                        onClick={() => setDetail({
                          petNo: row.petNo,
                          variation: row.variation,
                          age: 11,
                          copies: take > 0 ? take : row.copies,
                          points: take > 0 && row.copies > 0 ? (row.points / row.copies) * take : row.points,
                        })}
                      >
                        <PetTradeFace petNo={row.petNo} variation={row.variation} copies={take > 0 ? take : row.copies} points={take > 0 && row.copies > 0 ? (row.points / row.copies) * take : row.points} />
                      </button>
                      <div className="flex items-center justify-between gap-1 bg-white px-2 py-1.5">
                        <button type="button" aria-label="Fewer pets" className="h-7 w-7 cursor-pointer rounded bg-slate-100 text-sm font-black" onClick={() => setTake(row, take - 1)}>-</button>
                        <span className="text-xs font-black">{take}</span>
                        <button type="button" aria-label="More pets" className="h-7 w-7 cursor-pointer rounded bg-slate-100 text-sm font-black" onClick={() => setTake(row, take + 1)}>+</button>
                      </div>
                    </div>
                  );
                })}
              </div>
              {owned.length === 0 && <p className="text-xs font-bold text-gray-500">No collected pets to trade.</p>}
            </>
          ) : (
            <>
              <div className="grid min-w-0 grid-cols-2 gap-3 sm:grid-cols-3">
                {selected.map((row) => (
                  <div key={`${row.petNo}-${row.variation}`} className="overflow-hidden rounded-lg border border-gray-200 bg-white shadow-xs">
                    <button
                      type="button"
                      className="block w-full cursor-pointer text-left"
                      onClick={() => setDetail({
                        petNo: row.petNo,
                        variation: row.variation,
                        age: 11,
                        copies: row.take,
                        points: row.copies > 0 ? (row.points / row.copies) * row.take : 0,
                      })}
                    >
                      <PetTradeFace
                        petNo={row.petNo}
                        variation={row.variation}
                        copies={row.take}
                        points={row.copies > 0 ? (row.points / row.copies) * row.take : 0}
                      />
                    </button>
                  </div>
                ))}
              </div>
              <div className="rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-xs font-bold text-gray-800">
                <p className="text-money">Value: {formatRetail(retailCents)}</p>
                <p className="text-blue-600">Multiplier: x{retailMultiplier}</p>
              </div>
              {!social && !recipient && <RecipientLookup value={to} onChange={setTo} currentUsername={viewer} />}
              {social && (
                <p className="text-xs font-medium leading-relaxed text-gray-700">
                  This sale is posted in the room. The first person to accept it buys the pets.
                </p>
              )}
              <label className="block text-xs font-bold text-gray-800">
                Selling price
                <div className="relative mt-1">
                  <span className="absolute left-3 top-2 font-semibold text-gray-500">$</span>
                  <input
                    ref={priceRef}
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={salePrice}
                    onChange={(event) => {
                      event.target.setCustomValidity("");
                      setSalePrice(event.target.value);
                    }}
                    placeholder="0.00"
                    className="w-full rounded border border-gray-300 py-2 pl-7 pr-3 font-mono text-sm text-black focus:border-brand focus:outline-none"
                  />
                </div>
              </label>
            </>
          )}
        </div>
        <div className="shrink-0 space-y-2 border-t border-gray-200 bg-white p-4">
          {step === "pets" ? (
            <button
              type="button"
              disabled={selectedCount < 1}
              onClick={() => setStep("price")}
              className="w-full cursor-pointer rounded bg-brand py-2 text-xs font-bold text-gray-900 shadow hover:bg-brand-hover disabled:opacity-60"
            >
              Proceed
            </button>
          ) : (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() => void send()}
                className="w-full cursor-pointer rounded bg-brand py-2 text-xs font-bold text-gray-900 shadow hover:bg-brand-hover disabled:opacity-60"
              >
                Send trade
              </button>
              <button type="button" disabled={busy} onClick={() => setStep("pets")} className="w-full cursor-pointer rounded bg-slate-100 py-2 text-xs font-bold text-gray-800">
                Back
              </button>
            </>
          )}
          <button type="button" disabled={busy} onClick={onClose} className="w-full cursor-pointer rounded bg-slate-100 py-2 text-xs font-bold text-gray-800">
            Cancel
          </button>
        </div>
      </div>
      {detail && <PetDetailDialog pet={detail} onClose={() => setDetail(null)} />}
      {belowRetail && (
        <div className="fixed inset-0 z-[100002] flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-sm overflow-hidden rounded-xl border border-gray-200 bg-white text-left shadow-2xl">
            <div className="flex items-center justify-between bg-black p-4 font-bold text-white">
              <h3 className="text-base font-bold text-white">Below value</h3>
              <button type="button" onClick={() => setBelowRetail(false)} className="cursor-pointer text-lg leading-none text-gray-400 hover:text-white">
                ✕
              </button>
            </div>
            <div className="h-1 bg-brand" />
            <div className="space-y-3 p-5">
              <p className="text-xs font-medium leading-relaxed text-gray-700">
                These pets have a total value of {formatRetail(retailCents)}. Your selling price is below that value.
              </p>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setBelowRetail(false);
                  void send(true);
                }}
                className="w-full cursor-pointer rounded bg-brand py-2 text-xs font-bold text-gray-900 shadow hover:bg-brand-hover disabled:opacity-60"
              >
                Send trade anyway
              </button>
              <button type="button" onClick={() => setBelowRetail(false)} className="w-full cursor-pointer rounded bg-slate-100 py-2 text-xs font-bold text-gray-800">
                Change selling price
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
