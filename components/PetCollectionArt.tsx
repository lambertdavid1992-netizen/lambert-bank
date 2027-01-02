"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { PetCarePrices, type PetCareCounts } from "@/components/PetCarePrices";
import { PetCarePriceOverview, PetAgeOverview, PetVariationOverview } from "@/components/PetVariationOverview";
import { Multiplier } from "@/components/Multiplier";
import { formatCarePoints, isKingPet, isOpPet, isRowPet, isSecretPet, petLook, petNumber, petRaiseCostCents, petVariationTotal, variationNumber, type PetKind, type PetVariation } from "@/lib/pets";
import { formatRetail } from "@/lib/money";
import { preloadPetFilm } from "@/lib/petFilm";
import { PET_CARD_BACK, petCollectionCardFrame, petCollectionCardFrameKey } from "@/lib/petCollectionMedia";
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
  Nature: "M20.5 3.5C11 3 4.5 7.5 4.5 14c0 1.5.4 2.8 1.1 3.9L3.3 20.2l1.5 1.5 2.3-2.3c1.1.7 2.4 1.1 3.9 1.1 6.5 0 10-7 9.5-17ZM7.6 17.4c1.8-3.6 4.6-6.6 8.4-8.6-3 2.4-5.4 5.6-7 9.4Z",
  Aqua: "M12 1.8S4.6 9.6 4.6 14.8a7.4 7.4 0 0 0 14.8 0C19.4 9.6 12 1.8 12 1.8Z",
  Shadow: "M15.5 4.4A7.8 7.8 0 1 0 19.6 15 6.2 6.2 0 0 1 15.5 4.4Z",
  Violet: "M15.5 4.4A7.8 7.8 0 1 0 19.6 15 6.2 6.2 0 0 1 15.5 4.4Z",
  Inferno: "M12 21c4.2 0 7-2.8 7-6.4 0-3.4-2.2-5.6-3.6-7.4-.4 2.2-1.5 3.4-3 4.2.2-3.2-1.4-6.2-4.2-8.4.4 3.4-.4 5.6-2.2 7.4C4.8 11.6 5 14.2 5 14.6 5 18.2 7.8 21 12 21Z",
  Volt: "M15.5 1.5 3.5 14.2h7.3L8.5 22.5l12-12.7h-7.3L15.5 1.5Z",
  Secret: "M6.8 10V7.6a5.2 5.2 0 0 1 10.4 0V10h-2.8V7.6a2.4 2.4 0 0 0-4.8 0V10H6.8ZM6 9.8h12a2.4 2.4 0 0 1 2.4 2.4v7a2.4 2.4 0 0 1-2.4 2.4H6a2.4 2.4 0 0 1-2.4-2.4v-7A2.4 2.4 0 0 1 6 9.8Z",
  Rainbow: "M9.6 2c.9 5 2.6 6.7 7.6 7.6-5 .9-6.7 2.6-7.6 7.6C8.7 12.2 7 10.5 2 9.6 7 8.7 8.7 7 9.6 2ZM17.4 12.8c.6 3 1.6 4 4.6 4.6-3 .6-4 1.6-4.6 4.6-.6-3-1.6-4-4.6-4.6 3-.6 4-1.6 4.6-4.6Z",
  King: "M4 16.5 2 6.5l5.5 4.2L12 4l4.5 6.7L22 6.5l-2 10H4ZM4 18h16v2.5H4V18Z",
};

export function petCopyLabel(copies: number) {
  return `x${copies} ${copies === 1 ? "pet" : "pets"}`;
}

export function VariationGlyph({ variation, large, className }: { variation: string; large: boolean; className?: string }) {
  const d = VARIATION_ICON[variation];
  if (!d) return null;
  return (
    <svg viewBox="0 0 24 24" className={className ?? (large ? "h-3.5 w-3.5 shrink-0" : "h-3 w-3 shrink-0")} fill="currentColor" aria-hidden="true">
      <path
        d={d}
        fillRule={variation === "Nature" ? "evenodd" : undefined}
        {...(variation === "Volt" || variation === "Rainbow" ? { stroke: "currentColor", strokeWidth: 1.6, strokeLinejoin: "round" as const } : {})}
      />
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

/** Sizes card text to its slot. Names only shrink; stats grow or shrink to fill the slot. */
function FitCardText({ text, fill = false, children }: { text: string; fill?: boolean; children?: ReactNode }) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const node = ref.current;
    const box = node?.parentElement;
    if (!node || !box) return;
    const fit = () => {
      const width = box.clientWidth;
      const height = box.clientHeight;
      if (!width || !height) return;
      const base = Number.parseFloat(getComputedStyle(box).fontSize) || 12;
      const start = fill ? height * 0.62 : Math.min(base, height * 0.85);
      node.style.fontSize = `${start}px`;
      const used = node.getBoundingClientRect().width;
      const room = box.getBoundingClientRect().width * 0.98;
      if (used > room) node.style.fontSize = `${(start * room) / used}px`;
    };
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(box);
    let alive = true;
    void document.fonts?.ready.then(() => alive && fit());
    return () => {
      alive = false;
      watch.disconnect();
    };
  }, [text, fill]);
  return <span ref={ref}>{children ?? text}</span>;
}

function opener(label: string, open?: () => void) {
  if (!open) return { "aria-hidden": true };
  return {
    role: "button",
    tabIndex: 0,
    title: label,
    "aria-label": label,
    onKeyDown: (event: { key: string; preventDefault: () => void; stopPropagation: () => void }) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      event.stopPropagation();
      open();
    },
  };
}

export function CollectionBar({ name, variation, age, title, onVariation, onAge }: { name: string; variation: string; age?: number | string; tier?: string; title?: string; onVariation?: () => void; onAge?: () => void }) {
  const label = title ?? `${variation}${name ? ` ${name}` : ""}`;
  return (
    <>
      {age != null && <span className={`pet-collectible-level${onAge ? " is-openable" : ""}`} {...opener("About pet ages", onAge)}><span>{age}</span></span>}
      <span className="pet-collectible-name"><FitCardText text={label} /></span>
      <span className={`pet-collectible-variation${onVariation ? " is-openable" : ""}`} {...opener(`About ${variation}`, onVariation)}>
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
  title,
  tier = "common",
  focus = false,
  children,
  mult,
  value,
  care,
}: {
  petNo: number;
  variationNo: number;
  variation: string;
  name: string;
  age?: number | string;
  title?: string;
  tier?: string;
  focus?: boolean;
  children: ReactNode;
  mult?: string;
  value?: string;
  care?: { age: number; counts: PetCareCounts };
}) {
  const frame = petCollectionCardFrameKey(petNo, variationNo, variation);
  const cardRef = useRef<HTMLDivElement>(null);
  const [about, setAbout] = useState<"" | "variation" | "age" | "care">("");
  const openable = Boolean(name);

  useEffect(() => {
    const card = cardRef.current;
    if (!card || !openable) return;
    // Deck cards capture the pointer, so the click can land on the surrounding button.
    const host: HTMLElement = card.closest("button") ?? card;
    let start: { x: number; y: number } | null = null;
    const down = (event: PointerEvent) => { start = { x: event.clientX, y: event.clientY }; };
    const click = (event: MouseEvent) => {
      const from = start;
      start = null;
      if (!event.detail || (from && Math.hypot(event.clientX - from.x, event.clientY - from.y) >= 8)) return;
      const hit = (selector: string) => {
        const box = card.querySelector(selector)?.getBoundingClientRect();
        return Boolean(box && event.clientX >= box.left && event.clientX <= box.right && event.clientY >= box.top && event.clientY <= box.bottom);
      };
      const next = hit(".pet-collectible-variation") ? "variation" : hit(".pet-collectible-level.is-openable") ? "age" : hit(".pet-care-info") ? "care" : "";
      if (!next) return;
      event.preventDefault();
      event.stopPropagation();
      setAbout(next);
    };
    host.addEventListener("pointerdown", down);
    host.addEventListener("click", click);
    return () => {
      host.removeEventListener("pointerdown", down);
      host.removeEventListener("click", click);
    };
  }, [openable]);

  return (
    <div ref={cardRef} className="pet-collectible text-center" data-aura={variation} data-tier={tier} data-frame={frame} data-focus={focus ? "true" : undefined}>
      <div className="pet-collectible-art">{children}</div>
      <img className="pet-collectible-frame" src={petCollectionCardFrame(petNo, variationNo, variation)} alt="" />
      <CollectionBar name={name} variation={variation} age={age} title={title} onVariation={openable ? () => setAbout("variation") : undefined} onAge={openable && typeof age === "number" ? () => setAbout("age") : undefined} />
      {about === "age" && typeof age === "number" && (
        <PetAgeOverview petNo={petNo} variation={variationNo} age={age} badge={VARIATION_BADGE[variation] ?? "bg-gray-700 text-white"} onClose={() => setAbout("")} />
      )}
      {about === "variation" && (
        <PetVariationOverview
          petNo={petNo}
          variation={variationNo}
          onClose={() => setAbout("")}
          icon={<span className={`flex h-14 w-14 items-center justify-center rounded-full ${VARIATION_BADGE[variation] ?? "bg-gray-700 text-white"}`}><VariationGlyph variation={variation} large className="h-8 w-8" /></span>}
        />
      )}
      {mult && <span className="pet-collectible-stat is-mult"><FitCardText text={mult} fill><Multiplier value={mult} /></FitCardText></span>}
      {value && <span className="pet-collectible-stat is-value"><FitCardText text={value} fill /></span>}
      {care && (
        <span className="pet-collectible-stat is-value pet-care-info is-openable" {...opener("About care prices", () => setAbout("care"))}>
          <PetCarePrices petNo={petNo} variation={variationNo} age={care.age} counts={care.counts} />
        </span>
      )}
      {about === "care" && care && <PetCarePriceOverview petNo={petNo} variation={variationNo} age={care.age} counts={care.counts} onClose={() => setAbout("")} />}
    </div>
  );
}

/** Face-down card for an empty collection or a pet that has not been revealed. */
export function PetCardBack() {
  return (
    <div className="pet-collectible">
      <img className="pet-collectible-frame" src={PET_CARD_BACK} alt="" draggable={false} />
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

/** Collection card for trades and sales. The card shows one copy; the count sits beneath it. */
export function PetTradeFace({
  petNo,
  variation,
  copies,
  points,
  large = false,
  count = true,
  layer = "overlay",
}: {
  petNo: number;
  variation: number;
  copies: number;
  points: number;
  large?: boolean;
  count?: boolean;
  layer?: "page" | "overlay";
}) {
  const look = petLook(petNo, variation);
  if (!look) return null;
  const each = copies > 0 && points > 0 ? points / copies : petVariationTotal(petNo, variation);
  return (
    <div className="w-full text-center">
      <CollectionCard
        petNo={petNo}
        variationNo={variation}
        variation={look.variation.name}
        name={look.pet.name}
        age={11}
        tier={collectionCardTier(petNo, variation, look.variation.name)}
        focus
        mult={formatCarePoints(each)}
        value={formatRetail(petRaiseCostCents(petNo, variation))}
      >
        <PetAura variation={look.variation.name} age={11} compact={!large} petNo={petNo} collection={!large} still={count && !large} idleSound={false} playLayer={layer} />
      </CollectionCard>
      {count && <p className="px-1.5 pt-1 text-[10px] font-black text-gray-900">{petCopyLabel(copies)}</p>}
    </div>
  );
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
            <Multiplier value={formatCarePoints(points)} />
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
        mult={focus ? formatCarePoints(points) : undefined}
        value={showValue ? value : undefined}
      >
        <PetAura variation={variation.name} age={11} compact={!large} petNo={petNo} collection still={still} idleSound={false} playLayer={overlay ? "overlay" : "page"} />
      </CollectionCard>
    </div>
  );
}
