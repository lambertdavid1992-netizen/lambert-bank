"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { formatCarePoints, petLook, petNumber, petRaiseCostCents, variationNumber, type PetKind, type PetVariation } from "@/lib/pets";
import { formatRetail } from "@/lib/money";
import { preloadPetFilm } from "@/lib/petFilm";
import { petLevelFilmSrc } from "@/components/PetLevelFilm";
import { PetAura } from "@/components/PetAura";
import { PetAgeCircle } from "@/components/PetAgeLabel";

const VARIATION_BADGE: Record<string, string> = {
  Nature: "bg-emerald-600 text-white",
  Aqua: "bg-sky-600 text-white",
  Shadow: "bg-violet-600 text-white",
  Violet: "bg-violet-600 text-white",
  Inferno: "bg-red-600 text-white",
  Volt: "bg-slate-300 text-slate-900",
  Secret: "bg-[#fbbf24] text-[#451a03]",
  Rainbow: "bg-gradient-to-r from-red-500 via-yellow-400 to-blue-500 text-white",
  King: "bg-red-700 text-white",
};

const VARIATION_ICON: Record<string, string> = {
  Nature: "M12 20.4V12.2M12 13.4C8.4 13.4 5.4 10.8 5.4 7.6 9 7.6 12 10.2 12 13.4ZM12 11.6c3.6 0 6.6-2.6 6.6-5.8-3.6 0-6.6 2.6-6.6 5.8Z",
  Aqua: "M12 3.2S6.5 9.4 6.5 13.4a5.5 5.5 0 0 0 11 0C17.5 9.4 12 3.2 12 3.2Z",
  Shadow: "M15.5 4.4A7.8 7.8 0 1 0 19.6 15 6.2 6.2 0 0 1 15.5 4.4Z",
  Violet: "M15.5 4.4A7.8 7.8 0 1 0 19.6 15 6.2 6.2 0 0 1 15.5 4.4Z",
  Inferno: "M12 21c4.2 0 7-2.8 7-6.4 0-3.4-2.2-5.6-3.6-7.4-.4 2.2-1.5 3.4-3 4.2.2-3.2-1.4-6.2-4.2-8.4.4 3.4-.4 5.6-2.2 7.4C4.8 11.6 5 14.2 5 14.6 5 18.2 7.8 21 12 21Z",
  Volt: "M13 2 4.8 13.2H12L11 22l8.2-11.2H12L13 2Z",
  Secret: "M8.2 10.6V8.4a3.8 3.8 0 0 1 7.6 0v2.2h-2.1V8.4a1.7 1.7 0 0 0-3.4 0v2.2H8.2ZM5.4 10.4h13.2c1 0 1.8.8 1.8 1.8v6.2c0 1-.8 1.8-1.8 1.8H5.4c-1 0-1.8-.8-1.8-1.8v-6.2c0-1 .8-1.8 1.8-1.8Z",
  Rainbow: "M12 3.2 13.4 8l4.8 1.4L13.4 11 12 15.8 10.6 11 5.8 9.4 10.6 8 12 3.2ZM18.2 14.2 19 17l2.6.8L19 18.6l-.8 2.6-.8-2.6-2.6-.8 2.6-.8.8-2.8Z",
  King: "M4.5 16.5 6 8.5l3.2 3.2L12 6.5l2.8 5.2L18 8.5l1.5 8H4.5Z",
};

export function petCopyLabel(copies: number) {
  return `x${copies} ${copies === 1 ? "pet" : "pets"}`;
}

function VariationGlyph({ variation, large }: { variation: string; large: boolean }) {
  const d = VARIATION_ICON[variation];
  if (!d) return null;
  return (
    <svg viewBox="0 0 24 24" className={large ? "h-3.5 w-3.5 shrink-0" : "h-3 w-3 shrink-0"} fill="currentColor" aria-hidden="true">
      <path d={d} />
    </svg>
  );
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
  const named = name.length > 0;
  return (
    <span className={`inline-flex items-center gap-0.5 rounded font-black leading-none ${named ? (large ? "py-0.5 pl-1 pr-2 text-sm" : "py-0.5 pl-1 pr-1.5 text-xs") : "px-1 py-0.5"} ${VARIATION_BADGE[variation] ?? "bg-gray-700 text-white"}`}>
      <VariationGlyph variation={variation} large={large} />
      {named ? name : null}
    </span>
  );
}

export function VariationBar({ variation, children, inset = false }: { variation: string; children: ReactNode; inset?: boolean }) {
  return (
    <div className={`relative z-10 flex items-center justify-between gap-2 ${inset ? "px-6" : "px-2"} py-1.5 text-left text-xs font-black leading-none ${VARIATION_BADGE[variation] ?? "bg-gray-700 text-white"}`}>
      <span className="flex min-w-0 items-center gap-1 whitespace-nowrap">{children}</span>
      <VariationGlyph variation={variation} large />
    </div>
  );
}

const VARIATION_INK: Record<string, string> = {
  Volt: "text-slate-900",
  Secret: "text-[#451a03]",
};

export function variationInk(variation: string) {
  return VARIATION_INK[variation] ?? "text-white";
}

export const COLLECTION_BAR_HEIGHT = "h-[1.6875rem]";

function CollectionBar({ name, variation }: { name: string; variation: string }) {
  return (
    <div className={`relative z-10 flex ${COLLECTION_BAR_HEIGHT} items-center gap-1 overflow-hidden pl-1 pr-5 text-left text-xs font-black leading-none ${VARIATION_BADGE[variation] ?? "bg-gray-700 text-white"}`}>
      <PetAgeCircle age={11} />
      <span className="min-w-0 flex-1 truncate leading-tight">{name}</span>
      <VariationGlyph variation={variation} large={false} />
    </div>
  );
}

export function PetCardTitle({
  name,
  variation,
  large = false,
  menu = false,
  start = false,
}: {
  name: string;
  variation: string;
  large?: boolean;
  menu?: boolean;
  start?: boolean;
}) {
  return (
    <div className={`px-1.5 pt-1 ${menu ? "flex min-h-7 items-center pr-7" : ""} ${start ? "text-left" : ""}`}>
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
  const faceRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (stack < 1) return;
    const node = faceRef.current;
    if (!node) return;
    const src = petLevelFilmSrc({ variation: variation.name, petNo, end: true });
    const warm = () => preloadPetFilm(src);
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) warm();
      },
      { rootMargin: "120px" }
    );
    observer.observe(node);
    node.addEventListener("pointerdown", warm);
    return () => {
      observer.disconnect();
      node.removeEventListener("pointerdown", warm);
    };
  }, [stack, petNo, variation.name]);

  return (
    <div ref={faceRef} className="bg-white text-center">
      {menu ? <CollectionBar name={pet.name} variation={variation.name} /> : <PetCardTitle name={pet.name} variation={variation.name} large={large} />}
      <div className={`relative isolate flex aspect-square flex-col items-center justify-center overflow-hidden bg-black px-2 ${menu ? "" : "mt-0.5"}`}>
        <PetAura variation={variation.name} age={11} compact={!large} petNo={petNo} />
        <span className={`absolute bottom-1.5 left-1.5 z-10 rounded bg-white/85 px-1 py-0.5 font-black leading-none text-blue-600 ${large ? "text-xs" : "text-[10px]"}`}>
          x{formatCarePoints(points)}
        </span>
        <span className={`absolute bottom-1.5 right-1.5 z-10 rounded bg-white/85 px-1 py-0.5 font-black leading-none text-money ${large ? "text-xs" : "text-[10px]"}`}>
          {value}
        </span>
      </div>
      <p className={`relative px-1.5 py-1 text-[10px] font-black ${menu && copies > 0 ? "pl-6" : ""} ${menu ? VARIATION_BADGE[variation.name] ?? "bg-gray-700 text-white" : "text-gray-900"}`}>
        {petCopyLabel(copies)}
      </p>
    </div>
  );
}
