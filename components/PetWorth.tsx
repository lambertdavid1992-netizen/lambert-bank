"use client";

import { useCallback, useMemo, useState } from "react";
import { Multiplier } from "@/components/Multiplier";
import { fetchPetCards, usePetCardList } from "@/lib/petCards";
import { createClient } from "@/lib/supabase/client";
import { PET_DAYS_LABEL, formatPetDays, formatPetGrowth, formatPetPoints, formatPetValue, petCardNames, petMergeOutcome, type PetCard, type PetMergeSlot } from "@/lib/petGrowth";
import { isSpecialPet, type PetWorth } from "@/lib/pets";

/** Multiplier and value side by side. */
export function PetWorthPair({ points, cents }: { points: number; cents: number }) {
  return (
    <span className="inline-flex flex-wrap justify-end gap-x-3 whitespace-nowrap tabular-nums">
      <span className="text-blue-600"><Multiplier value={formatPetPoints(points)} /></span>
      <span className="text-money">{formatPetValue(cents)}</span>
    </span>
  );
}

function Line({ label, points, cents }: { label: string; points: number; cents: number }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-3 border-b border-gray-100 py-1">
      <span className="text-[11px] font-bold text-gray-500">{label}</span>
      <span className="ml-auto text-xs font-black"><PetWorthPair points={points} cents={cents} /></span>
    </div>
  );
}

/** Where a pet's multiplier and value come from. */
export function PetWorthBreakdown({ worth, petNo, variation, raising = false }: { worth: PetWorth; petNo: number; variation: number; raising?: boolean }) {
  return (
    <div className="col-span-2 mt-1">
      <Line label="Base" points={worth.base_points} cents={worth.base_cents} />
      {isSpecialPet(petNo, variation) && <Line label="Carried growth" points={worth.carried_points} cents={worth.carried_cents} />}
      {!raising && <Line label={`Own growth (${formatPetGrowth(petNo, variation)})`} points={worth.grown_points} cents={worth.grown_cents} />}
      {raising && <p className="pt-1 text-[10px] font-bold text-gray-500">Grows {formatPetGrowth(petNo, variation)} once collected.</p>}
    </div>
  );
}

function CardLine({ card }: { card: PetCard }) {
  return (
    <span className="block min-w-0 flex-1">
      <span className="block truncate text-xs font-black text-gray-900">{card.nickname || petCardNames(card.petNo, card.variation).full}</span>
      <span className="flex flex-wrap items-baseline justify-between gap-x-2 text-[11px] font-bold text-gray-500">
        <span>{PET_DAYS_LABEL}: {formatPetDays(card.days)}</span>
        <PetWorthPair points={card.points} cents={card.cents} />
      </span>
    </span>
  );
}

function MergeChoices({ slot, onPick }: { slot: PetMergeSlot; onPick: (card: PetCard) => void }) {
  const supabase = useMemo(() => createClient(), []);
  const load = useCallback((offset: number) => fetchPetCards(supabase, { p_kinds: [slot.key], p_sort: "spare" }, offset, 20), [supabase, slot.key]);
  const list = usePetCardList(load);
  return (
    <div className="max-h-64 space-y-1 overflow-y-auto p-1.5">
      <p className="px-1 text-[11px] font-black text-gray-700">{petCardNames(slot.chosen.petNo, slot.chosen.variation).full}</p>
      {!list.ready && <p className="px-1 text-[11px] font-bold text-gray-500">Loading pets...</p>}
      {list.error && <p className="px-1 text-[11px] font-bold text-scarlet">{list.error}</p>}
      {list.cards.map((card) => (
        <button
          key={card.id}
          type="button"
          aria-pressed={card.id === slot.chosen.id}
          onClick={() => onPick(card)}
          className={`flex w-full cursor-pointer items-center gap-2 rounded border-2 px-2 py-1 text-left ${card.id === slot.chosen.id ? "border-brand" : "border-transparent bg-gray-50"}`}
        >
          <CardLine card={card} />
        </button>
      ))}
      {list.ready && list.cards.length < list.total && (
        <button type="button" disabled={list.more} onClick={() => void list.loadMore()} className="w-full cursor-pointer rounded bg-slate-100 py-1 text-[11px] font-bold text-gray-800">Show more</button>
      )}
    </div>
  );
}

/** Lets the player swap in another copy of any ingredient, and shows what the merge makes. */
export function PetMergePicker({ petNo, variation, slots, onPick }: { petNo: number; variation: number; slots: PetMergeSlot[]; onPick: (key: number, card: PetCard) => void }) {
  const [open, setOpen] = useState(0);
  const { start, finish } = petMergeOutcome(petNo, variation, slots);
  const choices = slots.filter((slot) => slot.copies > 1);
  return (
    <div className="space-y-2">
      {choices.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-[11px] font-bold text-gray-500">Choose which copies to merge.</p>
          {choices.map((slot) => (
            <div key={slot.key} className="rounded-lg border border-gray-200">
              {open === slot.key ? (
                <MergeChoices slot={slot} onPick={(card) => { onPick(slot.key, card); setOpen(0); }} />
              ) : (
                <div className="flex items-center gap-2 px-2.5 py-1.5">
                  <CardLine card={slot.chosen} />
                  <button type="button" onClick={() => setOpen(slot.key)} className="shrink-0 cursor-pointer rounded bg-slate-100 px-2 py-1 text-[11px] font-bold text-gray-800">Change</button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
      <div>
        <Line label="Starts at" {...start} />
        <Line label="Fully raised" {...finish} />
      </div>
    </div>
  );
}
