import { petMediaUrl } from "@/lib/petFilm";
import { isKingPet, isOpPet, isRowPet, isSecretPet, petArtRoot } from "@/lib/pets";

const AURA_FILES: Record<string, string> = {
  Nature: "nature",
  Aqua: "aqua",
  Shadow: "shadow",
  Violet: "shadow",
  Inferno: "inferno",
  Volt: "volt",
  Secret: "secret",
  Rainbow: "rainbow",
  King: "nature",
};

const PET_FOLDERS: Record<string, string> = {
  Nature: "nature",
  Aqua: "aqua",
  Shadow: "shadow",
  Violet: "shadow",
  Inferno: "inferno",
  Volt: "volt",
  Secret: "secret",
  Rainbow: "nature",
  King: "nature",
};

function collectionRoot(petNo = 1) {
  return petArtRoot(petNo).replace(/^\/pets/, "/pets/collections");
}

export function petCollectionAuraMedia(variation: string) {
  const file = AURA_FILES[variation] ?? "nature";
  return {
    video: petMediaUrl(`/pets/collections/auras/${file}.mp4`),
    poster: petMediaUrl(`/pets/collections/auras/${file}.webp`),
  };
}

export function petCollectionStageSrc() {
  return petMediaUrl("/pets/collections/stages/11.webp");
}

export function petCollectionStillSrc(variation: string, petNo = 1) {
  const folder = PET_FOLDERS[variation] ?? "nature";
  return petMediaUrl(`${collectionRoot(petNo)}/ages/${folder}.webp`);
}

export function petCollectionIdleSrc(variation: string, petNo = 1) {
  const folder = PET_FOLDERS[variation] ?? "nature";
  return petMediaUrl(`${collectionRoot(petNo)}/idles/${folder}.webm`);
}

const CARD_FRAMES: Record<string, string> = {
  Nature: "nature",
  Aqua: "aqua",
  Shadow: "shadow",
  Violet: "shadow",
  Inferno: "inferno",
  Volt: "volt",
  Secret: "secret",
  Rainbow: "op",
  King: "king",
};

const MYSTERY_FRAMES: Record<string, string> = {
  Nature: "mystery-nature",
  Aqua: "mystery-aqua",
  Shadow: "mystery-shadow",
  Violet: "mystery-shadow",
  Inferno: "mystery-inferno",
  Volt: "mystery-volt",
};

export function petCollectionCardFrameKey(petNo: number, variationNo: number, variation: string) {
  if (isKingPet(petNo, variationNo) || variation === "King") return "king";
  if (isOpPet(petNo, variationNo) || variation === "Rainbow") return "op";
  if (isSecretPet(petNo, variationNo) || variation === "Secret") return "secret";
  if (isRowPet(petNo, variationNo)) return MYSTERY_FRAMES[variation] ?? "mystery-nature";
  return CARD_FRAMES[variation] ?? "nature";
}

export const PET_CARD_BACK = petMediaUrl("/pets/collections/cards/blank.webp?v=20270102");
export const PET_CARD_HATCH = petMediaUrl("/pets/collections/cards/hatch.webp?v=20270102");

export function petCollectionCardFrame(petNo: number, variationNo: number, variation: string) {
  return petMediaUrl(`/pets/collections/cards/${petCollectionCardFrameKey(petNo, variationNo, variation)}.webp?v=20270102c`);
}
