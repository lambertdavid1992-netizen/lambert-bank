"use client";

import { useEffect, useRef, useState } from "react";
import { PetAura } from "@/components/PetAura";
import { petFinaleSound } from "@/components/PetFeedFilm";
import { PetLevelFilm } from "@/components/PetLevelFilm";
import { armSounds, followEffect, preloadEffect } from "@/lib/sfx";
import { VariationBadge } from "@/components/PetCollectionArt";
import { PetAgeLabel } from "@/components/PetAgeLabel";
import { PET_CARE_LABEL } from "@/components/PetCareIcon";
import { formatRetail } from "@/lib/money";
import {
  CARE_CLICKS_NEEDED,
  PET_HATCH_ODDS,
  VARIATION_HATCH_ODDS,
  formatCarePoints,
  isSpecialPet,
  petLook,
  petRaiseCostCents,
  petVariationTotal,
} from "@/lib/pets";

export type PetDetailView = {
  petNo: number;
  variation: number;
  age: number;
  copies: number;
  points: number;
  raising?: {
    points: number;
    rebirths: number;
    luck: number;
    water: number;
    feed: number;
    play: number;
    train: number;
  };
};

function multiplierLabel(value: number) {
  const rounded = Math.round(value * 10) / 10;
  return `x${Number.isInteger(rounded) ? rounded : rounded.toFixed(1)}`;
}

function StatRow({ label, value, valueClass = "text-gray-900" }: { label: string; value: string; valueClass?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-gray-100 py-1.5">
      <span className="text-[11px] font-bold text-gray-500">{label}</span>
      <span className={`text-right text-xs font-black ${valueClass}`}>{value}</span>
    </div>
  );
}

export function PetDetailDialog({ pet, onClose }: { pet: PetDetailView; onClose: () => void }) {
  const look = petLook(pet.petNo, pet.variation);
  const special = isSpecialPet(pet.petNo, pet.variation);
  const each = petRaiseCostCents(pet.petNo, pet.variation);
  const raising = pet.raising;
  const finale = pet.age >= 11;
  const unnamed = pet.copies < 1 && !pet.raising;
  const [filmReady, setFilmReady] = useState(false);
  const [filmDone, setFilmDone] = useState(!finale);
  const stopFilmSound = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (finale) preloadEffect(petFinaleSound(pet.petNo));
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      stopFilmSound.current?.();
    };
  }, [finale, onClose, pet.petNo]);

  if (!look) return null;

  return (
    <div
      className="fixed inset-0 z-[100001] flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[90dvh] w-full max-w-md flex-col overflow-hidden rounded-xl border border-gray-200 bg-white text-left shadow-2xl">
        <div className="flex items-center justify-between bg-black p-4 font-bold text-white">
          <h3 className="text-base font-bold text-white">{unnamed ? look.variation.name : look.pet.name}</h3>
          <button type="button" onClick={onClose} className="cursor-pointer text-lg leading-none text-gray-400 hover:text-white">
            ✕
          </button>
        </div>
        <div className="h-1 bg-brand" />
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-5">
          <div className="mx-auto w-full max-w-[20rem] overflow-hidden rounded-lg border border-gray-200">
            <div className="relative isolate aspect-square bg-black">
              <PetAura variation={look.variation.name} age={pet.age} petNo={pet.petNo} hidePet={finale && filmReady && !filmDone} />
              {finale && !filmDone && (
                <PetLevelFilm
                  variation={look.variation.name}
                  petNo={pet.petNo}
                  end
                  onReady={(video) => {
                    setFilmReady(true);
                    armSounds();
                    stopFilmSound.current?.();
                    stopFilmSound.current = followEffect(video, petFinaleSound(pet.petNo), { volume: 0.95 });
                  }}
                  onDone={() => {
                    stopFilmSound.current?.();
                    stopFilmSound.current = null;
                    setFilmDone(true);
                  }}
                />
              )}
              <span className="absolute left-2 top-2 z-10 flex flex-col items-start gap-1">
                <VariationBadge name={unnamed ? "" : look.pet.name} variation={look.variation.name} large />
                <span className="text-[11px] font-black leading-none text-white">
                  <PetAgeLabel age={pet.age} />
                </span>
              </span>
            </div>
          </div>
          <div>
            <StatRow label="Sex" value={look.pet.sex === "female" ? "Female" : "Male"} />
            <StatRow label="Money multiplier" value={multiplierLabel(petVariationTotal(pet.petNo, pet.variation))} valueClass="text-blue-600" />
            <StatRow label="In collections" value={`${pet.copies} ${pet.copies === 1 ? "pet" : "pets"}`} />
            <StatRow label="Value each" value={formatRetail(each)} valueClass="text-money" />
            <StatRow label="Holdings value" value={formatRetail(each * pet.copies)} valueClass="text-money" />
            {!special && (
              <>
                <StatRow label="Pet hatch odds" value={`${PET_HATCH_ODDS[pet.petNo - 1] ?? 0}%`} />
                <StatRow label="Variation hatch odds" value={`${VARIATION_HATCH_ODDS[pet.variation - 1] ?? 0}%`} />
              </>
            )}
            {raising && (
              <>
                <StatRow label="This raise" value={`x${formatCarePoints(raising.points)}`} valueClass="text-blue-600" />
                {!special && <StatRow label="Rebirths" value={String(raising.rebirths)} />}
                {!special && <StatRow label="Luck" value={`${raising.luck}%`} valueClass="text-brand" />}
                <StatRow label={PET_CARE_LABEL.water} value={`${raising.water}/${CARE_CLICKS_NEEDED}`} />
                <StatRow label={PET_CARE_LABEL.feed} value={`${raising.feed}/${CARE_CLICKS_NEEDED}`} />
                <StatRow label={PET_CARE_LABEL.play} value={`${raising.play}/${CARE_CLICKS_NEEDED}`} />
                <StatRow label={PET_CARE_LABEL.train} value={`${raising.train}/${CARE_CLICKS_NEEDED}`} />
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
