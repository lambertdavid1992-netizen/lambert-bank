"use client";

import { useEffect, useMemo, useState, type ReactNode, type SyntheticEvent } from "react";
import { createPortal } from "react-dom";
import { PET_CARE_LABEL, PetCareGlyph, type PetCareAction } from "@/components/PetCareIcon";
import { Multiplier } from "@/components/Multiplier";
import { formatMoney, formatRetail } from "@/lib/money";
import { formatPetGrowth } from "@/lib/petGrowth";
import { lockPageScroll } from "@/lib/scrollLock";
import { petOrigin } from "@/lib/petOrigins";
import { createClient } from "@/lib/supabase/client";
import {
  MERGE_PETS,
  rowVariationForPet,
  petShownVariation,
  petFullName,
  PETS,
  PET_AGES,
  PET_RAISE_CLICKS,
  petCareClicksNeeded,
  petCareClicksBefore,
  petCarePriceCents,
  petRaiseClicksDone,
  petClickPoints,
  PET_KING_NO,
  PET_OP_NO,
  isSpecialPet,
  normalizePetEconomy,
  PET_SECRET_VARIATION,
  PET_VARIATION_COUNT,
  VARIATION_HATCH_ODDS,
  formatCarePoints,
  isKingPet,
  isOpPet,
  isRowPet,
  isSecretPet,
  nextPetName,
  petByNumber,
  petLook,
  petTrainCostCents,
  petPartsPoints,
  petRaiseCostCents,
  petRebirthOdds,
  petVariationTotal,
  rowPetNo,
} from "@/lib/pets";

const NAMES = PETS[0].variations.map((variation) => variation.name);
const RANKS = ["Most common", "Common", "Uncommon", "Rare", "Rarest"];
const ALL = PETS.map((_, index) => index + 1);

type Overview = { title: string; about: string; rows: [string, ReactNode][]; rebirth?: [string, number][] };

const mult = (value: number) => <Multiplier value={formatCarePoints(value)} />;
const multRange = (low: number, high: number) => <>{mult(low)} to {mult(high)}</>;
const money = (value: number) => <span className="text-money">{formatRetail(value)}</span>;
const moneyRange = (low: number, high: number) => <span className="text-money">{formatRetail(low)} to {formatRetail(high)}</span>;
const blue = (node: ReactNode) => <span className="text-blue-600">{node}</span>;

/** Merge pets keep their names hidden until the viewer has acquired them. */
function knownName(petNo: number, known: Set<number>) {
  const name = petByNumber(petNo)?.name ?? "";
  if (rowVariationForPet(petNo)) return known.has(petNo) ? `Mystery ${name}` : "Mystery pet";
  return known.has(petNo) ? name || "???" : "???";
}

function overviewFor(petNo: number, variation: number, known: Set<number>): Overview | null {
  const look = petLook(petNo, variation);
  if (!look) return null;
  const name = look.variation.name;
  const pet = isRowPet(petNo, variation) ? (known.has(petNo) ? `Mystery ${look.pet.name}` : "This Mystery pet") : petNo >= PET_OP_NO && !known.has(petNo) ? "This mystery pet" : look.pet.name;
  const last = PETS.length;

  if (isSecretPet(petNo, variation)) {
    return {
      title: "Ultimate variation",
      about: "Ultimate pets cannot hatch or rehatch. Collect all five variations of one pet, then use Pet merge to combine one of each into that pet's Ultimate Hatchling.",
      rows: [
        ["Ultimate pets", String(last)],
        ["Money multiplier", blue(multRange(petVariationTotal(1, PET_SECRET_VARIATION), petVariationTotal(last, PET_SECRET_VARIATION)))],
        ["Retail value", moneyRange(petRaiseCostCents(1, PET_SECRET_VARIATION), petRaiseCostCents(last, PET_SECRET_VARIATION))],
        ["Merge bonus", "+25%"],
        ["Merge cost", "Free"],
        [`${pet} raise cost`, money(petTrainCostCents(petNo, variation))],
        ["Growth once collected", formatPetGrowth(petNo, variation)],
        ["Merges into", knownName(PET_OP_NO, known)],
      ],
    };
  }

  const single = (title: string, about: string, bonus: string, next?: string): Overview => ({
    title,
    about,
    rows: [
      ["Money multiplier", blue(mult(petVariationTotal(petNo, variation)))],
      ["Retail value", money(petRaiseCostCents(petNo, variation))],
      ["Merge bonus", bonus],
      ["Merge cost", "Free"],
      ["Raise cost", money(petTrainCostCents(petNo, variation))],
      ["Growth once collected", formatPetGrowth(petNo, variation)],
      ...(next ? [["Merges into", next] as [string, ReactNode]] : []),
    ],
  });
  if (isOpPet(petNo, variation)) return single("OP variation", `${pet} is the only OP pet and cannot hatch or rehatch. Use Pet merge to combine one of each of the ${last} Ultimate pets.`, "+100%");
  if (isKingPet(petNo, variation)) return single("Royal variation", `${pet} is the only Royal pet and cannot hatch or rehatch. Use Pet merge to combine one each of ${MERGE_PETS.slice(0, 5).every((_, index) => known.has(rowPetNo(index + 1))) ? MERGE_PETS.slice(0, 5).map((item) => `Mystery ${item.name}`).join(", ") : "the five Mystery pets"}.`, "+100%");
  if (isRowPet(petNo, variation)) return single("Mystery variation", `${pet} cannot hatch or rehatch. Collect one of each of the ${last} ${name} pets, then combine them with Pet merge.`, "+50%", knownName(PET_KING_NO, known));

  const rank = variation - 1;
  const odds = petRebirthOdds(petNo, variation);
  const next = nextPetName(petNo);
  const rebirth = odds
    .map((chance, index): [string, number] => [index < PET_VARIATION_COUNT ? NAMES[index] : `Next pet (${next ?? ""})`, chance])
    .filter(([, chance]) => chance > 0);
  const totals = ALL.map((no) => petVariationTotal(no, variation));
  return {
    title: `${name} variation`,
    about: `${name} is variation ${variation} of ${PET_VARIATION_COUNT}, and every hatchable pet comes in it. ${variation < PET_VARIATION_COUNT ? `Rehatching a fully grown ${name} pet can raise it to ${NAMES[variation]}.` : "Rehatching a fully grown Volt pet can hatch the next pet."}`,
    rows: [
      ["Rarity", RANKS[rank]],
      ["Chance to hatch", `${VARIATION_HATCH_ODDS[rank]}%`],
      ["Money multiplier", blue(multRange(Math.min(...totals), Math.max(...totals)))],
      ["Retail value", moneyRange(petRaiseCostCents(1, variation), petRaiseCostCents(last, variation))],
      ["Growth once collected", formatPetGrowth(petNo, variation)],
      [`All ${last} ${name} pets merge into`, knownName(rowPetNo(variation), known)],
    ],
    rebirth,
  };
}

const stop = (event: SyntheticEvent) => event.stopPropagation();

const row = (label: string, value: ReactNode) => (
  <div key={label} className="flex items-baseline justify-between gap-3 border-b border-gray-100 py-1.5">
    <span className="text-[11px] font-bold text-gray-500">{label}</span>
    <span className="text-right text-xs font-black text-gray-900">{value}</span>
  </div>
);

function OverviewWindow({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => lockPageScroll(), []);
  useEffect(() => {
    // Close only this window, leaving any card window beneath it open.
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopImmediatePropagation();
      onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);


  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-[100003] flex cursor-auto items-center justify-center overscroll-none bg-white text-left font-normal leading-normal whitespace-normal"
      onClick={(event) => {
        event.stopPropagation();
        if (event.target === event.currentTarget) onClose();
      }}
      onPointerDown={stop}
      onPointerMove={stop}
      onPointerUp={stop}
      onPointerCancel={stop}
      onContextMenu={stop}
      onKeyDown={stop}
    >
      <div className="flex h-full w-full flex-col overflow-hidden bg-white">
        <div className="flex shrink-0 items-center justify-between bg-black px-4 py-3 font-bold text-white">
          <h3 className="text-base font-bold text-white">{title}</h3>
          <button type="button" aria-label="Close" autoFocus onClick={onClose} className="cursor-pointer text-lg leading-none text-gray-400 hover:text-white">✕</button>
        </div>
        <div className="h-1 shrink-0 bg-brand" />
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain p-5">
          <div className="pet-overview-body m-auto w-full shrink-0 max-w-xl space-y-3">{children}</div>
        </div>
      </div>
    </div>,
    document.body,
  );
}

export function PetVariationOverview({ petNo, variation, icon, onClose }: { petNo: number; variation: number; icon: ReactNode; onClose: () => void }) {
  const [known, setKnown] = useState<Set<number>>(() => new Set());
  useEffect(() => {
    let alive = true;
    const client = createClient();
    void Promise.all([client.rpc("deez_pet_state"), client.rpc("deez_pet_merge_unlocks")]).then(([{ data, error }, unlocks]) => {
      if (!alive || error || !data) return;
      const state = normalizePetEconomy(data);
      const owned = new Set(state.collection.filter((item) => item.copies > 0).map((item) => item.pet_no));
      if (Array.isArray(unlocks.data)) for (const row of unlocks.data as { pet_no: number }[]) owned.add(row.pet_no);
      if (state.raise) owned.add(state.raise.pet_no);
      // Same reveal point as the merge board: the card's name shows within the top 15%.
      for (let v = 1; v <= PET_VARIATION_COUNT; v += 1) {
        const have = state.collection.filter((item) => item.copies > 0 && item.pet_no <= PETS.length && item.variation === v).length;
        if (have / PETS.length >= 0.15) owned.add(rowPetNo(v));
      }
      setKnown(owned);
    });
    return () => { alive = false; };
  }, []);

  const info = overviewFor(petNo, variation, known);
  const origin = isSpecialPet(petNo, variation) && petNo >= PET_OP_NO && !known.has(petNo) ? "" : petOrigin(petNo, variation);
  const look = petLook(petNo, variation);
  if (!info || !look) return null;
  return (
    <OverviewWindow title={info.title} onClose={onClose}>
      <div className="space-y-3">
      <div className="flex justify-center">{icon}</div>
      {origin && (
        <div className="rounded-lg border border-gray-200 bg-gray-50 p-3">
          <p className="text-xs font-black text-gray-900">Origin of {petFullName(petShownVariation(petNo, look.variation.name), look.pet.name)}</p>
          <p className="mt-1 text-xs leading-relaxed text-gray-700 italic">{origin}</p>
        </div>
      )}
      <p className="text-xs font-medium leading-relaxed text-gray-700">{info.about}</p>
      </div>
      <div className="space-y-3">
      <div>{info.rows.map(([label, value]) => row(label, value))}</div>
      {info.rebirth && (
        <div>
          <p className="text-xs font-black text-gray-900">Fully grown rehatch chances for {look.variation.name} {look.pet.name}</p>
          {info.rebirth.map(([label, chance]) => row(label, `${chance}%`))}
        </div>
      )}
      </div>
    </OverviewWindow>
  );
}

const xpFor = (age: number) => petCareClicksNeeded(age) * 4;

export function PetAgeOverview({ petNo, variation, age, badge, onClose }: { petNo: number; variation: number; age: number; badge: string; onClose: () => void }) {
  const look = petLook(petNo, variation);
  if (!look) return null;
  const last = PET_AGES.length - 1;
  const now = Math.max(0, Math.min(last, Math.floor(age)));
  let total = petPartsPoints(petNo, variation);
  const stages = PET_AGES.map((name, index) => {
    total += petClickPoints(petNo, variation, index) * xpFor(index);
    return { name, index, total: index === last ? petVariationTotal(petNo, variation) : total };
  });
  const finish = isSpecialPet(petNo, variation) ? "collected" : "collected or rehatched";
  return (
    <OverviewWindow title="Pet age" onClose={onClose}>
      <div className="space-y-3">
      <div className="flex justify-center">
        <span className={`flex h-14 w-14 items-center justify-center rounded-full text-2xl font-black ${badge}`}>{now}</span>
      </div>
      <p className="text-xs font-medium leading-relaxed text-gray-700">
        Every pet grows through {PET_AGES.length} ages, from {PET_AGES[0]} to {PET_AGES[last]}. Each care click earns 1 XP, and later ages need more XP but give a bigger multiplier. Once {PET_AGES[last]} is complete, the pet can be {finish}.
      </p>
      <div>
        {row("Current age", `${now} · ${PET_AGES[now]}`)}
        {row("Next age", now < last ? `${now + 1} · ${PET_AGES[now + 1]}` : "Final age")}
        {row("Ages left", String(last - now))}
        {row("XP in this age", `${xpFor(now)} XP`)}
        {row("XP for a full raise", `${PET_RAISE_CLICKS} XP`)}
      </div>
      </div>
      <div className="space-y-3">
      <div>
        <div className="flex justify-between text-[10px] font-black text-gray-500">
          <span>All ages</span>
          <span>Multiplier when complete</span>
        </div>
        {stages.map((stage) => (
          <div key={stage.name} aria-current={stage.index === now ? "step" : undefined} className={`flex items-center gap-2 border-b border-gray-100 px-1.5 py-1 text-xs ${stage.index === now ? "rounded bg-brand font-black text-gray-900" : stage.index < now ? "font-bold text-gray-400" : "font-bold text-gray-700"}`}>
            <span className="w-5">{stage.index}</span>
            <span className="flex-1">{stage.name}{stage.index === now ? " (current)" : ""}</span>
            <span className="text-[10px]">{xpFor(stage.index)} XP</span>
            <span className={`w-20 text-right font-black ${stage.index === now ? "" : "text-blue-600"}`}>{mult(stage.total)}</span>
          </div>
        ))}
      </div>
      </div>
    </OverviewWindow>
  );
}

const CARE: PetCareAction[] = ["water", "feed", "play", "train"];
const cost = (cents: number) => `-${formatMoney(cents)}`;

export function PetCarePriceOverview({ petNo, variation, age, counts, onClose }: { petNo: number; variation: number; age: number; counts: Record<PetCareAction, number>; onClose: () => void }) {
  const special = isSpecialPet(petNo, variation);
  const last = PET_AGES.length - 1;
  const now = Math.max(0, Math.min(last, Math.floor(age)));
  // Price of every click in order: per action for hatchable pets, shared for merged pets.
  const ladder = useMemo(() => {
    const prices: number[] = [];
    PET_AGES.forEach((_, index) => {
      const needed = petCareClicksNeeded(index);
      if (special) for (let i = 0; i < needed * 4; i += 1) prices.push(petCarePriceCents(petNo, variation, index, 0, prices.length));
      else for (let i = 0; i < needed; i += 1) prices.push(petCarePriceCents(petNo, variation, index, i));
    });
    return prices;
  }, [petNo, variation, special]);
  const sum = (from: number, to: number) => ladder.slice(from, to).reduce((total, price) => total + price, 0);
  const needed = petCareClicksNeeded(now);
  const before = petCareClicksBefore(now);
  const done = (action: PetCareAction) => Math.max(0, Math.min(needed, counts[action]));
  const clicks = petRaiseClicksDone(now, done("water"), done("feed"), done("play"), done("train"));
  const spent = special ? sum(0, clicks) : CARE.reduce((total, action) => total + sum(0, before + done(action)), 0);
  const full = sum(0, ladder.length) * (special ? 1 : 4);
  const ageCost = (index: number) => {
    const from = petCareClicksBefore(index);
    const to = from + petCareClicksNeeded(index);
    return special ? sum(from * 4, to * 4) : sum(from, to) * 4;
  };
  const end = special ? (before + needed) * 4 : before + needed;
  const ageLeft = special ? sum(clicks, end) : CARE.reduce((total, action) => total + sum(before + done(action), end), 0);
  return (
    <OverviewWindow title="Care prices" onClose={onClose}>
      <div className="space-y-3">
      <p className="text-xs font-medium leading-relaxed text-gray-700">
        Each price on the card is what the next click of Water, Feed, Play or Train costs. Every click earns 1 XP and adds to this pet&apos;s money multiplier.
      </p>
      <p className="text-xs font-medium leading-relaxed text-gray-700">
        {special
          ? `This pet's care cost is split evenly across all ${PET_RAISE_CLICKS} clicks, so every click costs about the same. Later ages cost more overall because they need more clicks.`
          : "All four actions follow the same price steps, and each one moves up separately. Using an action raises its next price a little and leaves the others unchanged, so the order you click in never changes the total. Rarer pets and variations cost more to raise."}
      </p>
      <div>
        {CARE.map((action) => (
          <div key={action} className="flex items-center gap-2 border-b border-gray-100 py-1.5 text-xs font-bold text-gray-700">
            <PetCareGlyph action={action} className="h-4 w-4" />
            <span className="flex-1">{PET_CARE_LABEL[action]}</span>
            <span className="text-[10px] text-gray-500">{done(action)}/{needed}</span>
            <span className="w-24 text-right font-black text-gray-900">{done(action) >= needed ? "Done" : cost(ladder[special ? clicks : before + done(action)] ?? 0)}</span>
          </div>
        ))}
      </div>
      <div>
        {row("First click", cost(ladder[0]))}
        {row("Final click", cost(ladder[ladder.length - 1]))}
        {row("Clicks per action in this age", String(needed))}
        {row("Spent so far", cost(spent))}
        {row("Left for this age", cost(ageLeft))}
        {row("Left to fully raise", cost(full - spent))}
        {row("Full raise cost", cost(full))}
      </div>
      {!special && <p className="text-xs font-medium leading-relaxed text-gray-700">Rehatching starts a new raise, so care prices start again from the first click.</p>}
      </div>
      <div className="space-y-3">
      <div>
        <div className="flex justify-between text-[10px] font-black text-gray-500">
          <span>All ages</span>
          <span>Cost of that age</span>
        </div>
        {PET_AGES.map((name, index) => (
          <div key={name} aria-current={index === now ? "step" : undefined} className={`flex items-center gap-2 border-b border-gray-100 px-1.5 py-1 text-xs ${index === now ? "rounded bg-brand font-black text-gray-900" : index < now ? "font-bold text-gray-400" : "font-bold text-gray-700"}`}>
            <span className="w-5">{index}</span>
            <span className="flex-1">{name}{index === now ? " (current)" : ""}</span>
            <span className="font-black">{cost(ageCost(index))}</span>
          </div>
        ))}
      </div>
      </div>
    </OverviewWindow>
  );
}
