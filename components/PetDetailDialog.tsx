"use client";

import { Multiplier } from "@/components/Multiplier";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { PetAura } from "@/components/PetAura";
import { petFinaleSound } from "@/components/PetFeedFilm";
import { PetLevelFilm, preloadPetLevelFilm } from "@/components/PetLevelFilm";
import { armSounds, followEffect, preloadEffect } from "@/lib/sfx";
import { holdPetOverlayPlay, holdPetPagePlay } from "@/lib/petPlayHold";
import { CollectionCard, VariationBadge, collectionCardTier } from "@/components/PetCollectionArt";
import { FitText } from "@/components/FitText";
import { PetAgeLabel, PetSceneAge } from "@/components/PetAgeLabel";
import { PetRaiseBar, PetRaiseXp } from "@/components/PetRaiseDesign";
import { formatRetail } from "@/lib/money";
import { lockPageScroll } from "@/lib/scrollLock";
import {
  petRaiseTitle,
  petShownVariation,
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
  nickname?: string;
  names?: string;
  card?: number;
  /** Opened from a trade: same card window, with the number of copies. */
  trade?: boolean;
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

function StatRow({ label, value, valueClass = "text-gray-900" }: { label: string; value: ReactNode; valueClass?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-gray-100 py-1.5">
      <span className="text-[11px] font-bold text-gray-500">{label}</span>
      <span className={`text-right text-xs font-black ${valueClass}`}>{value}</span>
    </div>
  );
}

export function PetDetailDialog({ pet, onClose, actions }: { pet: PetDetailView; onClose: () => void; actions?: ReactNode }) {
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

  useEffect(() => lockPageScroll(), []);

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
  const cardView = Boolean(pet.collection || pet.trade || raising);
  const levelDone = !raising
    ? 0
    : raising.ready
      ? levelClicks
      : [raising.water, raising.feed, raising.play, raising.train].reduce((sum, count) => sum + Math.min(count, needed), 0);

  const finaleFilm = finale && !filmDone && (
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
    );

  return (
    <div className="fixed inset-0 z-[100001] flex flex-col overflow-hidden overscroll-none bg-white text-left">
      <div className="flex h-full w-full flex-col overflow-hidden bg-white text-left">
        <div className={`flex shrink-0 items-center justify-between bg-black font-bold text-white ${cardView ? "px-4 py-3" : "p-4"}`}>
          <h3 className="mr-3 min-w-0 flex-1 text-base font-bold text-white">
            {cardView ? <span className="pet-fit-title"><FitText text={petRaiseTitle(look.variation.name, look.pet.name, pet.age)} widthOnly /></span> : unnamed ? petShownVariation(pet.petNo, look.variation.name) : look.pet.name}
          </h3>
          <button type="button" aria-label="Close" onClick={onClose} className="shrink-0 cursor-pointer text-lg leading-none text-gray-400 hover:text-white">
            ✕
          </button>
        </div>
        <div className="h-1 shrink-0 bg-brand" />
        <div className={cardView ? "pet-detail-body flex min-h-0 flex-1 flex-col gap-3 overflow-hidden p-3" : "mx-auto min-h-0 w-full max-w-2xl flex-1 space-y-3 overflow-y-auto p-5"}>
          {cardView ? (
          <div className="pet-detail-stage">
          <div className="pet-fan-card pet-detail-card">
            <CollectionCard
              petNo={pet.petNo}
              variationNo={pet.variation}
              variation={look.variation.name}
              name={look.pet.name}
              age={pet.age}
              nickname={pet.nickname}
              raisedScene={Boolean(raising)}
              tier={collectionCardTier(pet.petNo, pet.variation, look.variation.name)}
              focus
              mult={formatCarePoints(pet.trade && pet.copies > 0 ? multiplier / pet.copies : multiplier)}
              value={raising ? undefined : formatRetail(each)}
              care={raising && !raising.ready ? { age: pet.age, counts: raising } : undefined}
            >
              <div className={raising ? "pet-raise-scene" : "contents"}>
              <div className={raising ? undefined : "contents"}>
              <PetAura variation={look.variation.name} age={pet.age} petNo={pet.petNo} hidePet={finale && filmReady && !filmDone} playLayer="front" />
              {finaleFilm}
              {raising && <PetRaiseXp stage={pet.age} count={levelDone} total={levelClicks} />}
              </div>
              {raising && !special && (
                <span title="Rehatch luck" className="pet-scene-luck absolute z-10 flex items-center gap-0.5 text-money-bright [filter:drop-shadow(0_1px_1px_#000)]">
                  <ShamrockIcon className="h-4 w-4" />
                  <span className="text-[10px] font-black">{raising.luck}%</span>
                </span>
              )}
              </div>
            </CollectionCard>
            {actions}
          </div>
          </div>
          ) : (
          <div className="mx-auto w-full max-w-[20rem] overflow-hidden rounded-lg border border-gray-200">
            {raiseDesign && <PetRaiseBar name={look.pet.name} variation={look.variation.name} age={pet.age} />}
            <div className="relative isolate aspect-square overflow-hidden bg-black">
              <PetAura variation={look.variation.name} age={pet.age} petNo={pet.petNo} hidePet={finale && filmReady && !filmDone} playLayer="front" />
              {finaleFilm}
              {raising && <PetRaiseXp stage={pet.age} count={levelDone} total={levelClicks} />}
              {raiseDesign && <PetSceneAge age={pet.age} named />}
              {!raiseDesign && (
                <span className="absolute left-2 top-2 z-10 flex flex-col items-start gap-1">
                  <VariationBadge name={unnamed ? "" : look.pet.name} variation={petShownVariation(pet.petNo, look.variation.name)} large />
                </span>
              )}
              {raising && !special && (
                <span className="absolute right-2 top-2 z-10 flex items-center gap-0.5 text-money-bright">
                  <ShamrockIcon className="h-4 w-4" />
                  <span className="text-[10px] font-black">{raising.luck}%</span>
                </span>
              )}
              <span className="absolute bottom-2 left-2 z-10 rounded bg-white/85 px-1 py-0.5 text-xs font-black text-blue-600">
                <Multiplier value={formatCarePoints(multiplier)} />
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
          )}
          <div className={cardView ? `pet-detail-info mx-auto w-full max-w-md shrink-0 ${raising ? "grid grid-cols-2 gap-x-4" : ""}` : undefined}>
            {pet.nickname && <StatRow label={pet.names?.includes(",") ? "Names" : "Name"} value={pet.names || pet.nickname} />}
            <StatRow label="Sex" value={look.pet.sex === "female" ? "Female" : "Male"} />
            <StatRow label="Money multiplier" value={<Multiplier value={formatCarePoints(multiplier)} />} valueClass="text-blue-600" />
            {pet.trade && <StatRow label="Cards" value={`${pet.copies} ${pet.copies === 1 ? "pet" : "pets"}`} />}
            {!raising && !pet.collection && !pet.trade && <StatRow label="In collections" value={`${pet.copies} ${pet.copies === 1 ? "pet" : "pets"}`} />}
            {!raising && <StatRow label="Retail value" value={formatRetail(pet.trade ? each * Math.max(1, pet.copies) : each)} valueClass="text-money" />}
            {!special && <StatRow label="Chance to hatch" value={formatHatchChance(petHatchChance(pet.petNo, pet.variation))} />}
            {raising && (
              <>
                {!special && <StatRow label="Rehatches" value={String(raising.rebirths)} />}
                {!special && <StatRow label="Rehatch luck" value={`${raising.luck}%`} valueClass="text-money" />}
                <StatRow label="Retail value" value={raising ? undefined : formatRetail(each)} valueClass="text-money" />
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
