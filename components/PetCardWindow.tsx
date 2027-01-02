"use client";

import { useEffect, type ReactNode } from "react";
import { Multiplier } from "@/components/Multiplier";
import { PetAura } from "@/components/PetAura";
import { CollectionCard, collectionCardTier, petCopyLabel } from "@/components/PetCollectionArt";
import { formatRetail } from "@/lib/money";
import { holdPetOverlayPlay } from "@/lib/petPlayHold";
import { formatCarePoints, petLook, petRaiseCostCents, petVariationTotal } from "@/lib/pets";
import { lockPageScroll } from "@/lib/scrollLock";

export const CARD_WINDOW_MAIN = "w-full cursor-pointer rounded bg-brand py-2 text-xs font-bold text-gray-900 shadow hover:bg-brand-hover disabled:opacity-60";
export const CARD_WINDOW_PLAIN = "w-full cursor-pointer rounded bg-slate-100 py-2 text-xs font-bold text-gray-800 disabled:opacity-60";

function Row({ label, children, tone = "text-gray-900" }: { label: string; children: ReactNode; tone?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-gray-100 py-1.5">
      <span className="text-[11px] font-bold text-gray-500">{label}</span>
      <span className={`text-right text-xs font-black ${tone}`}>{children}</span>
    </div>
  );
}

/** Sell or trade window for one kind of card, sized like the collection details window. */
export function PetCardWindow({
  title,
  petNo,
  variation,
  copies,
  take,
  loaded,
  valueLabel,
  busy,
  onTake,
  onClose,
  onBack,
  action,
  children,
  extra,
}: {
  title: string;
  petNo: number;
  variation: number;
  copies: number;
  take: number;
  loaded: boolean;
  valueLabel: string;
  busy: boolean;
  onTake?: (next: number) => void;
  onClose: () => void;
  onBack?: () => void;
  action: ReactNode;
  children?: ReactNode;
  extra?: ReactNode;
}) {
  useEffect(() => lockPageScroll(), []);
  useEffect(() => holdPetOverlayPlay(), []);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busy && !(event.target instanceof HTMLInputElement)) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onClose]);

  const look = petLook(petNo, variation);
  const each = petRaiseCostCents(petNo, variation);
  const points = petVariationTotal(petNo, variation);

  return (
    <div
      className="fixed inset-0 z-[100001] flex items-center justify-center bg-black/50 px-4 py-2 backdrop-blur-xs"
      onClick={(event) => {
        if (event.target === event.currentTarget && !busy) onClose();
      }}
    >
      <div className="pet-detail-window flex h-full w-full flex-col overflow-hidden rounded-xl border border-gray-200 bg-white text-left shadow-2xl">
        <div className="flex shrink-0 items-center justify-between bg-black px-4 py-3 font-bold text-white">
          <h3 className="text-base font-bold text-white">{title}</h3>
          <button type="button" aria-label="Close" disabled={busy} onClick={onClose} className="cursor-pointer text-lg leading-none text-gray-400 hover:text-white">
            ✕
          </button>
        </div>
        <div className="h-1 shrink-0 bg-brand" />
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden p-3">
          <div className="pet-detail-stage">
            {look && (
              <div className="pet-fan-card pet-detail-card">
                <CollectionCard
                  petNo={petNo}
                  variationNo={variation}
                  variation={look.variation.name}
                  name={look.pet.name}
                  age={11}
                  tier={collectionCardTier(petNo, variation, look.variation.name)}
                  focus
                  mult={formatCarePoints(points)}
                  value={formatRetail(each)}
                >
                  <PetAura variation={look.variation.name} age={11} petNo={petNo} playLayer="front" />
                </CollectionCard>
              </div>
            )}
          </div>
          <div className="mx-auto w-full max-w-md shrink-0 space-y-2">
            {loaded && copies < 1 && <p className="text-center text-xs font-bold text-gray-500">This pet is no longer in your collection.</p>}
            {onTake && copies > 0 && (
              <div className="flex items-center justify-between gap-2 rounded-lg border border-brand bg-white px-2 py-1.5">
                <button type="button" aria-label="Fewer pets" disabled={take <= 1} className="h-7 w-7 cursor-pointer rounded bg-slate-100 text-sm font-black text-gray-900 disabled:cursor-default disabled:opacity-40" onClick={() => onTake(take - 1)}>-</button>
                <span className="text-xs font-black text-gray-900">{take} of {copies}</span>
                <button type="button" aria-label="More pets" disabled={take >= copies} className="h-7 w-7 cursor-pointer rounded bg-slate-100 text-sm font-black text-gray-900 disabled:cursor-default disabled:opacity-40" onClick={() => onTake(take + 1)}>+</button>
              </div>
            )}
            <div>
              <Row label="Cards">{petCopyLabel(take)}</Row>
              <Row label="Money multiplier" tone="text-blue-600"><Multiplier value={formatCarePoints(points * take)} /></Row>
              <Row label={valueLabel} tone="text-money">{formatRetail(each * take)}</Row>
            </div>
            {children}
            {action}
            <div className="flex gap-2">
              {onBack && <button type="button" disabled={busy} onClick={onBack} className={CARD_WINDOW_PLAIN}>Back</button>}
              <button type="button" disabled={busy} onClick={onClose} className={CARD_WINDOW_PLAIN}>Cancel</button>
            </div>
          </div>
        </div>
      </div>
      {extra}
    </div>
  );
}
