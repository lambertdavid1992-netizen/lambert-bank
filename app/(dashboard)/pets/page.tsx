"use client";

import { use, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  petCareClicksNeeded,
  petRaiseClicksDone,
  MERGE_PETS,
  PETS,
  PET_KING_NO,
  PET_MERGE_VARIATION,
  PET_OP_NO,
  PET_OP_VARIATION,
  PET_SECRET_VARIATION,
  formatCarePoints,
  isSpecialPet,
  nextPetName,
  normalizePetEconomy,
  PET_VARIATION_COUNT,
  rowPetNo,
  petCarePriceCents,
  petCollectionBonusCents,
  petLook,
  petMergeCostCents,
  petNumber,
  petRebirthOdds,
  petRehatchPriceCents,
  petVariationTotal,
  variationNumber,
  publishPetEconomy,
  type CareActionId,
  type PetEconomyState,
  petRaiseCostCents,
  type PetKind,
  type PetRaiseState,
  type PetVariation,
} from "@/lib/pets";
import { createClient } from "@/lib/supabase/client";
import { readSession } from "@/lib/authSession";
import { formatMoney } from "@/lib/money";
import { utcStamp } from "@/lib/utc";
import { aimDebit, showDebit } from "@/lib/replyCharge";
import { armSounds, followEffect, preloadEffect } from "@/lib/sfx";
import { openCreditNotice, openSiteNotice } from "@/components/SiteNotice";
import { PET_CARE_LABEL, PetCareGlyph, type PetCareAction } from "@/components/PetCareIcon";
import { MiniMessenger } from "@/components/ReplyChat";
import { PetTradeCard } from "@/components/PetTradeCard";
import { PetTradeDialog } from "@/components/PetTradeDialog";
import { CollectionCard, PetCollectionArt, VariationBadge } from "@/components/PetCollectionArt";
import { CareXpBar, PetRaiseBar, PetRaiseXp } from "@/components/PetRaiseDesign";
import { PetAura } from "@/components/PetAura";
import { PetTradeHandIcon } from "@/components/PetTradeDialog";
import { PetSellDialog } from "@/components/PetSellDialog";
import { HatchFilm } from "@/components/PetHatchFilm";
import { hasPetCareFilm, PetFeedFilm, petCareSound, petFinaleSound, petHatchSound, petLevelSound, type PetCareFilmKind } from "@/components/PetFeedFilm";
import { PetLevelFilm, preloadPetLevelFilm } from "@/components/PetLevelFilm";
import { PetDetailDialog, type PetDetailView } from "@/components/PetDetailDialog";
import { PetAgeLabel, PetSceneAge } from "@/components/PetAgeLabel";
import { PetHighlightReel, PetReelButton } from "@/components/PetHighlightReel";
import { petStageSrc } from "@/lib/petStageFit";

function ShamrockIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
      <path d="M12 10.4c-.7-2.6-3.3-3.8-5.1-2.4C5.2 9.4 5.4 12 7.4 13.1c-2.2.4-3.3 2.8-2.1 4.5 1.3 1.8 3.9 1.5 5-0.3.4 2.1 2.7 3.4 4.5 2.3 1.8-1.1 1.8-3.7.1-4.8 2.2-.5 3.4-3 2.2-4.8-1.3-1.8-3.9-1.6-5.1.4Z" />
      <path d="M11.4 17.2c.2 1.8.1 3.3-.6 4.6h2.4c-.6-1.3-.7-2.8-.5-4.6Z" />
    </svg>
  );
}

function RehatchBoxes({ used, large = false, muted = false }: { used: number; large?: boolean; muted?: boolean }) {
  const spent = Math.max(0, Math.min(3, used));
  return (
    <span className={`flex items-center justify-center gap-0.5 ${large ? "" : "h-3.5"}`} aria-hidden="true">
      {[0, 1, 2].map((index) => {
        const gone = index < spent;
        return (
          <span
            key={index}
            className={`relative flex items-center justify-center rounded-[2px] ${
              large ? "h-4 w-4" : "h-3 w-3"
            } ${muted ? (gone ? "bg-gray-500" : "bg-gray-400") : gone ? "bg-scarlet shadow-[0_0_0_1px_white]" : "bg-[#2dff3a]"}`}
          >
            {gone && (
              <svg viewBox="0 0 10 10" className="h-[62%] w-[62%]" aria-hidden="true">
                <path d="M2.2 2.2 7.8 7.8 M7.8 2.2 2.2 7.8" fill="none" stroke={muted ? "#f3f4f6" : "#fff"} strokeWidth="1.7" strokeLinecap="round" />
              </svg>
            )}
          </span>
        );
      })}
    </span>
  );
}

function CrackedEggIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 3.1c-3.7 0-6.8 4.7-6.8 9.6 0 4.4 2.9 8.2 6.8 8.2s6.8-3.8 6.8-8.2c0-4.9-3.1-9.6-6.8-9.6Z" />
      <path d="M12.2 6.4 10.6 9.2l2.3 1.7-2.4 2.4 2.1 2.2-1.4 2.3" />
    </svg>
  );
}

function PawIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
      <ellipse cx="6.2" cy="8.4" rx="2" ry="2.5" />
      <ellipse cx="10.3" cy="6.2" rx="2" ry="2.5" />
      <ellipse cx="14.6" cy="6.2" rx="2" ry="2.5" />
      <ellipse cx="18.2" cy="8.6" rx="2" ry="2.5" />
      <path d="M12.2 11.1c-3.4 0-6.2 2.3-6.2 5.2 0 2.2 1.8 3.8 4.2 3.8.8 0 1.4-.3 2-.3s1.2.3 2 .3c2.4 0 4.2-1.6 4.2-3.8 0-2.9-2.8-5.2-6.2-5.2Z" />
    </svg>
  );
}

const PETS_TABS = [
  { id: "raising", label: "Raising pet" },
  { id: "collections", label: "Collections" },
  { id: "bonus", label: "Bonus" },
  { id: "trades", label: "Trades" },
] as const;

type PetsTab = (typeof PETS_TABS)[number]["id"];
type TradeSide = "sent" | "received";

function petsQuery(search: { tab?: string | string[]; side?: string | string[] }) {
  const tabValue = Array.isArray(search.tab) ? search.tab[0] : search.tab;
  const sideValue = Array.isArray(search.side) ? search.side[0] : search.side;
  const tab: PetsTab = tabValue === "collections" || tabValue === "bonus" || tabValue === "trades" ? tabValue : "raising";
  const side: TradeSide = sideValue === "received" ? "received" : "sent";
  return { tab, side };
}

function petsHref(tab: PetsTab, side: TradeSide) {
  if (tab === "trades" && side === "received") return "/pets?tab=trades&side=received";
  if (tab === "raising") return "/pets";
  return `/pets?tab=${tab}`;
}

const CARE_ACTIONS: PetCareAction[] = ["water", "feed", "play", "train"];

function stamp() {
  return utcStamp();
}

function RaiseArt({
  pet,
  variation,
  age,
  points,
  rebirths,
  luck,
  water = 0,
  feed = 0,
  play = 0,
  train = 0,
  ready = false,
  feeding = false,
  careFilm = "feed",
  levelFrom = null,
  finaleFilm = false,
  stageAge,
  onFeedDone,
  ageSkip = false,
}: {
  pet: PetKind;
  variation: PetVariation;
  age: number;
  points: number;
  rebirths: number;
  luck: number;
  water?: number;
  feed?: number;
  play?: number;
  train?: number;
  ready?: boolean;
  feeding?: boolean;
  careFilm?: PetCareFilmKind;
  levelFrom?: number | null;
  finaleFilm?: boolean;
  stageAge?: number;
  onFeedDone?: () => void;
  ageSkip?: boolean;
}) {
  const special = variation.name === "Secret" || variation.name === "Rainbow";
  const needed = petCareClicksNeeded(age);
  const levelClicks = needed * 4;
  const levelDone = ready || (stageAge ?? age) > age
    ? levelClicks
    : Math.min(water, needed) + Math.min(feed, needed) + Math.min(play, needed) + Math.min(train, needed);
  const stopFilmSound = useRef<(() => void) | null>(null);
  const [readyFilm, setReadyFilm] = useState("");
  const filmKey = !feeding
    ? ""
    : finaleFilm
      ? "finale"
      : levelFrom != null
        ? `level-${levelFrom}`
        : `care-${careFilm}-${age}`;
  const filmReady = Boolean(filmKey) && readyFilm === filmKey;
  useEffect(() => () => stopFilmSound.current?.(), []);
  const [levelVideo, setLevelVideo] = useState<HTMLVideoElement | null>(null);
  const advance = filmReady && !finaleFilm && levelFrom != null && levelFrom < 11
    ? { from: levelFrom, video: levelVideo }
    : null;
  const sceneAge = advance ? advance.from + 1 : age;
  const petNo = petNumber(pet.id);
  return (
    <div className="bg-white text-center">
      <PetRaiseBar name={pet.name} variation={variation.name} age={age} inset={ageSkip} />
      <div className="relative isolate flex aspect-square flex-col items-center justify-center overflow-hidden bg-black">
        <PetAura variation={variation.name} age={sceneAge} stageAge={sceneAge} petNo={petNumber(pet.id)} hidePet={feeding && filmReady} advance={advance} />
        {onFeedDone &&
          (["water", "feed", "play", "train"] as const).map((kind) =>
            hasPetCareFilm(kind, age) ? (
              <PetFeedFilm
                key={`${kind}-${age}-${variation.name}-${petNumber(pet.id)}`}
                age={age}
                variation={variation.name}
                petNo={petNumber(pet.id)}
                kind={kind}
                armed={feeding && levelFrom == null && !finaleFilm && careFilm === kind}
                onReady={(video) => {
                  if (!(feeding && levelFrom == null && !finaleFilm && careFilm === kind)) return;
                  setReadyFilm(filmKey);
                  armSounds();
                  stopFilmSound.current?.();
                  stopFilmSound.current = followEffect(video, petCareSound(kind, age, petNumber(pet.id)), { volume: 0.95 });
                }}
                onDone={() => {
                  stopFilmSound.current?.();
                  stopFilmSound.current = null;
                  onFeedDone?.();
                }}
              />
            ) : null
          )}
        {onFeedDone && age < 11 && (
          <PetLevelFilm
            key={`level-${age}-${variation.name}-${petNumber(pet.id)}`}
            fromAge={age}
            variation={variation.name}
            petNo={petNumber(pet.id)}
            armed={feeding && levelFrom != null && !finaleFilm}
            onReady={(video) => {
              if (!(feeding && levelFrom != null && !finaleFilm)) return;
              setLevelVideo(video);
              setReadyFilm(filmKey);
              armSounds();
              stopFilmSound.current?.();
              stopFilmSound.current = followEffect(video, petLevelSound(levelFrom ?? 0, petNumber(pet.id)), { volume: 0.95 });
            }}
            onDone={() => {
              stopFilmSound.current?.();
              stopFilmSound.current = null;
              onFeedDone?.();
            }}
          />
        )}
        {onFeedDone && (ready || age >= 10 || finaleFilm) && (
          <PetLevelFilm
            key={`finale-${variation.name}-${petNumber(pet.id)}`}
            variation={variation.name}
            petNo={petNumber(pet.id)}
            end
            armed={feeding && finaleFilm}
            onReady={(video) => {
              if (!(feeding && finaleFilm)) return;
              setLevelVideo(video);
              setReadyFilm(filmKey);
              armSounds();
              stopFilmSound.current?.();
              stopFilmSound.current = followEffect(video, petFinaleSound(petNumber(pet.id)), { volume: 0.95 });
            }}
            onDone={() => {
              stopFilmSound.current?.();
              stopFilmSound.current = null;
              onFeedDone?.();
            }}
          />
        )}
        <PetRaiseXp stage={sceneAge} count={levelDone} total={levelClicks} advance={advance} />
        <PetSceneAge age={sceneAge} named />
        {!special && (
          <span className="absolute right-2 top-2 z-10 flex items-center gap-0.5 text-brand">
            <ShamrockIcon className="h-4 w-4" />
            <span className="text-[10px] font-black">{luck}%</span>
          </span>
        )}
        <span className="absolute bottom-2 left-2 z-10 rounded bg-white/85 px-1 py-0.5 text-xs font-black text-blue-600">
          x{formatCarePoints(points)}
        </span>
        {!special && <span className="absolute bottom-2 right-2 z-10 text-xs font-black text-white">{rebirths}</span>}
      </div>
    </div>
  );
}

function mergeResultName(copies: number, name: string) {
  return copies > 0 ? name : "a new pet";
}

function CollectionArt({
  pet,
  variation,
  copies,
  points,
  still = false,
  focus = false,
  value = true,
}: {
  pet: PetKind;
  variation: PetVariation;
  copies: number;
  points: number;
  still?: boolean;
  focus?: boolean;
  value?: boolean;
}) {
  const owned = copies > 0;
  if (owned) {
    return <PetCollectionArt petNo={petNumber(pet.id)} variation={variationNumber(variation.id)} copies={copies} points={points} menu still={still} focus={focus} value={value} />;
  }
  return (
    <CollectionCard petNo={petNumber(pet.id)} variationNo={variationNumber(variation.id)} variation={variation.name} name="" tier="common">
      <span className="text-4xl font-black leading-none text-slate-200">?</span>
    </CollectionCard>
  );
}

const DECK_ORDER_KEY = "deez-pet-deck-order";

type CollectionDeckCard = {
  id: string;
  pet: PetKind;
  variation: PetVariation;
  petNo: number;
  variationNo: number;
  copies: number;
  points: number;
};

type MergeAsk = { kind: "secret"; petNo: number } | { kind: "op" } | { kind: "row"; variation: number } | { kind: "king" };

function deckCardId(petNo: number, variation: number, copy: number) {
  return `${petNo}:${variation}:${copy}`;
}

function collectionCardIds(collection: { pet_no: number; variation: number; copies: number }[]) {
  const ids: string[] = [];
  for (const row of collection) {
    const copies = Math.max(0, Math.floor(row.copies));
    for (let copy = 0; copy < copies; copy += 1) ids.push(deckCardId(row.pet_no, row.variation, copy));
  }
  return ids;
}

function readDeckOrder(username: string) {
  if (typeof window === "undefined" || !username) return [] as string[];
  try {
    const key = `${DECK_ORDER_KEY}:${username.toLowerCase()}`;
    const raw = window.localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : [];
    const order = Array.isArray(parsed) ? parsed.filter((item) => typeof item === "string") : [];
    const flipKey = `${key}:front`;
    if (!window.localStorage.getItem(flipKey)) {
      const flipped = [...order].reverse();
      window.localStorage.setItem(key, JSON.stringify(flipped));
      window.localStorage.setItem(flipKey, "1");
      return flipped;
    }
    return order;
  } catch {
    return [];
  }
}

function moveDeckCard(order: string[], fromId: string, toId: string | null) {
  if (!fromId || fromId === toId) return order;
  const next = order.filter((id) => id !== fromId);
  if (!toId) {
    next.push(fromId);
    return next;
  }
  const at = next.indexOf(toId);
  if (at < 0) next.push(fromId);
  else next.splice(at, 0, fromId);
  return next;
}

function writeDeckOrder(username: string, order: string[]) {
  if (typeof window === "undefined" || !username) return;
  window.localStorage.setItem(`${DECK_ORDER_KEY}:${username.toLowerCase()}`, JSON.stringify(order));
}

function reconcileDeckOrder(order: string[], collection: { pet_no: number; variation: number; copies: number }[]) {
  const allowed = collectionCardIds(collection);
  const keep = new Set(allowed);
  const next = order.filter((id) => keep.has(id));
  const have = new Set(next);
  const added = allowed.filter((id) => !have.has(id));
  return [...added, ...next];
}

function sortDeckOnce(username: string, order: string[]) {
  if (typeof window === "undefined" || username.toLowerCase() !== "kingdavid") return order;
  const key = `${DECK_ORDER_KEY}:kingdavid:sorted`;
  if (window.localStorage.getItem(key)) return order;
  const parts = (id: string) => id.split(":").map(Number);
  if (new Set(order.map((id) => parts(id).slice(0, 2).join(":"))).size < 73) return order;
  window.localStorage.setItem(key, "1");
  return [...order].sort((a, b) => {
    const [petA, varA] = parts(a);
    const [petB, varB] = parts(b);
    return petRaiseCostCents(petA, varA) - petRaiseCostCents(petB, varB) || petA - petB || varA - varB;
  });
}

function deckCardFromId(id: string, owned: Map<string, { copies: number; points: number }>): CollectionDeckCard | null {
  const [petNoText, variationText] = id.split(":");
  const petNo = Number(petNoText) || 0;
  const variationNo = Number(variationText) || 0;
  const look = petLook(petNo, variationNo);
  const row = owned.get(`${petNo}-${variationNo}`);
  if (!look || !row || row.copies < 1) return null;
  return {
    id,
    pet: look.pet,
    variation: look.variation,
    petNo,
    variationNo,
    copies: row.copies,
    points: row.copies > 0 ? row.points / row.copies : row.points,
  };
}

function mergeRecipeCards(ask: MergeAsk): { petNo: number; variationNo: number }[] {
  if (ask.kind === "secret") {
    return Array.from({ length: PET_VARIATION_COUNT }, (_, index) => ({ petNo: ask.petNo, variationNo: index + 1 }));
  }
  if (ask.kind === "row") {
    return PETS.map((_, index) => ({ petNo: index + 1, variationNo: ask.variation }));
  }
  if (ask.kind === "op") {
    return PETS.map((_, index) => ({ petNo: index + 1, variationNo: PET_SECRET_VARIATION }));
  }
  return MERGE_PETS.slice(0, 5).map((pet) => ({ petNo: petNumber(pet.id), variationNo: PET_MERGE_VARIATION }));
}

function mergeRecipeTitle(ask: MergeAsk) {
  if (ask.kind === "secret") return `${PETS[ask.petNo - 1]?.name ?? "Pet"} Secret`;
  if (ask.kind === "row") return MERGE_PETS[ask.variation - 1]?.name ?? "Merge pet";
  if (ask.kind === "op") return "OP Brimstone";
  return "King David";
}

function mergeResultCard(ask: MergeAsk) {
  if (ask.kind === "secret") return { petNo: ask.petNo, variationNo: PET_SECRET_VARIATION };
  if (ask.kind === "row") return { petNo: rowPetNo(ask.variation), variationNo: PET_MERGE_VARIATION };
  if (ask.kind === "op") return { petNo: PET_OP_NO, variationNo: PET_OP_VARIATION };
  return { petNo: PET_KING_NO, variationNo: PET_MERGE_VARIATION };
}

function availableMerges(owned: Map<string, { copies: number; points: number }>) {
  const asks: MergeAsk[] = [];
  for (let petNo = 1; petNo <= PETS.length; petNo += 1) asks.push({ kind: "secret", petNo });
  for (let variation = 1; variation <= PET_VARIATION_COUNT; variation += 1) asks.push({ kind: "row", variation });
  asks.push({ kind: "op" }, { kind: "king" });
  return asks.filter((ask) => mergeRecipeCards(ask).every((card) => (owned.get(`${card.petNo}-${card.variationNo}`)?.copies ?? 0) > 0));
}

function EmptyDeckCard() {
  return (
    <div className="w-[12rem]">
      <CollectionCard petNo={1} variationNo={1} variation="Nature" name="" tier="common">
        <span className="text-4xl font-black leading-none text-slate-200">?</span>
      </CollectionCard>
    </div>
  );
}

function CollectionDeck({
  cards,
  onOpen,
  onReel,
  onSell,
  onTrade,
  onDragStart,
  draggingId = null,
  dropTargetId = null,
  dragCard = null,
}: {
  cards: CollectionDeckCard[];
  onOpen: (card: CollectionDeckCard) => void;
  onReel: (card: CollectionDeckCard) => void;
  onSell: (card: CollectionDeckCard) => void;
  onTrade: (card: CollectionDeckCard) => void;
  onDragStart: (card: CollectionDeckCard, x: number, y: number) => void;
  draggingId?: string | null;
  dropTargetId?: string | null;
  dragCard?: CollectionDeckCard | null;
}) {
  const dragFrom = useRef<{ id: string; x: number; y: number } | null>(null);
  const dragged = useRef(false);
  const activeId = cards[0]?.id ?? null;

  return (
    <div className="pet-fan-deck">
      {cards.length < 1 ? <EmptyDeckCard /> : cards.map((card, index) => {
            const focused = card.id === activeId;
            const dropTarget = Boolean(dropTargetId === card.id && draggingId && draggingId !== card.id);
            return (
              <div
                key={card.id}
                data-card-menu=""
                data-deck-card={card.id}
                className={`pet-fan-card select-none [-webkit-touch-callout:none]${focused ? " is-focus" : ""}${draggingId === card.id ? " is-dragging" : ""}${dropTarget ? " is-drop-target" : ""}`}
                style={{
                  zIndex: focused ? 100 : dropTarget ? 90 : cards.length - index,
                }}
              >
                <button
                  type="button"
                  onPointerDown={(event) => {
                    event.currentTarget.setPointerCapture(event.pointerId);
                    dragFrom.current = { id: card.id, x: event.clientX, y: event.clientY };
                    dragged.current = false;
                  }}
                  onPointerMove={(event) => {
                    const start = dragFrom.current;
                    if (!start || start.id !== card.id || dragged.current) return;
                    if (Math.hypot(event.clientX - start.x, event.clientY - start.y) < 8) return;
                    dragged.current = true;
                    onDragStart(card, event.clientX, event.clientY);
                  }}
                  onPointerUp={() => {
                    dragFrom.current = null;
                  }}
                  onPointerCancel={() => {
                    dragFrom.current = null;
                  }}
                  onClick={() => {
                    if (dragged.current) {
                      dragged.current = false;
                      return;
                    }
                    onOpen(card);
                  }}
                  className="block w-full cursor-pointer text-left"
                  aria-label={`${card.variation.name} ${card.pet.name}`}
                >
                  <CollectionArt pet={card.pet} variation={card.variation} copies={1} points={card.points} still={!focused} focus value />
                </button>
                <button
                  type="button"
                  aria-label="Open card details"
                  title="Card details"
                  onPointerDown={(event) => event.stopPropagation()}
                  onClick={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    onOpen(card);
                  }}
                  className="pet-collectible-action is-search"
                >
                  <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                    <circle cx="6.6" cy="6.6" r="3.7" />
                    <path d="M9.5 9.5 13.2 13.2" strokeLinecap="round" />
                  </svg>
                </button>
                <PetReelButton className="pet-collectible-action is-play" onClick={() => onReel(card)} />
                <button
                  type="button"
                  aria-label="Sell pet"
                  title="Sell pet"
                  onPointerDown={(event) => event.stopPropagation()}
                  onClick={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    onSell(card);
                  }}
                  className="pet-collectible-action is-sell"
                >
                  <span aria-hidden="true">$</span>
                </button>
                <button
                  type="button"
                  aria-label="Trade"
                  title="Trade"
                  onPointerDown={(event) => event.stopPropagation()}
                  onClick={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    onTrade(card);
                  }}
                  className="pet-collectible-action is-trade"
                >
                  <PetTradeHandIcon />
                </button>
                {dropTarget && dragCard && (
                  <div className="pet-drop-preview" aria-hidden="true">
                    <CollectionArt pet={dragCard.pet} variation={dragCard.variation} copies={1} points={dragCard.points} still />
                  </div>
                )}
              </div>
            );
          })}
    </div>
  );
}

function RehatchArt({
  pet,
  variation,
  age,
  points,
  rebirths,
  luck,
}: {
  pet: PetKind;
  variation: PetVariation;
  age: number;
  points: number;
  rebirths: number;
  luck: number;
}) {
  return (
    <div className="bg-white text-center">
      <div className="relative isolate flex aspect-square flex-col items-center justify-center overflow-hidden bg-black">
        <PetAura variation={variation.name} age={age} petNo={petNumber(pet.id)} />
        <span className="absolute left-2 top-2 z-10 flex flex-col items-start gap-1">
          <VariationBadge name={pet.name} variation={variation.name} large />
        </span>
        <span className="absolute right-2 top-2 z-10 flex items-center gap-0.5 text-brand">
          <ShamrockIcon className="h-4 w-4" />
          <span className="text-[10px] font-black">{luck}%</span>
        </span>
        <span className="absolute bottom-2 left-2 z-10 rounded bg-white/85 px-1 py-0.5 text-xs font-black text-blue-600">
          x{formatCarePoints(points)}
        </span>
        <span className="absolute bottom-2 right-2 z-10 text-xs font-black text-white">{rebirths}</span>
      </div>
      <p className="px-1.5 py-1 text-[11px] font-black leading-none text-gray-900">
        <PetAgeLabel age={age} ink />
      </p>
    </div>
  );
}

function raiseLookup(raise: PetRaiseState) {
  return petLook(raise.pet_no, raise.variation);
}

function wait(ms: number) {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

export default function PetsPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const query = petsQuery(use(searchParams));
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const [economy, setEconomy] = useState<PetEconomyState | null>(null);
  const [me, setMe] = useState("");
  const [busy, setBusy] = useState(false);
  const [feeding, setFeeding] = useState(false);
  const [careFilm, setCareFilm] = useState<{ kind: PetCareFilmKind; age: number } | null>(null);
  const [levelFrom, setLevelFrom] = useState<number | null>(null);
  const [finaleFilm, setFinaleFilm] = useState(false);
  const pendingLevel = useRef<number | null>(null);
  const pendingFinale = useRef(false);
  const careFilmOpen = useRef(false);
  const [hatching, setHatching] = useState(false);
  const [finishOpen, setFinishOpen] = useState(false);
  const [rebirthWarn, setRebirthWarn] = useState(false);
  const [rehatchWarn, setRehatchWarn] = useState(false);
  const [mergeAsk, setMergeAsk] = useState<MergeAsk | null>(null);
  const [deckOrder, setDeckOrder] = useState<string[]>([]);
  const [dragCard, setDragCard] = useState<{ id: string; x: number; y: number } | null>(null);
  const [dropTargetId, setDropTargetId] = useState<string | null>(null);
  const [sellAsk, setSellAsk] = useState<{ petNo?: number; variation?: number } | null>(null);
  const [tradeAsk, setTradeAsk] = useState<{ petNo?: number; variation?: number } | null>(null);
  const [messageTo, setMessageTo] = useState("");
  const [petsTab, setPetsTab] = useState<PetsTab>(query.tab);
  const [tradeSide, setTradeSide] = useState<TradeSide>(query.side);
  const [detail, setDetail] = useState<PetDetailView | null>(null);
  const [reel, setReel] = useState<{ petNo: number; variation: number } | null>(null);
  const [egg, setEgg] = useState<{ variation: string; petNo: number; data: unknown } | null>(null);
  const eggRef = useRef(egg);
  const eggOpen = useRef(false);
  eggRef.current = egg;

  function applyState(value: unknown) {
    const next = normalizePetEconomy(value);
    setEconomy(next);
    publishPetEconomy(next);
    return next;
  }

  async function loadPets() {
    const { data, error } = await supabase.rpc("deez_pet_state");
    if (error) {
      openSiteNotice("Pets", error.message);
      return;
    }
    applyState(data);
  }

  useEffect(() => {
    const href = petsHref(petsTab, tradeSide);
    if (`${window.location.pathname}${window.location.search}` !== href) {
      router.replace(href, { scroll: false });
    }
  }, [petsTab, tradeSide, router]);

  useEffect(() => {
    if (petsTab !== "collections") return;
    const stage = new Image();
    stage.fetchPriority = "high";
    stage.src = petStageSrc(11);
  }, [petsTab]);

  useEffect(() => {
    if (!economy) return;
    setDeckOrder((current) => {
      const stored = current.length > 0 ? current : readDeckOrder(me);
      const next = sortDeckOnce(me, reconcileDeckOrder(stored, economy.collection));
      writeDeckOrder(me, next);
      return next;
    });
  }, [economy, me]);

  useEffect(() => {
    if (!dragCard) return;
    const dragId = dragCard.id;
    const move = (event: globalThis.PointerEvent) => {
      setDragCard((current) => (current ? { ...current, x: event.clientX, y: event.clientY } : current));
      const node = document.elementFromPoint(event.clientX, event.clientY);
      const deckCard = node instanceof Element ? node.closest("[data-deck-card]") : null;
      const targetId = deckCard?.getAttribute("data-deck-card") ?? null;
      setDropTargetId(targetId && targetId !== dragId ? targetId : null);
    };
    const drop = (event: globalThis.PointerEvent) => {
      const node = document.elementFromPoint(event.clientX, event.clientY);
      const deckCard = node instanceof Element ? node.closest("[data-deck-card]") : null;
      const deck = node instanceof Element ? node.closest(".pet-fan-deck") : null;
      if (deckCard || deck) {
        const targetId = deckCard?.getAttribute("data-deck-card") ?? null;
        setDeckOrder((current) => {
          const next = moveDeckCard(current, dragId, targetId);
          writeDeckOrder(me, next);
          return next;
        });
      }
      setDragCard(null);
      setDropTargetId(null);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", drop);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", drop);
    };
  }, [dragCard?.id, me]);

  useEffect(() => {
    let alive = true;
    (async () => {
      const session = await readSession(supabase);
      if (session?.user.email?.toLowerCase() === "admin@admin.com") setMe("KingDavid");
      else if (session?.user.id) {
        const { data: profile } = await supabase.from("profiles").select("username").eq("user_id", session.user.id).single();
        if (profile?.username) setMe(profile.username);
      }
      const { data, error } = await supabase.rpc("deez_pet_state");
      if (!alive) return;
      if (error) {
        openSiteNotice("Pets", error.message);
        return;
      }
      applyState(data);
    })();
    const refresh = () => {
      void loadPets();
    };
    window.addEventListener("deez-pet-economy-refresh", refresh);
    return () => {
      alive = false;
      window.removeEventListener("deez-pet-economy-refresh", refresh);
    };
  }, [supabase]);

  async function hatch() {
    if (busy || hatching || economy?.raise) return;
    setBusy(true);
    setHatching(true);
    armSounds();
    preloadEffect(petHatchSound(1));
    preloadEffect(petHatchSound(2));
    preloadEffect(petHatchSound(3));
    const started = Date.now();
    const { data, error } = await supabase.rpc("deez_hatch_pet");
    if (!error) warmEggFilm(data);
    const remain = 900 - (Date.now() - started);
    if (remain > 0) await wait(remain);
    setBusy(false);
    setHatching(false);
    if (error) {
      openSiteNotice("Pets", error.message);
      return;
    }
    showEgg(data);
  }

  async function care(action: CareActionId, button: HTMLElement) {
    if (busy || feeding || !economy?.raise || economy.raise.ready) return;
    const price = petCarePriceCents(
      economy.raise.pet_no,
      economy.raise.variation,
      economy.raise.age,
      economy.raise[action],
      petRaiseClicksDone(economy.raise.age, economy.raise.water, economy.raise.feed, economy.raise.play, economy.raise.train)
    );
    const filmKind: PetCareFilmKind | null = hasPetCareFilm(action, economy.raise.age) ? action : null;
    const beforeAge = economy.raise.age;
    const beforeReady = economy.raise.ready;
    aimDebit(button);
    setBusy(true);
    pendingLevel.current = null;
    pendingFinale.current = false;
    if (filmKind) {
      careFilmOpen.current = true;
      setFeeding(true);
      setLevelFrom(null);
      setCareFilm({ kind: filmKind, age: beforeAge });
      armSounds();
      preloadEffect(petCareSound(filmKind, beforeAge, economy.raise.pet_no));
      preloadEffect(petLevelSound(beforeAge, economy.raise.pet_no));
      if (beforeAge >= 10) preloadEffect(petFinaleSound(economy.raise.pet_no));
    }
    const { data, error } = await supabase.rpc("deez_care_pet", {
      p_action: action,
      p_timestamp_str: stamp(),
    });
    setBusy(false);
    if (error) {
      careFilmOpen.current = false;
      pendingLevel.current = null;
      setFeeding(false);
      setCareFilm(null);
      setLevelFrom(null);
      setFinaleFilm(false);
      pendingFinale.current = false;
      openSiteNotice(error.message.toLowerCase().includes("not enough credit") ? "Not enough credit" : "Pets", error.message);
      return;
    }
    showDebit(price);
    const next = applyState(data);
    if (next.raise && next.raise.age > beforeAge) pendingLevel.current = beforeAge;
    if (next.raise?.ready && !beforeReady) pendingFinale.current = true;
    if (!careFilmOpen.current && pendingLevel.current != null) {
      const from = pendingLevel.current;
      pendingLevel.current = null;
      setFeeding(true);
      setCareFilm(null);
      setLevelFrom(from);
      armSounds();
      preloadEffect(petLevelSound(from, next.raise?.pet_no ?? 1));
    } else if (!careFilmOpen.current && pendingFinale.current) {
      pendingFinale.current = false;
      setFeeding(true);
      setCareFilm(null);
      setFinaleFilm(true);
      armSounds();
      preloadEffect(petFinaleSound(next.raise?.pet_no ?? 1));
    }
  }

  function startFinaleFilm() {
    pendingFinale.current = false;
    setFinaleFilm(true);
    armSounds();
    preloadEffect(petFinaleSound(economy?.raise?.pet_no ?? 1));
  }

  function finishCareFilm() {
    careFilmOpen.current = false;
    setCareFilm(null);
    if (pendingLevel.current != null) {
      const from = pendingLevel.current;
      pendingLevel.current = null;
      setLevelFrom(from);
      armSounds();
      preloadEffect(petLevelSound(from, economy?.raise?.pet_no ?? 1));
      return;
    }
    if (pendingFinale.current) {
      startFinaleFilm();
      return;
    }
    setFeeding(false);
    setLevelFrom(null);
  }

  function finishLevelFilm() {
    setLevelFrom(null);
    if (pendingFinale.current) {
      startFinaleFilm();
      return;
    }
    setFinaleFilm(false);
    setFeeding(false);
  }

  async function skipAge(step: -1 | 1) {
    if (busy || feeding || !economy?.raise || me.toLowerCase() !== "kingdavid") return;
    setBusy(true);
    const { data, error } = await supabase.rpc("deez_admin_pet_age", { p_step: step });
    setBusy(false);
    if (error) {
      openSiteNotice("Pets", error.message);
      return;
    }
    applyState(data);
  }

  async function skipCare(action: CareActionId, step: -1 | 1) {
    if (busy || feeding || !economy?.raise || economy.raise.ready || me.toLowerCase() !== "kingdavid") return;
    setBusy(true);
    const { data, error } = await supabase.rpc("deez_admin_pet_care", { p_action: action, p_step: step });
    setBusy(false);
    if (error) {
      openSiteNotice("Pets", error.message);
      return;
    }
    applyState(data);
  }

  async function commit() {
    if (busy) return;
    setBusy(true);
    const { data, error } = await supabase.rpc("deez_commit_pet");
    setBusy(false);
    setFinishOpen(false);
    setRebirthWarn(false);
    if (error) {
      openSiteNotice("Pets", error.message);
      return;
    }
    applyState(data);
  }

  async function rebirth() {
    if (busy) return;
    setBusy(true);
    const { data, error } = await supabase.rpc("deez_rebirth_pet");
    setBusy(false);
    setFinishOpen(false);
    setRebirthWarn(false);
    if (error) {
      openSiteNotice("Pets", error.message);
      return;
    }
    showEgg(data);
  }

  async function rehatch() {
    const price = petRehatchPriceCents(economy?.rehatch_count ?? 0);
    if (busy || price == null) return;
    setBusy(true);
    const { data, error } = await supabase.rpc("deez_rehatch_pet", { p_timestamp_str: stamp() });
    setBusy(false);
    setRehatchWarn(false);
    if (error) {
      if (error.message.toLowerCase().includes("not enough credit")) openCreditNotice("Not enough credit in your balance.");
      else openSiteNotice("Pets", error.message);
      return;
    }
    showDebit(price);
    armSounds();
    showEgg(data);
  }

  async function claimCollection(petNo: number) {
    if (busy) return;
    setBusy(true);
    const { data, error } = await supabase.rpc("deez_claim_pet_collection", {
      p_pet_no: petNo,
      p_timestamp_str: stamp(),
    });
    setBusy(false);
    if (error) {
      openSiteNotice("Pets", error.message);
      return;
    }
    applyState(data);
  }

  async function mergePets() {
    if (busy || !mergeAsk) return;
    const price = mergeAsk.kind === "op"
      ? petMergeCostCents(PET_OP_NO, PET_OP_VARIATION)
      : mergeAsk.kind === "king"
        ? petMergeCostCents(PET_KING_NO, PET_MERGE_VARIATION)
        : mergeAsk.kind === "row"
          ? petMergeCostCents(rowPetNo(mergeAsk.variation), PET_MERGE_VARIATION)
          : petMergeCostCents(mergeAsk.petNo, PET_SECRET_VARIATION);
    setBusy(true);
    const { data, error } = mergeAsk.kind === "op"
      ? await supabase.rpc("deez_merge_op_pet", { p_timestamp_str: stamp() })
      : mergeAsk.kind === "king"
        ? await supabase.rpc("deez_merge_king_pet", { p_timestamp_str: stamp() })
        : mergeAsk.kind === "row"
          ? await supabase.rpc("deez_merge_row_pet", { p_variation: mergeAsk.variation, p_timestamp_str: stamp() })
          : await supabase.rpc("deez_merge_secret_pet", { p_pet_no: mergeAsk.petNo, p_timestamp_str: stamp() });
    setBusy(false);
    setMergeAsk(null);
    if (error) {
      if (error.message.toLowerCase().includes("not enough credit")) openCreditNotice("Not enough credit in your balance.");
      else openSiteNotice("Pets", error.message);
      return;
    }
    showDebit(price);
    armSounds();
    showEgg(data);
  }

  function finishEgg() {
    if (!eggOpen.current) return;
    eggOpen.current = false;
    const current = eggRef.current;
    setEgg(null);
    if (current) applyState(current.data);
  }

  function warmEggFilm(data: unknown) {
    const state = normalizePetEconomy(data);
    const look = state.raise ? petLook(state.raise.pet_no, state.raise.variation) : null;
    if (!look || !state.raise) return;
    preloadPetLevelFilm({ hatch: true, variation: look.variation.name, petNo: state.raise.pet_no });
  }

  function showEgg(data: unknown) {
    const state = normalizePetEconomy(data);
    const look = state.raise ? petLook(state.raise.pet_no, state.raise.variation) : null;
    if (!look) {
      applyState(data);
      return;
    }
    warmEggFilm(data);
    eggOpen.current = true;
    setPetsTab("raising");
    setEgg({ variation: look.variation.name, petNo: state.raise!.pet_no, data });
  }

  useEffect(() => {
    if (!egg) return;
    const timer = window.setTimeout(finishEgg, 4500);
    return () => window.clearTimeout(timer);
  }, [egg]);

  const raise = economy?.raise ?? null;
  const raised = raise ? raiseLookup(raise) : null;
  const collected = economy?.collection.reduce((sum, row) => sum + row.copies, 0) ?? 0;
  const owned = new Map((economy?.collection ?? []).map((row) => [`${row.pet_no}-${row.variation}`, row]));
  const claimed = new Set(economy?.claimed ?? []);
  const specialRaise = Boolean(raise && isSpecialPet(raise.pet_no, raise.variation));
  const rehatchPrice = specialRaise ? null : petRehatchPriceCents(economy?.rehatch_count ?? 0);
  const rehatchLeft = Math.max(0, 3 - (economy?.rehatch_count ?? 0));
  const raisingNow = Boolean(raise);
  const deckCards = deckOrder
    .map((id) => deckCardFromId(id, owned))
    .filter((card): card is CollectionDeckCard => Boolean(card));
  const mergeOptions = availableMerges(owned);
  const sentTrades = (economy?.trades ?? []).filter((trade) => trade.sender.toLowerCase() === me.toLowerCase());
  const receivedTrades = (economy?.trades ?? []).filter((trade) => trade.sender.toLowerCase() !== me.toLowerCase());
  const visibleTrades = tradeSide === "sent" ? sentTrades : receivedTrades;
  const mergePopupText = !mergeAsk
    ? ""
    : mergeAsk.kind === "op"
      ? `Merge one of every Secret pet into OP Brimstone. Extra Secret copies stay in collections. This merge costs ${formatMoney(petMergeCostCents(PET_OP_NO, PET_OP_VARIATION))} and starts OP Brimstone as a Hatchling.`
      : mergeAsk.kind === "king"
        ? (owned.get(`${PET_KING_NO}-${PET_MERGE_VARIATION}`)?.copies ?? 0) > 0
          ? `Merge one of every Abygail, Skye, Elysha, Timmy, and Darleya into King David. Extra copies stay in collections. This merge costs ${formatMoney(petMergeCostCents(PET_KING_NO, PET_MERGE_VARIATION))} and starts King David as a Hatchling.`
          : `Merge one of every Abygail, Skye, Elysha, Timmy, and Darleya. Extra copies stay in collections. This merge costs ${formatMoney(petMergeCostCents(PET_KING_NO, PET_MERGE_VARIATION))} and starts a new pet as a Hatchling.`
        : mergeAsk.kind === "row"
          ? `Merge one of every ${["Nature", "Aqua", "Shadow", "Inferno", "Volt"][mergeAsk.variation - 1] ?? "variation"} pet into ${mergeResultName(owned.get(`${rowPetNo(mergeAsk.variation)}-${PET_MERGE_VARIATION}`)?.copies ?? 0, MERGE_PETS[mergeAsk.variation - 1]?.name ?? "the new pet")}. Extra copies stay in collections. This merge costs ${formatMoney(petMergeCostCents(rowPetNo(mergeAsk.variation), PET_MERGE_VARIATION))} and starts ${mergeResultName(owned.get(`${rowPetNo(mergeAsk.variation)}-${PET_MERGE_VARIATION}`)?.copies ?? 0, MERGE_PETS[mergeAsk.variation - 1]?.name ?? "the new pet")} as a Hatchling.`
          : `Merge one of every ${PETS[mergeAsk.petNo - 1]?.name ?? "pet"} variation into the Secret pet. Extra copies stay in collections. This merge costs ${formatMoney(petMergeCostCents(mergeAsk.petNo, PET_SECRET_VARIATION))} and starts the Secret pet as a Hatchling.`;

  return (
    <div className="space-y-4">
      <div className="overflow-hidden rounded-lg border border-gray-200 bg-white shadow-sm">
        <div className="flex items-center justify-between gap-3 bg-black px-5 py-3 text-white">
          <h1 className="flex shrink-0 items-center gap-2 text-sm font-black">
            <PawIcon className="h-4 w-4" />
            Pets
          </h1>
          <span className="min-w-0 text-right text-xs font-mono font-extrabold text-white">
            {economy ? (
              <>
                MULTIPLIER BONUS: <span className="text-blue-600">x{formatCarePoints(economy.care_points)}</span>
              </>
            ) : (
              "Loading…"
            )}
          </span>
        </div>
        <div className="h-1 bg-brand" />
        <div className="flex items-stretch gap-1 p-1.5">
          <div role="tablist" aria-label="Pets" className="grid min-w-0 flex-1 grid-cols-4 gap-1">
            {PETS_TABS.map((tab) => {
              const selected = petsTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setPetsTab(tab.id)}
                  className={`cursor-pointer rounded-lg px-2 py-2 text-[11px] font-black ${
                    selected ? "bg-brand text-gray-900 shadow-xs" : "text-gray-600 hover:bg-gray-100"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {petsTab === "raising" && (
        <section className="overflow-hidden rounded-lg border border-gray-200 bg-white shadow-sm">
          {egg ? (
            <div className="mx-auto max-w-[19.6rem] p-3">
              <div className="overflow-hidden rounded-lg border border-gray-200">
                <HatchFilm variation={egg.variation} petNo={egg.petNo} onDone={finishEgg} />
              </div>
            </div>
          ) : economy && !raise && !hatching ? (
            <div className="mx-auto max-w-[19.6rem] p-3">
              <button
                type="button"
                disabled={busy}
                onClick={() => void hatch()}
                className="flex aspect-square w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-lg bg-brand text-gray-900 shadow-xs disabled:opacity-60"
              >
                <CrackedEggIcon className="h-28 w-28" />
                <span className="text-xs font-black">Hatch Pet</span>
              </button>
            </div>
          ) : hatching || (raise && raised) ? (
            hatching || !raise || !raised ? (
              <div className="mx-auto max-w-[19.6rem] p-3">
                <div className="aspect-square overflow-hidden rounded-lg border border-gray-200 bg-black" />
              </div>
            ) : (
              <div className="mx-auto flex max-w-[19.6rem] flex-col items-center gap-2 p-3">
                <div className="relative w-full overflow-hidden rounded-lg border border-gray-200">
                  {me.toLowerCase() === "kingdavid" && ([-1, 1] as const).map((step) => (
                    <button
                      key={step}
                      type="button"
                      disabled={busy || feeding || (step < 0 ? raise.age <= 0 : raise.age >= 11)}
                      onClick={() => void skipAge(step)}
                      className={`absolute top-[0.40625rem] z-20 flex h-3.5 w-3.5 cursor-pointer items-center justify-center rounded bg-brand-dark font-sans text-[9px] leading-none font-black text-gray-900 shadow-xs transition hover:bg-brand-hover disabled:cursor-default disabled:opacity-50 ${step < 0 ? "left-1" : "right-1"}`}
                      title={step < 0 ? "Previous age" : "Next age"}
                      aria-label={step < 0 ? "Previous age" : "Next age"}
                    >
                      {step < 0 ? "-" : "+"}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => {
                      const held = owned.get(`${raise.pet_no}-${raise.variation}`);
                      setDetail({
                        petNo: raise.pet_no,
                        variation: raise.variation,
                        age: raise.age,
                        copies: held?.copies ?? 0,
                        points: held?.points ?? 0,
                        raising: {
                          points: raise.points,
                          rebirths: raise.rebirth_count,
                          luck: raise.luck_bonus,
                          water: raise.water,
                          feed: raise.feed,
                          play: raise.play,
                          train: raise.train,
                          ready: raise.ready,
                        },
                      });
                    }}
                    className="block w-full cursor-pointer text-left"
                  >
                    <RaiseArt
                      pet={raised.pet}
                      variation={raised.variation}
                      age={levelFrom ?? careFilm?.age ?? raise.age}
                      stageAge={raise.age}
                      points={raise.points}
                      rebirths={raise.rebirth_count}
                      luck={raise.luck_bonus}
                      water={raise.water}
                      feed={raise.feed}
                      play={raise.play}
                      train={raise.train}
                      ready={raise.ready}
                      feeding={feeding}
                      careFilm={careFilm?.kind ?? "feed"}
                      levelFrom={levelFrom}
                      finaleFilm={finaleFilm}
                      ageSkip={me.toLowerCase() === "kingdavid"}
                      onFeedDone={() => {
                        if (finaleFilm || levelFrom != null) finishLevelFilm();
                        else finishCareFilm();
                      }}
                    />
                  </button>
                  {!raise.ready && (
                    <div className="border-t border-gray-200 bg-gray-50 p-1.5">
                      <div className={`grid gap-1.5 ${specialRaise ? "grid-cols-4" : "grid-cols-5"}`}>
                        {!specialRaise && (
                          <button
                            type="button"
                            disabled={busy || feeding || rehatchPrice == null}
                            aria-label={`Rehatch ${economy?.rehatch_count ?? 0}/3`}
                            onClick={(event) => {
                              if (rehatchPrice == null) return;
                              aimDebit(event.currentTarget);
                              setRehatchWarn(true);
                            }}
                            className={`grid min-h-[3.15rem] grid-rows-[0.875rem_1.25rem_0.7rem] items-center justify-items-center gap-y-0.5 overflow-hidden rounded-md border px-0.5 py-1 shadow-sm ${
                              busy || feeding || rehatchPrice == null
                                ? "cursor-default border-gray-300 bg-gray-300 text-gray-500"
                                : "cursor-pointer border-scarlet-dark bg-scarlet text-white hover:bg-scarlet-dark"
                            }`}
                          >
                            <span className="flex h-3.5 w-full items-center justify-center">
                              <RehatchBoxes used={economy?.rehatch_count ?? 0} muted={busy || feeding || rehatchPrice == null} />
                            </span>
                            <CrackedEggIcon className="h-5 w-5" />
                            <span className="h-[0.7rem] text-[8px] font-bold leading-none whitespace-nowrap">
                              {!(busy || feeding) && rehatchPrice != null ? formatMoney(rehatchPrice) : ""}
                            </span>
                          </button>
                        )}
                        {CARE_ACTIONS.map((action) => {
                          const count = raise[action];
                          const needed = petCareClicksNeeded(raise.age);
                          const done = count >= needed;
                          const clickPrice = petCarePriceCents(
                            raise.pet_no,
                            raise.variation,
                            raise.age,
                            count,
                            petRaiseClicksDone(raise.age, raise.water, raise.feed, raise.play, raise.train)
                          );
                          return (
                            <button
                              key={action}
                              type="button"
                              disabled={busy || feeding || done}
                              aria-label={`${PET_CARE_LABEL[action]} ${Math.min(count, needed)}/${needed}`}
                              onClick={(event) => void care(action, event.currentTarget)}
                              className={`grid min-h-[3.15rem] grid-rows-[0.875rem_1.25rem_0.7rem] items-center justify-items-center gap-y-0.5 overflow-hidden rounded-md border px-0.5 py-1 shadow-sm ${
                                feeding || busy || done
                                  ? "cursor-default border-gray-300 bg-gray-300 text-gray-500"
                                  : "cursor-pointer border-brand-dark bg-brand text-gray-900 hover:bg-brand-hover"
                              }`}
                            >
                              <span className="flex h-3.5 w-full items-center px-0.5">
                                <CareXpBar count={Math.min(count, needed)} total={needed} className="w-full" muted={done || feeding} />
                              </span>
                              <PetCareGlyph action={action} className="h-5 w-5" />
                              <span className="h-[0.7rem] text-[8px] font-bold leading-none whitespace-nowrap">
                                {!(busy || feeding || done) ? formatMoney(clickPrice) : ""}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                      {me.toLowerCase() === "kingdavid" && (
                        <div className={`mt-1 grid gap-1.5 ${specialRaise ? "grid-cols-4" : "grid-cols-5"}`}>
                          {!specialRaise && <span aria-hidden="true" />}
                          {CARE_ACTIONS.map((action) => (
                            <div key={action} className="flex items-center justify-center gap-1">
                              {([-1, 1] as const).map((step) => {
                                const label = `${step < 0 ? "Remove" : "Add"} ${PET_CARE_LABEL[action]} point`;
                                return (
                                  <button
                                    key={step}
                                    type="button"
                                    disabled={busy || feeding || (step < 0 ? raise[action] <= 0 : raise[action] >= petCareClicksNeeded(raise.age))}
                                    onClick={() => void skipCare(action, step)}
                                    className="flex h-3.5 w-3.5 cursor-pointer items-center justify-center rounded bg-brand-dark font-sans text-[9px] leading-none font-black text-gray-900 shadow-xs transition hover:bg-brand-hover disabled:cursor-default disabled:opacity-50"
                                    title={label}
                                    aria-label={label}
                                  >
                                    {step < 0 ? "-" : "+"}
                                  </button>
                                );
                              })}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                  {raise.ready && !feeding && (
                    <div className="border-t border-gray-200 bg-gray-50 p-1.5">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          setRebirthWarn(false);
                          setFinishOpen(true);
                        }}
                        className="w-full cursor-pointer rounded-md bg-brand px-4 py-2.5 text-sm font-black text-gray-900 shadow-xs disabled:cursor-default disabled:opacity-60"
                      >
                        {specialRaise ? "Collect" : "Collect or rebirth"}
                      </button>
                    </div>
                  )}
                </div>

                {rehatchPrice == null && !specialRaise && !raise.ready && (
                  <p className="text-center text-[11px] font-bold text-gray-500">Raise this pet fully and collect it to rehatch again.</p>
                )}
              </div>
            )
          ) : (
            <p className="px-5 py-4 text-center text-[11px] font-bold text-gray-500">Loading…</p>
          )}
        </section>
      )}

      {petsTab === "trades" && (
        <section className="overflow-hidden rounded-lg border border-gray-200 bg-white shadow-sm">
          <div role="tablist" aria-label="Pet trades" className="grid grid-cols-2 gap-1 p-1.5">
            {([
              { id: "sent", label: "Sent" },
              { id: "received", label: "Received" },
            ] as const).map((tab) => {
              const selected = tradeSide === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setTradeSide(tab.id)}
                  className={`cursor-pointer rounded-lg px-2 py-2 text-[11px] font-black ${
                    selected ? "bg-brand text-gray-900 shadow-xs" : "text-gray-600 hover:bg-gray-100"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
          {visibleTrades.length > 0 && me ? (
            <div className="grid gap-3 p-4 sm:grid-cols-2">
              {visibleTrades.map((trade) => (
                <PetTradeCard
                  key={trade.id}
                  tradeId={trade.id}
                  viewer={me}
                  sender={trade.sender}
                  recipient={trade.recipient}
                  fallbackName={trade.pet_name}
                  fallbackCents={trade.cents}
                  fallbackPetNo={trade.pet_no}
                  fallbackVariation={trade.variation}
                  onOpened={() => void loadPets()}
                />
              ))}
            </div>
          ) : (
            <p className="px-5 py-4 text-center text-[11px] font-bold text-gray-500">
              {tradeSide === "sent" ? "No sent pet trades." : "No received pet trades."}
            </p>
          )}
        </section>
      )}

      {petsTab === "collections" && (
      <section className="overflow-hidden rounded-lg border border-gray-200 bg-white shadow-sm">
        <div className="flex items-center justify-between border-b border-gray-100 px-5 py-3">
          <h2 className="text-sm font-black text-gray-900">Collections</h2>
          <span className="text-[11px] font-bold uppercase tracking-wider text-gray-400">{collected} collected</span>
        </div>
        <div className="space-y-4 p-3 sm:p-4">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={!me}
              onClick={() => setSellAsk({})}
              className="cursor-pointer rounded-lg bg-brand px-3 py-1.5 text-[11px] font-black text-gray-900 shadow-xs hover:bg-brand-hover disabled:cursor-default disabled:opacity-60"
            >
              Sell pets
            </button>
            <button
              type="button"
              disabled={!me}
              onClick={() => setTradeAsk({})}
              className="cursor-pointer rounded-lg bg-brand px-3 py-1.5 text-[11px] font-black text-gray-900 shadow-xs hover:bg-brand-hover disabled:cursor-default disabled:opacity-60"
            >
              Trade pets
            </button>
          </div>
          <CollectionDeck
            cards={deckCards}
            onOpen={(card) => setDetail({
              petNo: card.petNo,
              variation: card.variationNo,
              age: 11,
              copies: card.copies,
              points: card.points,
              collection: true,
            })}
            onReel={(card) => setReel({ petNo: card.petNo, variation: card.variationNo })}
            onSell={(card) => setSellAsk({ petNo: card.petNo, variation: card.variationNo })}
            onTrade={(card) => setTradeAsk({ petNo: card.petNo, variation: card.variationNo })}
            onDragStart={(card, x, y) => setDragCard({ id: card.id, x, y })}
            draggingId={dragCard?.id ?? null}
            dropTargetId={dropTargetId}
            dragCard={dragCard ? deckCardFromId(dragCard.id, owned) : null}
          />
          {dragCard && (() => {
            const card = deckCardFromId(dragCard.id, owned);
            if (!card) return null;
            return (
              <div className="pet-drag-card" style={{ left: dragCard.x, top: dragCard.y }}>
                <CollectionArt pet={card.pet} variation={card.variation} copies={1} points={card.points} still focus />
              </div>
            );
          })()}
        </div>
      </section>
      )}

      {petsTab === "bonus" && (
      <section className="overflow-hidden rounded-lg border border-gray-200 bg-white shadow-sm">
        <div className="flex items-center justify-between border-b border-gray-100 px-5 py-3">
          <h2 className="text-sm font-black text-gray-900">Bonus</h2>
        </div>
        <div className="space-y-4 p-3 sm:p-4">
          <div>
            <h3 className="mb-2 text-xs font-black text-gray-900">AVAILABLE MERGES</h3>
            {mergeOptions.length < 1 ? (
              <p className="text-[11px] font-bold text-gray-500">No merges available.</p>
            ) : (
              <div className="space-y-3">
                {mergeOptions.map((ask) => {
                  const cards = mergeRecipeCards(ask);
                  const result = mergeResultCard(ask);
                  const resultLook = petLook(result.petNo, result.variationNo);
                  const resultRow = owned.get(`${result.petNo}-${result.variationNo}`);
                  const key = ask.kind === "secret" ? `secret-${ask.petNo}` : ask.kind === "row" ? `row-${ask.variation}` : ask.kind;
                  return (
                    <div key={key} className="rounded-lg border border-gray-200 p-2">
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <p className="text-[11px] font-black text-gray-900">{mergeRecipeTitle(ask)}</p>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setMergeAsk(ask)}
                          className="cursor-pointer rounded-lg bg-scarlet px-3 py-1.5 text-[11px] font-black text-white shadow-xs disabled:opacity-60"
                        >
                          Pet merge
                        </button>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {cards.map((recipe) => {
                          const look = petLook(recipe.petNo, recipe.variationNo);
                          const row = owned.get(`${recipe.petNo}-${recipe.variationNo}`);
                          if (!look || !row) return null;
                          return (
                            <div key={`${recipe.petNo}-${recipe.variationNo}`} className="w-[4.75rem]">
                              <CollectionArt pet={look.pet} variation={look.variation} copies={1} points={row.copies > 0 ? row.points / row.copies : row.points} still value={false} />
                            </div>
                          );
                        })}
                        <span className="text-sm font-black text-gray-500">=</span>
                        {resultLook && (
                          <div className="w-[4.75rem]">
                            <CollectionArt pet={resultLook.pet} variation={resultLook.variation} copies={1} points={resultRow && resultRow.copies > 0 ? resultRow.points / resultRow.copies : 0} still value={false} />
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
          <div>
            <h3 className="mb-2 text-xs font-black text-gray-900">Claim bonuses</h3>
            {PETS.some((_, petIndex) => {
              const petNo = petIndex + 1;
              const complete = PETS[petIndex]?.variations.every((_, variationIndex) => (owned.get(`${petNo}-${variationIndex + 1}`)?.copies ?? 0) > 0);
              return Boolean(complete);
            }) ? (
              <div className="flex flex-wrap items-center gap-2">
                {PETS.map((pet, petIndex) => {
                  const petNo = petIndex + 1;
                  const complete = pet.variations.every((_, variationIndex) => (owned.get(`${petNo}-${variationIndex + 1}`)?.copies ?? 0) > 0);
                  const already = claimed.has(petNo);
                  if (!complete) return null;
                  if (already) {
                    return <p key={pet.id} className="text-[11px] font-bold text-gray-400">{pet.name} claimed</p>;
                  }
                  return (
                    <button
                      key={pet.id}
                      type="button"
                      disabled={busy}
                      onClick={() => void claimCollection(petNo)}
                      className="cursor-pointer rounded-lg bg-money px-3 py-1.5 text-center text-[11px] font-black text-white shadow-xs disabled:opacity-60"
                    >
                      Claim {pet.name} {formatMoney(petCollectionBonusCents(petNo))}
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="text-[11px] font-bold text-gray-500">No claim bonuses available.</p>
            )}
          </div>
        </div>
      </section>
      )}

      {detail && <PetDetailDialog pet={detail} onClose={() => setDetail(null)} />}

      {sellAsk && (
        <PetSellDialog
          petNo={sellAsk.petNo}
          variation={sellAsk.variation}
          onClose={() => setSellAsk(null)}
          onSold={(state) => applyState(state)}
        />
      )}

      {tradeAsk && me && (
        <PetTradeDialog
          viewer={me}
          petNo={tradeAsk.petNo}
          variation={tradeAsk.variation}
          onClose={() => setTradeAsk(null)}
          onSent={(recipient) => {
            setTradeAsk(null);
            setPetsTab("trades");
            setTradeSide("sent");
            setMessageTo(recipient);
            void loadPets();
          }}
        />
      )}

      {rehatchWarn && raise && raised && rehatchPrice != null && (
        <div className="fixed inset-0 z-[100001] flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden rounded-xl border border-gray-200 bg-white text-left shadow-2xl">
            <div className="flex items-center justify-between gap-3 bg-black p-4 font-bold text-white">
              <h3 className="text-base font-bold text-white">Rehatch</h3>
              <span className="ml-auto" aria-label={`${economy?.rehatch_count ?? 0} of 3 rehatches used`}>
                <RehatchBoxes used={economy?.rehatch_count ?? 0} large />
              </span>
              <button
                type="button"
                onClick={() => setRehatchWarn(false)}
                className="cursor-pointer text-lg leading-none text-gray-400 hover:text-white"
              >
                ✕
              </button>
            </div>
            <div className="h-1 bg-brand" />
            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-5">
              <div className="mx-auto w-full max-w-[16rem] overflow-hidden rounded-lg border border-gray-200">
                <RehatchArt pet={raised.pet} variation={raised.variation} age={raise.age} points={raise.points} rebirths={raise.rebirth_count} luck={raise.luck_bonus} />
              </div>
              <p className="text-xs font-medium leading-relaxed text-gray-700">
                Rehatch <span className="font-black">wipes the raise progress</span> on {raised.pet.name} and rolls a new pet. Any money multiplier bonus from this raise is lost. <span className="font-bold text-scarlet">This rehatch costs {formatMoney(rehatchPrice)}.</span> You can rehatch <span className="font-bold text-money">{rehatchLeft} more {rehatchLeft === 1 ? "time" : "times"}</span> before this pet must be raised fully and collected. A rebirth does not reset rehatch uses.
              </p>
              <button
                type="button"
                disabled={busy}
                onClick={() => void rehatch()}
                className="w-full cursor-pointer rounded bg-brand py-2 text-xs font-bold text-gray-900 shadow hover:bg-brand-hover disabled:opacity-60"
              >
                Rehatch now
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => setRehatchWarn(false)}
                className="w-full cursor-pointer rounded bg-slate-100 py-2 text-xs font-bold text-gray-800"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {finishOpen && raise && raised && (
        <div className="fixed inset-0 z-[100001] flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-sm overflow-hidden rounded-xl border border-gray-200 bg-white text-left shadow-2xl">
            <div className="flex items-center justify-between bg-black p-4 font-bold text-white">
              <h3 className="text-base font-bold text-white">{rebirthWarn ? "Rebirth warning" : specialRaise ? "Collect" : "Collect or rebirth"}</h3>
              <button
                type="button"
                onClick={() => {
                  setFinishOpen(false);
                  setRebirthWarn(false);
                }}
                className="cursor-pointer text-lg leading-none text-gray-400 hover:text-white"
              >
                ✕
              </button>
            </div>
            <div className="h-1 bg-brand" />
            <div className="space-y-3 p-5">
              {rebirthWarn ? (
                <>
                  <p className="text-xs font-medium leading-relaxed text-gray-700">
                    Rebirth {raised.pet.name} back to Hatchling. Any money multiplier bonus from your current pet raise is deducted until you re-raise your pet. BEWARE!! your pet can stay the same, get better or get worse from rebirth.
                  </p>
                  <ul className="space-y-0.5 text-[11px] font-bold text-gray-700">
                    {raised.pet.variations.map((variation, index) => (
                      <li key={variation.id} className="flex justify-between gap-3">
                        <span>{variation.name}</span>
                        <span>{petRebirthOdds(raise.pet_no, raise.variation, raise.luck_bonus)[index]}%</span>
                      </li>
                    ))}
                    {raise.variation === 5 && nextPetName(raise.pet_no) && (
                      <li className="flex justify-between gap-3">
                        <VariationBadge name={nextPetName(raise.pet_no) ?? ""} variation="Nature" />
                        <span>{petRebirthOdds(raise.pet_no, raise.variation, raise.luck_bonus)[5]}%</span>
                      </li>
                    )}
                  </ul>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void rebirth()}
                    className="w-full cursor-pointer rounded bg-brand py-2 text-xs font-bold text-gray-900 shadow hover:bg-brand-hover disabled:opacity-60"
                  >
                    Rebirth now
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setRebirthWarn(false)}
                    className="w-full cursor-pointer rounded bg-slate-100 py-2 text-xs font-bold text-gray-800"
                  >
                    Back
                  </button>
                </>
              ) : (
                <>
                  <p className="text-xs font-medium leading-relaxed text-gray-700">
                    {raised.pet.name} is now fully grown and giving {formatCarePoints(petVariationTotal(raise.pet_no, raise.variation))}x money multiplier bonus to your pending balance. Collect locks this pet and variation.{specialRaise ? "" : " BEWARE!! Rebirth keeps the same raise and rolls a new result which could be the same, better or worse."}
                  </p>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void commit()}
                    className="w-full cursor-pointer rounded bg-brand py-2 text-xs font-bold text-gray-900 shadow hover:bg-brand-hover disabled:opacity-60"
                  >
                    Collect
                  </button>
                  {!specialRaise && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setRebirthWarn(true)}
                      className="w-full cursor-pointer rounded bg-slate-100 py-2 text-xs font-bold text-gray-800"
                    >
                      Rebirth
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {mergeAsk && (
        <div className="fixed inset-0 z-[100001] flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-sm overflow-hidden rounded-xl border border-gray-200 bg-white text-left shadow-2xl">
            <div className="flex items-center justify-between bg-black p-4 font-bold text-white">
              <h3 className="text-base font-bold text-white">Pet merge</h3>
              <button
                type="button"
                onClick={() => setMergeAsk(null)}
                className="cursor-pointer text-lg leading-none text-gray-400 hover:text-white"
              >
                ✕
              </button>
            </div>
            <div className="h-1 bg-brand" />
            <div className="space-y-3 p-5">
              <p className="text-xs font-medium leading-relaxed text-gray-700">
                {mergePopupText}
              </p>
              {raisingNow && (
                <p className="text-xs font-bold leading-relaxed text-scarlet">
                  Warning: merging now will erase all current raising pet progress.
                </p>
              )}
              <button
                type="button"
                disabled={busy}
                onClick={() => void mergePets()}
                className="w-full cursor-pointer rounded bg-brand py-2 text-xs font-bold text-gray-900 shadow hover:bg-brand-hover disabled:opacity-60"
              >
                Merge now
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => setMergeAsk(null)}
                className="w-full cursor-pointer rounded bg-slate-100 py-2 text-xs font-bold text-gray-800"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {reel && (owned.get(`${reel.petNo}-${reel.variation}`)?.copies ?? 0) > 0 && (
        <PetHighlightReel petNo={reel.petNo} variation={reel.variation} onClose={() => setReel(null)} />
      )}

      {messageTo && me && <MiniMessenger viewer={me} username={messageTo} onClose={() => setMessageTo("")} />}
    </div>
  );
}
