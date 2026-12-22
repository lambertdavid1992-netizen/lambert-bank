"use client";

import { useEffect, useMemo, useState } from "react";
import { PetTradeFace } from "@/components/PetCollectionArt";
import { openSiteNotice } from "@/components/SiteNotice";
import { createClient } from "@/lib/supabase/client";
import { formatRetail } from "@/lib/money";
import { normalizePetEconomy, petRaiseCostCents, petVariationTotal } from "@/lib/pets";
import { finishPetSalePayout, holdPetSalePayout } from "@/lib/moneySounds";

function stamp() {
  const now = new Date();
  const datePart = now.toLocaleDateString("en-AU", { day: "2-digit", month: "short", year: "numeric" });
  const timePart = now.toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit", hour12: true }).toLowerCase();
  return `${datePart}, ${timePart}`;
}

type OwnedPet = { petNo: number; variation: number; copies: number; points: number };

export function PetSellDialog({
  petNo,
  variation,
  onClose,
  onSold,
}: {
  petNo?: number;
  variation?: number;
  onClose: () => void;
  onSold?: (state: unknown) => void;
}) {
  const supabase = useMemo(() => createClient(), []);
  const [owned, setOwned] = useState<OwnedPet[]>([]);
  const [qty, setQty] = useState<Record<string, number>>({});
  const [step, setStep] = useState<"pets" | "confirm">("pets");
  const [busy, setBusy] = useState(false);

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
  const saleCents = selected.reduce((sum, row) => sum + petRaiseCostCents(row.petNo, row.variation) * row.take, 0);
  const saleMultiplier = selected.reduce((sum, row) => sum + petVariationTotal(row.petNo, row.variation) * row.take, 0);

  const setTake = (row: OwnedPet, next: number) => {
    const key = `${row.petNo}-${row.variation}`;
    setQty((current) => ({ ...current, [key]: Math.max(0, Math.min(row.copies, next)) }));
  };

  const sell = async () => {
    if (busy || selectedCount < 1) return;
    setBusy(true);
    holdPetSalePayout();
    const { data, error } = await supabase.rpc("deez_sell_pets", {
      p_items: selected.map((row) => ({ pet_no: row.petNo, variation: row.variation, copies: row.take })),
      p_timestamp_str: stamp(),
    });
    setBusy(false);
    if (error) {
      finishPetSalePayout(0);
      openSiteNotice("Sell pet", error.message);
      return;
    }
    onSold?.(data);
    finishPetSalePayout(saleCents);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[100001] flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
      <div className="flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden rounded-xl border border-gray-200 bg-white text-left shadow-2xl">
        <div className="flex items-center justify-between bg-black p-4 font-bold text-white">
          <h3 className="text-base font-bold text-white">{step === "pets" ? "Sell pet" : "Confirm sale"}</h3>
          <button type="button" onClick={onClose} className="cursor-pointer text-lg leading-none text-gray-400 hover:text-white">
            ✕
          </button>
        </div>
        <div className="h-1 bg-brand" />
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-5">
          {step === "pets" ? (
            <>
              <p className="text-xs font-medium leading-relaxed text-gray-700">
                Choose the pets and how many to sell. {selectedCount} selected.
              </p>
              <div className="grid min-w-0 grid-cols-2 gap-3 sm:grid-cols-3">
                {owned.map((row) => {
                  const take = qty[`${row.petNo}-${row.variation}`] || 0;
                  return (
                    <div key={`${row.petNo}-${row.variation}`} className={`overflow-hidden rounded-lg border bg-white shadow-xs ${take > 0 ? "border-brand" : "border-gray-200"}`}>
                      <PetTradeFace petNo={row.petNo} variation={row.variation} copies={take > 0 ? take : row.copies} points={take > 0 && row.copies > 0 ? (row.points / row.copies) * take : row.points} />
                      <div className="flex items-center justify-between gap-1 bg-white px-2 py-1.5">
                        <button type="button" aria-label="Fewer pets" className="h-7 w-7 cursor-pointer rounded bg-slate-100 text-sm font-black" onClick={() => setTake(row, take - 1)}>-</button>
                        <span className="text-xs font-black">{take}</span>
                        <button type="button" aria-label="More pets" className="h-7 w-7 cursor-pointer rounded bg-slate-100 text-sm font-black" onClick={() => setTake(row, take + 1)}>+</button>
                      </div>
                    </div>
                  );
                })}
              </div>
              {owned.length === 0 && <p className="text-xs font-bold text-gray-500">No collected pets to sell.</p>}
            </>
          ) : (
            <>
              <div className="grid min-w-0 grid-cols-2 gap-3 sm:grid-cols-3">
                {selected.map((row) => (
                  <div key={`${row.petNo}-${row.variation}`} className="overflow-hidden rounded-lg border border-gray-200 bg-white shadow-xs">
                    <PetTradeFace
                      petNo={row.petNo}
                      variation={row.variation}
                      copies={row.take}
                      points={row.copies > 0 ? (row.points / row.copies) * row.take : 0}
                    />
                  </div>
                ))}
              </div>
              <div className="rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-xs font-bold text-gray-800">
                <p className="text-money">Total sale value: {formatRetail(saleCents)}</p>
                <p className="text-blue-600">Multiplier: x{saleMultiplier}</p>
              </div>
            </>
          )}
        </div>
        <div className="shrink-0 space-y-2 border-t border-gray-200 bg-white p-4">
          {step === "pets" ? (
            <button
              type="button"
              disabled={selectedCount < 1}
              onClick={() => setStep("confirm")}
              className="w-full cursor-pointer rounded bg-brand py-2 text-xs font-bold text-gray-900 shadow hover:bg-brand-hover disabled:opacity-60"
            >
              Proceed
            </button>
          ) : (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() => void sell()}
                className="w-full cursor-pointer rounded bg-brand py-2 text-xs font-bold text-gray-900 shadow hover:bg-brand-hover disabled:opacity-60"
              >
                Confirm sale {formatRetail(saleCents)}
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
    </div>
  );
}
