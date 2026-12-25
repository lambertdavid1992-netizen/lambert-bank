"use client";

import { formatCarePoints, petLook, petNumber, petRaiseCostCents, variationNumber, type PetKind, type PetVariation } from "@/lib/pets";
import { formatRetail } from "@/lib/money";
import { PetAura } from "@/components/PetAura";

const VARIATION_BADGE: Record<string, string> = {
  Nature: "bg-emerald-600 text-white",
  Aqua: "bg-sky-600 text-white",
  Shadow: "bg-slate-700 text-white",
  Inferno: "bg-orange-600 text-white",
  Volt: "bg-yellow-500 text-yellow-950",
  Secret: "bg-red-600 text-white",
  Rainbow: "bg-gradient-to-r from-red-500 via-yellow-400 to-blue-500 text-white",
};

export function petCopyLabel(copies: number) {
  return `x${copies} ${copies === 1 ? "pet" : "pets"}`;
}

export function VariationBadge({
  name,
  variation,
  large = false,
}: {
  name: string;
  variation: string;
  large?: boolean;
}) {
  return (
    <span className={`inline-block rounded font-black leading-none ${large ? "px-2 py-0.5 text-sm" : "px-1.5 py-0.5 text-xs"} ${VARIATION_BADGE[variation] ?? "bg-gray-700 text-white"}`}>
      {name}
    </span>
  );
}

export function PetCardTitle({
  name,
  variation,
  large = false,
  menu = false,
}: {
  name: string;
  variation: string;
  large?: boolean;
  menu?: boolean;
}) {
  return (
    <div className={`px-1.5 pt-1 ${menu ? "pr-7" : ""}`}>
      <p className="leading-none">
        <VariationBadge name={name} variation={variation} large={large} />
      </p>
    </div>
  );
}

export function PetCollectionArt({
  petNo,
  variation,
  copies,
  points,
  large = false,
  menu = false,
}: {
  petNo: number;
  variation: number;
  copies: number;
  points: number;
  large?: boolean;
  menu?: boolean;
}) {
  const look = petLook(petNo, variation);
  if (!look) return null;
  return <CollectionFace pet={look.pet} variation={look.variation} copies={copies} points={points} large={large} menu={menu} />;
}

export function PetTradeFace({
  petNo,
  variation,
  copies,
  points,
  large = false,
}: {
  petNo: number;
  variation: number;
  copies: number;
  points: number;
  large?: boolean;
}) {
  return <PetCollectionArt petNo={petNo} variation={variation} copies={copies} points={points} large={large} />;
}

function CollectionFace({
  pet,
  variation,
  copies,
  points,
  large,
  menu,
}: {
  pet: PetKind;
  variation: PetVariation;
  copies: number;
  points: number;
  large: boolean;
  menu: boolean;
}) {
  const stack = Math.max(0, copies);
  const petNo = petNumber(pet.id);
  const variationNo = variationNumber(variation.id);
  const value = formatRetail(petRaiseCostCents(petNo, variationNo) * stack);
  return (
    <div className="bg-white text-center">
      <PetCardTitle name={pet.name} variation={variation.name} large={large} menu={menu} />
      <div className="relative mt-0.5 flex aspect-square flex-col items-center justify-center overflow-hidden bg-black px-2">
        <PetAura variation={variation.name} age={11} compact={!large} petNo={petNo} />
        <span className={`absolute bottom-1.5 left-1.5 z-10 rounded bg-white/85 px-1 py-0.5 font-black leading-none text-blue-600 ${large ? "text-xs" : "text-[10px]"}`}>
          x{formatCarePoints(points)}
        </span>
        <span className={`absolute bottom-1.5 right-1.5 z-10 rounded bg-white/85 px-1 py-0.5 font-black leading-none text-money ${large ? "text-xs" : "text-[10px]"}`}>
          {value}
        </span>
      </div>
      <p className="px-1.5 py-1 text-[10px] font-black text-gray-900">{petCopyLabel(copies)}</p>
    </div>
  );
}
