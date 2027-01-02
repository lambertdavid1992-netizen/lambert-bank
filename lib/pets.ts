import { petMediaUrl } from "@/lib/petFilm";

export const PET_VARIATION_COUNT = 5;
export const PET_SHADOW_VARIATION = 3;
export const PET_SECRET_VARIATION = 6;
export const PET_FINAL_NO = 11;
export const PET_OP_NO = 12;
export const PET_OP_VARIATION = 1;
export const PET_ROW_FIRST = 13;
export const PET_KING_NO = 18;
export const PET_MERGE_VARIATION = 1;
export const CARE_CLICKS_BY_AGE = [2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8] as const;
export const CARE_CLICKS_NEEDED = 8;
export const PET_RAISE_CLICKS = 240;
export const PET_POINT_SPAN = 1852;

export function petCareClicksNeeded(age: number) {
  const index = Math.max(0, Math.min(CARE_CLICKS_BY_AGE.length - 1, Math.floor(age) || 0));
  return CARE_CLICKS_BY_AGE[index] ?? CARE_CLICKS_BY_AGE[0];
}

export function petCareClicksBefore(age: number) {
  const stop = Math.max(0, Math.min(CARE_CLICKS_BY_AGE.length, Math.floor(age) || 0));
  let total = 0;
  for (let index = 0; index < stop; index += 1) total += CARE_CLICKS_BY_AGE[index];
  return total;
}

export function petRaiseClicksDone(age: number, water: number, feed: number, play: number, train: number) {
  return petCareClicksBefore(age) * 4 + Math.max(0, water) + Math.max(0, feed) + Math.max(0, play) + Math.max(0, train);
}

const OLD_CARE_STEPS = 50;
const CARE_STEPS = 60;
export const PET_CARE_STORAGE_KEY = "deez-pet-care-v1";
export const PET_ECONOMY_EVENT = "deez-pet-economy";

export const PET_AGES = [
  "Hatchling",
  "Newborn",
  "Infant",
  "Juvenile",
  "Adolescent",
  "Young",
  "Adult",
  "Elder",
  "Ancient",
  "Archaic",
  "Legendary",
  "Apocalyptic",
] as const;

export const CARE_ACTION_IDS = ["water", "feed", "play", "train"] as const;

export type PetAgeName = (typeof PET_AGES)[number];
export type CareActionId = (typeof CARE_ACTION_IDS)[number];

export type PetVariation = {
  id: string;
  name: string;
  image: string;
};

export type PetKind = {
  id: string;
  name: string;
  sex: "male" | "female";
  variations: PetVariation[];
};

export type PetCareProgress = {
  age: number;
  water: number;
  feed: number;
  play: number;
  train: number;
};

const PET_NAMES = [
  "Zumi",
  "Pinka",
  "Iron Claw",
  "Venomax",
  "Glimmer",
  "Scouter",
  "Ember",
  "Nimble",
  "Bramble",
  "Luna",
  "Roku",
] as const;

const PET_SEX = [
  "male",
  "female",
  "male",
  "female",
  "female",
  "male",
  "male",
  "male",
  "female",
  "female",
  "male",
] as const;

const VARIATION_NAMES = ["Nature", "Aqua", "Shadow", "Inferno", "Volt"] as const;

function variationsFor(petId: string): PetVariation[] {
  return VARIATION_NAMES.map((name, index) => {
    const number = index + 1;
    return {
      id: `${petId}-${number}`,
      name,
      image: petMediaUrl(`/pets/${petId}/${number}.png`),
    };
  });
}

export const PETS: PetKind[] = PET_NAMES.map((name, index) => {
  const number = index + 1;
  const id = `pet-${String(number).padStart(2, "0")}`;
  return {
    id,
    name,
    sex: PET_SEX[index],
    variations: variationsFor(id),
  };
});

export const OP_PET: PetKind = {
  id: "pet-12",
  name: "OP Brimstone",
  sex: "male",
  variations: [{ id: "pet-12-1", name: "Rainbow", image: "" }],
};

export const MERGE_PETS: PetKind[] = [
  { id: "pet-13", name: "Abygail", sex: "female", variations: [{ id: "pet-13-1", name: "Nature", image: "" }] },
  { id: "pet-14", name: "Skye", sex: "female", variations: [{ id: "pet-14-1", name: "Aqua", image: "" }] },
  { id: "pet-15", name: "Elysha", sex: "female", variations: [{ id: "pet-15-1", name: "Shadow", image: "" }] },
  { id: "pet-16", name: "Timmy", sex: "male", variations: [{ id: "pet-16-1", name: "Inferno", image: "" }] },
  { id: "pet-17", name: "Darleya", sex: "female", variations: [{ id: "pet-17-1", name: "Volt", image: "" }] },
  { id: "pet-18", name: "King David", sex: "male", variations: [{ id: "pet-18-1", name: "King", image: "" }] },
];

export const PET_TOTAL = PETS.reduce((count, pet) => count + pet.variations.length, 0);

export function secretVariationFor(pet: PetKind): PetVariation {
  return {
    id: `${pet.id}-${PET_SECRET_VARIATION}`,
    name: "Secret",
    image: "",
  };
}

export function isSecretPet(petNo: number, variation: number) {
  return petNo >= 1 && petNo <= PETS.length && variation === PET_SECRET_VARIATION;
}

export function isOpPet(petNo: number, variation: number) {
  return petNo === PET_OP_NO && variation === PET_OP_VARIATION;
}

export function isRowPet(petNo: number, variation: number) {
  return petNo >= PET_ROW_FIRST && petNo < PET_KING_NO && variation === PET_MERGE_VARIATION;
}

export function isKingPet(petNo: number, variation: number) {
  return petNo === PET_KING_NO && variation === PET_MERGE_VARIATION;
}

export function isSpecialPet(petNo: number, variation: number) {
  return isSecretPet(petNo, variation) || isOpPet(petNo, variation) || isRowPet(petNo, variation) || isKingPet(petNo, variation);
}

export function rowVariationForPet(petNo: number) {
  return petNo >= PET_ROW_FIRST && petNo < PET_KING_NO ? petNo - PET_ROW_FIRST + 1 : 0;
}

export function rowPetNo(variation: number) {
  return variation >= 1 && variation <= PET_VARIATION_COUNT ? PET_ROW_FIRST + variation - 1 : 0;
}

const PET_VARIATION_LABEL = "(?:Nature|Aqua|Shadow|Violet|Inferno|Volt|Secret|Ultimate|Rainbow|OP|King)";

export function petVariationLabel(name: string) {
  if (name === "Secret") return "Ultimate";
  if (name === "Rainbow") return "OP";
  return name === "Violet" ? "Shadow" : name;
}

const MYSTERY_NAMES = "(?:Abygail|Skye|Elysha|Timmy|Darleya)";

function withMystery(text: string) {
  return text.replace(new RegExp(`(?<!Mystery )\\b(${MYSTERY_NAMES})\\b(?:\\s-\\s${PET_VARIATION_LABEL})?`, "g"), "Mystery $1");
}

/** Stored pet text still says Secret; players see Ultimate. */
export function petShownText(text: string) {
  return withMystery(String(text || "").replace(/\bSecret\b/g, "Ultimate").replace(/\bRainbow\b/g, "OP"));
}

/** Variation name shown to players. The five variation merge pets all show as Mystery. */
export function petShownVariation(petNo: number, variation: string) {
  if (isKingPet(petNo, PET_MERGE_VARIATION)) return "Royal";
  return isRowPet(petNo, PET_MERGE_VARIATION) ? "Mystery" : petVariationLabel(variation);
}

/** Stored trade text may carry the old order of Luna and Roku. */
function petStoredName(petNo: number, name: string) {
  return petNo === 10 || petNo === 11 ? name.replace(/^(?:Luna|Roku)\b/, PET_NAMES[petNo - 1]) : name;
}

/** Variation and name together. OP Brimstone already carries its OP variation. */
export function petFullName(variation: string, name: string) {
  const shown = petVariationLabel(variation);
  if (!name) return shown;
  const bare = name.replace(/^Mystery /, "");
  if (MERGE_PETS.slice(0, 5).some((pet) => pet.name === bare)) return `Mystery ${bare}`;
  if (shown === "King" || shown === "Royal") return name;
  return shown === "OP" && name.startsWith("OP") ? name : `${shown} ${name}`;
}

export function petNameOnlyLabel(value: string) {
  return withMystery(String(value || "").replace(new RegExp(`\\s-\\s${PET_VARIATION_LABEL}(?=\\s·|$)`, "g"), ""));
}

export function petLook(petNo: number, variation: number): { pet: PetKind; variation: PetVariation } | null {
  const pet = petByNumber(petNo);
  if (!pet) return null;
  if (isOpPet(petNo, variation) || isRowPet(petNo, variation) || isKingPet(petNo, variation)) return { pet, variation: pet.variations[0] };
  if (isSecretPet(petNo, variation)) return { pet, variation: secretVariationFor(pet) };
  const look = pet.variations[variation - 1];
  return look ? { pet, variation: look } : null;
}

export function emptyPetCare(): PetCareProgress {
  return { age: 0, water: 0, feed: 0, play: 0, train: 0 };
}

export function petAgeName(age: number): PetAgeName {
  return PET_AGES[Math.max(0, Math.min(PET_AGES.length - 1, age))] ?? PET_AGES[0];
}

export function petRaiseStill(petNo: number, variation: number, age: number) {
  if (petNo !== 1 || variation !== 1) return "";
  const stage = Math.max(0, Math.min(PET_AGES.length - 1, Math.floor(age)));
  return petMediaUrl(`/pets/pet-01/nature/${stage}.png`);
}

export function isMaxPetAge(age: number) {
  return age >= PET_AGES.length - 1;
}

export function petNumber(petId: string) {
  const match = /^pet-(\d+)$/.exec(petId);
  return match ? Number(match[1]) : 0;
}

export function variationNumber(variationId: string) {
  const match = /-(\d+)$/.exec(variationId);
  return match ? Number(match[1]) : 0;
}

export const PET_PINKA_NO = 2;
export const PET_IRON_CLAW_NO = 3;
export const PET_VENOMAX_NO = 4;
export const PET_GLIMMER_NO = 5;
export const PET_SCOUTER_NO = 6;
export const PET_EMBER_NO = 7;

export function petArtRoot(petNo = 1) {
  if (petNo === PET_PINKA_NO) return "/pets/pinka";
  if (petNo === PET_IRON_CLAW_NO) return "/pets/ironclaw";
  if (petNo === PET_VENOMAX_NO) return "/pets/venomax";
  if (petNo === PET_GLIMMER_NO) return "/pets/glimmer";
  if (petNo === PET_SCOUTER_NO) return "/pets/scouter";
  if (petNo === PET_EMBER_NO) return "/pets/ember";
  return "/pets";
}

/** Iron Claw art carries a 16px margin, Venomax art a 64px margin, Glimmer art a 144px margin, and Scouter and Ember art a 96px margin, around the 512 stage canvas so motion is never clipped. */
export function petTintClass(petNo = 1) {
  if (petNo === 13) return " is-tint-green";
  if (petNo === 14) return " is-tint-blue";
  if (petNo === 15) return " is-tint-purple";
  if (petNo === 16 || petNo === PET_KING_NO) return " is-tint-red";
  if (petNo === 17) return " is-tint-silver";
  return "";
}

export function petArtClass(petNo = 1) {
  if (petNo === PET_IRON_CLAW_NO) return " is-padded";
  if (petNo === PET_VENOMAX_NO) return " is-venomax-room";
  if (petNo === PET_GLIMMER_NO) return " is-glimmer-room";
  if (petNo === PET_SCOUTER_NO) return " is-scouter-room";
  if (petNo === PET_EMBER_NO) return " is-ember-room";
  return petTintClass(petNo);
}

const PINKA_WIDE_FILMS = new Set(["trains/apocalyptic", "levels/9-10", "levels/10-11", "levels/11-end"]);

/** Pinka care and level films carry a margin around the 512 stage canvas so effects are not clipped. */
export function petFilmClass(petNo: number, film: string) {
  if (petNo !== PET_PINKA_NO) return petArtClass(petNo);
  return PINKA_WIDE_FILMS.has(film) ? " is-pinka-wide" : " is-pinka-room";
}

export function petCareSmooth(petNo = 1) {
  return petNo === PET_IRON_CLAW_NO || petNo === PET_VENOMAX_NO || petNo === PET_GLIMMER_NO || petNo === PET_SCOUTER_NO || petNo === PET_EMBER_NO;
}

export function petByNumber(petNo: number) {
  if (petNo === PET_OP_NO) return OP_PET;
  if (petNo >= PET_ROW_FIRST && petNo <= PET_KING_NO) return MERGE_PETS[petNo - PET_ROW_FIRST] ?? null;
  return PETS[petNo - 1] ?? null;
}

export function petRaiseSlot(petNo: number, variation: number) {
  return (Math.max(1, petNo) - 1) * PET_VARIATION_COUNT + Math.max(1, Math.min(PET_VARIATION_COUNT, variation));
}

function normalRaiseCostCents(petNo: number, variation: number) {
  return petRaiseSlot(petNo, variation) * 100000;
}

export function petKindRaiseCostCents(petNo: number) {
  let total = 0;
  for (let variation = 1; variation <= PET_VARIATION_COUNT; variation += 1) {
    total += normalRaiseCostCents(petNo, variation);
  }
  return total;
}

export function petRowRaiseCostCents(variation: number) {
  let total = 0;
  for (let petNo = 1; petNo <= PETS.length; petNo += 1) total += normalRaiseCostCents(petNo, variation);
  return total;
}

export function petAllSecretRaiseCostCents() {
  let total = 0;
  for (let petNo = 1; petNo <= PETS.length; petNo += 1) total += petRaiseCostCents(petNo, PET_SECRET_VARIATION);
  return total;
}

export function petAllRowRaiseCostCents() {
  let total = 0;
  for (let petNo = PET_ROW_FIRST; petNo < PET_KING_NO; petNo += 1) total += petRaiseCostCents(petNo, PET_MERGE_VARIATION);
  return total;
}

/** The cards one merge uses. Matches deez_pet_recipe. */
export function petRecipe(petNo: number, variation: number): { petNo: number; variation: number }[] {
  if (isSecretPet(petNo, variation)) return Array.from({ length: PET_VARIATION_COUNT }, (_, i) => ({ petNo, variation: i + 1 }));
  if (isOpPet(petNo, variation)) return PETS.map((_, i) => ({ petNo: i + 1, variation: PET_SECRET_VARIATION }));
  if (isRowPet(petNo, variation)) return PETS.map((_, i) => ({ petNo: i + 1, variation: rowVariationForPet(petNo) }));
  if (isKingPet(petNo, variation)) return Array.from({ length: PET_VARIATION_COUNT }, (_, i) => ({ petNo: rowPetNo(i + 1), variation: PET_MERGE_VARIATION }));
  return [];
}

/** Base value of the cards that go into a merge. */
export function petPartsCents(petNo: number, variation: number) {
  if (isKingPet(petNo, variation)) return petAllRowRaiseCostCents();
  if (isOpPet(petNo, variation)) return petAllSecretRaiseCostCents();
  if (isRowPet(petNo, variation)) return petRowRaiseCostCents(rowVariationForPet(petNo));
  if (isSecretPet(petNo, variation)) return petKindRaiseCostCents(petNo);
  return 0;
}

/** Merging is free. Raising costs exactly the value it adds. */
export function petTrainCostCents(petNo: number, variation: number) {
  return petRaiseCostCents(petNo, variation) - petPartsCents(petNo, variation);
}

/** Base value of a fully raised pet. */
export function petRaiseCostCents(petNo: number, variation: number) {
  if (isKingPet(petNo, variation) || isOpPet(petNo, variation)) return petPartsCents(petNo, variation) * 2;
  if (isRowPet(petNo, variation)) return (petPartsCents(petNo, variation) * 3) / 2;
  if (isSecretPet(petNo, variation)) return (petPartsCents(petNo, variation) * 5) / 4;
  return normalRaiseCostCents(petNo, variation);
}

function oldCareStepCents(slot: number, clickNo: number) {
  return slot * (255 + (clickNo - 1) * 10);
}

function careLadder(slot: number) {
  const oldPrices = Array.from({ length: OLD_CARE_STEPS }, (_, index) => oldCareStepCents(slot, index + 1));
  const target = oldPrices.reduce((sum, price) => sum + price, 0);
  const sampled = Array.from({ length: CARE_STEPS }, (_, index) => {
    const t = (index / (CARE_STEPS - 1)) * (OLD_CARE_STEPS - 1);
    const left = Math.floor(t);
    const mix = t - left;
    const a = oldPrices[left] ?? oldPrices[OLD_CARE_STEPS - 1];
    const b = oldPrices[Math.min(OLD_CARE_STEPS - 1, left + 1)] ?? a;
    return a * (1 - mix) + b * mix;
  });
  const sampledSum = sampled.reduce((sum, price) => sum + price, 0);
  const prices = sampled.map((price) => Math.max(1, Math.round((price * target) / sampledSum)));
  for (let index = 1; index < prices.length; index += 1) {
    prices[index] = Math.max(prices[index], prices[index - 1]);
  }
  let diff = target - prices.reduce((sum, price) => sum + price, 0);
  let cursor = prices.length - 1;
  while (diff !== 0 && cursor >= 0) {
    const floor = cursor === 0 ? 1 : prices[cursor - 1];
    const ceiling = cursor === prices.length - 1 ? Number.POSITIVE_INFINITY : prices[cursor + 1];
    if (diff > 0 && prices[cursor] < ceiling) {
      prices[cursor] += 1;
      diff -= 1;
    } else if (diff < 0 && prices[cursor] > floor) {
      prices[cursor] -= 1;
      diff += 1;
    } else {
      cursor -= 1;
    }
  }
  return prices;
}

function splitPaidCents(total: number, clickNo: number) {
  const base = Math.floor(total / PET_RAISE_CLICKS);
  const extra = total % PET_RAISE_CLICKS;
  const index = Math.max(0, Math.min(PET_RAISE_CLICKS - 1, clickNo - 1));
  return index < extra ? base + 1 : base;
}

export function petCarePriceCents(petNo: number, variation: number, age: number, clicksDone: number, raiseClicksDone = 0) {
  if (isSpecialPet(petNo, variation)) {
    return splitPaidCents(petTrainCostCents(petNo, variation), Math.max(0, raiseClicksDone) + 1);
  }
  const slot = petRaiseSlot(petNo, variation);
  const step = Math.max(1, Math.min(CARE_STEPS, petCareClicksBefore(age) + Math.max(0, clicksDone) + 1));
  return careLadder(slot)[step - 1] ?? careLadder(slot)[CARE_STEPS - 1];
}

export const PET_HATCH_ODDS = [15, 14, 13, 12, 11, 10, 8, 7, 5, 4, 1] as const;
export const VARIATION_HATCH_ODDS = [34, 26, 18, 14, 8] as const;

export function petHatchChance(petNo: number, variation: number) {
  const pet = PET_HATCH_ODDS[petNo - 1] ?? 0;
  const look = VARIATION_HATCH_ODDS[variation - 1] ?? 0;
  return (pet * look) / 100;
}

export function formatHatchChance(value: number) {
  const rounded = Math.round(value * 100) / 100;
  return `${rounded}%`;
}

const REBIRTH_ODDS = [
  [50, 34, 10, 4, 2, 0],
  [28, 36, 22, 10, 4, 0],
  [16, 28, 24, 22, 10, 0],
  [10, 16, 28, 24, 22, 0],
  [6, 10, 16, 28, 30, 10],
] as const;

const FINAL_VARIATION_TOTAL = [200, 220, 240, 260, 300] as const;

function normalVariationTotal(petNo: number, variation: number) {
  if (petNo === PET_FINAL_NO) {
    return FINAL_VARIATION_TOTAL[Math.max(0, Math.min(PET_VARIATION_COUNT - 1, variation - 1))] ?? FINAL_VARIATION_TOTAL[0];
  }
  const index = (Math.max(1, petNo) - 1) * PET_VARIATION_COUNT + (Math.max(1, variation) - 1);
  return index <= 0 ? 1 : index * 3;
}

export function petKindMultiplier(petNo: number) {
  let total = 0;
  for (let variation = 1; variation <= PET_VARIATION_COUNT; variation += 1) {
    total += normalVariationTotal(petNo, variation);
  }
  return total;
}

export function petRowMultiplier(variation: number) {
  let total = 0;
  for (let petNo = 1; petNo <= PETS.length; petNo += 1) total += normalVariationTotal(petNo, variation);
  return total;
}

export function petAllSecretMultiplier() {
  let total = 0;
  for (let petNo = 1; petNo <= PETS.length; petNo += 1) total += Math.round(petKindMultiplier(petNo) * 1.25);
  return total;
}

export function petAllRowMultiplier() {
  let total = 0;
  for (let variation = 1; variation <= PET_VARIATION_COUNT; variation += 1) total += Math.round(petRowMultiplier(variation) * 1.5);
  return total;
}

export function petVariationTotal(petNo: number, variation: number) {
  if (isKingPet(petNo, variation)) return petAllRowMultiplier() * 2;
  if (isOpPet(petNo, variation)) return petAllSecretMultiplier() * 2;
  if (isRowPet(petNo, variation)) return Math.round(petRowMultiplier(rowVariationForPet(petNo)) * 1.5);
  if (isSecretPet(petNo, variation)) return Math.round(petKindMultiplier(petNo) * 1.25);
  return normalVariationTotal(petNo, variation);
}

export function ownsSecretRecipe(collection: { pet_no: number; variation: number; copies: number }[], petNo: number) {
  return Array.from({ length: PET_VARIATION_COUNT }, (_, index) => index + 1).every((variation) =>
    collection.some((row) => row.pet_no === petNo && row.variation === variation && row.copies > 0)
  );
}

export function ownsOpRecipe(collection: { pet_no: number; variation: number; copies: number }[]) {
  return PETS.every((_, petIndex) =>
    collection.some((row) => row.pet_no === petIndex + 1 && row.variation === PET_SECRET_VARIATION && row.copies > 0)
  );
}

export function ownsRowRecipe(collection: { pet_no: number; variation: number; copies: number }[], variation: number) {
  return PETS.every((_, petIndex) =>
    collection.some((row) => row.pet_no === petIndex + 1 && row.variation === variation && row.copies > 0)
  );
}

export function ownsKingRecipe(collection: { pet_no: number; variation: number; copies: number }[]) {
  return MERGE_PETS.slice(0, 5).every((pet) =>
    collection.some((row) => row.pet_no === petNumber(pet.id) && row.variation === PET_MERGE_VARIATION && row.copies > 0)
  );
}

export function petRebirthOdds(petNo: number, variation: number, luckBonus = 0) {
  const row = variation >= 5 && petNo >= PETS.length
    ? [6, 10, 16, 28, 40, 0]
    : [...(REBIRTH_ODDS[Math.max(0, Math.min(REBIRTH_ODDS.length - 1, variation - 1))] ?? REBIRTH_ODDS[0])];
  const luck = Math.max(0, Math.floor(luckBonus));
  const nextIndex = variation < 5 ? variation : petNo < PETS.length ? 5 : -1;
  if (luck <= 0 || nextIndex < 0) return row;
  const currentIndex = Math.max(0, variation - 1);
  if (variation <= 1) {
    const take = Math.min(luck, row[currentIndex] ?? 0);
    row[currentIndex] = (row[currentIndex] ?? 0) - take;
    row[nextIndex] = (row[nextIndex] ?? 0) + take;
    return row;
  }
  const half = luck / 2;
  const prevIndex = currentIndex - 1;
  let fromPrev = Math.min(half, row[prevIndex] ?? 0);
  let fromCurr = Math.min(half, row[currentIndex] ?? 0);
  const short = luck - fromPrev - fromCurr;
  if (short > 0) {
    const extraPrev = Math.min(short, (row[prevIndex] ?? 0) - fromPrev);
    fromPrev += extraPrev;
    fromCurr += Math.min(short - extraPrev, (row[currentIndex] ?? 0) - fromCurr);
  }
  row[prevIndex] = (row[prevIndex] ?? 0) - fromPrev;
  row[currentIndex] = (row[currentIndex] ?? 0) - fromCurr;
  row[nextIndex] = (row[nextIndex] ?? 0) + fromPrev + fromCurr;
  return row;
}

export function nextPetName(petNo: number) {
  return PETS[petNo]?.name ?? null;
}

/** Base multiplier of the cards that go into a merge. */
export function petPartsPoints(petNo: number, variation: number) {
  if (isKingPet(petNo, variation)) return petAllRowMultiplier();
  if (isOpPet(petNo, variation)) return petAllSecretMultiplier();
  if (isRowPet(petNo, variation)) return petRowMultiplier(rowVariationForPet(petNo));
  if (isSecretPet(petNo, variation)) return petKindMultiplier(petNo);
  return 0;
}

export function petClickPoints(petNo: number, variation: number, age: number) {
  return ((petVariationTotal(petNo, variation) - petPartsPoints(petNo, variation)) * (Math.max(0, age) + 1)) / PET_POINT_SPAN;
}

export function formatCarePoints(value: number) {
  const amount = Number.isFinite(value) ? value : 0;
  const text = amount.toFixed(2);
  return text.endsWith(".00") ? text.slice(0, -3) : text;
}

export function formatLiveMultiplier(value: number) {
  const amount = Number.isFinite(value) ? value : 1;
  // Earnings still use the fractional value; the display only shows completed whole points.
  return String(Math.floor(amount + 1e-9));
}

export type PetRaiseState = {
  pet_no: number;
  variation: number;
  age: number;
  water: number;
  feed: number;
  play: number;
  train: number;
  points: number;
  ready: boolean;
  rebirth_count: number;
  luck_bonus: number;
  nickname?: string;
  cents?: number;
  carried_points?: number;
  carried_cents?: number;
};

/** Where a pet's multiplier and value come from. The server works these out. */
export type PetWorth = {
  base_points: number;
  carried_points: number;
  grown_points: number;
  points: number;
  base_cents: number;
  carried_cents: number;
  grown_cents: number;
  cents: number;
};

/** born is in seconds; 0 means the numbers are a fixed snapshot. */
export type PetCardCopy = PetWorth & { id: number; nickname: string; days: number; born: number; rate: number; unseen?: boolean };

/** A brand-new card, used for previews and for trades made before cards were tracked. */
export function petBaseCard(petNo: number, variation: number, id = 0, nickname = ""): PetCardCopy {
  const points = petVariationTotal(petNo, variation);
  const cents = petRaiseCostCents(petNo, variation);
  return { id, nickname, days: 0, born: 0, rate: 0, base_points: points, carried_points: 0, grown_points: 0, points, base_cents: cents, carried_cents: 0, grown_cents: 0, cents };
}

export function normalizePetCard(card: Partial<PetCardCopy>, petNo: number, variation: number): PetCardCopy {
  const next = petBaseCard(petNo, variation, Number(card.id) || 0, String(card.nickname || ""));
  if (card.cents === undefined) return next;
  for (const key of Object.keys(next) as (keyof PetCardCopy)[]) {
    if (key !== "nickname" && key !== "unseen") next[key] = Number(card[key]) || 0;
  }
  next.unseen = Boolean(card.unseen);
  return next;
}

export type PetCollectionState = {
  pet_no: number;
  variation: number;
  copies: number;
  points: number;
};

export type PetTradeItem = {
  pet_no: number;
  variation: number;
  copies: number;
  points: number;
  pet_name: string;
  variation_name: string;
  nicknames?: string[];
  /** Only the first few cards of a trade arrive with it. */
  cards?: PetCardCopy[];
  /** False for trades made before cards were tracked. */
  tracked?: boolean;
  cents?: number;
};

export type PetTradeState = {
  id: string;
  sender: string;
  recipient: string;
  room_id: string;
  pet_no: number;
  variation: number;
  points: number;
  cents: number;
  status: "offered" | "accepted" | "opened" | "cancelled";
  pet_name: string;
  variation_name: string;
  items: PetTradeItem[];
  now?: number;
};

export function petRaiseTitle(variation: string, name: string, age: number) {
  const shown = MERGE_PETS.slice(0, PET_VARIATION_COUNT).some((pet) => pet.name === name) ? "Mystery" : petVariationLabel(variation);
  return `${petFullName(shown, name)} - ${petAgeName(age)}`;
}

export function petNicknameLabel(names?: string[]) {
  if (!names?.length) return "";
  return names.length > 1 ? `${names[0]} +${names.length - 1}` : names[0];
}

export function petTradeItems(trade: Pick<PetTradeState, "items" | "pet_no" | "variation" | "points" | "pet_name" | "variation_name">): PetTradeItem[] {
  if (trade.items?.length) {
    return [...trade.items]
      .map((item) => ({ ...item, variation_name: petVariationLabel(item.variation_name) }))
      .sort((a, b) => a.pet_no - b.pet_no || a.variation - b.variation);
  }
  if (!trade.pet_no || !trade.variation) return [];
  return [{
    pet_no: trade.pet_no,
    variation: trade.variation,
    copies: 1,
    points: trade.points,
    pet_name: trade.pet_name,
    variation_name: petVariationLabel(trade.variation_name),
  }];
}

export type PetEconomyState = {
  care_points: number;
  pending_cents: number;
  checkpoint_seconds: number;
  /** Multiplier points gained per year. */
  growth_rate: number;
  now: number;
  balance_cents: number;
  rehatch_count: number;
  raise: PetRaiseState | null;
  collection: PetCollectionState[];
  claimed: number[];
  trades: PetTradeState[];
};

export const PET_REHATCH_CENTS = [1500000, 2500000, 3500000] as const;

export function petRehatchPriceCents(used: number) {
  return PET_REHATCH_CENTS[Math.max(0, Math.floor(used))] ?? null;
}

export function petCollectionBonusCents(petNo: number) {
  return PET_SET_BONUSES.find((set) => set.id === petNo)?.cents ?? Math.max(1, petNo) * 1000000;
}

export type PetBonusSet = { id: number; name: string; cents: number; cards: { petNo: number; variationNo: number }[] };

const bonusCards = (variations: number[]) =>
  PETS.flatMap((_, i) => variations.map((variationNo) => ({ petNo: i + 1, variationNo })));
const mysteryCards = MERGE_PETS.slice(0, 5).map((_, i) => ({ petNo: rowPetNo(i + 1), variationNo: PET_MERGE_VARIATION }));

/** Ids and amounts match deez_claim_pet_collection. */
export const PET_SET_BONUSES: PetBonusSet[] = [
  { id: 101, name: "Ultimate set", cents: 80000000, cards: bonusCards([PET_SECRET_VARIATION]) },
  { id: 102, name: "Mystery set", cents: 100000000, cards: mysteryCards },
  {
    id: 103,
    name: "All cards set",
    cents: 600000000,
    cards: [
      ...bonusCards([1, 2, 3, 4, 5, PET_SECRET_VARIATION]),
      ...mysteryCards,
      { petNo: PET_OP_NO, variationNo: PET_OP_VARIATION },
      { petNo: PET_KING_NO, variationNo: PET_MERGE_VARIATION },
    ],
  },
];

/** Unclaimed bonuses that are complete now and would be broken up by giving away these cards. */
export function petLostBonuses(
  collection: { pet_no: number; variation: number; copies: number }[],
  claimed: number[],
  taken: { pet_no: number; variation: number; copies: number }[],
): PetBonusSet[] {
  const held = new Map(collection.map((row) => [`${row.pet_no}-${row.variation}`, row.copies]));
  const gone = new Map<string, number>();
  for (const row of taken) gone.set(`${row.pet_no}-${row.variation}`, (gone.get(`${row.pet_no}-${row.variation}`) ?? 0) + row.copies);
  const sets: PetBonusSet[] = [
    ...PETS.map((pet, i) => ({
      id: i + 1,
      name: pet.name,
      cents: petCollectionBonusCents(i + 1),
      cards: Array.from({ length: PET_VARIATION_COUNT }, (_, v) => ({ petNo: i + 1, variationNo: v + 1 })),
    })),
    ...PET_SET_BONUSES,
  ];
  return sets.filter((set) => {
    if (claimed.includes(set.id)) return false;
    const keys = set.cards.map((card) => `${card.petNo}-${card.variationNo}`);
    return keys.every((key) => (held.get(key) ?? 0) > 0) && keys.some((key) => (held.get(key) ?? 0) - (gone.get(key) ?? 0) < 1);
  });
}

export function parsePetTradeMessage(content: string): { id: string; pet_no: number; variation: number; cents: number; name: string } | null {
  if (!content.startsWith("DEEZPETTRADE|")) return null;
  const [, id, petNo, variation, cents, name] = content.split("|");
  const amount = Number(cents);
  if (!id || !name || !Number.isFinite(amount)) return null;
  return { id, pet_no: Number(petNo) || 0, variation: Number(variation) || 0, cents: amount, name: petStoredName(Number(petNo) || 0, name) };
}

export function normalizePetTrade(value: unknown): PetTradeState | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Partial<PetTradeState> & { items?: unknown };
  const status = row.status;
  if (!row.id || (status !== "offered" && status !== "accepted" && status !== "opened" && status !== "cancelled")) return null;
  const items = Array.isArray(row.items)
    ? row.items.map((item) => {
        const next = item && typeof item === "object" ? (item as Partial<PetTradeItem>) : {};
        return {
          pet_no: Number(next.pet_no) || 0,
          variation: Number(next.variation) || 0,
          copies: Math.max(1, Math.floor(Number(next.copies) || 1)),
          points: Number(next.points) || 0,
          pet_name: petStoredName(Number(next.pet_no) || 0, String(next.pet_name || "")),
          variation_name: petVariationLabel(String(next.variation_name || "")),
          nicknames: Array.isArray(next.nicknames) ? next.nicknames.map(String).filter(Boolean) : [],
        cards: Array.isArray(next.cards) ? next.cards.map((card) => normalizePetCard(card, Number(next.pet_no) || 0, Number(next.variation) || 0)) : [],
          tracked: Boolean(next.tracked),
          cents: Number(next.cents) || 0,
        };
      }).filter((item) => item.pet_no > 0 && item.variation > 0)
    : [];
  const trade = {
    id: String(row.id),
    sender: String(row.sender || ""),
    recipient: String(row.recipient || ""),
    room_id: String(row.room_id || ""),
    pet_no: Number(row.pet_no) || 0,
    variation: Number(row.variation) || 0,
    points: Number(row.points) || 0,
    cents: Number(row.cents) || 0,
    status,
    pet_name: petStoredName(Number(row.pet_no) || 0, String(row.pet_name || "")),
    variation_name: petVariationLabel(String(row.variation_name || "")),
    items,
    now: Number(row.now) || 0,
  };
  return { ...trade, items: petTradeItems(trade) };
}

export function normalizePetEconomy(value: unknown): PetEconomyState {
  const row = value && typeof value === "object" ? (value as Partial<PetEconomyState>) : {};
  const raise = row.raise && typeof row.raise === "object" ? row.raise : null;
  const collection = Array.isArray(row.collection) ? row.collection : [];
  const claimed = Array.isArray(row.claimed) ? row.claimed : [];
  const trades = Array.isArray(row.trades) ? row.trades : [];
  return {
    care_points: Number(row.care_points) || 0,
    pending_cents: Number(row.pending_cents) || 0,
    checkpoint_seconds: Number(row.checkpoint_seconds) || 0,
    growth_rate: Number(row.growth_rate) || 0,
    now: Number(row.now) || 0,
    balance_cents: Number(row.balance_cents) || 0,
    rehatch_count: Math.max(0, Math.floor(Number(row.rehatch_count) || 0)),
    claimed: claimed.map((item) => Number(item) || 0).filter((item) => (item >= 1 && item <= PETS.length) || PET_SET_BONUSES.some((set) => set.id === item)),
    trades: trades.map((item) => normalizePetTrade(item)).filter((item): item is PetTradeState => Boolean(item)),
    raise: raise
      ? {
          pet_no: Number(raise.pet_no) || 0,
          variation: Number(raise.variation) || 0,
          age: Number(raise.age) || 0,
          water: Number(raise.water) || 0,
          feed: Number(raise.feed) || 0,
          play: Number(raise.play) || 0,
          train: Number(raise.train) || 0,
          points: Number(raise.points) || 0,
          ready: Boolean(raise.ready),
          rebirth_count: Math.max(0, Math.floor(Number(raise.rebirth_count) || 0)),
          luck_bonus: Math.max(0, Math.floor(Number(raise.luck_bonus) || 0)),
          nickname: String(raise.nickname || ""),
          cents: Number(raise.cents) || 0,
          carried_points: Number(raise.carried_points) || 0,
          carried_cents: Number(raise.carried_cents) || 0,
        }
      : null,
    collection: collection.map((item) => ({
      pet_no: Number(item.pet_no) || 0,
      variation: Number(item.variation) || 0,
      copies: Number(item.copies) || 0,
      points: Number(item.points) || 0,
    })),
  };
}

export function publishPetEconomy(state: PetEconomyState) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(PET_ECONOMY_EVENT, { detail: state }));
}

function clampClicks(value: unknown, age: number) {
  const next = Number(value);
  if (!Number.isFinite(next)) return 0;
  return Math.max(0, Math.min(petCareClicksNeeded(age), Math.floor(next)));
}

function clampAge(value: unknown) {
  const next = Number(value);
  if (!Number.isFinite(next)) return 0;
  return Math.max(0, Math.min(PET_AGES.length - 1, Math.floor(next)));
}

export function normalizePetCare(value: unknown): PetCareProgress {
  const row = value && typeof value === "object" ? (value as Partial<PetCareProgress>) : {};
  const age = clampAge(row.age);
  return {
    age,
    water: clampClicks(row.water, age),
    feed: clampClicks(row.feed, age),
    play: clampClicks(row.play, age),
    train: clampClicks(row.train, age),
  };
}

export function applyCareClick(progress: PetCareProgress, action: CareActionId): PetCareProgress {
  if (isMaxPetAge(progress.age)) return progress;
  const needed = petCareClicksNeeded(progress.age);
  const next = { ...progress, [action]: Math.min(needed, progress[action] + 1) };
  if (CARE_ACTION_IDS.every((id) => next[id] >= needed)) {
    return { age: Math.min(PET_AGES.length - 1, next.age + 1), water: 0, feed: 0, play: 0, train: 0 };
  }
  return next;
}

export function readPetCareStore(): Record<string, PetCareProgress> {
  try {
    const raw = localStorage.getItem(PET_CARE_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const next: Record<string, PetCareProgress> = {};
    for (const [id, value] of Object.entries(parsed)) next[id] = normalizePetCare(value);
    return next;
  } catch {
    return {};
  }
}

export function writePetCareStore(store: Record<string, PetCareProgress>) {
  try {
    localStorage.setItem(PET_CARE_STORAGE_KEY, JSON.stringify(store));
  } catch {
    /* ignore quota / private mode */
  }
}
