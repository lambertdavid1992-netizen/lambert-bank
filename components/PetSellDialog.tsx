"use client";

import { useState } from "react";
import { PetBonusWarning } from "@/components/PetBonusWarning";
import { PetCardPicker, PetCardReview, PetCardTotals, usePetCardPick } from "@/components/PetCardPicker";
import { CARD_WINDOW_MAIN, CARD_WINDOW_PLAIN, PetCardWindow } from "@/components/PetCardWindow";
import { openSiteNotice } from "@/components/SiteNotice";
import { finishPetSalePayout, holdPetSalePayout } from "@/lib/moneySounds";
import { formatPetValue } from "@/lib/petGrowth";
import { utcStamp } from "@/lib/utc";

export function PetSellDialog({
  petNo,
  variation,
  card,
  onClose,
  onSold,
}: {
  petNo?: number;
  variation?: number;
  card?: number;
  onClose: () => void;
  onSold?: (state: unknown) => void;
}) {
  const pick = usePetCardPick(petNo, variation, card);
  const [step, setStep] = useState<"pets" | "confirm">("pets");
  const [busy, setBusy] = useState(false);
  const warning = <PetBonusWarning sets={pick.lost} action="Selling" />;

  const sell = async () => {
    if (busy || !pick.ids.length) return;
    setBusy(true);
    holdPetSalePayout();
    const { data, error } = await pick.supabase.rpc("deez_sell_pet_cards", { p_cards: pick.ids, p_timestamp_str: utcStamp() });
    setBusy(false);
    if (error) {
      finishPetSalePayout(0);
      openSiteNotice("Sell pet", error.message);
      return;
    }
    onSold?.(data);
    if (window.location.pathname !== "/pets") window.dispatchEvent(new Event("deez-pet-badge"));
    finishPetSalePayout(pick.cents);
    onClose();
  };

  const action = step === "pets" ? (
    <button type="button" disabled={!pick.ids.length} onClick={() => setStep("confirm")} className={CARD_WINDOW_MAIN}>Proceed</button>
  ) : (
    <button type="button" disabled={busy} onClick={() => void sell()} className={CARD_WINDOW_MAIN}>Confirm sale {formatPetValue(pick.cents)}</button>
  );

  if (petNo && variation) {
    return (
      <PetCardWindow
        title={step === "pets" ? "Sell pet" : "Confirm sale"}
        petNo={petNo}
        variation={variation}
        card={pick.one}
        loaded={pick.loaded}
        valueLabel="Sale value"
        busy={busy}
        onClose={onClose}
        onBack={step === "confirm" ? () => setStep("pets") : undefined}
        action={action}
      >
        {step === "confirm" && warning}
      </PetCardWindow>
    );
  }

  return (
    <div className="fixed inset-0 z-[100001] flex flex-col overflow-hidden overscroll-none bg-white text-left">
      <div className="flex items-center justify-between bg-black p-4 font-bold text-white">
        <h3 className="text-base font-bold text-white">{step === "pets" ? "Sell pets" : "Confirm sale"}</h3>
        <button type="button" aria-label="Close" onClick={onClose} className="cursor-pointer text-lg leading-none text-gray-400 hover:text-white">✕</button>
      </div>
      <div className="h-1 bg-brand" />
      <div key={step} className="min-h-0 flex-1 space-y-3 overflow-y-auto p-5">
        {step === "pets" ? <PetCardPicker pick={pick} empty="No collected pets to sell." /> : <PetCardReview pick={pick} />}
      </div>
      <div className="shrink-0 space-y-2 border-t border-gray-200 bg-white p-4">
        {step === "confirm" && warning}
        <PetCardTotals pick={pick} label="Total sale value" />
        {action}
        <div className="flex gap-2">
          {step === "confirm" && <button type="button" disabled={busy} onClick={() => setStep("pets")} className={CARD_WINDOW_PLAIN}>Back</button>}
          <button type="button" disabled={busy} onClick={onClose} className={CARD_WINDOW_PLAIN}>Cancel</button>
        </div>
      </div>
    </div>
  );
}
