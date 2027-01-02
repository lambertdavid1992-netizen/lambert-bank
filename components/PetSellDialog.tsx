"use client";

import { Multiplier } from "@/components/Multiplier";
import { useEffect, useMemo, useState } from "react";
import { CARD_WINDOW_MAIN, PetCardWindow } from "@/components/PetCardWindow";
import { PetTradeFace } from "@/components/PetCollectionArt";
import { openSiteNotice } from "@/components/SiteNotice";
import { createClient } from "@/lib/supabase/client";
import { formatRetail } from "@/lib/money";
import { formatCarePoints, normalizePetEconomy, petRaiseCostCents, petVariationTotal } from "@/lib/pets";
import { finishPetSalePayout, holdPetSalePayout } from "@/lib/moneySounds";
import { utcStamp } from "@/lib/utc";
import { holdPetPagePlay } from "@/lib/petPlayHold";

function stamp() {
  return utcStamp();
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
  const [loaded, setLoaded] = useState(false);

  useEffect(() => holdPetPagePlay(), []);

  useEffect(() => {
    let alive = true;
    (async () => {
      const { data, error } = await supabase.rpc("deez_pet_state");
      if (!alive || error) return;
      const state = normalizePetEconomy(data);
      const onlyOne = Boolean(petNo && variation);
      const rows = state.collection
        .filter((row) => row.copies > 0)
        .filter((row) => !onlyOne || (row.pet_no === petNo && row.variation === variation))
        .map((row) => ({ petNo: row.pet_no, variation: row.variation, copies: row.copies, points: row.points }))
        .sort((a, b) => a.petNo - b.petNo || a.variation - b.variation);
      setOwned(rows);
      setLoaded(true);
      if (petNo && variation) setQty({ [`${petNo}-${variation}`]: 1 });
    })();
    return () => {
      alive = false;
    };
  }, [supabase, petNo, variation]);

  const onlyOne = Boolean(petNo && variation);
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

  if (petNo && variation) {
    const one = owned[0];
    return (
      <PetCardWindow
        title={step === "pets" ? "Sell pet" : "Confirm sale"}
        petNo={petNo}
        variation={variation}
        copies={one?.copies ?? 0}
        take={selectedCount}
        loaded={loaded}
        valueLabel="Total sale value"
        busy={busy}
        onTake={step === "pets" && one ? (next) => setTake(one, next) : undefined}
        onClose={onClose}
        onBack={step === "confirm" ? () => setStep("pets") : undefined}
        action={step === "pets" ? (
          <button type="button" disabled={selectedCount < 1} onClick={() => setStep("confirm")} className={CARD_WINDOW_MAIN}>Proceed</button>
        ) : (
          <button type="button" disabled={busy} onClick={() => void sell()} className={CARD_WINDOW_MAIN}>Confirm sale {formatRetail(saleCents)}</button>
        )}
      />
    );
  }

  return (
    <div className="fixed inset-0 z-[100001] flex flex-col overflow-hidden overscroll-none bg-white text-left">
      <div className="flex h-full w-full flex-col overflow-hidden bg-white text-left">
        <div className="flex items-center justify-between bg-black p-4 font-bold text-white">
          <h3 className="text-base font-bold text-white">{step === "pets" ? (onlyOne ? "Sell pet" : "Sell pets") : "Confirm sale"}</h3>
          <button type="button" onClick={onClose} className="cursor-pointer text-lg leading-none text-gray-400 hover:text-white">
            ✕
          </button>
        </div>
        <div className="h-1 bg-brand" />
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-5">
          {step === "pets" ? (
            <>
              <p className="text-xs font-medium leading-relaxed text-gray-700">
                {onlyOne ? "Choose how many to sell." : "Choose the pets and how many to sell."} {selectedCount} selected.
              </p>
              <div className="grid min-w-0 grid-cols-[repeat(auto-fill,minmax(min(9rem,45%),12rem))] gap-3">
                {owned.map((row) => {
                  const take = qty[`${row.petNo}-${row.variation}`] || 0;
                  return (
                    <div key={`${row.petNo}-${row.variation}`} className={`min-w-0 rounded-xl border-2 bg-white p-1 ${take > 0 ? "border-brand" : "border-transparent"}`}>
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
              <div className="grid min-w-0 grid-cols-[repeat(auto-fill,minmax(min(9rem,45%),12rem))] gap-3">
                {selected.map((row) => (
                  <div key={`${row.petNo}-${row.variation}`} className="min-w-0">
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
                <p className="text-blue-600">Multiplier: <Multiplier value={formatCarePoints(saleMultiplier)} /></p>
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
