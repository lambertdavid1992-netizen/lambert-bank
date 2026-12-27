"use client";

import { useEffect, useRef, useState } from "react";
import { PetAura } from "@/components/PetAura";
import { petFinaleSound } from "@/components/PetFeedFilm";
import { PetLevelFilm } from "@/components/PetLevelFilm";
import { armSounds, followEffect, preloadEffect } from "@/lib/sfx";
import { VariationBadge } from "@/components/PetCollectionArt";
import { PET_CARE_LABEL } from "@/components/PetCareIcon";
import { formatRetail } from "@/lib/money";
import {
  CARE_CLICKS_NEEDED,
  PET_HATCH_ODDS,
  VARIATION_HATCH_ODDS,
  formatCarePoints,
  isSpecialPet,
  petAgeName,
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
  return `${Number.isInteger(rounded) ? rounded : rounded.toFixed(1)}x`;
}

function StatRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-gray-100 py-1.5">
      <span className="text-[11px] font-bold text-gray-500">{label}</span>
      <span className="text-right text-xs font-black text-gray-900">{value}</span>
    </div>
  );
}

export function PetDetailDialog({ pet, onClose }: { pet: PetDetailView; onClose: () => void }) {
  const look = petLook(pet.petNo, pet.variation);
  const special = isSpecialPet(pet.petNo, pet.variation);
  const each = petRaiseCostCents(pet.petNo, pet.variation);
  const raising = pet.raising;
  const finale = pet.age >= 11;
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
          <h3 className="text-base font-bold text-white">{look.pet.name}</h3>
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
            </div>
          </div>
          <div className="flex items-center justify-between gap-3">
            <VariationBadge name={look.pet.name} variation={look.variation.name} large />
            <span className="text-xs font-black text-gray-900">{petAgeName(pet.age)}</span>
          </div>
          <div>
            <StatRow label="Sex" value={look.pet.sex === "female" ? "Female" : "Male"} />
            <StatRow label="Money multiplier" value={multiplierLabel(petVariationTotal(pet.petNo, pet.variation))} />
            <StatRow label="Care points" value={`x${formatCarePoints(pet.points)}`} />
            <StatRow label="In collections" value={`${pet.copies} ${pet.copies === 1 ? "pet" : "pets"}`} />
            <StatRow label="Value each" value={formatRetail(each)} />
            <StatRow label="Holdings value" value={formatRetail(each * pet.copies)} />
            {!special && (
              <>
                <StatRow label="Pet hatch odds" value={`${PET_HATCH_ODDS[pet.petNo - 1] ?? 0}%`} />
                <StatRow label="Variation hatch odds" value={`${VARIATION_HATCH_ODDS[pet.variation - 1] ?? 0}%`} />
              </>
            )}
            {raising && (
              <>
                <StatRow label="This raise" value={`x${formatCarePoints(raising.points)}`} />
                {!special && <StatRow label="Rebirths" value={String(raising.rebirths)} />}
                {!special && <StatRow label="Luck" value={`${raising.luck}%`} />}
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
