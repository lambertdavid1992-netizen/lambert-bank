"use client";

import { useRef, useState } from "react";
import { PetBonusWarning } from "@/components/PetBonusWarning";
import RecipientLookup from "@/components/RecipientLookup";
import { PetCardPicker, PetCardReview, PetCardTotals, usePetCardPick } from "@/components/PetCardPicker";
import { CARD_WINDOW_MAIN, CARD_WINDOW_PLAIN, PetCardWindow } from "@/components/PetCardWindow";
import { openSiteNotice } from "@/components/SiteNotice";
import { formatPetValue } from "@/lib/petGrowth";
import { paymentIdPrefix } from "@/lib/search";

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
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M17 3.5 20.5 7 17 10.5" />
      <path d="M20.5 7H9.2A5.2 5.2 0 0 0 4 12.2" />
      <path d="M7 20.5 3.5 17 7 13.5" />
      <path d="M3.5 17h11.3A5.2 5.2 0 0 0 20 11.8" />
    </svg>
  );
}

export function PetTradeDialog({
  viewer,
  recipient,
  roomId,
  petNo,
  variation,
  card,
  onClose,
  onSent,
}: {
  viewer: string;
  recipient?: string;
  roomId?: string;
  petNo?: number;
  variation?: number;
  card?: number;
  onClose: () => void;
  onSent?: (recipient: string) => void;
}) {
  const pick = usePetCardPick(petNo, variation, card);
  const priceRef = useRef<HTMLInputElement>(null);
  const [to, setTo] = useState(recipient || "");
  const [salePrice, setSalePrice] = useState("");
  const [step, setStep] = useState<"pets" | "price">("pets");
  const [busy, setBusy] = useState(false);
  const [belowRetail, setBelowRetail] = useState(false);
  const social = Boolean(roomId);
  const warning = <PetBonusWarning sets={pick.lost} action="Trading" />;

  const send = async (allowBelow = false) => {
    if (busy || !pick.ids.length) return;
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
    if (!allowBelow && cents < pick.cents) {
      setBelowRetail(true);
      return;
    }
    setBusy(true);
    const { data, error } = await pick.supabase.rpc("deez_offer_pet_trade_cards", {
      p_recipient: social ? "" : target,
      p_cards: pick.ids,
      p_cents: cents,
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

  const priceForm = (
    <>
      {!social && !recipient && <RecipientLookup value={to} onChange={setTo} currentUsername={viewer} />}
      {social && (
        <p className="text-xs font-medium leading-relaxed text-gray-700">
          This sale is posted in the room. The first person to accept it buys the pets.
        </p>
      )}
      <label className="block text-xs font-bold text-gray-800">
        Trading price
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
  );
  const belowRetailWarning = belowRetail && (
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
                These pets have a total value of {formatPetValue(pick.cents)}. Your trading price is below that value.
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
                Change trading price
              </button>
            </div>
          </div>
        </div>
      );

  const action = step === "pets" ? (
    <button type="button" disabled={!pick.ids.length} onClick={() => setStep("price")} className={CARD_WINDOW_MAIN}>Proceed</button>
  ) : (
    <button type="button" disabled={busy} onClick={() => void send()} className={CARD_WINDOW_MAIN}>Send trade</button>
  );

  if (petNo && variation) {
    return (
      <PetCardWindow
        title={step === "pets" ? "Trade pet" : "Trading price"}
        petNo={petNo}
        variation={variation}
        card={pick.one}
        loaded={pick.loaded}
        valueLabel="Retail value"
        busy={busy}
        onClose={onClose}
        onBack={step === "price" ? () => setStep("pets") : undefined}
        action={action}
        extra={belowRetailWarning}
      >
        {step === "price" && priceForm}
        {step === "price" && warning}
      </PetCardWindow>
    );
  }

  return (
    <div className="fixed inset-0 z-[100001] flex flex-col overflow-hidden overscroll-none bg-white text-left">
      <div className="flex items-center justify-between bg-black p-4 font-bold text-white">
        <h3 className="text-base font-bold text-white">{step === "pets" ? "Trade pets" : "Trading price"}</h3>
        <button type="button" aria-label="Close" onClick={onClose} className="cursor-pointer text-lg leading-none text-gray-400 hover:text-white">✕</button>
      </div>
      <div className="h-1 bg-brand" />
      <div key={step} className="min-h-0 flex-1 space-y-3 overflow-y-auto p-5">
        {step === "pets" ? (
          <PetCardPicker pick={pick} empty="No collected pets to trade." />
        ) : (
          <>
            {priceForm}
            <PetCardReview pick={pick} />
          </>
        )}
      </div>
      <div className="shrink-0 space-y-2 border-t border-gray-200 bg-white p-4">
        {step === "price" && warning}
        <PetCardTotals pick={pick} label="Total value" />
        {action}
        <div className="flex gap-2">
          {step === "price" && <button type="button" disabled={busy} onClick={() => setStep("pets")} className={CARD_WINDOW_PLAIN}>Back</button>}
          <button type="button" disabled={busy} onClick={onClose} className={CARD_WINDOW_PLAIN}>Cancel</button>
        </div>
      </div>
      {belowRetailWarning}
    </div>
  );
}
