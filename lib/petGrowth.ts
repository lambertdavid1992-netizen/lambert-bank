// Display maths for individual pet cards. The server (supabase/pets-live-growth-paging.sql) owns every
// card's age, growth and value. The app mirrors that maths for display and only sends back card ids.
import { formatDollars, formatMoney } from "@/lib/money";
import {
  normalizePetCard,
  isKingPet,
  isOpPet,
  isRowPet,
  isSecretPet,
  petBaseCard,
  petFullName,
  petLook,
  petRaiseCostCents,
  petShownVariation,
  petVariationTotal,
  type PetCardCopy,
  type PetCollectionState,
  type PetRaiseState,
  type PetTradeItem,
  type PetWorth,
} from "@/lib/pets";
import { startsWithText } from "@/lib/search";

/** One card together with the kind of pet it is. */
export type PetCard = PetCardCopy & { petNo: number; variation: number };

// ---------- Growth ----------

export const PET_STEP_SECONDS = 30;
const STEPS_PER_YEAR = 1051200;
const step = (seconds: number) => Math.floor(seconds / PET_STEP_SECONDS);

/** Points gained since the server last saved. Matches deez_pet_live_gain. */
export function petGrownSince(rate: number, from: number, to: number) {
  return (rate * Math.max(0, step(to) - step(from))) / STEPS_PER_YEAR;
}

function stepSum(t: number) {
  const k = step(t);
  return 15 * k * (k - 1) + k * (t - PET_STEP_SECONDS * k);
}

/** Cents earned since the server last saved, counting every step. Matches deez_pet_earned. */
export function petEarnedSince(points: number, rate: number, from: number, to: number) {
  if (to <= from) return 0;
  const grown = (rate / STEPS_PER_YEAR) * (stepSum(to) - stepSum(from) - step(from) * (to - from));
  return 0.2 * ((to - from) * points + grown);
}

/** The same card as it stands at `now` (seconds). */
export function petCardAt<T extends PetWorth & { born?: number; rate?: number }>(card: T, now: number): T {
  if (!card.born || !now) return card;
  const share = ((card.rate ?? 0) * Math.max(0, step(now) - step(card.born))) / STEPS_PER_YEAR;
  const grownPoints = Math.round(card.base_points * share * 1e5) / 1e5;
  const grownCents = Math.round(card.base_cents * share * 1e3) / 1e3;
  return {
    ...card,
    days: Math.max(0, Math.floor((now - card.born) / 86400)),
    grown_points: grownPoints,
    points: card.base_points + card.carried_points + grownPoints,
    grown_cents: grownCents,
    cents: card.base_cents + card.carried_cents + grownCents,
  };
}

// ---------- Display ----------

/** Whole numbers for cards in a grid. */
export const formatCardPoints = (points: number) => String(Math.floor(points + 1e-9));
export const formatCardValue = (cents: number) => formatDollars(Math.floor(cents / 100 + 1e-9), 0);

/** Two decimals for opened cards, raising and totals. */
export const formatPetPoints = (points: number) => {
  const text = (Number.isFinite(points) ? points : 0).toFixed(2);
  return text.endsWith(".00") ? text.slice(0, -3) : text;
};
export const formatPetValue = (cents: number) => formatMoney(Math.round(cents));

export const PET_DAYS_LABEL = "Days held";
export const formatPetDays = (days: number) => `${days.toLocaleString("en-US")} ${days === 1 ? "day" : "days"}`;

/** Yearly growth of a collected card. Matches deez_pet_growth_rate. */
export function petGrowthRate(petNo: number, variation: number) {
  if (isOpPet(petNo, variation) || isKingPet(petNo, variation)) return 2;
  if (isRowPet(petNo, variation)) return 1.5;
  return isSecretPet(petNo, variation) ? 1.25 : 1;
}

export const formatPetGrowth = (petNo: number, variation: number) => `${((petGrowthRate(petNo, variation) * 100) / 365).toFixed(2)}% a day`;

export function petCardNames(petNo: number, variation: number) {
  const look = petLook(petNo, variation);
  const pet = look?.pet.name ?? "";
  const kind = petShownVariation(petNo, look?.variation.name ?? "");
  return { pet, kind, full: petFullName(kind, pet) };
}

// ---------- Cards ----------

/** How the server names one kind of card. */
export const petKindCode = (petNo: number, variation: number) => petNo * 10 + variation;

export function petParseCards(value: unknown): PetCard[] {
  if (!Array.isArray(value)) return [];
  return value.map((row: Partial<PetCardCopy> & { pet_no?: number; variation?: number }) => {
    const petNo = Number(row.pet_no) || 0;
    const variation = Number(row.variation) || 0;
    return { ...normalizePetCard(row, petNo, variation), petNo, variation };
  });
}

/** Server filter for a search. The app knows the shown names; the server matches nicknames. */
export function petSearchFilter(collection: PetCollectionState[], typed: string) {
  const search = typed.trim();
  if (!search) return { p_search: "", p_match: null };
  const match = collection.filter((row) => {
    const names = petCardNames(row.pet_no, row.variation);
    return startsWithText(names.pet, search) || startsWithText(names.full, search);
  });
  return { p_search: search.slice(0, 40), p_match: match.map((row) => petKindCode(row.pet_no, row.variation)) };
}

export function petTradeCards(items: PetTradeItem[]): PetCard[] {
  return items.flatMap((item) => {
    const cards = item.tracked
      ? item.cards ?? []
      : Array.from({ length: Math.max(1, item.copies) }, (_, i) => petBaseCard(item.pet_no, item.variation, -(item.pet_no * 100000 + item.variation * 10000 + i), item.nicknames?.[i] ?? ""));
    return cards.map((card) => ({ ...card, petNo: item.pet_no, variation: item.variation }));
  });
}

export const petTradeCount = (items: PetTradeItem[]) => items.reduce((sum, item) => sum + Math.max(1, item.copies), 0);

export const petTradeValue = (items: PetTradeItem[]) =>
  items.reduce((sum, item) => sum + (item.tracked && item.cents ? item.cents : petRaiseCostCents(item.pet_no, item.variation) * Math.max(1, item.copies)), 0);

export function petCardsTotal(cards: { points: number; cents: number }[]) {
  return cards.reduce((sum, card) => ({ points: sum.points + card.points, cents: sum.cents + card.cents }), { points: 0, cents: 0 });
}

/** While raising, everything except carried growth counts as the base. */
export function petRaiseWorth(raise: PetRaiseState): PetWorth {
  const carriedPoints = raise.carried_points ?? 0;
  const carriedCents = raise.carried_cents ?? 0;
  const cents = raise.cents ?? 0;
  return {
    base_points: raise.points - carriedPoints,
    carried_points: carriedPoints,
    grown_points: 0,
    points: raise.points,
    base_cents: cents - carriedCents,
    carried_cents: carriedCents,
    grown_cents: 0,
    cents,
  };
}

// ---------- Merging ----------

export type PetMergeSlot = { key: number; copies: number; chosen: PetCard };

export function petMergeOutcome(petNo: number, variation: number, slots: PetMergeSlot[]) {
  const start = petCardsTotal(slots.map((slot) => slot.chosen));
  const carriedPoints = slots.reduce((sum, { chosen }) => sum + chosen.points - chosen.base_points, 0);
  const carriedCents = slots.reduce((sum, { chosen }) => sum + chosen.cents - chosen.base_cents, 0);
  return {
    start,
    finish: { points: petVariationTotal(petNo, variation) + carriedPoints, cents: petRaiseCostCents(petNo, variation) + carriedCents },
  };
}
