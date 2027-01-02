"use client";

import { Multiplier } from "@/components/Multiplier";
import { use, useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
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
  petHatchChance,
  isSecretPet,
  isRowPet,
  isOpPet,
  petVariationLabel,
  type PetKind,
  type PetRaiseState,
  type PetVariation,
} from "@/lib/pets";
import { createClient } from "@/lib/supabase/client";
import { readSession } from "@/lib/authSession";
import { formatMoney } from "@/lib/money";
import { cleanTextFilterInput, startsWithText } from "@/lib/search";
import { utcStamp } from "@/lib/utc";
import { aimDebit, showDebit } from "@/lib/replyCharge";
import { armSounds, preloadEffect } from "@/lib/sfx";
import { PetFullScreenButton, PetFullScreenClose, usePetFullScreen } from "@/components/PetFullScreen";
import { PetMuteButton, followPetEffect, usePetMuted } from "@/components/PetMuteButton";
import { openCreditNotice, openSiteNotice } from "@/components/SiteNotice";
import { PET_CARE_LABEL, PetCareGlyph, type PetCareAction } from "@/components/PetCareIcon";
import { MiniMessenger } from "@/components/ReplyChat";
import { PetTradeCard } from "@/components/PetTradeCard";
import { PetTradeDialog } from "@/components/PetTradeDialog";
import { petCareSlots } from "@/lib/petCareSlots";
import { PET_CARD_HATCH, petCollectionCardFrame } from "@/lib/petCollectionMedia";
import { CollectionCard, PetCardBack, PetCollectionArt, VariationBadge, collectionCardTier } from "@/components/PetCollectionArt";
import { PetRaiseXp } from "@/components/PetRaiseDesign";
import { PetAura } from "@/components/PetAura";
import { PetCardActions } from "@/components/PetCardActions";
import { PetSellDialog } from "@/components/PetSellDialog";
import { HatchFilm } from "@/components/PetHatchFilm";
import { hasPetCareFilm, PetFeedFilm, petCareSound, petFinaleSound, petHatchSound, petLevelSound, type PetCareFilmKind } from "@/components/PetFeedFilm";
import { PetLevelFilm, preloadPetLevelFilm } from "@/components/PetLevelFilm";
import { PetDetailDialog, type PetDetailView } from "@/components/PetDetailDialog";
import { PetHighlightReel } from "@/components/PetHighlightReel";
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
  variationNo,
}: {
  pet: PetKind;
  variation: PetVariation;
  age: number;
  points: number;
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
  variationNo: number;
}) {
  const special = variation.name === "Secret" || variation.name === "Rainbow";
  const needed = petCareClicksNeeded(age);
  const levelClicks = needed * 4;
  const levelDone = ready || (stageAge ?? age) > age
    ? levelClicks
    : Math.min(water, needed) + Math.min(feed, needed) + Math.min(play, needed) + Math.min(train, needed);
  const stopFilmSound = useRef<(() => void) | null>(null);
  const muted = usePetMuted();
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
    <CollectionCard
      petNo={petNo}
      variationNo={variationNo}
      variation={variation.name}
      name={pet.name}
      age={age}
      tier={collectionCardTier(petNo, variationNo, variation.name)}
      focus
      mult={formatCarePoints(points)}
      care={ready ? undefined : { age: stageAge ?? age, counts: { water, feed, play, train } }}
    >
      <div className="pet-raise-scene">
      <div>
        <PetAura variation={variation.name} age={sceneAge} stageAge={sceneAge} petNo={petNumber(pet.id)} hidePet={feeding && filmReady} advance={advance} idleSound={!muted} />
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
                  stopFilmSound.current = followPetEffect(video, petCareSound(kind, age, petNumber(pet.id)));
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
              stopFilmSound.current = followPetEffect(video, petLevelSound(levelFrom ?? 0, petNumber(pet.id)));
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
              stopFilmSound.current = followPetEffect(video, petFinaleSound(petNumber(pet.id)));
            }}
            onDone={() => {
              stopFilmSound.current?.();
              stopFilmSound.current = null;
              onFeedDone?.();
            }}
          />
        )}
        <PetRaiseXp stage={sceneAge} count={levelDone} total={levelClicks} advance={advance} />
      </div>
        {!special && (
          <span className="pet-scene-luck absolute z-10 flex items-center gap-0.5 text-money-bright [filter:drop-shadow(0_1px_1px_#000)]">
            <ShamrockIcon className="h-4 w-4" />
            <span className="text-[10px] font-black">{luck}%</span>
          </span>
        )}
      </div>
    </CollectionCard>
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

type DeckDrop = "swap" | "before" | "after";

function moveDeckCard(order: string[], fromId: string, toId: string | null, mode: DeckDrop = "swap") {
  if (!fromId || fromId === toId) return order;
  const from = order.indexOf(fromId);
  const to = toId ? order.indexOf(toId) : -1;
  if (from < 0 || to < 0) return [...order.filter((id) => id !== fromId), fromId];
  if (mode !== "swap") {
    const rest = order.filter((id) => id !== fromId);
    rest.splice(rest.indexOf(order[to]) + (mode === "after" ? 1 : 0), 0, fromId);
    return rest;
  }
  // Dropping on another card swaps the two.
  const next = [...order];
  next[from] = order[to];
  next[to] = fromId;
  return next;
}

function writeDeckOrder(username: string, order: string[]) {
  if (typeof window === "undefined" || !username) return;
  window.localStorage.setItem(`${DECK_ORDER_KEY}:${username.toLowerCase()}`, JSON.stringify(order));
}

/** Collected cards still face down, newest first. */
function readUnseenCards(username: string): string[] {
  if (typeof window === "undefined" || !username) return [];
  try {
    const parsed = JSON.parse(window.localStorage.getItem(`${DECK_ORDER_KEY}:${username.toLowerCase()}:unseen`) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((item) => typeof item === "string") : [];
  } catch {
    return [];
  }
}

function writeUnseenCards(username: string, ids: string[]) {
  if (typeof window === "undefined" || !username) return;
  window.localStorage.setItem(`${DECK_ORDER_KEY}:${username.toLowerCase()}:unseen`, JSON.stringify(ids));
}

/** Face-down cards stay in the newest slots until they are flipped. */
function unseenFirst(order: string[], unseen: string[]) {
  if (unseen.length < 1) return order;
  const have = new Set(order);
  const hidden = new Set(unseen);
  return [...unseen.filter((id) => have.has(id)), ...order.filter((id) => !hidden.has(id))];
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

/** One of every card type, plus two spares. */
const DECK_PAGE_SIZE = PETS.length * (PET_VARIATION_COUNT + 1) + 1 + MERGE_PETS.length + 2;

const DECK_SORTS = [
  { id: "rank", label: "Variation" },
  { id: "colour", label: "Colour" },
  { id: "cost-desc", label: "Value" },
  { id: "rare-desc", label: "Rarity" },
] as const;

type DeckSort = (typeof DECK_SORTS)[number]["id"];

function deckCost(card: CollectionDeckCard) {
  return petRaiseCostCents(card.petNo, card.variationNo);
}

/** OP Brimstone is numbered before the row merge pets but ranks above them. */
function deckPetRank(petNo: number) {
  return petNo === PET_OP_NO ? PET_KING_NO - 0.5 : petNo;
}

function compareDeckRank(a: CollectionDeckCard, b: CollectionDeckCard) {
  return deckPetRank(a.petNo) - deckPetRank(b.petNo) || a.variationNo - b.variationNo;
}

const DECK_COLOURS = ["Nature", "Aqua", "Shadow", "Inferno", "Volt", "Secret", "Rainbow", "King"];

function deckColour(card: CollectionDeckCard) {
  return DECK_COLOURS.indexOf(petVariationLabel(card.variation.name));
}

/** Merge-only pets cannot hatch, so they rank above every hatchable pet. */
function deckRarityTier(card: CollectionDeckCard) {
  if (!isSpecialPet(card.petNo, card.variationNo)) return 0;
  if (isSecretPet(card.petNo, card.variationNo)) return 1;
  if (isRowPet(card.petNo, card.variationNo)) return 2;
  return isOpPet(card.petNo, card.variationNo) ? 3 : 4;
}

function compareDeckRarity(a: CollectionDeckCard, b: CollectionDeckCard) {
  const tier = deckRarityTier(a);
  return tier - deckRarityTier(b)
    || (tier === 0
      ? petHatchChance(b.petNo, b.variationNo) - petHatchChance(a.petNo, a.variationNo)
      : deckCost(a) - deckCost(b))
    || compareDeckRank(a, b);
}

function sortDeck(cards: CollectionDeckCard[], sort: DeckSort) {
  return [...cards].sort((a, b) => {
    switch (sort) {
      case "rank": return compareDeckRank(a, b);
      case "colour": return deckColour(a) - deckColour(b) || compareDeckRank(a, b);
      case "cost-desc": return deckCost(b) - deckCost(a) || compareDeckRank(b, a);
      case "rare-desc": return compareDeckRarity(b, a);
    }
  });
}

function deckCardMatches(card: CollectionDeckCard, typed: string) {
  return startsWithText(card.pet.name, typed) || startsWithText(`${card.variation.name} ${card.pet.name}`, typed);
}

/** Takes copies oldest first and returns card ids newest first, matching where new cards land. */
function acquiredDeckOrder(acquired: { pet_no: number; variation: number }[], collection: { pet_no: number; variation: number; copies: number }[]) {
  const allowed = collectionCardIds(collection);
  const keep = new Set(allowed);
  const seen = new Map<string, number>();
  const order: string[] = [];
  for (const row of acquired) {
    const key = `${row.pet_no}:${row.variation}`;
    const copy = seen.get(key) ?? 0;
    const id = deckCardId(row.pet_no, row.variation, copy);
    if (!keep.has(id)) continue;
    seen.set(key, copy + 1);
    order.push(id);
  }
  const placed = new Set(order);
  return [...allowed.filter((id) => !placed.has(id)), ...order.reverse()];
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

function mergeRecipeTitle(ask: MergeAsk, owned: boolean) {
  if (!owned && ask.kind !== "secret") return "Mystery pet";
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
    <div className="w-[12rem]" role="img" aria-label="No pets collected yet">
      <PetCardBack />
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
  unseen,
  onReveal,
}: {
  cards: CollectionDeckCard[];
  unseen: string[];
  onReveal: (id: string) => void;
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
  const [flips, setFlips] = useState<Record<string, "out" | "in">>({});

  async function reveal(id: string) {
    if (flips[id]) return;
    setFlips((current) => ({ ...current, [id]: "out" }));
    await wait(300);
    onReveal(id);
    setFlips((current) => ({ ...current, [id]: "in" }));
    await wait(500);
    setFlips((current) => {
      const rest = { ...current };
      delete rest[id];
      return rest;
    });
  }

  return (
    <div className="pet-fan-deck">
      {cards.length < 1 ? <EmptyDeckCard /> : cards.map((card, index) => {
            const focused = card.id === activeId;
            const [targetId, targetMode] = (dropTargetId ?? "").split("|");
            const targeted = Boolean(targetId === card.id && draggingId && draggingId !== card.id);
            const dropTarget = targeted && targetMode === "swap";
            const hidden = unseen.includes(card.id);
            const flip = flips[card.id];
            return (
              <div
                key={card.id}
                data-card-menu=""
                data-deck-card={hidden ? undefined : card.id}
                className={`pet-fan-card select-none [-webkit-touch-callout:none]${focused ? " is-focus" : ""}${draggingId === card.id ? " is-dragging" : ""}${dropTarget ? " is-drop-target" : ""}${flip === "out" ? " is-flipping" : flip === "in" ? " is-revealing" : ""}`}
                style={{
                  zIndex: flip ? 110 : focused ? 100 : targeted ? 90 : cards.length - index,
                }}
              >
                <button
                  type="button"
                  onPointerDown={(event) => {
                    if (hidden) {
                      dragged.current = false;
                      return;
                    }
                    event.currentTarget.setPointerCapture(event.pointerId);
                    dragFrom.current = { id: card.id, x: event.clientX, y: event.clientY };
                    dragged.current = false;
                  }}
                  onPointerMove={(event) => {
                    const start = dragFrom.current;
                    if (!start || start.id !== card.id || dragged.current) return;
                    if (Math.hypot(event.clientX - start.x, event.clientY - start.y) < 8) return;
                    dragged.current = true;
                    // Hold the pointer on the deck so the drag survives a page turn that removes this card.
                    event.currentTarget.closest(".pet-fan-deck")?.setPointerCapture(event.pointerId);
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
                    if (hidden) void reveal(card.id);
                    else if (!flip) onOpen(card);
                  }}
                  className="block w-full cursor-pointer text-left"
                  aria-label={hidden ? "Flip new pet card" : `${card.variation.name} ${card.pet.name}`}
                >
                  {hidden ? <PetCardBack /> : <CollectionArt pet={card.pet} variation={card.variation} copies={1} points={card.points} still={!focused} focus value />}
                </button>
                {!hidden && <PetCardActions onOpen={() => onOpen(card)} onReel={() => onReel(card)} onSell={() => onSell(card)} onTrade={() => onTrade(card)} />}
                {targeted && !dropTarget && <div className={`pet-drop-line is-${targetMode}`} aria-hidden="true" />}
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
  price,
}: {
  price: number;
  pet: PetKind;
  variation: PetVariation;
  age: number;
  points: number;
  rebirths: number;
  luck: number;
}) {
  const petNo = petNumber(pet.id);
  const variationNo = variationNumber(variation.id);
  const muted = usePetMuted();
  return (
    <CollectionCard
      petNo={petNo}
      variationNo={variationNo}
      variation={variation.name}
      name={pet.name}
      age={age}
      tier={collectionCardTier(petNo, variationNo, variation.name)}
      focus
      mult={formatCarePoints(points)}
      value={`-${formatMoney(price)}`}
    >
      <div className="pet-raise-scene">
        <div>
          <PetAura variation={variation.name} age={age} stageAge={age} petNo={petNo} idleSound={!muted} />
        </div>
        <span className="pet-scene-luck absolute z-10 flex items-center gap-0.5 text-money-bright [filter:drop-shadow(0_1px_1px_#000)]">
          <ShamrockIcon className="h-4 w-4" />
          <span className="text-[10px] font-black">{luck}%</span>
        </span>
        <span title="Total rehatches" className="pet-scene-rehatches absolute z-10 flex items-center gap-0.5 text-xs font-black text-white [filter:drop-shadow(0_1px_1px_#000)]">
          <CrackedEggIcon className="h-4 w-4" />
          {rebirths}
        </span>
      </div>
    </CollectionCard>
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
  const lastCareAt = useRef(0);
  const [hatching, setHatching] = useState(false);
  const [finishOpen, setFinishOpen] = useState(false);
  const [rebirthWarn, setRebirthWarn] = useState(false);
  const [raiseFull, setRaiseFull] = useState(false);
  usePetFullScreen(raiseFull, setRaiseFull);
  const [rehatchWarn, setRehatchWarn] = useState(false);
  const [mergeAsk, setMergeAsk] = useState<MergeAsk | null>(null);
  const [deckOrder, setDeckOrder] = useState<string[]>([]);
  const [unseenCards, setUnseenCards] = useState<string[]>([]);
  const [resetDeckAsk, setResetDeckAsk] = useState(false);
  const [deckSearch, setDeckSearch] = useState("");
  const [deckSort, setDeckSort] = useState<DeckSort | "">("");
  const [deckPage, setDeckPage] = useState(1);
  const deckTop = useRef<HTMLDivElement>(null);
  const deckView = useRef({ page: 1, pages: 1, ids: [] as string[] });
  const [dragTurn, setDragTurn] = useState<-1 | 0 | 1>(0);
  const [dragCard, setDragCard] = useState<{ id: string; x: number; y: number } | null>(null);
  const [dropTargetId, setDropTargetId] = useState<string | null>(null);
  const [sellAsk, setSellAsk] = useState<{ petNo?: number; variation?: number } | null>(null);
  const [tradeAsk, setTradeAsk] = useState<{ petNo?: number; variation?: number } | null>(null);
  const [messageTo, setMessageTo] = useState("");
  const [petsTab, setPetsTab] = useState<PetsTab>(query.tab);
  const [tradeSide, setTradeSide] = useState<TradeSide>(query.side);
  const [detail, setDetail] = useState<PetDetailView | null>(null);
  const [reel, setReel] = useState<{ petNo: number; variation: number } | null>(null);
  const [egg, setEgg] = useState<{ variation: string; petNo: number; variationNo: number; data: unknown } | null>(null);
  const raiseGone = Boolean(economy) && !economy?.raise && !hatching && !egg;
  if (raiseFull && raiseGone) setRaiseFull(false);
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
    const owned = new Set(collectionCardIds(economy.collection));
    const unseen = readUnseenCards(me).filter((id) => owned.has(id));
    writeUnseenCards(me, unseen);
    setUnseenCards(unseen);
    setDeckOrder((current) => {
      const stored = current.length > 0 ? current : readDeckOrder(me);
      const next = unseenFirst(sortDeckOnce(me, reconcileDeckOrder(stored, economy.collection)), unseen);
      writeDeckOrder(me, next);
      return next;
    });
  }, [economy, me]);

  useEffect(() => {
    if (!dragCard) return;
    const dragId = dragCard.id;
    const startPage = deckView.current.page;
    let x = dragCard.x;
    let y = dragCard.y;
    let turned: -1 | 0 | 1 = 0;
    let edge: -1 | 0 | 1 = 0;
    let edgeSince = 0;
    let lastTurn = 0;
    let frame = 0;
    const targetAt = (px: number, py: number) => {
      const node = document.elementFromPoint(px, py);
      let hit = node instanceof Element ? node.closest("[data-deck-card]") : null;
      const deck = !hit && node instanceof Element ? node.closest(".pet-fan-deck") : null;
      if (deck) {
        // In the gap between cards, use the nearest card.
        let best = 12;
        for (const card of deck.querySelectorAll("[data-deck-card]")) {
          const box = card.getBoundingClientRect();
          const gap = Math.hypot(Math.max(box.left - px, 0, px - box.right), Math.max(box.top - py, 0, py - box.bottom));
          if (gap <= best) {
            best = gap;
            hit = card;
          }
        }
      }
      const id = hit?.getAttribute("data-deck-card");
      if (!hit || !id || id === dragId) return null;
      // The outer quarters place the card beside this one; the middle swaps them.
      const box = hit.getBoundingClientRect();
      const along = (px - box.left) / box.width;
      const mode: DeckDrop = along < 0.25 ? "before" : along > 0.75 ? "after" : "swap";
      return `${id}|${mode}`;
    };
    const setEdge = (next: -1 | 0 | 1, now: number) => {
      if (next === edge) return;
      edge = next;
      edgeSince = now;
      setDragTurn(next);
    };
    const tick = (now: number) => {
      frame = window.requestAnimationFrame(tick);
      const deck = document.querySelector(".pet-fan-deck");
      if (!deck) return;
      const header = Math.max(0, document.querySelector(".site-header")?.getBoundingClientRect().bottom ?? 0);
      const height = window.innerHeight;
      const box = deck.getBoundingClientRect();
      const zone = Math.min(90, height * 0.12);
      const up = y < header + zone;
      const down = y > height - zone;
      const atTop = box.top >= header - 4 || window.scrollY <= 0;
      const atBottom = box.bottom <= height + 4 || window.scrollY + height >= document.documentElement.scrollHeight - 2;
      const { page, pages } = deckView.current;
      let speed = 0;
      if (up && !atTop) speed = -Math.min(24, 6 + (header + zone - y) / 4);
      else if (down && !atBottom) speed = Math.min(24, 6 + (y - (height - zone)) / 4);
      if (speed) {
        window.scrollBy({ top: speed, behavior: "instant" });
        setDropTargetId(targetAt(x, y));
      }
      const next = up && atTop && page > 1 ? -1 : down && atBottom && page < pages ? 1 : 0;
      setEdge(next, now);
      if (!next || now - edgeSince < 600 || now - lastTurn < 1200) return;
      lastTurn = now;
      turned = next;
      setEdge(0, now);
      setDropTargetId(null);
      deckView.current = { ...deckView.current, page: page + next };
      flushSync(() => setDeckPage(page + next));
      const after = document.querySelector(".pet-fan-deck")?.getBoundingClientRect();
      if (!after) return;
      const shift = next < 0 ? after.bottom - height + 16 : after.top - header - 16;
      window.scrollBy({ top: next < 0 ? Math.max(shift, after.top - header - 16) : shift, behavior: "instant" });
    };
    frame = window.requestAnimationFrame(tick);
    const move = (event: globalThis.PointerEvent) => {
      x = event.clientX;
      y = event.clientY;
      setDragCard((current) => (current ? { ...current, x: event.clientX, y: event.clientY } : current));
      setDropTargetId(targetAt(x, y));
    };
    const drop = (event: globalThis.PointerEvent) => {
      const node = document.elementFromPoint(event.clientX, event.clientY);
      const deckCard = node instanceof Element ? node.closest("[data-deck-card]") : null;
      const deck = node instanceof Element ? node.closest(".pet-fan-deck") : null;
      const { page, pages, ids } = deckView.current;
      const crossed = page !== startPage;
      const pageEnd = page * DECK_PAGE_SIZE;
      const toEnd = !deckSearch.trim() && page === pages;
      const [hitId, hitMode] = (targetAt(event.clientX, event.clientY) ?? "").split("|");
      const targetId = hitId || null;
      if (crossed || targetId || (!deckCard && deck && toEnd)) {
        setDeckSort("");
        setDeckOrder((current) => {
          let next: string[];
          if (targetId && targetId !== dragId) next = moveDeckCard(current, dragId, targetId, hitMode as DeckDrop);
          else if (crossed && turned < 0) {
            const last = ids.slice(pageEnd - DECK_PAGE_SIZE, pageEnd).filter((id) => id !== dragId).pop();
            next = current.filter((id) => id !== dragId);
            next.splice(last ? next.indexOf(last) + 1 : next.length, 0, dragId);
          } else if (crossed) {
            const first = ids[pageEnd - DECK_PAGE_SIZE];
            next = current.filter((id) => id !== dragId);
            next.splice(first ? Math.max(0, next.indexOf(first)) : next.length, 0, dragId);
          }
          else next = moveDeckCard(current, dragId, targetId);
          writeDeckOrder(me, next);
          return next;
        });
      }
      setDragCard(null);
      setDropTargetId(null);
    };
    const cancel = () => {
      setDragCard(null);
      setDropTargetId(null);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", drop);
    window.addEventListener("pointercancel", cancel);
    return () => {
      window.cancelAnimationFrame(frame);
      setDragTurn(0);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", drop);
      window.removeEventListener("pointercancel", cancel);
    };
  }, [dragCard?.id, me, deckSearch]);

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
    // The server accepts one care click per second.
    const cooldown = 1000 - (Date.now() - lastCareAt.current);
    if (cooldown > 0) await wait(cooldown);
    const { data, error } = await supabase.rpc("deez_care_pet", {
      p_action: action,
      p_timestamp_str: stamp(),
    });
    lastCareAt.current = Date.now();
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
    const next = applyState(data);
    if (step > 0 && next.raise?.ready) {
      setRebirthWarn(false);
      setFinishOpen(true);
    }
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
    const collectedRaise = economy?.raise;
    const { data, error } = await supabase.rpc("deez_commit_pet");
    setBusy(false);
    setFinishOpen(false);
    setRebirthWarn(false);
    if (error) {
      openSiteNotice("Pets", error.message);
      return;
    }
    const row = collectedRaise && normalizePetEconomy(data).collection.find(
      (item) => item.pet_no === collectedRaise.pet_no && item.variation === collectedRaise.variation
    );
    if (row && row.copies > 0) {
      const id = deckCardId(row.pet_no, row.variation, Math.floor(row.copies) - 1);
      writeUnseenCards(me, [id, ...readUnseenCards(me).filter((item) => item !== id)]);
      setDeckSearch("");
      setDeckPage(1);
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

  async function resetDeck() {
    if (busy || !economy) return;
    setBusy(true);
    const { data, error } = await supabase.rpc("deez_pet_acquired_order");
    setBusy(false);
    setResetDeckAsk(false);
    if (error) {
      openSiteNotice("Pets", "Your card order could not be reset. Please try again later.");
      return;
    }
    const next = unseenFirst(acquiredDeckOrder(Array.isArray(data) ? data : [], economy.collection), unseenCards);
    writeDeckOrder(me, next);
    setDeckOrder(next);
    setDeckSort("");
    setDeckPage(1);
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
    new Image().src = petCollectionCardFrame(state.raise.pet_no, state.raise.variation, look.variation.name);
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
    setEgg({ variation: look.variation.name, petNo: state.raise!.pet_no, variationNo: state.raise!.variation, data });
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
  const shownDeckCards = deckCards.filter((card) => deckCardMatches(card, deckSearch));
  const deckPages = Math.max(1, Math.ceil(shownDeckCards.length / DECK_PAGE_SIZE));
  const shownDeckPage = Math.min(deckPage, deckPages);
  const pageDeckCards = shownDeckCards.slice((shownDeckPage - 1) * DECK_PAGE_SIZE, shownDeckPage * DECK_PAGE_SIZE);
  useEffect(() => {
    deckView.current = { page: shownDeckPage, pages: deckPages, ids: shownDeckCards.map((card) => card.id) };
  });
  const turnDeckPage = (page: number) => {
    setDeckPage(page);
    deckTop.current?.scrollIntoView({ block: "start" });
  };
  const applyDeckSort = (sort: DeckSort) => {
    setDeckSort(sort);
    setDeckPage(1);
    const next = unseenFirst(sortDeck(deckCards, sort).map((card) => card.id), unseenCards);
    writeDeckOrder(me, next);
    setDeckOrder(next);
  };
  const mergeOptions = availableMerges(owned);
  const sentTrades = (economy?.trades ?? []).filter((trade) => trade.sender.toLowerCase() === me.toLowerCase());
  const receivedTrades = (economy?.trades ?? []).filter((trade) => trade.sender.toLowerCase() !== me.toLowerCase());
  const visibleTrades = tradeSide === "sent" ? sentTrades : receivedTrades;
  const mergePopupText = !mergeAsk
    ? ""
    : mergeAsk.kind === "op"
      ? `Merge one of every Secret pet into ${mergeResultName(owned.get(`${PET_OP_NO}-${PET_OP_VARIATION}`)?.copies ?? 0, "OP Brimstone")}. Extra Secret copies stay in collections. This merge costs ${formatMoney(petMergeCostCents(PET_OP_NO, PET_OP_VARIATION))} and starts ${mergeResultName(owned.get(`${PET_OP_NO}-${PET_OP_VARIATION}`)?.copies ?? 0, "OP Brimstone")} as a Hatchling.`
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
                MULTIPLIER BONUS: <span className="text-blue-600"><Multiplier value={formatCarePoints(economy.care_points)} /></span>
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
              <CollectionCard
                petNo={egg.petNo}
                variationNo={egg.variationNo}
                variation={egg.variation}
                name=""
                title="Egg Hatch"
                age="-"
                tier={collectionCardTier(egg.petNo, egg.variationNo, egg.variation)}
                focus
              >
                <div className="pet-raise-scene">
                  <HatchFilm variation={egg.variation} petNo={egg.petNo} onDone={finishEgg} />
                </div>
              </CollectionCard>
            </div>
          ) : economy && !raise ? (
            <div className="mx-auto max-w-[19.6rem] p-3">
              <button
                type="button"
                disabled={busy || hatching}
                onClick={() => void hatch()}
                aria-label="Hatch Pet"
                className="block w-full cursor-pointer transition hover:brightness-110 active:scale-[0.98] disabled:opacity-60"
              >
                <img src={PET_CARD_HATCH} alt="" width={614} height={819} draggable={false} className="block aspect-[3/4] h-auto w-full select-none" />
              </button>
            </div>
          ) : hatching || (raise && raised) ? (
            hatching || !raise || !raised ? (
              <div className="mx-auto max-w-[19.6rem] p-3">
                <PetCardBack />
              </div>
            ) : (
              <div className={raiseFull ? "pet-raise-full" : "mx-auto flex max-w-[24rem] flex-col items-center gap-2 p-3"}>
                <div className="flex w-full flex-col gap-2">
                  <div className="pet-fan-card pet-raise-card">
                  {me.toLowerCase() === "kingdavid" && ([-1, 1] as const).map((step) => {
                    const label = step < 0 ? (raise.age <= 0 ? "Wipe pet" : "Previous age") : (raise.age >= 11 ? "Finish pet" : "Next age");
                    return (
                    <button
                      key={step}
                      type="button"
                      disabled={busy || feeding}
                      onClick={() => void skipAge(step)}
                      className={`absolute z-30 flex h-3.5 w-3.5 cursor-pointer items-center justify-center rounded bg-brand-dark font-sans text-[9px] leading-none font-black text-gray-900 shadow-xs transition hover:bg-brand-hover disabled:cursor-default disabled:opacity-50 ${step < 0 ? "pet-age-admin is-minus" : "pet-age-admin is-plus"}`}
                      title={label}
                      aria-label={label}
                    >
                      {step < 0 ? "-" : "+"}
                    </button>
                    );
                  })}
                  <button
                    aria-label={`${raised.variation.name} ${raised.pet.name}`}
                    type="button"
                    onClick={() => {
                      if (raiseFull) return;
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
                    className={`block w-full text-left ${raiseFull ? "cursor-default" : "cursor-pointer"}`}
                  >
                    <RaiseArt
                      pet={raised.pet}
                      variation={raised.variation}
                      age={levelFrom ?? careFilm?.age ?? raise.age}
                      stageAge={raise.age}
                      points={raise.points}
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
                      variationNo={raise.variation}
                      onFeedDone={() => {
                        if (finaleFilm || levelFrom != null) finishLevelFilm();
                        else finishCareFilm();
                      }}
                    />
                  </button>
                  <PetMuteButton />
                  {!raise.ready && (
                        CARE_ACTIONS.map((action, slot) => {
                          const count = raise[action];
                          const needed = petCareClicksNeeded(raise.age);
                          const done = count >= needed;
                          return (
                            <button
                              key={action}
                              type="button"
                              disabled={busy || feeding || done}
                              aria-label={`${PET_CARE_LABEL[action]} ${Math.min(count, needed)}/${needed}`}
                              onClick={(event) => void care(action, event.currentTarget)}
                              title={PET_CARE_LABEL[action]}
                              style={petCareSlots(raise.pet_no, raise.variation, raised.variation.name)[slot]}
                              className="pet-care-slot"
                            >
                              <PetCareGlyph action={action} even />
                            </button>
                          );
                        })
                  )}
                  {raiseFull ? <PetFullScreenClose onClose={() => setRaiseFull(false)} hold={Boolean(detail) || finishOpen || rebirthWarn || rehatchWarn} /> : <PetFullScreenButton onOpen={() => setRaiseFull(true)} />}
                      {!raise.ready && me.toLowerCase() === "kingdavid" && (
                        <div className="pet-care-admin">
                          {CARE_ACTIONS.map((action, slot) => {
                            const { left, width, top, height } = petCareSlots(raise.pet_no, raise.variation, raised.variation.name)[slot];
                            return (
                            <div key={action} style={{ left, width, top: `calc(${top} + ${height} + 1px)` }} className="absolute flex items-center justify-center gap-1">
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
                            );
                          })}
                        </div>
                      )}
                  </div>
                  {!raiseFull && !raise.ready && !specialRaise && (
                    <div className="rounded-lg border border-gray-200 bg-gray-50 p-1.5">
                        {!specialRaise && (
                          <button
                            type="button"
                            disabled={busy || feeding || rehatchPrice == null}
                            aria-label={`Rehatch ${economy?.rehatch_count ?? 0}/3, ${raise.rebirth_count} rehatches`}
                            onClick={(event) => {
                              if (rehatchPrice == null) return;
                              aimDebit(event.currentTarget);
                              setRehatchWarn(true);
                            }}
                            className={`grid w-full grid-cols-[1fr_auto_1fr] items-center gap-2 overflow-hidden rounded-md border px-3 py-2 text-xs leading-none whitespace-nowrap shadow-sm ${
                              busy || feeding || rehatchPrice == null
                                ? "cursor-default border-gray-300 bg-gray-300 text-gray-500"
                                : "cursor-pointer border-scarlet-dark bg-scarlet text-white hover:bg-scarlet-dark"
                            }`}
                          >
                            <span className="flex items-center gap-2 justify-self-start font-bold tabular-nums">
                              <span title="Total rehatches">{raise.rebirth_count}</span>
                              <RehatchBoxes used={economy?.rehatch_count ?? 0} muted={busy || feeding || rehatchPrice == null} />
                            </span>
                            <span className="flex items-center gap-1">
                              <CrackedEggIcon className="h-5 w-5" />
                              <span className="font-black">Rehatch</span>
                            </span>
                            <span className="flex items-center gap-2 justify-self-end font-bold">
                              {rehatchPrice != null && <span className="tabular-nums">-{formatMoney(rehatchPrice)}</span>}
                            </span>
                          </button>
                        )}
                    </div>
                  )}
                  {raise.ready && !feeding && (
                    <div>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          setRebirthWarn(false);
                          setFinishOpen(true);
                        }}
                        className="w-full cursor-pointer rounded-md bg-brand px-4 py-2.5 text-sm font-black text-gray-900 shadow-xs disabled:cursor-default disabled:opacity-60"
                      >
                        {specialRaise ? "Collect" : "Collect or rehatch"}
                      </button>
                    </div>
                  )}
                </div>

                {!raiseFull && rehatchPrice == null && !specialRaise && !raise.ready && (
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
                  wide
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
          {deckCards.length > 0 && (
            <div ref={deckTop} className="flex scroll-mt-28 items-center gap-2">
              <input
                type="search"
                aria-label="Search pets"
                placeholder="Search pets"
                value={deckSearch}
                onChange={(event) => {
                  setDeckSearch(cleanTextFilterInput(event.target.value));
                  setDeckPage(1);
                }}
                onKeyDown={(event) => {
                  if (event.key === "Escape") {
                    setDeckSearch("");
                    setDeckPage(1);
                  }
                }}
                className="h-8 w-full min-w-0 flex-1 rounded-lg border border-gray-300 px-2.5 text-sm text-black focus:border-brand focus:outline-none sm:max-w-[14rem]"
              />
              <select
                aria-label="Sort pets"
                value={deckSort}
                onChange={(event) => applyDeckSort(event.target.value as DeckSort)}
                className="h-8 shrink-0 cursor-pointer rounded-lg bg-gray-100 px-1.5 text-[11px] font-black text-gray-700 hover:bg-gray-200 sm:px-2.5"
              >
                <option value="" disabled hidden>Sort by</option>
                {DECK_SORTS.map((sort) => <option key={sort.id} value={sort.id}>{sort.label}</option>)}
              </select>
              <button
                type="button"
                disabled={!me || busy}
                onClick={() => setResetDeckAsk(true)}
                className="shrink-0 cursor-pointer whitespace-nowrap py-1.5 text-[11px] font-black text-scarlet hover:underline disabled:cursor-default disabled:opacity-60 sm:px-1.5"
              >
                Reset order
              </button>
            </div>
          )}
          {deckCards.length > 0 && shownDeckCards.length < 1 ? (
            <p className="py-6 text-center text-xs font-bold text-gray-500">No pets match your search.</p>
          ) : (
          <CollectionDeck
            cards={pageDeckCards}
            unseen={unseenCards}
            onReveal={(id) => {
              const next = readUnseenCards(me).filter((item) => item !== id);
              writeUnseenCards(me, next);
              setUnseenCards(next);
            }}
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
          )}
          {deckPages > 1 && (
            <nav aria-label="Collection pages" className="flex items-center justify-between gap-2 border-t border-gray-200 pt-3 text-xs text-gray-600">
              <span>
                Page <strong>{shownDeckPage}</strong> of <strong>{deckPages}</strong>
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => turnDeckPage(shownDeckPage - 1)}
                  disabled={shownDeckPage === 1}
                  className="cursor-pointer rounded border border-gray-300 bg-white px-3 py-1.5 font-semibold transition hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Previous
                </button>
                <button
                  type="button"
                  onClick={() => turnDeckPage(shownDeckPage + 1)}
                  disabled={shownDeckPage === deckPages}
                  className="cursor-pointer rounded border border-gray-300 bg-white px-3 py-1.5 font-semibold transition hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </nav>
          )}
          {dragCard && dragTurn !== 0 && (
            <div
              role="status"
              className="pointer-events-none fixed left-1/2 z-[100003] -translate-x-1/2 rounded-lg bg-black px-3 py-1.5 text-xs font-black text-white shadow-lg"
              style={dragTurn < 0 ? { top: "calc(var(--nav-h, 5rem) + 0.5rem)" } : { bottom: "1rem" }}
            >
              {dragTurn < 0 ? `Going to page ${shownDeckPage - 1}` : `Going to page ${shownDeckPage + 1}`}
            </div>
          )}
          {dragCard && (() => {
            const card = deckCardFromId(dragCard.id, owned);
            if (!card) return null;
            return (
              <div className="pet-drag-card" style={{ left: dragCard.x, top: dragCard.y, opacity: dropTargetId && !dropTargetId.endsWith("|swap") ? 0.4 : undefined }}>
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
                        <p className="text-[11px] font-black text-gray-900">{mergeRecipeTitle(ask, (resultRow?.copies ?? 0) > 0)}</p>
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
                            <CollectionArt pet={resultLook.pet} variation={resultLook.variation} copies={ask.kind === "secret" ? 1 : resultRow?.copies ?? 0} points={resultRow && resultRow.copies > 0 ? resultRow.points / resultRow.copies : 0} still value={false} />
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

      {detail && (
        <PetDetailDialog
          pet={detail}
          onClose={() => setDetail(null)}
          actions={detail.collection && (
            <PetCardActions
              onReel={() => { setDetail(null); setReel({ petNo: detail.petNo, variation: detail.variation }); }}
              onSell={() => { setDetail(null); setSellAsk({ petNo: detail.petNo, variation: detail.variation }); }}
              onTrade={() => { setDetail(null); setTradeAsk({ petNo: detail.petNo, variation: detail.variation }); }}
            />
          )}
        />
      )}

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

      {resetDeckAsk && (
        <div className="fixed inset-0 z-[100001] flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div role="dialog" aria-modal="true" aria-label="Reset order" className="w-full max-w-sm overflow-hidden rounded-xl border border-gray-200 bg-white text-left shadow-2xl">
            <div className="flex items-center justify-between bg-black p-4 font-bold text-white">
              <h3 className="text-base font-bold text-white">Reset order</h3>
              <button type="button" aria-label="Close" onClick={() => setResetDeckAsk(false)} className="cursor-pointer text-lg leading-none text-gray-400 hover:text-white">
                ✕
              </button>
            </div>
            <div className="h-1 bg-brand" />
            <div className="space-y-3 p-5">
              <p className="text-xs font-medium leading-relaxed text-gray-700">
                This replaces your current order and puts your pets back in the order you got them, newest first.
              </p>
              <button type="button" disabled={busy} onClick={() => void resetDeck()} className="w-full cursor-pointer rounded bg-brand py-2 text-xs font-bold text-gray-900 shadow hover:bg-brand-hover disabled:opacity-60">
                Reset now
              </button>
              <button type="button" disabled={busy} onClick={() => setResetDeckAsk(false)} className="w-full cursor-pointer rounded bg-slate-100 py-2 text-xs font-bold text-gray-800">
                Cancel
              </button>
            </div>
          </div>
        </div>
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
              <div className="mx-auto w-full max-w-[18rem]">
                <RehatchArt price={rehatchPrice} pet={raised.pet} variation={raised.variation} age={raise.age} points={raise.points} rebirths={raise.rebirth_count} luck={raise.luck_bonus} />
              </div>
              <p className="text-xs font-medium leading-relaxed text-gray-700">
                Rehatch <span className="font-black">wipes the raise progress</span> on {raised.pet.name} and rolls a new pet. Any money multiplier bonus from this raise is lost. <span className="font-bold text-scarlet">This rehatch costs {formatMoney(rehatchPrice)}.</span> You can rehatch <span className="font-bold text-money">{rehatchLeft} more {rehatchLeft === 1 ? "time" : "times"}</span> before this pet must be raised fully and collected. Rehatching a fully grown pet does not reset paid rehatch uses.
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
              <h3 className="text-base font-bold text-white">{rebirthWarn ? "Rehatch warning" : specialRaise ? "Collect" : "Collect or rehatch"}</h3>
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
                    Rehatch {raised.pet.name} back to Hatchling. Any money multiplier bonus from your current pet raise is deducted until you re-raise your pet. BEWARE!! your pet can stay the same, get better or get worse from rehatching.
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
                    Rehatch now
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
                    {raised.pet.name} is now fully grown and giving <Multiplier value={formatCarePoints(petVariationTotal(raise.pet_no, raise.variation))} /> money multiplier bonus to your pending balance. Collect locks this pet and variation.{specialRaise ? "" : " BEWARE!! Rehatch keeps the same raise and rolls a new result which could be the same, better or worse."}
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
                      Rehatch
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
