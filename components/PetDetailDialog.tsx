"use client";

import { useEffect, useRef, useState } from "react";
import { PetAura } from "@/components/PetAura";
import { petFinaleSound } from "@/components/PetFeedFilm";
import { PetLevelFilm, preloadPetLevelFilm } from "@/components/PetLevelFilm";
import { armSounds, followEffect, preloadEffect } from "@/lib/sfx";
import { holdPetOverlayPlay, holdPetPagePlay } from "@/lib/petPlayHold";
import { VariationBadge } from "@/components/PetCollectionArt";
import { PetAgeLabel, PetSceneAge } from "@/components/PetAgeLabel";
import { PetRaiseBar, PetRaiseXp } from "@/components/PetRaiseDesign";
import { PET_CARE_LABEL } from "@/components/PetCareIcon";
import { formatRetail } from "@/lib/money";
import {
  petCareClicksNeeded,
  formatCarePoints,
  formatHatchChance,
  isSpecialPet,
  petHatchChance,
  petLook,
  petRaiseCostCents,
} from "@/lib/pets";

export type PetDetailView = {
  petNo: number;
  variation: number;
  age: number;
  copies: number;
  points: number;
  collection?: boolean;
  raising?: {
    points: number;
    rebirths: number;
    luck: number;
    water: number;
    feed: number;
    play: number;
    train: number;
    ready?: boolean;
  };
};

function ShamrockIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
      <path d="M12 10.4c-.7-2.6-3.3-3.8-5.1-2.4C5.2 9.4 5.4 12 7.4 13.1c-2.2.4-3.3 2.8-2.1 4.5 1.3 1.8 3.9 1.5 5-0.3.4 2.1 2.7 3.4 4.5 2.3 1.8-1.1 1.8-3.7.1-4.8 2.2-.5 3.4-3 2.2-4.8-1.3-1.8-3.9-1.6-5.1.4Z" />
      <path d="M11.4 17.2c.2 1.8.1 3.3-.6 4.6h2.4c-.6-1.3-.7-2.8-.5-4.6Z" />
    </svg>
  );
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
  const multiplier = raising ? raising.points : pet.points;
  const finale = pet.age >= 11;
  const unnamed = pet.copies < 1 && !pet.raising;
  const [filmReady, setFilmReady] = useState(false);
  const [filmDone, setFilmDone] = useState(!finale);
  const stopFilmSound = useRef<(() => void) | null>(null);

  useEffect(() => {
    const releasePage = holdPetPagePlay();
    const releaseOverlay = holdPetOverlayPlay();
    return () => {
      releasePage();
      releaseOverlay();
    };
  }, []);

  useEffect(() => {
    if (finale) {
      preloadEffect(petFinaleSound(pet.petNo));
      const look = petLook(pet.petNo, pet.variation);
      if (look) preloadPetLevelFilm({ variation: look.variation.name, petNo: pet.petNo, end: true, urgent: true });
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      stopFilmSound.current?.();
    };
  }, [finale, onClose, pet.petNo, pet.variation]);

  if (!look) return null;

  const needed = petCareClicksNeeded(pet.age);
  const levelClicks = needed * 4;
  const raiseDesign = Boolean(raising) || Boolean(pet.collection);
  const levelDone = !raising
    ? 0
    : raising.ready
      ? levelClicks
      : [raising.water, raising.feed, raising.play, raising.train].reduce((sum, count) => sum + Math.min(count, needed), 0);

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
            {raiseDesign && <PetRaiseBar name={look.pet.name} variation={look.variation.name} age={pet.age} />}
            <div className="relative isolate aspect-square overflow-hidden bg-black">
              <PetAura variation={look.variation.name} age={pet.age} petNo={pet.petNo} hidePet={finale && filmReady && !filmDone} playLayer="front" />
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
              {raising && <PetRaiseXp stage={pet.age} count={levelDone} total={levelClicks} />}
              {raiseDesign && <PetSceneAge age={pet.age} named />}
              {!raiseDesign && (
                <span className="absolute left-2 top-2 z-10 flex flex-col items-start gap-1">
                  <VariationBadge name={unnamed ? "" : look.pet.name} variation={look.variation.name} large />
                </span>
              )}
              {raising && !special && (
                <span className="absolute right-2 top-2 z-10 flex items-center gap-0.5 text-brand">
                  <ShamrockIcon className="h-4 w-4" />
                  <span className="text-[10px] font-black">{raising.luck}%</span>
                </span>
              )}
              <span className="absolute bottom-2 left-2 z-10 rounded bg-white/85 px-1 py-0.5 text-xs font-black text-blue-600">
                x{formatCarePoints(multiplier)}
              </span>
              {raising && !special && (
                <span className="absolute bottom-2 right-2 z-10 text-xs font-black text-white">{raising.rebirths}</span>
              )}
            </div>
            {!raiseDesign && (
              <p className="bg-white px-2 py-1.5 text-center text-[11px] font-black leading-none text-gray-900">
                <PetAgeLabel age={pet.age} ink />
              </p>
            )}
          </div>
          <div>
            <StatRow label="Sex" value={look.pet.sex === "female" ? "Female" : "Male"} />
            <StatRow label="Money multiplier" value={`x${formatCarePoints(multiplier)}`} valueClass="text-blue-600" />
            {!raising && <StatRow label="In collections" value={`${pet.copies} ${pet.copies === 1 ? "pet" : "pets"}`} />}
            {!raising && <StatRow label="Retail value" value={formatRetail(each)} valueClass="text-money" />}
            {!special && <StatRow label="Chance to hatch" value={formatHatchChance(petHatchChance(pet.petNo, pet.variation))} />}
            {raising && (
              <>
                {!special && <StatRow label="Rebirths" value={String(raising.rebirths)} />}
                {!special && <StatRow label="Rebirth/Rehatch luck" value={`${raising.luck}%`} valueClass="text-brand" />}
                <StatRow label={PET_CARE_LABEL.water} value={`${Math.min(raising.water, petCareClicksNeeded(pet.age))}/${petCareClicksNeeded(pet.age)}`} />
                <StatRow label={PET_CARE_LABEL.feed} value={`${Math.min(raising.feed, petCareClicksNeeded(pet.age))}/${petCareClicksNeeded(pet.age)}`} />
                <StatRow label={PET_CARE_LABEL.play} value={`${Math.min(raising.play, petCareClicksNeeded(pet.age))}/${petCareClicksNeeded(pet.age)}`} />
                <StatRow label={PET_CARE_LABEL.train} value={`${Math.min(raising.train, petCareClicksNeeded(pet.age))}/${petCareClicksNeeded(pet.age)}`} />
                <StatRow label="Retail value" value={formatRetail(each)} valueClass="text-money" />
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
