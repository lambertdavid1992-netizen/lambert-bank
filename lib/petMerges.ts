import { MERGE_PETS, PETS, PET_KING_NO, PET_MERGE_VARIATION, PET_OP_NO, PET_OP_VARIATION, PET_SECRET_VARIATION, PET_SET_BONUSES, PET_VARIATION_COUNT, petCollectionBonusCents, petNumber, rowPetNo, type PetBonusSet, type PetEconomyState } from "@/lib/pets";

export type MergeAsk = { kind: "secret"; petNo: number } | { kind: "op" } | { kind: "row"; variation: number } | { kind: "king" };
type Card = { petNo: number; variationNo: number };

export function mergeRecipeCards(ask: MergeAsk): Card[] {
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

export function mergeResultCard(ask: MergeAsk) {
  if (ask.kind === "secret") return { petNo: ask.petNo, variationNo: PET_SECRET_VARIATION };
  if (ask.kind === "row") return { petNo: rowPetNo(ask.variation), variationNo: PET_MERGE_VARIATION };
  if (ask.kind === "op") return { petNo: PET_OP_NO, variationNo: PET_OP_VARIATION };
  return { petNo: PET_KING_NO, variationNo: PET_MERGE_VARIATION };
}

export function allMerges() {
  const asks: MergeAsk[] = [];
  for (let petNo = 1; petNo <= PETS.length; petNo += 1) asks.push({ kind: "secret", petNo });
  for (let variation = 1; variation <= PET_VARIATION_COUNT; variation += 1) asks.push({ kind: "row", variation });
  asks.push({ kind: "op" }, { kind: "king" });
  return asks;
}

const ALL_BONUSES: PetBonusSet[] = [
  ...PETS.map((pet, i) => ({ id: i + 1, name: pet.name, cents: petCollectionBonusCents(i + 1), cards: mergeRecipeCards({ kind: "secret", petNo: i + 1 }) })),
  ...PET_SET_BONUSES,
];

export function petBonusById(id: number) {
  return ALL_BONUSES.find((set) => set.id === id);
}

/** Everything on the Pets page waiting for this member. */
export function petBadgeCounts(state: PetEconomyState | null, me: string) {
  if (!state) return { merges: 0, bonuses: 0, trades: 0, total: 0 };
  const held = new Set(state.collection.filter((row) => row.copies > 0).map((row) => `${row.pet_no}-${row.variation}`));
  const full = (cards: Card[]) => cards.every((card) => held.has(`${card.petNo}-${card.variationNo}`));
  const merges = allMerges().filter((ask) => full(mergeRecipeCards(ask))).length;
  const bonuses = ALL_BONUSES.filter((set) => !state.claimed.includes(set.id) && full(set.cards)).length;
  const name = me.toLowerCase();
  const trades = name ? state.trades.filter((trade) => (trade.status === "offered" || trade.status === "accepted") && trade.recipient.toLowerCase() === name && trade.sender.toLowerCase() !== name).length : 0;
  return { merges, bonuses, trades, total: merges + bonuses + trades };
}
