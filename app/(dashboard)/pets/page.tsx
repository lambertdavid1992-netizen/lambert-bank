"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  petCareClicksNeeded,
  petRaiseClicksDone,
  MERGE_PETS,
  OP_PET,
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
  ownsKingRecipe,
  ownsOpRecipe,
  ownsRowRecipe,
  ownsSecretRecipe,
  rowPetNo,
  petCarePriceCents,
  petCollectionBonusCents,
  petLook,
  petMergeCostCents,
  petNumber,
  petRebirthOdds,
  petRehatchPriceCents,
  petVariationTotal,
  secretVariationFor,
  variationNumber,
  publishPetEconomy,
  type CareActionId,
  type PetEconomyState,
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
import { preloadPetFilm } from "@/lib/petFilm";
import { openCreditNotice, openSiteNotice } from "@/components/SiteNotice";
import { PET_CARE_LABEL, PetCareGlyph, type PetCareAction } from "@/components/PetCareIcon";
import { ActionMenu } from "@/components/ActionMenu";
import { MiniMessenger } from "@/components/ReplyChat";
import { PetTradeCard } from "@/components/PetTradeCard";
import { PetTradeDialog } from "@/components/PetTradeDialog";
import { COLLECTION_BAR_HEIGHT, PetCollectionArt, VariationBadge, variationInk } from "@/components/PetCollectionArt";
import { CareXpBar, PetRaiseBar, PetRaiseXp } from "@/components/PetRaiseDesign";
import { PetAura } from "@/components/PetAura";
import { PetPawIcon, PetTradeHandIcon } from "@/components/PetTradeDialog";
import { PetSellDialog } from "@/components/PetSellDialog";
import { HatchFilm } from "@/components/PetHatchFilm";
import { hasPetCareFilm, PetFeedFilm, petCareFilmSrc, petCareSound, petFinaleSound, petHatchSound, petLevelSound, type PetCareFilmKind } from "@/components/PetFeedFilm";
import { PetLevelFilm, preloadPetLevelFilm } from "@/components/PetLevelFilm";
import { PetDetailDialog, type PetDetailView } from "@/components/PetDetailDialog";
import { PetAgeLabel } from "@/components/PetAgeLabel";
import { PetHighlightReel, PetReelButton } from "@/components/PetHighlightReel";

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
  { id: "trades", label: "Trades" },
] as const;

type PetsTab = (typeof PETS_TABS)[number]["id"];
type TradeSide = "sent" | "received";

function petsTabFromSearch(search: string): PetsTab {
  const tab = new URLSearchParams(search).get("tab");
  return tab === "collections" || tab === "trades" ? tab : "raising";
}

function tradeSideFromSearch(search: string): TradeSide {
  return new URLSearchParams(search).get("side") === "received" ? "received" : "sent";
}

function writePetsTab(tab: PetsTab, side: TradeSide) {
  const url = new URL(window.location.href);
  if (tab === "raising") url.searchParams.delete("tab");
  else url.searchParams.set("tab", tab);
  if (tab === "trades" && side === "received") url.searchParams.set("side", "received");
  else url.searchParams.delete("side");
  window.history.replaceState(window.history.state, "", url);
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
  useEffect(() => {
    (["water", "feed", "play", "train"] as const).forEach((kind) => {
      if (hasPetCareFilm(kind, age)) preloadPetFilm(petCareFilmSrc(kind, age, variation.name, petNo));
    });
    if (age < 11) preloadPetLevelFilm({ fromAge: age, variation: variation.name, petNo });
    if (age >= 10 || ready) preloadPetLevelFilm({ variation: variation.name, petNo, end: true });
  }, [age, petNo, ready, variation.name]);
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
}: {
  pet: PetKind;
  variation: PetVariation;
  copies: number;
  points: number;
}) {
  const owned = copies > 0;
  if (owned) {
    return <PetCollectionArt petNo={petNumber(pet.id)} variation={variationNumber(variation.id)} copies={copies} points={points} menu />;
  }
  return (
    <div className="bg-white text-center">
      <div className={COLLECTION_BAR_HEIGHT} />
      <div className="relative flex aspect-square flex-col items-center justify-center overflow-hidden bg-slate-200 text-slate-500">
        <span className="text-4xl font-black leading-none">?</span>
      </div>
      <p className="px-1.5 py-1 text-[10px] font-black text-gray-500">&nbsp;</p>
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

export default function PetsPage() {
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
  const [mergeAsk, setMergeAsk] = useState<{ kind: "secret"; petNo: number } | { kind: "op" } | { kind: "row"; variation: number } | { kind: "king" } | null>(null);
  const [sellAsk, setSellAsk] = useState<{ petNo: number; variation: number } | null>(null);
  const [tradeAsk, setTradeAsk] = useState<{ petNo?: number; variation?: number } | null>(null);
  const [messageTo, setMessageTo] = useState("");
  const [petsTab, setPetsTab] = useState<PetsTab>("raising");
  const [tradeSide, setTradeSide] = useState<TradeSide>("sent");
  const petsTabReady = useRef(false);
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

  useLayoutEffect(() => {
    const search = window.location.search;
    setPetsTab(petsTabFromSearch(search));
    setTradeSide(tradeSideFromSearch(search));
    petsTabReady.current = true;
  }, []);

  useEffect(() => {
    if (!petsTabReady.current) return;
    writePetsTab(petsTab, tradeSide);
  }, [petsTab, tradeSide]);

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
  const collectionRows = economy?.collection ?? [];
  const canMergeOp = ownsOpRecipe(collectionRows);
  const canMergeKing = ownsKingRecipe(collectionRows);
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
          ? `Merge one of every ${["Nature", "Aqua", "Violet", "Inferno", "Volt"][mergeAsk.variation - 1] ?? "variation"} pet into ${mergeResultName(owned.get(`${rowPetNo(mergeAsk.variation)}-${PET_MERGE_VARIATION}`)?.copies ?? 0, MERGE_PETS[mergeAsk.variation - 1]?.name ?? "the new pet")}. Extra copies stay in collections. This merge costs ${formatMoney(petMergeCostCents(rowPetNo(mergeAsk.variation), PET_MERGE_VARIATION))} and starts ${mergeResultName(owned.get(`${rowPetNo(mergeAsk.variation)}-${PET_MERGE_VARIATION}`)?.copies ?? 0, MERGE_PETS[mergeAsk.variation - 1]?.name ?? "the new pet")} as a Hatchling.`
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
          <button
            type="button"
            disabled={!me}
            title="Trade pets"
            aria-label="Trade pets"
            onClick={() => setTradeAsk({})}
            className="flex shrink-0 cursor-pointer items-center justify-center rounded-lg px-3 py-2 text-gray-700 hover:bg-gray-100 disabled:cursor-default disabled:opacity-60"
          >
            <PetTradeHandIcon className="h-4 w-4" />
          </button>
          <div className="w-px shrink-0 self-stretch bg-gray-200" aria-hidden="true" />
          <div role="tablist" aria-label="Pets" className="grid min-w-0 flex-1 grid-cols-3 gap-1">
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
        <div className="space-y-4 p-4">
          {PETS.map((pet, petIndex) => {
            const petNo = petIndex + 1;
            const complete = pet.variations.every((_, variationIndex) => (owned.get(`${petNo}-${variationIndex + 1}`)?.copies ?? 0) > 0);
            const already = claimed.has(petNo);
            const bonus = petCollectionBonusCents(petNo);
            const secret = secretVariationFor(pet);
            const secretRow = owned.get(`${petNo}-${PET_SECRET_VARIATION}`);
            const canMergeSecret = ownsSecretRecipe(collectionRows, petNo);
            const cards = [...pet.variations, secret];
            return (
              <div key={pet.id} className="border-t border-gray-200 pt-4">
                <div className="grid min-w-0 grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                  {cards.map((variation, variationIndex) => {
                    const variationNo = variationIndex < pet.variations.length ? variationIndex + 1 : PET_SECRET_VARIATION;
                    const row = variationNo === PET_SECRET_VARIATION ? secretRow : owned.get(`${petNo}-${variationNo}`);
                    const copies = row?.copies ?? 0;
                    return (
                      <div key={variation.id} data-card-menu="" className="relative overflow-visible rounded-lg border border-gray-200 bg-white shadow-xs select-none [-webkit-touch-callout:none]">
                        <button
                          type="button"
                          disabled={copies < 1}
                          onClick={() => {
                            if (copies < 1) return;
                            setDetail({
                              petNo,
                              variation: variationNo,
                              age: 11,
                              copies,
                              points: row?.points ?? 0,
                              collection: true,
                            });
                          }}
                          className={`block w-full text-left ${copies > 0 ? "cursor-pointer" : "cursor-default"}`}
                        >
                          <div className="overflow-hidden rounded-lg">
                            <CollectionArt
                              pet={pet}
                              variation={variation}
                              copies={copies}
                              points={row?.points ?? 0}
                            />
                          </div>
                        </button>
                        {copies > 0 && (
                          <div className="absolute bottom-0 left-0 z-20 h-[1.625rem] w-6">
                            <PetReelButton onClick={() => setReel({ petNo, variation: variationNo })} />
                          </div>
                        )}
                        {copies > 0 && (
                          <div className={`absolute right-0.5 top-0 z-20 flex items-center ${COLLECTION_BAR_HEIGHT}`}>
                            <ActionMenu
                              dock
                              tone={variationInk(variation.name)}
                              cardMenu
                              choices={[
                                {
                                  label: "Sell pet",
                                  icon: <PetPawIcon className="h-3 w-3" />,
                                  onClick: () => setSellAsk({
                                    petNo,
                                    variation: variationNo,
                                  }),
                                },
                                {
                                  label: "Trade",
                                  icon: <PetTradeHandIcon className="h-3 w-3" />,
                                  onClick: () => {
                                    setTradeAsk({ petNo, variation: variationNo });
                                  },
                                },
                              ]}
                            />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
                {(complete || already || canMergeSecret) && (
                  <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                    {complete && !already ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void claimCollection(petNo)}
                        className="cursor-pointer rounded-lg bg-money px-4 py-2 text-center text-xs font-black text-white shadow-xs disabled:opacity-60"
                      >
                        Claim {formatMoney(bonus)}
                      </button>
                    ) : already ? (
                      <p className="text-center text-[11px] font-bold text-gray-400">Claimed</p>
                    ) : null}
                    {canMergeSecret && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setMergeAsk({ kind: "secret", petNo })}
                        className="cursor-pointer rounded-lg bg-scarlet px-4 py-2 text-center text-xs font-black text-white shadow-xs disabled:opacity-60"
                      >
                        Pet merge
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
          <div className="border-t border-gray-200 pt-4">
            <div className="mx-auto max-w-[12rem] overflow-hidden rounded-lg border border-gray-200 bg-white shadow-xs">
              <div data-card-menu="" className="relative select-none [-webkit-touch-callout:none]">
                <button
                  type="button"
                  disabled={(owned.get(`${PET_OP_NO}-${PET_OP_VARIATION}`)?.copies ?? 0) < 1}
                  onClick={() => {
                    const copies = owned.get(`${PET_OP_NO}-${PET_OP_VARIATION}`)?.copies ?? 0;
                    if (copies < 1) return;
                    setDetail({
                      petNo: PET_OP_NO,
                      variation: PET_OP_VARIATION,
                      age: 11,
                      copies,
                      points: owned.get(`${PET_OP_NO}-${PET_OP_VARIATION}`)?.points ?? 0,
                      collection: true,
                    });
                  }}
                  className={`block w-full text-left ${(owned.get(`${PET_OP_NO}-${PET_OP_VARIATION}`)?.copies ?? 0) > 0 ? "cursor-pointer" : "cursor-default"}`}
                >
                  <CollectionArt
                    pet={OP_PET}
                    variation={{ id: "pet-12-1", name: "Rainbow", image: "" }}
                    copies={owned.get(`${PET_OP_NO}-${PET_OP_VARIATION}`)?.copies ?? 0}
                    points={owned.get(`${PET_OP_NO}-${PET_OP_VARIATION}`)?.points ?? 0}
                  />
                </button>
                {(owned.get(`${PET_OP_NO}-${PET_OP_VARIATION}`)?.copies ?? 0) > 0 && (
                  <div className="absolute bottom-0 left-0 z-20 h-[1.625rem] w-6">
                    <PetReelButton onClick={() => setReel({ petNo: PET_OP_NO, variation: PET_OP_VARIATION })} />
                  </div>
                )}
                {(owned.get(`${PET_OP_NO}-${PET_OP_VARIATION}`)?.copies ?? 0) > 0 && (
                  <div className={`absolute right-0.5 top-0 z-20 flex items-center ${COLLECTION_BAR_HEIGHT}`}>
                    <ActionMenu
                      dock
                      tone={variationInk("Rainbow")}
                      cardMenu
                      choices={[
                        {
                          label: "Sell pet",
                          icon: <PetPawIcon className="h-3 w-3" />,
                          onClick: () => setSellAsk({ petNo: PET_OP_NO, variation: PET_OP_VARIATION }),
                        },
                        {
                          label: "Trade",
                          icon: <PetTradeHandIcon className="h-3 w-3" />,
                          onClick: () => setTradeAsk({ petNo: PET_OP_NO, variation: PET_OP_VARIATION }),
                        },
                      ]}
                    />
                  </div>
                )}
              </div>
            </div>
            {canMergeOp && (
              <div className="mt-3 flex justify-center">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setMergeAsk({ kind: "op" })}
                  className="cursor-pointer rounded-lg bg-scarlet px-4 py-2 text-center text-xs font-black text-white shadow-xs disabled:opacity-60"
                >
                  Pet merge
                </button>
              </div>
            )}
          </div>
          <div className="border-t border-gray-200 pt-4">
            <div className="grid min-w-0 grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              {MERGE_PETS.map((pet) => {
                const petNo = petNumber(pet.id);
                const variation = pet.variations[0];
                const row = owned.get(`${petNo}-${PET_MERGE_VARIATION}`);
                const copies = row?.copies ?? 0;
                const rowVariation = petNo < PET_KING_NO ? petNo - 12 : 0;
                const canMergeRow = rowVariation > 0 && ownsRowRecipe(collectionRows, rowVariation);
                return (
                  <div key={pet.id} className="min-w-0">
                    <div data-card-menu="" className="relative overflow-visible rounded-lg border border-gray-200 bg-white shadow-xs select-none [-webkit-touch-callout:none]">
                      <button
                        type="button"
                        disabled={copies < 1}
                        onClick={() => {
                          if (copies < 1) return;
                          setDetail({
                            petNo,
                            variation: PET_MERGE_VARIATION,
                            age: 11,
                            copies,
                            points: row?.points ?? 0,
                            collection: true,
                          });
                        }}
                        className={`block w-full text-left ${copies > 0 ? "cursor-pointer" : "cursor-default"}`}
                      >
                        <CollectionArt
                          pet={pet}
                          variation={variation}
                          copies={copies}
                          points={row?.points ?? 0}
                        />
                      </button>
                      {copies > 0 && (
                        <div className="absolute bottom-0 left-0 z-20 h-[1.625rem] w-6">
                          <PetReelButton onClick={() => setReel({ petNo, variation: PET_MERGE_VARIATION })} />
                        </div>
                      )}
                      {copies > 0 && (
                        <div className={`absolute right-0.5 top-0 z-20 flex items-center ${COLLECTION_BAR_HEIGHT}`}>
                          <ActionMenu
                            dock
                            tone={variationInk(variation.name)}
                            cardMenu
                            choices={[
                              {
                                label: "Sell pet",
                                icon: <PetPawIcon className="h-3 w-3" />,
                                onClick: () => setSellAsk({ petNo, variation: PET_MERGE_VARIATION }),
                              },
                              {
                                label: "Trade",
                                icon: <PetTradeHandIcon className="h-3 w-3" />,
                                onClick: () => setTradeAsk({ petNo, variation: PET_MERGE_VARIATION }),
                              },
                            ]}
                          />
                        </div>
                      )}
                    </div>
                    {canMergeRow && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setMergeAsk({ kind: "row", variation: rowVariation })}
                        className="mt-2 w-full cursor-pointer rounded-lg bg-scarlet px-2 py-2 text-center text-xs font-black text-white shadow-xs disabled:opacity-60"
                      >
                        Pet merge
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
            {canMergeKing && (
              <div className="mt-3 flex justify-center">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setMergeAsk({ kind: "king" })}
                  className="cursor-pointer rounded-lg bg-scarlet px-4 py-2 text-center text-xs font-black text-white shadow-xs disabled:opacity-60"
                >
                  Pet merge
                </button>
              </div>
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
