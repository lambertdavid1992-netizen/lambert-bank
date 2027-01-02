"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { formatCarePoints, isKingPet, isOpPet, isRowPet, isSecretPet, petLook, petNumber, petRaiseCostCents, variationNumber, type PetKind, type PetVariation } from "@/lib/pets";
import { formatRetail } from "@/lib/money";
import { preloadPetFilm } from "@/lib/petFilm";
import { petCollectionCardFrame, petCollectionCardFrameKey } from "@/lib/petCollectionMedia";
import { petLevelFilmSrc } from "@/components/PetLevelFilm";
import { PetAura } from "@/components/PetAura";
import { PetSceneAge } from "@/components/PetAgeLabel";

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

export function VariationGlyph({ variation, large, className }: { variation: string; large: boolean; className?: string }) {
  const d = VARIATION_ICON[variation];
  if (!d) return null;
  return (
    <svg viewBox="0 0 24 24" className={className ?? (large ? "h-3.5 w-3.5 shrink-0" : "h-3 w-3 shrink-0")} fill="currentColor" aria-hidden="true">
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
    <span className={`inline-flex max-w-full items-center gap-0.5 rounded font-black leading-none ${large ? "py-0.5 pl-1 pr-2 text-sm" : "py-0.5 pl-1 pr-1.5 text-xs"} ${VARIATION_BADGE[variation] ?? "bg-gray-700 text-white"}`}>
      <VariationGlyph variation={variation} large={large} />
      <span className="truncate">{variation}{named ? ` ${name}` : ""}</span>
    </span>
  );
}

export function VariationBar({ variation, children, inset = false }: { variation: string; children: ReactNode; inset?: boolean }) {
  return (
    <div className={`relative z-10 flex items-center gap-1 ${inset ? "px-6" : "px-2"} py-1.5 text-left text-xs font-black leading-none ${VARIATION_BADGE[variation] ?? "bg-gray-700 text-white"}`}>
      <VariationGlyph variation={variation} large />
      <span className="flex min-w-0 items-center gap-1 whitespace-nowrap">{children}</span>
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

export function collectionCardTier(petNo: number, variationNo: number, variation: string) {
  if (variation === "Rainbow" || isOpPet(petNo, variationNo)) return "holo";
  if (variation === "King" || isKingPet(petNo, variationNo)) return "legend";
  if (variation === "Secret" || isSecretPet(petNo, variationNo)) return "secret";
  if (isRowPet(petNo, variationNo)) return "mythic";
  if (variation === "Volt") return "rare";
  if (variation === "Inferno" || variation === "Shadow" || variation === "Violet") return "uncommon";
  return "common";
}

function FitCardName({ text }: { text: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const node = ref.current;
    const box = node?.parentElement;
    if (!node || !box) return;
    node.style.fontSize = "";
    let size = Number.parseFloat(getComputedStyle(node).fontSize) || 12;
    while (node.scrollWidth > box.clientWidth && size > 6) {
      size -= 0.4;
      node.style.fontSize = `${size}px`;
    }
  }, [text]);
  return <span ref={ref}>{text}</span>;
}

export function CollectionBar({ name, variation, age }: { name: string; variation: string; age?: number; tier?: string }) {
  const label = `${variation}${name ? ` ${name}` : ""}`;
  return (
    <>
      {age != null && <span className="pet-collectible-level" aria-hidden="true">{age}</span>}
      <span className="pet-collectible-name"><FitCardName text={label} /></span>
      <span className="pet-collectible-variation" aria-hidden="true">
        <VariationGlyph variation={variation} large className="pet-collectible-variation-icon" />
      </span>
    </>
  );
}

export function CollectionCard({
  petNo,
  variationNo,
  variation,
  name,
  age,
  tier = "common",
  focus = false,
  children,
  mult,
  value,
}: {
  petNo: number;
  variationNo: number;
  variation: string;
  name: string;
  age?: number;
  tier?: string;
  focus?: boolean;
  children: ReactNode;
  mult?: string;
  value?: string;
}) {
  const frame = petCollectionCardFrameKey(petNo, variationNo, variation);
  return (
    <div className="pet-collectible text-center" data-aura={variation} data-tier={tier} data-frame={frame} data-focus={focus ? "true" : undefined}>
      <div className="pet-collectible-art">{children}</div>
      <img className="pet-collectible-frame" src={petCollectionCardFrame(petNo, variationNo, variation)} alt="" />
      <CollectionBar name={name} variation={variation} age={age} />
      {mult && <span className="pet-collectible-stat is-mult">{mult}</span>}
      {value && <span className="pet-collectible-stat is-value">{value}</span>}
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
  quiet = false,
  overlay = false,
  still = false,
  focus = false,
  value = true,
}: {
  petNo: number;
  variation: number;
  copies: number;
  points: number;
  large?: boolean;
  menu?: boolean;
  quiet?: boolean;
  overlay?: boolean;
  still?: boolean;
  focus?: boolean;
  value?: boolean;
}) {
  const look = petLook(petNo, variation);
  if (!look) return null;
  return <CollectionFace pet={look.pet} variation={look.variation} copies={copies} points={points} large={large} menu={menu} quiet={quiet} overlay={overlay} still={still} focus={focus} value={value} />;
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
  return <PetCollectionArt petNo={petNo} variation={variation} copies={copies} points={points} large={large} quiet overlay />;
}

function CollectionFace({
  pet,
  variation,
  copies,
  points,
  large,
  menu,
  quiet,
  overlay,
  still,
  focus,
  value: showValue,
}: {
  pet: PetKind;
  variation: PetVariation;
  copies: number;
  points: number;
  large: boolean;
  menu: boolean;
  quiet: boolean;
  overlay: boolean;
  still: boolean;
  focus: boolean;
  value: boolean;
}) {
  const stack = Math.max(0, copies);
  const petNo = petNumber(pet.id);
  const variationNo = variationNumber(variation.id);
  const value = formatRetail(petRaiseCostCents(petNo, variationNo) * (menu ? 1 : stack));
  const faceRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (stack < 1) return;
    const node = faceRef.current;
    if (!node) return;
    const src = petLevelFilmSrc({ variation: variation.name, petNo, end: true });
    const warm = () => preloadPetFilm(src);
    node.addEventListener("pointerdown", warm);
    return () => {
      node.removeEventListener("pointerdown", warm);
    };
  }, [stack, petNo, variation.name]);

  const tier = collectionCardTier(petNo, variationNo, variation.name);

  if (!menu) {
    return (
      <div ref={faceRef} className="bg-white text-center">
        <PetCardTitle name={pet.name} variation={variation.name} large={large} />
        <div className={`relative isolate mt-0.5 flex aspect-square flex-col items-center justify-center overflow-hidden bg-black px-2`}>
          <PetAura variation={variation.name} age={11} compact={!large} petNo={petNo} collection={false} still={still} idleSound={!quiet} playLayer={overlay ? "overlay" : "page"} />
          <PetSceneAge age={11} />
          <span className={`absolute bottom-1.5 left-1.5 z-10 rounded bg-white/85 px-1 py-0.5 font-black leading-none text-blue-600 ${large ? "text-xs" : "text-[10px]"}`}>
            x{formatCarePoints(points)}
          </span>
          {showValue && (
            <span className={`absolute bottom-1.5 right-1.5 z-10 rounded bg-white/85 px-1 py-0.5 font-black leading-none text-money ${large ? "text-xs" : "text-[10px]"}`}>
              {value}
            </span>
          )}
        </div>
        <p className="relative px-1.5 py-1 text-[10px] font-black text-gray-900">
          {petCopyLabel(copies)}
        </p>
      </div>
    );
  }

  return (
    <div ref={faceRef}>
      <CollectionCard
        petNo={petNo}
        variationNo={variationNo}
        variation={variation.name}
        name={pet.name}
        age={11}
        tier={tier}
        focus={focus}
        mult={focus ? `x${formatCarePoints(points)}` : undefined}
        value={showValue ? value : undefined}
      >
        <PetAura variation={variation.name} age={11} compact={!large} petNo={petNo} collection still={still} idleSound={false} playLayer={overlay ? "overlay" : "page"} />
      </CollectionCard>
    </div>
  );
}
