"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { FitText } from "@/components/FitText";
import { PetCarePrices, type PetCareCounts } from "@/components/PetCarePrices";
import { PetCarePriceOverview, PetAgeOverview, PetVariationOverview } from "@/components/PetVariationOverview";
import { Multiplier } from "@/components/Multiplier";
import { petFullName, petShownVariation, isKingPet, isOpPet, isRowPet, isSecretPet, petLook, petNumber, petRaiseCostCents, variationNumber, type PetKind, type PetVariation } from "@/lib/pets";
import { formatCardPoints, formatCardValue, formatPetDays, formatPetPoints, formatPetValue, PET_DAYS_LABEL, type PetCard } from "@/lib/petGrowth";
import { preloadPetFilm } from "@/lib/petFilm";
import { PET_CARD_BACK, petCollectionCardFrame, petCollectionCardFrameKey } from "@/lib/petCollectionMedia";
import { PetLevelFilm, petLevelFilmSrc } from "@/components/PetLevelFilm";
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
  Ultimate: "bg-[#fbbf24] text-[#451a03]",
  OP: "bg-gradient-to-r from-red-500 via-yellow-400 to-blue-500 text-white",
  Rainbow: "bg-gradient-to-r from-red-500 via-yellow-400 to-blue-500 text-white",
  King: "bg-red-700 text-white",
  Royal: "bg-red-700 text-white",
  Mystery: "bg-indigo-700 text-white",
};

const VARIATION_ICON: Record<string, string> = {
  Nature: "M20.5 3.5C11 3 4.5 7.5 4.5 14c0 1.5.4 2.8 1.1 3.9L3.3 20.2l1.5 1.5 2.3-2.3c1.1.7 2.4 1.1 3.9 1.1 6.5 0 10-7 9.5-17ZM7.6 17.4c1.8-3.6 4.6-6.6 8.4-8.6-3 2.4-5.4 5.6-7 9.4Z",
  Aqua: "M12 1.8S4.6 9.6 4.6 14.8a7.4 7.4 0 0 0 14.8 0C19.4 9.6 12 1.8 12 1.8Z",
  Shadow: "M15.5 4.4A7.8 7.8 0 1 0 19.6 15 6.2 6.2 0 0 1 15.5 4.4Z",
  Violet: "M15.5 4.4A7.8 7.8 0 1 0 19.6 15 6.2 6.2 0 0 1 15.5 4.4Z",
  Inferno: "M12 21c4.2 0 7-2.8 7-6.4 0-3.4-2.2-5.6-3.6-7.4-.4 2.2-1.5 3.4-3 4.2.2-3.2-1.4-6.2-4.2-8.4.4 3.4-.4 5.6-2.2 7.4C4.8 11.6 5 14.2 5 14.6 5 18.2 7.8 21 12 21Z",
  Volt: "M15.5 1.5 3.5 14.2h7.3L8.5 22.5l12-12.7h-7.3L15.5 1.5Z",
  Ultimate: "M21.90 2.10L21.05 5.49L10.44 16.10L12.71 18.36L11.15 19.92L8.54 17.30L5.85 19.99L5.78 21.33L2.81 21.19L2.67 18.22L4.01 18.15L6.70 15.46L4.08 12.85L5.64 11.29L7.90 13.56L18.51 2.95ZM2.10 2.10L5.49 2.95L16.10 13.56L18.36 11.29L19.92 12.85L17.30 15.46L19.99 18.15L21.33 18.22L21.19 21.19L18.22 21.33L18.15 19.99L15.46 17.30L12.85 19.92L11.29 18.36L13.56 16.10L2.95 5.49Z",
  Rainbow: "M9.6 2c.9 5 2.6 6.7 7.6 7.6-5 .9-6.7 2.6-7.6 7.6C8.7 12.2 7 10.5 2 9.6 7 8.7 8.7 7 9.6 2ZM17.4 12.8c.6 3 1.6 4 4.6 4.6-3 .6-4 1.6-4.6 4.6-.6-3-1.6-4-4.6-4.6 3-.6 4-1.6 4.6-4.6Z",
  Mystery: "M12 8.5C9.5 6.5 5.5 5.5 1.5 6c-.5 6 1.5 11.5 6 11.5 2.3 0 3.3-2.3 4.5-2.3s2.2 2.3 4.5 2.3c4.5 0 6.5-5.5 6-11.5-4-.5-8 .5-10.5 2.5ZM4.6 10.2c2-.6 4.2 0 5.4 1.8-1.2 1.6-3.4 2-4.6.9-.6-.6-.9-1.6-.8-2.7Zm14.8 0c-2-.6-4.2 0-5.4 1.8 1.2 1.6 3.4 2 4.6.9.6-.6.9-1.6.8-2.7Z",
  King: "M4 16.5 2 6.5l5.5 4.2L12 4l4.5 6.7L22 6.5l-2 10H4ZM4 18h16v2.5H4V18Z",
};

export function petCopyLabel(copies: number) {
  return `x${copies} ${copies === 1 ? "pet" : "pets"}`;
}

export function VariationGlyph({ variation, large, className }: { variation: string; large: boolean; className?: string }) {
  const d = VARIATION_ICON[variation === "Secret" ? "Ultimate" : variation === "OP" ? "Rainbow" : variation === "Royal" ? "King" : variation];
  if (!d) return null;
  return (
    <svg viewBox="0 0 24 24" className={className ?? (large ? "h-3.5 w-3.5 shrink-0" : "h-3 w-3 shrink-0")} fill="currentColor" aria-hidden="true">
      <path
        d={d}
        fillRule={variation === "Nature" || variation === "Mystery" ? "evenodd" : undefined}
        {...(variation === "Volt" || variation === "Rainbow" || variation === "OP" ? { stroke: "currentColor", strokeWidth: 1.6, strokeLinejoin: "round" as const } : {})}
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
  return (
    <span className={`inline-flex max-w-full items-center gap-0.5 rounded font-black leading-none ${large ? "py-0.5 pl-1 pr-2 text-sm" : "py-0.5 pl-1 pr-1.5 text-xs"} ${VARIATION_BADGE[variation] ?? "bg-gray-700 text-white"}`}>
      <VariationGlyph variation={variation} large={large} />
      <span className="truncate">{petFullName(variation, name)}</span>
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
  Ultimate: "text-[#451a03]",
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
  const label = title ?? petFullName(variation, name);
  return (
    <>
      {age != null && <span className={`pet-collectible-level${onAge ? " is-openable" : ""}`} {...opener("About pet ages", onAge)}><span>{age}</span></span>}
      <span className="pet-collectible-name"><FitText text={label} /></span>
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
  nickname = "",
}: {
  shortTitle?: boolean;
  nickname?: string;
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
  const shown = isRowPet(petNo, variationNo) || isKingPet(petNo, variationNo) || variation === "Secret" || variation === "Rainbow" ? petShownVariation(petNo, variation) : variation;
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
      <CollectionBar name={name} variation={shown} age={age} title={nickname || title} onVariation={openable ? () => setAbout("variation") : undefined} onAge={openable && typeof age === "number" ? () => setAbout("age") : undefined} />
      {about === "age" && typeof age === "number" && (
        <PetAgeOverview petNo={petNo} variation={variationNo} age={age} badge={VARIATION_BADGE[variation] ?? "bg-gray-700 text-white"} onClose={() => setAbout("")} />
      )}
      {about === "variation" && (
        <PetVariationOverview
          petNo={petNo}
          variation={variationNo}
          onClose={() => setAbout("")}
          icon={<span className={`flex h-14 w-14 items-center justify-center rounded-full ${VARIATION_BADGE[shown] ?? "bg-gray-700 text-white"}`}><VariationGlyph variation={shown} large className="h-8 w-8" /></span>}
        />
      )}
      {mult && <span className="pet-collectible-stat is-mult"><FitText text={mult} fill><Multiplier value={mult} /></FitText></span>}
      {value && <span className="pet-collectible-stat is-value"><FitText text={value} fill /></span>}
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
  nickname,
  shortTitle,
  egg = false,
  cents,
}: {
  cents?: number;
  egg?: boolean;
  shortTitle?: boolean;
  nickname?: string;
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
  return <CollectionFace pet={look.pet} variation={look.variation} copies={copies} points={points} large={large} menu={menu} quiet={quiet} overlay={overlay} still={still} focus={focus} value={value} nickname={nickname} shortTitle={shortTitle} egg={egg} cents={cents} />;
}

/** One card in a sale or trade. Grids show whole numbers; the large view shows two decimals. */
export function PetTradeFace({ card, large = false, layer = "overlay" }: { card: PetCard; large?: boolean; layer?: "page" | "overlay" }) {
  const { petNo, variation, nickname, points, cents, days } = card;
  const look = petLook(petNo, variation);
  if (!look) return null;
  return (
    <div className="w-full text-center">
      <CollectionCard
        petNo={petNo}
        variationNo={variation}
        variation={look.variation.name}
        name={look.pet.name}
        age={11}
        nickname={nickname}
        tier={collectionCardTier(petNo, variation, look.variation.name)}
        focus
        mult={large ? formatPetPoints(points) : formatCardPoints(points)}
        value={large ? formatPetValue(cents) : formatCardValue(cents)}
      >
        <PetAura variation={look.variation.name} age={11} compact={!large} petNo={petNo} collection={!large} still={!large} idleSound={false} playLayer={layer} />
      </CollectionCard>
      {!large && <p className="px-1.5 pt-1 text-[10px] font-black text-gray-900">{PET_DAYS_LABEL}: {formatPetDays(days)}</p>}
    </div>
  );
}

const keepEgg = () => {};

/** The opening frame of the hatch film, loaded only while the card is near the screen. */
function EggStill({ variation, petNo }: { variation: string; petNo: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    if (!ref.current) return;
    const observer = new IntersectionObserver(([entry]) => setNear(Boolean(entry?.isIntersecting)), { rootMargin: "240px" });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={ref} className="pet-raise-scene">
      {near && (
        <div className="relative isolate aspect-square overflow-hidden bg-black">
          <PetAura variation={variation} age={0} petNo={petNo} hidePet eggScene still idleSound={false} />
          <PetLevelFilm variation={variation} petNo={petNo} hatch armed={false} freeze onDone={keepEgg} />
        </div>
      )}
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
  nickname,
  shortTitle,
  egg = false,
  cents,
}: {
  cents?: number;
  egg?: boolean;
  shortTitle?: boolean;
  nickname?: string;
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
  const value = formatCardValue(cents ?? petRaiseCostCents(petNo, variationNo) * (menu ? 1 : stack));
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
        <PetCardTitle name={pet.name} variation={petShownVariation(petNo, variation.name)} large={large} />
        <div className={`relative isolate mt-0.5 flex aspect-square flex-col items-center justify-center overflow-hidden bg-black px-2`}>
          <PetAura variation={variation.name} age={11} compact={!large} petNo={petNo} collection={false} still={still} idleSound={!quiet} playLayer={overlay ? "overlay" : "page"} />
          <PetSceneAge age={11} />
          <span className={`absolute bottom-1.5 left-1.5 z-10 rounded bg-white/85 px-1 py-0.5 font-black leading-none text-blue-600 ${large ? "text-xs" : "text-[10px]"}`}>
            <Multiplier value={formatCardPoints(points)} />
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
        age={egg ? 0 : 11}
        nickname={nickname}
        shortTitle={shortTitle}
       
        tier={tier}
        focus={focus}
        mult={focus ? formatCardPoints(points) : undefined}
        value={showValue ? value : undefined}
      >
        {egg ? <EggStill variation={variation.name} petNo={petNo} /> : <PetAura variation={variation.name} age={11} compact={!large} petNo={petNo} collection still={still} idleSound={false} playLayer={overlay ? "overlay" : "page"} />}
      </CollectionCard>
    </div>
  );
}
