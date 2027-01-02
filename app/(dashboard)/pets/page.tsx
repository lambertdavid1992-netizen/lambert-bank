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
  formatCarePoints,
  isSpecialPet,
  nextPetName,
  normalizePetEconomy,
  petLostBonuses,
  petTrainCostCents,
  petCarePriceCents,
  petLook,
  petNumber,
  petRebirthOdds,
  petRehatchPriceCents,
  variationNumber,
  publishPetEconomy,
  type CareActionId,
  type PetEconomyState,
  petShownVariation,
  petFullName,
  petShownText,
  type PetKind,
  type PetRaiseState,
  type PetVariation,
} from "@/lib/pets";
import { createClient } from "@/lib/supabase/client";
import { readSession } from "@/lib/authSession";
import { formatMoney } from "@/lib/money";
import { formatPetValue, petGrownSince, petKindCode, petRaiseWorth, type PetCard, type PetMergeSlot } from "@/lib/petGrowth";
import { readPetCards, syncPetClock, useLiveCards, usePetClock } from "@/lib/petCards";
import { usePetDeck, type DeckDrop } from "@/lib/petDeck";
import { PetMergePicker } from "@/components/PetWorth";
import { cleanTextFilterInput } from "@/lib/search";
import { utcStamp } from "@/lib/utc";
import { aimDebit, showDebit } from "@/lib/replyCharge";
import { armSounds, preloadEffect } from "@/lib/sfx";
import { PetFullScreenButton, PetFullScreenClose, usePetFullScreen, enterDetailFullScreen, useDetailFullScreen } from "@/components/PetFullScreen";
import { PetMuteButton, followPetEffect, usePetMuted } from "@/components/PetMuteButton";
import { openCreditNotice, openSiteNotice as showSiteNotice } from "@/components/SiteNotice";
import { PET_CARE_LABEL, PetCareGlyph, type PetCareAction } from "@/components/PetCareIcon";
import { MiniMessenger } from "@/components/ReplyChat";
import { PetTradeCard } from "@/components/PetTradeCard";
import { PetTradeDialog } from "@/components/PetTradeDialog";
import { petCareSlots } from "@/lib/petCareSlots";
import { PET_CARD_HATCH, petCollectionCardFrame } from "@/lib/petCollectionMedia";
import { PetBonusBoard } from "@/components/PetBonusBoard";
import { PetBonusWarning } from "@/components/PetBonusWarning";
import { PetBadge } from "@/components/PetBadge";
import { BonusCelebration } from "@/components/GiftOpen";
import { allMerges, mergeRecipeCards, mergeResultCard, petBadgeCounts, petBonusById, type MergeAsk } from "@/lib/petMerges";
import { finishPetSalePayout, holdPetSalePayout } from "@/lib/moneySounds";
import { CollectionCard, PetCardBack, PetCollectionArt, VariationBadge, collectionCardTier } from "@/components/PetCollectionArt";
import { PetTitleName } from "@/components/PetNickname";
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
import { petFilmIsPhone } from "@/lib/petFilm";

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
  { id: "merges", label: "Merges" },
  { id: "bonuses", label: "Bonuses" },
  { id: "trades", label: "Trades" },
] as const;

type PetsTab = (typeof PETS_TABS)[number]["id"];
type TradeSide = "sent" | "received";

function petsQuery(search: { tab?: string | string[]; side?: string | string[] }) {
  const tabValue = Array.isArray(search.tab) ? search.tab[0] : search.tab;
  const sideValue = Array.isArray(search.side) ? search.side[0] : search.side;
  const tab: PetsTab = tabValue === "bonus" ? "merges" : PETS_TABS.find((item) => item.id === tabValue)?.id ?? "raising";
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
  cents,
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
  cents: number;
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
      value={ready ? formatPetValue(cents) : undefined}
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

function openSiteNotice(title: string, message: string) {
  showSiteNotice(title, petShownText(message));
}

function CollectionArt({
  pet,
  variation,
  copies,
  points,
  cents,
  still = false,
  focus = false,
  value = true,
  nickname,
  shortTitle = false,
}: {
  cents?: number;
  nickname?: string;
  shortTitle?: boolean;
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
    return <PetCollectionArt petNo={petNumber(pet.id)} variation={variationNumber(variation.id)} copies={copies} points={points} cents={cents} menu still={still} focus={focus} value={value} nickname={nickname} shortTitle={shortTitle} />;
  }
  return (
    <CollectionCard petNo={petNumber(pet.id)} variationNo={variationNumber(variation.id)} variation={variation.name} name="" tier="common">
      <span className="text-[max(2.25rem,40cqw)] font-black leading-none text-slate-200">?</span>
    </CollectionCard>
  );
}

type CollectionDeckCard = {
  id: string;
  pet: PetKind;
  variation: PetVariation;
  petNo: number;
  variationNo: number;
  copies: number;
  points: number;
  card: number;
  copy: PetCard;
  nickname: string;
};

const NO_CARDS: PetCard[] = [];

function deckCard(copy: PetCard): CollectionDeckCard | null {
  const look = petLook(copy.petNo, copy.variation);
  if (!look) return null;
  return { id: String(copy.id), pet: look.pet, variation: look.variation, petNo: copy.petNo, variationNo: copy.variation, copies: 1, points: copy.points, card: copy.id, copy, nickname: copy.nickname };
}

const DECK_SORTS = [
  { id: "rank", label: "Variation" },
  { id: "colour", label: "Colour" },
  { id: "cost-desc", label: "Value" },
  { id: "rare-desc", label: "Rarity" },
] as const;

type DeckSort = (typeof DECK_SORTS)[number]["id"];

function deckCost(card: CollectionDeckCard) {
  return card.copy.cents;
}

function mergeRecipeTitle(ask: MergeAsk, owned: boolean) {
  if (!owned) return { secret: "Ultimate pet", row: "Mystery pet", op: "OP pet", king: "Royal pet" }[ask.kind];
  if (ask.kind === "secret") return `Ultimate ${PETS[ask.petNo - 1]?.name ?? "Pet"}`;
  if (ask.kind === "row") return `Mystery ${MERGE_PETS[ask.variation - 1]?.name ?? "pet"}`;
  if (ask.kind === "op") return "OP Brimstone";
  return "King David";
}

function mergeKey(ask: MergeAsk) {
  return ask.kind === "secret" ? `secret-${ask.petNo}` : ask.kind === "row" ? `row-${ask.variation}` : ask.kind;
}

const MERGE_GROUPS: Record<MergeAsk["kind"], string> = { secret: "Ultimate pets", row: "Mystery pets", op: "Supreme pets", king: "Supreme pets" };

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
                    dragged.current = false;
                    dragFrom.current = null;
                    // Reordering is for a mouse on a computer, so touch swipes only scroll the page.
                    if (hidden || event.pointerType !== "mouse" || event.button !== 0 || petFilmIsPhone()) return;
                    event.currentTarget.setPointerCapture(event.pointerId);
                    dragFrom.current = { id: card.id, x: event.clientX, y: event.clientY };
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
                  aria-label={hidden ? "Flip new pet card" : card.nickname || petFullName(petShownVariation(card.petNo, card.variation.name), card.pet.name)}
                >
                  {hidden ? <PetCardBack /> : <CollectionArt pet={card.pet} variation={card.variation} copies={1} points={card.points} cents={deckCost(card)} nickname={card.nickname} shortTitle still={!focused} focus value />}
                </button>
                {!hidden && <PetCardActions onOpen={() => onOpen(card)} onReel={() => onReel(card)} onSell={() => onSell(card)} onTrade={() => onTrade(card)} />}
                {targeted && !dropTarget && <div className={`pet-drop-line is-${targetMode}`} aria-hidden="true" />}
                {dropTarget && dragCard && (
                  <div className="pet-drop-preview" aria-hidden="true">
                    <CollectionArt pet={dragCard.pet} variation={dragCard.variation} copies={1} points={dragCard.points} cents={deckCost(dragCard)} nickname={dragCard.nickname} shortTitle still />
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
  nickname,
  shortTitle = false,
}: {
  cents?: number;
  nickname?: string;
  shortTitle?: boolean;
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
      nickname={nickname}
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
  const [hatchFlip, setHatchFlip] = useState(false);
  const [finishOpen, setFinishOpen] = useState(false);
  const [rebirthWarn, setRebirthWarn] = useState(false);
  const [raiseFull, setRaiseFull] = useState(false);
  usePetFullScreen(raiseFull, setRaiseFull);
  const [rehatchWarn, setRehatchWarn] = useState(false);
  const [mergeAsk, setMergeAsk] = useState<MergeAsk | null>(null);
  const [mergePicks, setMergePicks] = useState<Record<number, PetCard>>({});
  const [mergeDefaults, setMergeDefaults] = useState<{ ask: MergeAsk; cards: PetCard[] } | null>(null);
  const [celebration, setCelebration] = useState<{ id: number; title: string; cents: number } | null>(null);
  const [resetDeckAsk, setResetDeckAsk] = useState(false);
  const [deckSort, setDeckSort] = useState<DeckSort | "">("");
  const deckTop = useRef<HTMLDivElement>(null);
  const deckView = useRef<{ page: number; pages: number; ids: string[]; deck: ReturnType<typeof usePetDeck> | null }>({ page: 1, pages: 1, ids: [], deck: null });
  const [dragTurn, setDragTurn] = useState<-1 | 0 | 1>(0);
  const [dragCard, setDragCard] = useState<{ id: string; card: CollectionDeckCard; x: number; y: number } | null>(null);
  const [dropTargetId, setDropTargetId] = useState<string | null>(null);
  const [sellAsk, setSellAsk] = useState<{ petNo?: number; variation?: number; card?: number } | null>(null);
  const [tradeAsk, setTradeAsk] = useState<{ petNo?: number; variation?: number; card?: number } | null>(null);
  const [messageTo, setMessageTo] = useState("");
  const [petsTab, setPetsTab] = useState<PetsTab>(query.tab);
  const [tradeSide, setTradeSide] = useState<TradeSide>(query.side);
  const [detail, setDetail] = useState<PetDetailView | null>(null);
  useDetailFullScreen(Boolean(detail || sellAsk || tradeAsk), () => {
    setDetail(null);
    setSellAsk(null);
    setTradeAsk(null);
  });
  const [reel, setReel] = useState<{ petNo: number; variation: number } | null>(null);
  const [egg, setEgg] = useState<{ variation: string; petNo: number; variationNo: number; data: unknown; flip?: boolean; name: string; points: number; nickname: string } | null>(null);
  const deck = usePetDeck(supabase, economy?.collection, petsTab === "collections", (message) => openSiteNotice("Pets", message));
  const petNow = usePetClock();
  const mergeCards = useLiveCards(mergeDefaults?.cards ?? NO_CARDS);
  const [mergeUnlocks, setMergeUnlocks] = useState<Set<string>>(() => new Set());
  const raiseGone = Boolean(economy) && !economy?.raise && !hatching && !egg;
  if (raiseFull && raiseGone) setRaiseFull(false);
  const eggRef = useRef(egg);
  const eggOpen = useRef(false);
  eggRef.current = egg;

  function applyState(value: unknown) {
    const next = normalizePetEconomy(value);
    syncPetClock(next.now);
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
    deck.reload();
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
    if (!economy || (petsTab !== "merges" && petsTab !== "bonuses")) return;
    let alive = true;
    void supabase.rpc("deez_pet_merge_unlocks").then(({ data, error }) => {
      if (!alive || error || !Array.isArray(data)) return;
      setMergeUnlocks(new Set((data as { pet_no: number; variation: number }[]).map((row) => `${row.pet_no}-${row.variation}`)));
    });
    return () => { alive = false; };
  }, [economy, petsTab]);

  useEffect(() => {
    if (!mergeAsk) return;
    let alive = true;
    const result = mergeResultCard(mergeAsk);
    void supabase.rpc("deez_pet_merge_defaults", { p_pet_no: result.petNo, p_variation: result.variationNo }).then(({ data, error }) => {
      if (!alive) return;
      if (error) {
        openSiteNotice("Pets", error.message);
        setMergeAsk(null);
        return;
      }
      setMergeDefaults({ ask: mergeAsk, cards: readPetCards(data).cards });
    });
    return () => { alive = false; };
  }, [mergeAsk, supabase]);

  useEffect(() => {
    if (!dragCard) return;
    const dragId = dragCard.id;
    const dragged = dragCard.card.copy;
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
      flushSync(() => deckView.current.deck?.turn(page + next));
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
      const { page, pages, ids, deck: live } = deckView.current;
      const crossed = page !== startPage;
      const toEnd = !live?.searching && page === pages;
      const [hitId, hitMode] = (targetAt(event.clientX, event.clientY) ?? "").split("|");
      const targetId = hitId || null;
      if (live && (crossed || targetId || (!deckCard && deck && toEnd))) {
        setDeckSort("");
        const others = ids.filter((id) => id !== dragId);
        if (targetId && targetId !== dragId) live.move(dragged, Number(targetId), hitMode as DeckDrop);
        else if (crossed && others.length) {
          if (turned < 0) live.move(dragged, Number(others[others.length - 1]), "after");
          else live.move(dragged, Number(others[0]), "before");
        } else if (!crossed) live.move(dragged, null, "end");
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
  }, [dragCard?.id]);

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
    const { data, error } = await supabase.rpc("deez_hatch_pet");
    if (!error) {
      warmEggFilm(data);
      // Turn the hatch card away only once the egg is ready, so it never waits edge-on.
      setHatchFlip(true);
      await wait(300);
    }
    setHatchFlip(false);
    setBusy(false);
    setHatching(false);
    if (error) {
      openSiteNotice("Pets", error.message);
      return;
    }
    showEgg(data, true);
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

  async function namePet(name: string) {
    const { data, error } = await supabase.rpc("deez_name_pet", { p_name: name });
    if (error) return error.message || "That name could not be saved.";
    applyState(data);
    return "";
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
    deck.setSearch("");
    deck.reload();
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
      openSiteNotice("Pets", error.message);
      return;
    }
    armSounds();
    showEgg(data);
  }

  async function claimCollection(ids: number[]) {
    if (busy || !ids.length) return;
    setBusy(true);
    armSounds();
    holdPetSalePayout();
    let cents = 0;
    const got: string[] = [];
    let failure = "";
    for (const id of ids) {
      const { data, error } = await supabase.rpc("deez_claim_pet_collection", {
        p_pet_no: id,
        p_timestamp_str: stamp(),
      });
      if (error) {
        failure = error.message;
        break;
      }
      const bonus = petBonusById(id);
      cents += bonus?.cents ?? 0;
      got.push(bonus?.name ?? "Collection");
      applyState(data);
    }
    finishPetSalePayout(cents);
    setBusy(false);
    if (got.length) setCelebration({ id: Date.now(), title: got.length > 1 ? `${got.length} bonuses` : got[0], cents });
    if (failure) openSiteNotice("Pets", failure);
  }

  async function mergePets() {
    if (busy || !mergeResult || !mergeSlots.length) return;
    setBusy(true);
    const { data, error } = await supabase.rpc("deez_merge_pet_cards", {
      p_pet_no: mergeResult.petNo,
      p_variation: mergeResult.variationNo,
      p_cards: mergeSlots.map((slot) => slot.chosen.id),
    });
    setBusy(false);
    setMergeAsk(null);
    if (error) {
      openSiteNotice("Pets", error.message);
      return;
    }
    armSounds();
    showEgg(data);
  }

  async function resetDeck() {
    if (busy || !economy) return;
    setBusy(true);
    await deck.sort("reset");
    setBusy(false);
    setResetDeckAsk(false);
    setDeckSort("");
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

  function showEgg(data: unknown, flip = false) {
    const state = normalizePetEconomy(data);
    const look = state.raise ? petLook(state.raise.pet_no, state.raise.variation) : null;
    if (!look) {
      applyState(data);
      return;
    }
    warmEggFilm(data);
    eggOpen.current = true;
    setPetsTab("raising");
    setEgg({ variation: look.variation.name, petNo: state.raise!.pet_no, variationNo: state.raise!.variation, data, flip, name: look.pet.name, points: state.raise!.points, nickname: state.raise!.nickname ?? "" });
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
  const raiseTitle = raise && raised ? petFullName(petShownVariation(raise.pet_no, raised.variation.name), raised.pet.name) : "";
  const raiseName = raise?.nickname || raiseTitle;
  const specialRaise = Boolean(raise && isSpecialPet(raise.pet_no, raise.variation));
  const rehatchPrice = specialRaise ? null : petRehatchPriceCents(economy?.rehatch_count ?? 0);
  const rehatchLeft = Math.max(0, 3 - (economy?.rehatch_count ?? 0));
  const raisingNow = Boolean(raise);
  const pageDeckCards = deck.cards.map(deckCard).filter((card): card is CollectionDeckCard => Boolean(card));
  const unseenCards = pageDeckCards.filter((card) => card.copy.unseen).map((card) => card.id);
  const deckPages = deck.pages;
  const shownDeckPage = deck.page;
  useEffect(() => {
    deckView.current = { page: shownDeckPage, pages: deckPages, ids: pageDeckCards.map((card) => card.id), deck };
  });
  const turnDeckPage = (page: number) => {
    deck.turn(page);
    deckTop.current?.scrollIntoView({ block: "start" });
  };
  const applyDeckSort = (sort: DeckSort) => {
    setDeckSort(sort);
    void deck.sort(sort);
  };
  const liveCarePoints = economy ? economy.care_points + petGrownSince(economy.growth_rate, economy.now, economy.now ? petNow : 0) : 0;
  const mergeAsks = allMerges();
  const unlocked = new Set(mergeUnlocks);
  for (const [key, row] of owned) if (row.copies > 0) unlocked.add(key);
  if (economy?.raise) unlocked.add(`${economy.raise.pet_no}-${economy.raise.variation}`);
  const mergeKnown = (key: string) => (unlocked.has(key) ? 1 : 0);
  const mergeRecipes = mergeAsks.map((ask) => {
    const result = mergeResultCard(ask);
    const known = mergeKnown(`${result.petNo}-${result.variationNo}`) > 0;
    const cards = mergeRecipeCards(ask);
    const have = cards.filter((card) => (owned.get(`${card.petNo}-${card.variationNo}`)?.copies ?? 0) > 0).length;
    // Every card frame's name bar ends within the top 15% of the card. OP's name is readable from the first card.
    const named = known || (ask.kind === "op" ? have > 0 : cards.length > 0 && have / cards.length >= 0.15);
    return { key: mergeKey(ask), group: MERGE_GROUPS[ask.kind], title: mergeRecipeTitle(ask, named), cards, result, hidden: !known };
  });
  const sentTrades = (economy?.trades ?? []).filter((trade) => trade.sender.toLowerCase() === me.toLowerCase());
  const receivedTrades = (economy?.trades ?? []).filter((trade) => trade.sender.toLowerCase() !== me.toLowerCase());
  const badges = petBadgeCounts(economy, me);
  const visibleTrades = tradeSide === "sent" ? sentTrades : receivedTrades;
  const lostBonuses = mergeAsk && economy ? petLostBonuses(economy.collection, economy.claimed, mergeRecipeCards(mergeAsk).map((card) => ({ pet_no: card.petNo, variation: card.variationNo, copies: 1 }))) : [];
  const mergeResult = mergeAsk ? mergeResultCard(mergeAsk) : null;
  const mergeSlots: PetMergeSlot[] = mergeAsk && mergeDefaults?.ask === mergeAsk && mergeCards.length === mergeRecipeCards(mergeAsk).length
    ? mergeCards.map((card) => {
        const key = petKindCode(card.petNo, card.variation);
        return { key, copies: owned.get(`${card.petNo}-${card.variation}`)?.copies ?? 0, chosen: mergePicks[key] ?? card };
      })
    : [];
  // The popup only opens with every card in hand, so the result's name is always revealed by then.
  const mergePopupText = (() => {
    if (!mergeAsk) return "";
    const result = mergeResultCard(mergeAsk);
    const name = mergeRecipeTitle(mergeAsk, true);
    const from = mergeAsk.kind === "op" ? "one of each Ultimate pet"
      : mergeAsk.kind === "king" ? "one of each Mystery pet"
      : mergeAsk.kind === "row" ? `one of each ${["Nature", "Aqua", "Shadow", "Inferno", "Volt"][mergeAsk.variation - 1] ?? "variation"} pet`
      : `one of each ${PETS[mergeAsk.petNo - 1]?.name ?? "pet"} variation`;
    return `Merge ${from} into ${name}. Extra copies stay in your collection. Merging is free and keeps all growth. ${name} starts earning as a Hatchling and costs ${formatMoney(petTrainCostCents(result.petNo, result.variationNo))} to fully raise.`;
  })();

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
                MULTIPLIER BONUS: <span className="text-blue-600"><Multiplier value={formatCarePoints(liveCarePoints)} /></span>
              </>
            ) : (
              "Loading…"
            )}
          </span>
        </div>
        <div className="h-1 bg-brand" />
        <div className="flex items-stretch gap-1 p-1.5">
          <div role="tablist" aria-label="Pets" className="grid min-w-0 flex-1 grid-cols-5 gap-0.5 sm:gap-1">
            {PETS_TABS.map((tab) => {
              const selected = petsTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setPetsTab(tab.id)}
                  className={`relative flex min-w-0 cursor-pointer items-center justify-center gap-1.5 rounded-lg px-0.5 py-2 text-[10px] font-black sm:px-2 sm:text-[11px] ${
                    selected ? "bg-brand text-gray-900 shadow-xs" : "text-gray-600 hover:bg-gray-100"
                  }`}
                >
                  {tab.label}
                  <PetBadge count={tab.id === "merges" || tab.id === "bonuses" || tab.id === "trades" ? badges[tab.id] : 0} className="max-sm:absolute max-sm:-right-0.5 max-sm:-top-1" />
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {petsTab === "raising" && (
        <section className="overflow-hidden rounded-lg border border-gray-200 bg-white shadow-sm">
          {egg ? (
            <div key="egg" className={`mx-auto max-w-[19.6rem] p-3${egg.flip ? " pet-hatch-flip-in" : ""}`}>
              <CollectionCard
                petNo={egg.petNo}
                variationNo={egg.variationNo}
                variation={egg.variation}
                name=""
                title={`${petFullName(petShownVariation(egg.petNo, egg.variation), egg.name)}`}
                age={0}
                nickname={egg.nickname}
                tier={collectionCardTier(egg.petNo, egg.variationNo, egg.variation)}
                focus
                mult={formatCarePoints(egg.points)}
              >
                <div className="pet-raise-scene">
                  <HatchFilm variation={egg.variation} petNo={egg.petNo} onDone={finishEgg} />
                </div>
              </CollectionCard>
            </div>
          ) : economy && (!raise || hatching) ? (
            <div key="hatch" className={`mx-auto max-w-[19.6rem] p-3${hatchFlip ? " pet-hatch-flip-out" : ""}`}>
              <button
                type="button"
                disabled={busy || hatching}
                onClick={() => void hatch()}
                aria-label="Hatch Pet"
                className={`block w-full cursor-pointer transition hover:brightness-110 active:scale-[0.98] ${hatching ? (hatchFlip ? "" : "animate-pulse") : "disabled:opacity-60"}`}
              >
                <img src={PET_CARD_HATCH} alt="" width={614} height={819} draggable={false} className="block aspect-[3/4] h-auto w-full select-none" />
              </button>
            </div>
          ) : raise && raised ? (
            (
              <div className={raiseFull ? "pet-raise-full" : "mx-auto flex max-w-[19.6rem] flex-col items-center gap-2 p-3"}>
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
                    aria-label={raiseName}
                    type="button"
                    onClick={() => {
                      if (raiseFull) return;
                      const held = owned.get(`${raise.pet_no}-${raise.variation}`);
                      enterDetailFullScreen();
                      setDetail({
                        petNo: raise.pet_no,
                        variation: raise.variation,
                        age: raise.age,
                        copies: held?.copies ?? 0,
                        points: held?.points ?? 0,
                        nickname: raise.nickname,
                        worth: petRaiseWorth(raise),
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
                      cents={raise.cents ?? 0}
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
                  <PetTitleName key={`${raise.pet_no}-${raise.variation}`} name={raise.nickname ?? ""} fallback={raiseTitle} onSave={namePet} />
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
                            className={`grid w-full grid-cols-[1fr_auto_1fr] items-center gap-1 overflow-hidden rounded-md border px-2 py-2 text-xs leading-none whitespace-nowrap shadow-sm ${
                              busy || feeding || rehatchPrice == null
                                ? "cursor-default border-gray-300 bg-gray-300 text-gray-500"
                                : "cursor-pointer border-scarlet-dark bg-scarlet text-white hover:bg-scarlet-dark"
                            }`}
                          >
                            <span className="flex items-center gap-1 justify-self-start font-bold tabular-nums">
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
              onClick={() => { enterDetailFullScreen(); setSellAsk({}); }}
              className="cursor-pointer rounded-lg bg-brand px-3 py-1.5 text-[11px] font-black text-gray-900 shadow-xs hover:bg-brand-hover disabled:cursor-default disabled:opacity-60"
            >
              Sell pets
            </button>
            <button
              type="button"
              disabled={!me}
              onClick={() => { enterDetailFullScreen(); setTradeAsk({}); }}
              className="cursor-pointer rounded-lg bg-brand px-3 py-1.5 text-[11px] font-black text-gray-900 shadow-xs hover:bg-brand-hover disabled:cursor-default disabled:opacity-60"
            >
              Trade pets
            </button>
          </div>
          {collected > 0 && (
            <div ref={deckTop} className="flex scroll-mt-28 items-center gap-2">
              <input
                type="search"
                aria-label="Search pets"
                placeholder="Search pets"
                maxLength={40}
                value={deck.search}
                onChange={(event) => deck.setSearch(cleanTextFilterInput(event.target.value))}
                onKeyDown={(event) => {
                  if (event.key === "Escape") deck.setSearch("");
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
          {!deck.loaded ? (
            <p className="py-6 text-center text-xs font-bold text-gray-500">Loading pets...</p>
          ) : collected > 0 && pageDeckCards.length < 1 ? (
            <p className="py-6 text-center text-xs font-bold text-gray-500">No pets match your search.</p>
          ) : (
          <CollectionDeck
            cards={pageDeckCards}
            unseen={unseenCards}
            onReveal={(id) => deck.reveal(Number(id))}
            onOpen={(card) => { enterDetailFullScreen(); setDetail({
              petNo: card.petNo,
              variation: card.variationNo,
              age: 11,
              copies: card.copies,
              points: card.points,
              collection: true,
              nickname: card.nickname,
              card: card.card,
              worth: card.copy,
              days: card.copy.days,
            }); }}
            onReel={(card) => setReel({ petNo: card.petNo, variation: card.variationNo })}
            onSell={(card) => { enterDetailFullScreen(); setSellAsk({ petNo: card.petNo, variation: card.variationNo, card: card.card }); }}
            onTrade={(card) => { enterDetailFullScreen(); setTradeAsk({ petNo: card.petNo, variation: card.variationNo, card: card.card }); }}
            onDragStart={(card, x, y) => setDragCard({ id: card.id, card, x, y })}
            draggingId={dragCard?.id ?? null}
            dropTargetId={dropTargetId}
            dragCard={dragCard?.card ?? null}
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
            const card = dragCard.card;
            return (
              <div className="pet-drag-card" style={{ left: dragCard.x, top: dragCard.y, opacity: dropTargetId && !dropTargetId.endsWith("|swap") ? 0.4 : undefined }}>
                <CollectionArt pet={card.pet} variation={card.variation} copies={1} points={card.points} cents={deckCost(card)} nickname={card.nickname} shortTitle still focus />
              </div>
            );
          })()}
        </div>
      </section>
      )}

      {(petsTab === "merges" || petsTab === "bonuses") && (
      <section className="overflow-hidden rounded-lg border border-gray-200 bg-white shadow-sm">
        <div className="flex items-center justify-between border-b border-gray-100 px-5 py-3">
          <h2 className="text-sm font-black text-gray-900">{petsTab === "merges" ? "Merges" : "Bonuses"}</h2>
        </div>
        <PetBonusBoard
          view={petsTab}
          recipes={mergeRecipes}
          owned={owned}
          unlocked={unlocked}
          claimed={claimed}
          busy={busy}
          onMerge={(key) => { setMergePicks({}); setMergeDefaults(null); setMergeAsk(mergeAsks.find((ask) => mergeKey(ask) === key) ?? null); }}
          onClaim={(ids) => void claimCollection(ids)}
        />
      </section>
      )}

      {celebration && <BonusCelebration key={celebration.id} title={celebration.title} cents={celebration.cents} onDone={() => setCelebration(null)} />}

      {detail && (
        <PetDetailDialog
          pet={detail.raising && raise ? { ...detail, nickname: raise.nickname } : detail}
          onRename={detail.raising ? namePet : undefined}
          onClose={() => setDetail(null)}
          actions={detail.collection && (
            <PetCardActions
              onReel={() => { setDetail(null); setReel({ petNo: detail.petNo, variation: detail.variation }); }}
              onSell={() => { enterDetailFullScreen(); setDetail(null); setSellAsk({ petNo: detail.petNo, variation: detail.variation, card: detail.card }); }}
              onTrade={() => { enterDetailFullScreen(); setDetail(null); setTradeAsk({ petNo: detail.petNo, variation: detail.variation, card: detail.card }); }}
            />
          )}
        />
      )}

      {sellAsk && (
        <PetSellDialog
          petNo={sellAsk.petNo}
          variation={sellAsk.variation}
          card={sellAsk.card}
          onClose={() => setSellAsk(null)}
          onSold={(state) => applyState(state)}
        />
      )}

      {tradeAsk && me && (
        <PetTradeDialog
          viewer={me}
          petNo={tradeAsk.petNo}
          variation={tradeAsk.variation}
          card={tradeAsk.card}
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
        <div className="fixed inset-0 z-[100001] flex flex-col overflow-hidden overscroll-none bg-white text-left">
          <div className="flex h-full w-full flex-col overflow-hidden bg-white text-left">
            <div className="flex shrink-0 items-center justify-between gap-3 bg-black px-4 py-3 font-bold text-white">
              <h3 className="text-base font-bold text-white">Rehatch</h3>
              <span className="ml-auto" aria-label={`${economy?.rehatch_count ?? 0} of 3 rehatches used`}>
                <RehatchBoxes used={economy?.rehatch_count ?? 0} large />
              </span>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setRehatchWarn(false)}
                className="cursor-pointer text-lg leading-none text-gray-400 hover:text-white"
              >
                ✕
              </button>
            </div>
            <div className="h-1 shrink-0 bg-brand" />
            <div className="pet-detail-body flex min-h-0 flex-1 flex-col gap-3 overflow-hidden p-3">
              <div className="pet-detail-stage">
                <div className="pet-fan-card pet-detail-card">
                  <RehatchArt nickname={raise.nickname} price={rehatchPrice} pet={raised.pet} variation={raised.variation} age={raise.age} points={raise.points} rebirths={raise.rebirth_count} luck={raise.luck_bonus} />
                </div>
              </div>
              <div className="pet-detail-info mx-auto w-full max-w-md shrink-0 space-y-3">
              <p className="text-xs font-medium leading-relaxed text-gray-700 md:text-sm">
                Rehatch <span className="font-black">wipes the raise progress</span> on {raiseName} and rolls a new pet. Any money multiplier bonus from this raise is lost{raise.nickname ? `, and the name "${raise.nickname}" is removed` : ""}. <span className="font-bold text-scarlet">This rehatch costs {formatMoney(rehatchPrice)}.</span> You can rehatch <span className="font-bold text-money">{rehatchLeft} more {rehatchLeft === 1 ? "time" : "times"}</span> before this pet must be raised fully and collected. Rehatching a fully grown pet does not reset paid rehatch uses.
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
                    Rehatch {raiseName} back to Hatchling. Any money multiplier bonus from your current pet raise is deducted until you re-raise your pet. {raise.nickname ? `The name "${raise.nickname}" is removed. ` : ""}BEWARE!! your pet can stay the same, get better or get worse from rehatching.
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
                    {raiseName} is now fully grown and giving <Multiplier value={formatCarePoints(raise.points)} /> money multiplier bonus to your pending balance. Collect locks this pet and variation, and it starts growing every 30 seconds.{specialRaise ? "" : " BEWARE!! Rehatch keeps the same raise and rolls a new result which could be the same, better or worse."}
                  </p>
                  <p className="text-xs font-bold leading-relaxed text-gray-700">
                    {raise.nickname ? `Collecting makes the name "${raise.nickname}" permanent, even if this pet is traded.` : `Collecting keeps the name "${raiseTitle}". You can change it in the card title before collecting, because it can't be changed later.`}{raise.nickname && !specialRaise ? " Rehatching removes it." : ""}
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

      {mergeAsk && mergeResult && (
        <div className="fixed inset-0 z-[100001] flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="flex max-h-full w-full max-w-md flex-col overflow-hidden rounded-xl border border-gray-200 bg-white text-left shadow-2xl">
            <div className="flex shrink-0 items-center justify-between bg-black p-4 font-bold text-white">
              <h3 className="text-base font-bold text-white">Pet merge</h3>
              <button
                type="button"
                onClick={() => setMergeAsk(null)}
                className="cursor-pointer text-lg leading-none text-gray-400 hover:text-white"
              >
                ✕
              </button>
            </div>
            <div className="h-1 shrink-0 bg-brand" />
            <div className="min-h-0 space-y-3 overflow-y-auto p-5">
              <p className="text-xs font-medium leading-relaxed text-gray-700">
                {mergePopupText}
              </p>
              {mergeSlots.length > 0 && (
                <PetMergePicker
                  petNo={mergeResult.petNo}
                  variation={mergeResult.variationNo}
                  slots={mergeSlots}
                  onPick={(key, card) => setMergePicks((current) => ({ ...current, [key]: card }))}
                />
              )}
              <PetBonusWarning sets={lostBonuses} action="Merging" busy={busy} onClaim={(ids) => void claimCollection(ids)} />
              {raisingNow && (
                <p className="text-xs font-bold leading-relaxed text-scarlet">
                  {specialRaise ? "Finish raising and collect your current merged pet first." : "Warning: merging now will erase all current raising pet progress."}
                </p>
              )}
              <button
                type="button"
                disabled={busy || specialRaise || !mergeSlots.length}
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
